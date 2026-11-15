import assert from 'node:assert/strict';
import { createHmac, randomUUID } from 'node:crypto';
import { before, after, test } from 'node:test';
import { PrismaService } from '../src/platform/database/prisma.service';
import {
  StripeClient,
  type StripeSubscription,
} from '../src/modules/billing/stripe-client';
import { BillingService } from '../src/modules/billing/billing.service';
import { PlansService } from '../src/modules/plans/application/plans.service';
import { ClassroomsService } from '../src/modules/classrooms/application/classrooms.service';
import { MailService } from '../src/modules/auth/infrastructure/mail.service';
const userId = randomUUID();
const prisma = new PrismaService();
let sub: StripeSubscription;
let fail = false;
let calls = 0;
const fakeFetch: typeof fetch = async (input, init) => {
  calls++;
  if (fail) return new Response('{}', { status: 503 });
  const path = String(input);
  if (path.includes('/subscriptions/sub_')) {
    if (init?.method === 'POST') sub = { ...sub, cancel_at_period_end: true };
    return Response.json(sub);
  }
  if (path.includes('/checkout/sessions?')) return Response.json({ data: [] });
  if (path.endsWith('/checkout/sessions'))
    return Response.json({
      livemode: false,
      url: 'https://checkout.stripe.com/test-session',
    });
  throw new Error('Unexpected Stripe request');
};
const stripe = new StripeClient(fakeFetch);
const billing = new BillingService(prisma, stripe);
const plans = new PlansService(prisma);
function event(
  type = 'customer.subscription.updated',
  id = `evt_${randomUUID().replaceAll('-', '')}`,
  subId = sub.id,
) {
  const raw = Buffer.from(
    JSON.stringify({
      id,
      type,
      livemode: false,
      data: { object: { id: subId, customer: 'cus_test' } },
    }),
  );
  const t = Math.floor(Date.now() / 1000);
  return {
    raw,
    signature: `t=${t},v1=${createHmac('sha256', 'whsec_fixture').update(`${t}.`).update(raw).digest('hex')}`,
    id,
  };
}
before(async () => {
  assert.ok(new URL(process.env.DATABASE_URL ?? '').pathname.endsWith('_test'));
  Object.assign(process.env, {
    BILLING_MODE: 'stripe-sandbox',
    STRIPE_SECRET_KEY: 'sk_test_fixture',
    STRIPE_WEBHOOK_SECRET: 'whsec_fixture',
    STRIPE_STUDENT_PRICE_ID: 'price_student',
    STRIPE_ACADEMIC_PRICE_ID: 'price_academic',
  });
  await prisma.$connect();
  await prisma.user.create({
    data: {
      id: userId,
      name: 'Teste',
      email: `${userId}@example.test`,
      passwordHash: 'fixture',
      emailVerifiedAt: new Date(),
    },
  });
  await prisma.subscription.create({
    data: { userId, customerId: 'cus_test' },
  });
  sub = {
    id: 'sub_test',
    created: 100,
    customer: 'cus_test',
    livemode: false,
    status: 'active',
    cancel_at_period_end: false,
    items: {
      data: [
        {
          price: { id: 'price_academic' },
          current_period_end: Math.floor(Date.now() / 1000) + 3600,
        },
      ],
    },
  };
});
after(async () => {
  await prisma.classroom.deleteMany({ where: { mentorId: userId } });
  await prisma.user.deleteMany({ where: { id: userId } });
  await prisma.billingEvent.deleteMany({
    where: { id: { startsWith: 'evt_fixture_' } },
  });
  await prisma.$disconnect();
});
test('webhook assinado persiste assinatura, deduplica e consulta estado atual', async () => {
  const invalid = event();
  await assert.rejects(billing.webhook(invalid.raw, 't=0,v1=bad'));
  assert.equal(
    await prisma.billingEvent.count({ where: { id: invalid.id } }),
    0,
  );
  const e = event(undefined, 'evt_fixture_initial');
  await billing.webhook(e.raw, e.signature);
  assert.equal((await plans.status(userId)).active, true);
  assert.equal((await plans.learningPlan(userId)).plan, 'ACADEMICO');
  const count = calls;
  await billing.webhook(e.raw, e.signature);
  assert.equal(calls, count);
  sub = { ...sub, status: 'canceled' };
  const canceled = event('customer.subscription.deleted', 'evt_fixture_cancel');
  await billing.webhook(canceled.raw, canceled.signature);
  assert.equal((await plans.status(userId)).active, false);
  // Old payload is ignored in favor of a fresh Stripe read.
  const delayed = event('customer.subscription.updated', 'evt_fixture_delayed');
  await billing.webhook(delayed.raw, delayed.signature);
  assert.equal((await plans.learningPlan(userId)).plan, 'ENTUSIASTA');
});
test('checkout e cancelamento sandbox preservam vínculo e permissões de turma', async () => {
  const result = await billing.checkout(userId, 'ACADEMICO', randomUUID());
  assert.match(result.url, /checkout.stripe.com/);
  sub = { ...sub, id: 'sub_new', created: 200, status: 'active' };
  const e = event('customer.subscription.created', 'evt_fixture_new');
  await billing.webhook(e.raw, e.signature);
  const mail = new MailService();
  try {
    const classrooms = new ClassroomsService(prisma, plans, mail);
    await classrooms.create(userId, 'Turma sandbox');
    assert.equal((await classrooms.list(userId)).length, 1);
  } finally {
    mail.onModuleDestroy();
  }
  assert.equal((await billing.cancel(userId)).cancelAtPeriodEnd, true);
  assert.equal((await plans.status(userId)).active, true);
  sub = {
    ...sub,
    items: {
      data: [
        {
          price: { id: 'price_student' },
          current_period_end: Math.floor(Date.now() / 1000) + 3600,
        },
      ],
    },
  };
  const change = event(undefined, 'evt_fixture_student');
  await billing.webhook(change.raw, change.signature);
  assert.equal((await plans.learningPlan(userId)).plan, 'ESTUDANTE');
  assert.equal((await plans.status(userId)).active, false);
  const newer = { ...sub };
  sub = { ...sub, id: 'sub_test', created: 100, status: 'canceled' };
  const old = event('customer.subscription.deleted', 'evt_fixture_old');
  await billing.webhook(old.raw, old.signature);
  assert.equal((await plans.learningPlan(userId)).plan, 'ESTUDANTE');
  sub = newer;
});
test('falha de entrega não confirma evento e permite recuperação; expiração revoga acesso', async () => {
  const e = event(undefined, 'evt_fixture_retry');
  fail = true;
  await assert.rejects(billing.webhook(e.raw, e.signature));
  assert.equal(await prisma.billingEvent.count({ where: { id: e.id } }), 0);
  fail = false;
  await Promise.all([
    billing.webhook(e.raw, e.signature),
    billing.webhook(e.raw, e.signature),
  ]);
  assert.equal(await prisma.billingEvent.count({ where: { id: e.id } }), 1);
  await prisma.subscription.update({
    where: { userId },
    data: { validUntil: new Date(0) },
  });
  assert.equal((await plans.learningPlan(userId)).plan, 'ENTUSIASTA');
  process.env.STRIPE_SECRET_KEY = 'sk_live_FORBIDDEN';
  await assert.rejects(billing.status(userId));
  process.env.STRIPE_SECRET_KEY = 'sk_test_fixture';
});
