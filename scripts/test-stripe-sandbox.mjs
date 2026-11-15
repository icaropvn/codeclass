import assert from 'node:assert/strict';
import { createHash, createHmac, randomBytes, randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { appendFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../apps/api/dist/create-app.js';
import { PrismaService } from '../apps/api/dist/platform/database/prisma.service.js';
import {
  billingConfig,
  StripeClient,
} from '../apps/api/dist/modules/billing/stripe-client.js';

// Explicit opt-in: real Stripe sandbox, real webhooks, disposable local accounts.
const database = process.env.TEST_DATABASE_URL;
if (
  !database ||
  !new URL(database).pathname.endsWith('_test') ||
  database === process.env.DATABASE_URL
)
  throw new Error('TEST_DATABASE_URL separado, com sufixo _test, obrigatório.');
process.env.DATABASE_URL = database;
process.env.NODE_ENV = 'test';
process.env.BILLING_MODE = 'stripe-sandbox';
process.env.FRONTEND_ORIGIN = 'http://127.0.0.1:5173';
const config = billingConfig();
const stripe = new StripeClient(async (url, options) => {
  const response = await fetch(url, options);
  if (!response.ok) {
    const error = await response
      .clone()
      .json()
      .catch(() => ({}));
    console.error(
      `Stripe real: HTTP ${response.status}; tipo=${error.error?.type ?? 'desconhecido'}; código=${error.error?.code ?? 'ausente'}; parâmetro=${error.error?.param ?? 'ausente'}.`,
    );
  }
  return response;
});
const directory = mkdtempSync(join(tmpdir(), 'codeclass-stripe-test-'));
const listenerLog = join(directory, 'listener.log');
const users = [randomUUID(), randomUUID()];
const tokens = users.map(() => randomBytes(32).toString('base64url'));
const customers = new Set();
const events = [];
let app;
let prisma;
let base;
let listener;
let listenerOutput = '';
let listenerFailure;
let clock;
let checkoutCustomer;
let subscription;
const pause = () => new Promise((resolve) => setTimeout(resolve, 1000));
async function waitFor(label, predicate, milliseconds = 120000) {
  const end = Date.now() + milliseconds;
  while (Date.now() < end) {
    if (listenerFailure) throw new Error(listenerFailure);
    const result = await predicate();
    if (result) return result;
    await pause();
  }
  throw new Error(`Prazo excedido: ${label}.`);
}
async function request(index, path, method = 'GET', body) {
  return fetch(`${base}/api/${path}`, {
    method,
    headers: {
      cookie: `codeclass_session=${tokens[index]}`,
      origin: process.env.FRONTEND_ORIGIN,
      'content-type': 'application/json',
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(30000),
  });
}
async function assertAccess(plan, mentor) {
  const response = await request(1, 'plans/learning-test');
  assert.equal(response.status, 200);
  assert.equal((await response.json()).plan, plan);
  assert.equal((await request(1, 'classrooms')).status, mentor ? 200 : 403);
}
async function advance(timestamp) {
  await stripe.request(`test_helpers/test_clocks/${clock.id}/advance`, {
    frozen_time: String(timestamp),
  });
  clock = await waitFor('avanço do relógio de teste', async () => {
    const value = await stripe.request(`test_helpers/test_clocks/${clock.id}`);
    return value.status === 'ready' ? value : false;
  });
}
async function waitLocal(status) {
  return waitFor(`webhook de assinatura ${status}`, async () => {
    const row = await prisma.subscription.findUnique({
      where: { userId: users[1] },
    });
    return row?.status === status && row.subscriptionId === subscription.id
      ? row
      : false;
  });
}
async function deleteRemote(path) {
  const response = await fetch(`https://api.stripe.com/v1/${path}`, {
    method: 'DELETE',
    headers: {
      Authorization: `Bearer ${config.key}`,
      'Stripe-Version': '2026-10-28.endive',
    },
    signal: AbortSignal.timeout(10000),
    redirect: 'error',
  });
  if (!response.ok && response.status !== 404)
    throw new Error('Falha ao remover recurso temporário Stripe.');
}
async function replay(event) {
  const timestamp = Math.floor(Date.now() / 1000);
  const signature = createHmac('sha256', process.env.STRIPE_WEBHOOK_SECRET)
    .update(`${timestamp}.`)
    .update(event.raw)
    .digest('hex');
  const response = await fetch(`${base}/api/billing/webhook`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'stripe-signature': `t=${timestamp},v1=${signature}`,
    },
    body: event.raw,
  });
  assert.equal(response.status, 200);
}
try {
  for (const price of [config.student, config.academic]) {
    const remote = await stripe.request(`prices/${encodeURIComponent(price)}`);
    assert.equal(remote.livemode, false);
    assert.equal(remote.active, true);
    assert.equal(remote.recurring?.interval, 'month');
  }
  app = await createApp();
  app.useLogger(false);
  app.use((req, res, next) => {
    res.once('finish', () => {
      if (req.path !== '/api/billing/webhook' || !req.rawBody) return;
      try {
        const body = JSON.parse(req.rawBody.toString('utf8'));
        if (customers.has(body.data?.object?.customer))
          events.push({
            id: body.id,
            type: body.type,
            status: res.statusCode,
            object: body.data.object,
            raw: Buffer.from(req.rawBody),
          });
      } catch {
        /* Only the normal webhook handler determines request validity. */
      }
    });
    next();
  });
  await app.listen(0, '127.0.0.1');
  base = await app.getUrl();
  prisma = app.get(PrismaService);
  await prisma.user.createMany({
    data: users.map((id) => ({
      id,
      name: 'Validação Stripe sandbox',
      email: `${id}@example.test`,
      passwordHash: 'fixture-not-a-login-password',
      emailVerifiedAt: new Date(),
    })),
  });
  await prisma.authSession.createMany({
    data: users.map((userId, i) => ({
      userId,
      tokenHash: createHash('sha256').update(tokens[i]).digest('hex'),
      authVersion: 0,
      expiresAt: new Date(Date.now() + 30 * 60000),
    })),
  });

  listener = spawn(
    'stripe',
    ['listen', '--all-snapshot', '--forward-to', `${base}/api/billing/webhook`],
    {
      env: { ...process.env, STRIPE_API_KEY: config.key },
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  );
  const capture = (chunk) => {
    const text = chunk.toString();
    appendFileSync(listenerLog, text, { mode: 0o600 });
    listenerOutput = (listenerOutput + text).slice(-65536);
  };
  listener.stdout.on('data', capture);
  listener.stderr.on('data', capture);
  listener.once('error', () => {
    listenerFailure = 'Stripe CLI indisponível.';
  });
  listener.once('exit', (code) => {
    listenerFailure = `Listener Stripe encerrado (${code}).`;
  });
  const secret = await waitFor(
    'inicialização do listener',
    () => /(whsec_[A-Za-z0-9_]+)\s+\(/.exec(listenerOutput)?.[1],
    30000,
  );
  process.env.STRIPE_WEBHOOK_SECRET = secret;
  console.log('Stripe real: chave, preços e listener autenticados.');

  const key = randomUUID();
  const checkoutResponses = await Promise.all([
    request(0, 'billing/checkout', 'POST', {
      plan: 'ESTUDANTE',
      requestKey: key,
    }),
    request(0, 'billing/checkout', 'POST', {
      plan: 'ESTUDANTE',
      requestKey: key,
    }),
  ]);
  assert.ok(checkoutResponses.every((response) => response.status === 201));
  const checkoutData = await Promise.all(
    checkoutResponses.map((response) => response.json()),
  );
  assert.equal(checkoutData[0].url, checkoutData[1].url);
  assert.equal(new URL(checkoutData[0].url).hostname, 'checkout.stripe.com');
  const local = await prisma.subscription.findUniqueOrThrow({
    where: { userId: users[0] },
  });
  checkoutCustomer = local.customerId;
  customers.add(checkoutCustomer);
  const sessions = await stripe.request(
    `checkout/sessions?customer=${checkoutCustomer}&status=open&limit=100`,
  );
  assert.equal(sessions.data.length, 1);
  assert.equal(sessions.data[0].livemode, false);
  await stripe.request(`checkout/sessions/${sessions.data[0].id}/expire`, {});
  console.log(
    'Stripe real: Checkout via API, criação de customer e repetição concorrente sem duplicar sessão.',
  );

  clock = await stripe.request('test_helpers/test_clocks', {
    frozen_time: String(Math.floor(Date.now() / 1000)),
    name: 'CodeClass - ciclo de assinatura',
  });
  const payment = await stripe.request('payment_methods', {
    type: 'card',
    'card[token]': 'tok_visa',
  });
  const customer = await stripe.request('customers', {
    email: `${users[1]}@example.test`,
    test_clock: clock.id,
    payment_method: payment.id,
    'invoice_settings[default_payment_method]': payment.id,
    'metadata[purpose]': 'codeclass-sandbox-validation',
  });
  customers.add(customer.id);
  await prisma.subscription.create({
    data: { userId: users[1], customerId: customer.id },
  });
  subscription = await stripe.request('subscriptions', {
    customer: customer.id,
    'items[0][price]': config.academic,
    default_payment_method: payment.id,
    payment_behavior: 'error_if_incomplete',
  });
  assert.equal(subscription.status, 'active');
  await waitLocal('active');
  await assertAccess('ACADEMICO', true);
  const original = await waitFor('evento original da assinatura', () =>
    events.find(
      (event) =>
        event.type === 'customer.subscription.created' &&
        event.object.id === subscription.id &&
        event.status === 200,
    ),
  );
  const firstPeriod = subscription.items.data[0].current_period_end;
  console.log(
    'Stripe real: pagamento de teste e ativação Acadêmico por webhook assinado.',
  );

  await advance(firstPeriod + 3601);
  subscription = await waitFor('renovação paga', async () => {
    const sub = await stripe.request(`subscriptions/${subscription.id}`);
    const invoice = await stripe.request(
      `invoices/${typeof sub.latest_invoice === 'string' ? sub.latest_invoice : sub.latest_invoice.id}`,
    );
    return sub.status === 'active' &&
      sub.items.data[0].current_period_end > firstPeriod &&
      invoice.status === 'paid'
      ? sub
      : false;
  });
  await waitFor('período renovado no banco', async () => {
    const row = await prisma.subscription.findUnique({
      where: { userId: users[1] },
    });
    return (
      row?.validUntil?.getTime() ===
      subscription.items.data[0].current_period_end * 1000
    );
  });
  await assertAccess('ACADEMICO', true);
  console.log('Stripe real: renovação mensal e período sincronizado.');

  assert.equal(
    (await request(1, 'billing/subscription/cancel', 'POST')).status,
    201,
  );
  subscription = await stripe.request(`subscriptions/${subscription.id}`);
  assert.equal(subscription.cancel_at_period_end, true);
  await assertAccess('ACADEMICO', true);
  await advance(subscription.items.data[0].current_period_end + 3601);
  await waitLocal('canceled');
  await assertAccess('ENTUSIASTA', false);
  await Promise.all([replay(original), replay(original)]);
  assert.equal(
    await prisma.billingEvent.count({ where: { id: original.id } }),
    1,
  );
  await assertAccess('ENTUSIASTA', false);
  console.log(
    'Stripe real: cancelamento ao fim do período; duplicatas e evento atrasado não restauram acesso.',
  );

  subscription = await stripe.request('subscriptions', {
    customer: customer.id,
    'items[0][price]': config.student,
    default_payment_method: payment.id,
    payment_behavior: 'error_if_incomplete',
  });
  await waitLocal('active');
  await assertAccess('ESTUDANTE', false);
  const failing = await stripe.request('payment_methods', {
    type: 'card',
    'card[token]': 'tok_chargeCustomerFail',
  });
  await stripe.request(`payment_methods/${failing.id}/attach`, {
    customer: customer.id,
  });
  subscription = await stripe.request(`subscriptions/${subscription.id}`, {
    default_payment_method: failing.id,
  });
  await advance(subscription.items.data[0].current_period_end + 3601);
  subscription = await waitFor('falha de pagamento na renovação', async () => {
    const sub = await stripe.request(`subscriptions/${subscription.id}`);
    return ['past_due', 'unpaid', 'canceled'].includes(sub.status)
      ? sub
      : false;
  });
  await waitLocal(subscription.status);
  await assertAccess('ENTUSIASTA', false);
  await replay(original);
  await assertAccess('ENTUSIASTA', false);
  await waitFor('entrega de invoice.payment_failed', () =>
    events.some(
      (event) =>
        event.type === 'invoice.payment_failed' && event.status === 200,
    ),
  );
  console.log(
    'Stripe real: ativação Estudante, falha de renovação e revogação de acesso confirmadas.',
  );
  console.log(
    'Stripe sandbox: ciclo de assinatura validado com recursos reais, cartões de teste e webhooks reais. Checkout hospedado no navegador não faz parte deste teste de backend.',
  );
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  // Remove only resources belonging to this run; retain the listener for deletion events.
  for (const path of [
    clock ? `test_helpers/test_clocks/${clock.id}` : null,
    checkoutCustomer ? `customers/${checkoutCustomer}` : null,
  ].filter(Boolean)) {
    try {
      await deleteRemote(path);
    } catch (error) {
      console.error(error.message);
      process.exitCode = 1;
    }
  }
  if (
    listener?.pid &&
    listener.exitCode === null &&
    listener.signalCode === null
  ) {
    listener.kill('SIGINT');
    await once(listener, 'exit');
  }
  if (prisma) {
    try {
      await prisma.user.deleteMany({ where: { id: { in: users } } });
      if (events.length)
        await prisma.billingEvent.deleteMany({
          where: { id: { in: [...new Set(events.map((event) => event.id))] } },
        });
    } catch {
      console.error('Falha ao limpar contas locais temporárias.');
      process.exitCode = 1;
    }
  }
  await app?.close();
  rmSync(directory, { recursive: true, force: true });
}
