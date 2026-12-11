import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { SMTPServer } from 'smtp-server';
import { Client } from 'pg';
import { createApp } from '../src/create-app';
import { PrismaService } from '../src/platform/database/prisma.service';
import { AuthService } from '../src/modules/auth/application/auth.service';
import {
  hashPassword,
  tokenHash,
} from '../src/modules/auth/application/credentials';
import { MailService } from '../src/modules/auth/infrastructure/mail.service';
import { UnauthorizedException } from '@nestjs/common';

let app: Awaited<ReturnType<typeof createApp>>;
let prisma: PrismaService;
let baseUrl: string;
let cookie = '';
const messages: string[] = [];
const email = `${randomUUID()}@example.test`;
const password = 'Senha inicial com 12 caracteres';
const newPassword = 'Outra senha longa e segura';
const origin = 'http://127.0.0.1:5173';
const smtp = new SMTPServer({
  disabledCommands: ['AUTH', 'STARTTLS'],
  onData(stream, _session, callback) {
    let data = '';
    stream.on('data', (chunk: Buffer) => {
      data += chunk.toString('utf8');
    });
    stream.on('end', () => {
      messages.push(data);
      callback();
    });
    stream.on('error', callback);
  },
});

test('rejeita sessão se usuário for removido durante a consulta', async () => {
  const database = {
    authSession: {
      findUnique: async () => ({
        user: null,
        expiresAt: new Date(Date.now() + 60_000),
        authVersion: 0,
      }),
    },
  } as unknown as PrismaService;
  const auth = new AuthService(database, {} as MailService);
  await assert.rejects(
    auth.authenticate('A'.repeat(43)),
    UnauthorizedException,
  );
});

function post(
  path: string,
  body?: unknown,
  options: { origin?: string; cookie?: string } = {},
) {
  const headers: Record<string, string> = { origin: options.origin ?? origin };
  if (options.cookie) headers.cookie = options.cookie;
  if (body !== undefined) headers['content-type'] = 'application/json';
  return fetch(baseUrl + '/api/auth/' + path, {
    method: 'POST',
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

function tokenFromLastMessage(): string {
  const message =
    messages
      .at(-1)
      ?.replace(/=\r?\n/g, '')
      .replace(/=([A-F0-9]{2})/g, (_, hex: string) =>
        String.fromCharCode(parseInt(hex, 16)),
      ) ?? '';
  const token = /#redefinir-senha=([A-Za-z0-9_-]{43})/.exec(message)?.[1];
  assert.ok(token, 'E-mail deve conter um link de recuperação com token.');
  return token;
}

function verificationTokenFromLastMessage(): string {
  const message = (messages.at(-1) ?? '')
    .replace(/=\r?\n/g, '')
    .replace(/=([A-F0-9]{2})/g, (_, hex: string) =>
      String.fromCharCode(parseInt(hex, 16)),
    );
  const token = /#confirmar-email=([A-Za-z0-9_-]{43})/.exec(message)?.[1];
  assert.ok(token);
  return token;
}

before(async () => {
  assert.ok(new URL(process.env.DATABASE_URL ?? '').pathname.endsWith('_test'));
  await new Promise<void>((resolve) => smtp.listen(0, '127.0.0.1', resolve));
  process.env.SMTP_HOST = '127.0.0.1';
  process.env.SMTP_PORT = String((smtp.server.address() as AddressInfo).port);
  process.env.FRONTEND_ORIGIN = origin;
  app = await createApp();
  await app.listen(0, '127.0.0.1');
  baseUrl = await app.getUrl();
  prisma = app.get(PrismaService);
});

after(async () => {
  if (prisma) await prisma.user.deleteMany({ where: { email } });
  if (app) await app.close();
  await new Promise<void>((resolve, reject) =>
    smtp.close((error?: Error) => (error ? reject(error) : resolve())),
  );
});

for (const change of ['redefinição de senha', 'remoção da conta'] as const) {
  test(`login rejeita dados obtidos antes de ${change}`, async () => {
    const temporaryEmail = `${randomUUID()}@example.test`;
    const resetToken = randomBytes(32).toString('base64url');
    const user = await prisma.user.create({
      data: {
        name: 'Conta temporária',
        email: temporaryEmail,
        passwordHash: await hashPassword(password),
        emailVerifiedAt: new Date(),
        passwordResetHash: tokenHash(resetToken),
        passwordResetExpiresAt: new Date(Date.now() + 60_000),
      },
    });
    let resume!: () => void;
    let observed!: () => void;
    const paused = new Promise<void>((resolve) => (resume = resolve));
    const lookupCompleted = new Promise<void>(
      (resolve) => (observed = resolve),
    );
    const database = {
      user: {
        findUnique: async () => {
          const snapshot = await prisma.user.findUnique({
            where: { email: temporaryEmail },
          });
          observed();
          await paused;
          return snapshot;
        },
      },
      authSession: prisma.authSession,
      $transaction: prisma.$transaction.bind(prisma),
    } as unknown as PrismaService;
    const pending = new AuthService(database, {} as MailService).login(
      temporaryEmail,
      password,
    );
    try {
      await lookupCompleted;
      if (change === 'redefinição de senha') {
        await new AuthService(prisma, {} as MailService).resetPassword(
          resetToken,
          newPassword,
        );
      } else {
        await prisma.user.delete({ where: { id: user.id } });
      }
      resume();
      await assert.rejects(pending, UnauthorizedException);
      assert.equal(
        await prisma.authSession.count({ where: { userId: user.id } }),
        0,
      );
      if (change === 'redefinição de senha') {
        const auth = new AuthService(prisma, {} as MailService);
        const login = await auth.login(temporaryEmail, newPassword);
        assert.equal((await auth.authenticate(login.token)).user.id, user.id);
      }
    } finally {
      resume();
      await pending.catch(() => undefined);
      await prisma.user.deleteMany({ where: { id: user.id } });
    }
  });
}

test('login aguarda troca de senha em andamento antes de criar sessão', async () => {
  const temporaryEmail = `${randomUUID()}@example.test`;
  const user = await prisma.user.create({
    data: {
      name: 'Conta temporária',
      email: temporaryEmail,
      passwordHash: await hashPassword(password),
      emailVerifiedAt: new Date(),
    },
  });
  const replacementHash = await hashPassword(newPassword);
  const connection = new Client({ connectionString: process.env.DATABASE_URL });
  await connection.connect();
  let loginRejected: Promise<void> | undefined;
  try {
    await connection.query('BEGIN');
    await connection.query(
      'UPDATE "User" SET "passwordHash" = $1, "authVersion" = "authVersion" + 1 WHERE id = $2',
      [replacementHash, user.id],
    );
    loginRejected = assert.rejects(
      new AuthService(prisma, {} as MailService).login(
        temporaryEmail,
        password,
      ),
      UnauthorizedException,
    );
    // Observe assertion failures while the database connection releases the lock.
    void loginRejected.catch(() => undefined);
    let waiting = false;
    for (let index = 0; index < 100 && !waiting; index++) {
      await connection.query('SELECT pg_stat_clear_snapshot()');
      const result = await connection.query<{ waiting: boolean }>(
        `SELECT EXISTS (
          SELECT 1 FROM pg_stat_activity
          WHERE datname = current_database() AND wait_event_type = 'Lock'
            AND query LIKE '%FOR UPDATE%' AND query LIKE '%authVersion%'
        ) AS waiting`,
      );
      waiting = result.rows[0].waiting;
      if (!waiting) await new Promise((resolve) => setTimeout(resolve, 50));
    }
    assert.ok(waiting, 'O login deve aguardar a troca de senha.');
    await connection.query('COMMIT');
    await loginRejected;
    assert.equal(
      await prisma.authSession.count({ where: { userId: user.id } }),
      0,
    );
  } finally {
    await connection.query('ROLLBACK');
    if (loginRejected) await loginRejected.catch(() => undefined);
    await connection.end();
    await prisma.user.deleteMany({ where: { id: user.id } });
  }
});

test('cadastro valida campos, normaliza e impede contas duplicadas', async () => {
  assert.equal(
    (await post('register', { name: '  ', email, password })).status,
    400,
  );
  assert.equal(
    (await post('register', { name: 'Aluno', email, password, role: 'ADMIN' }))
      .status,
    400,
  );
  const response = await post('register', {
    name: '  Aluno  ',
    email: email.toUpperCase(),
    password,
  });
  assert.equal(response.status, 201);
  const user = (await response.json()) as Record<string, unknown>;
  assert.equal(user.name, 'Aluno');
  assert.equal(user.email, email);
  assert.deepEqual(Object.keys(user).sort(), [
    'email',
    'id',
    'name',
    'verificationEmailSent',
  ]);
  assert.equal(user.verificationEmailSent, true);
  const stored = await prisma.user.findUniqueOrThrow({ where: { email } });
  assert.notEqual(stored.passwordHash, password);
  assert.equal(
    (await post('register', { name: 'Outro', email, password })).status,
    409,
  );
});

test('conta pendente exige confirmação de e-mail com expiração, reenvio e uso único', async () => {
  const first = verificationTokenFromLastMessage();
  const stored = await prisma.user.findUniqueOrThrow({ where: { email } });
  assert.notEqual(stored.emailVerificationHash, first);
  assert.ok(
    stored.emailVerificationExpiresAt &&
      stored.emailVerificationExpiresAt.getTime() - Date.now() >
        23 * 60 * 60 * 1000,
  );
  assert.equal((await post('login', { email, password })).status, 403);
  const oldToken = randomBytes(32).toString('base64url');
  await prisma.authSession.create({
    data: {
      userId: stored.id,
      tokenHash: createHash('sha256').update(oldToken).digest('hex'),
      authVersion: stored.authVersion,
      expiresAt: new Date(Date.now() + 60_000),
    },
  });
  assert.equal(
    (
      await fetch(baseUrl + '/api/auth/me', {
        headers: { cookie: `codeclass_session=${oldToken}` },
      })
    ).status,
    401,
  );
  await prisma.user.update({
    where: { email },
    data: { emailVerificationExpiresAt: new Date(Date.now() - 1000) },
  });
  assert.equal((await post('confirm-email', { token: first })).status, 400);
  assert.equal(
    (
      await post('request-email-verification', {
        email: 'desconhecido@example.test',
      })
    ).status,
    202,
  );
  assert.equal(
    (await post('request-email-verification', { email })).status,
    202,
  );
  const token = verificationTokenFromLastMessage();
  const results = await Promise.all([
    post('confirm-email', { token }),
    post('confirm-email', { token }),
  ]);
  assert.deepEqual(results.map((result) => result.status).sort(), [200, 400]);
  assert.equal(
    await prisma.authSession.count({ where: { userId: stored.id } }),
    0,
  );
  assert.ok(
    (await prisma.user.findUniqueOrThrow({ where: { email } })).emailVerifiedAt,
  );
});

test('falha de e-mail mantém conta pendente e permite reenviar', async () => {
  const pendingEmail = `${randomUUID()}@example.test`;
  const mail = app.get(MailService);
  const original = mail.sendEmailVerification.bind(mail);
  mail.sendEmailVerification = async () => false;
  try {
    const registered = await post('register', {
      name: 'Pendente',
      email: pendingEmail,
      password,
    });
    assert.equal(registered.status, 201);
    assert.equal(
      ((await registered.json()) as { verificationEmailSent: boolean })
        .verificationEmailSent,
      false,
    );
    assert.equal(
      (await post('login', { email: pendingEmail, password })).status,
      403,
    );
    mail.sendEmailVerification = original;
    assert.equal(
      (await post('request-email-verification', { email: pendingEmail }))
        .status,
      202,
    );
    assert.equal(
      (
        await post('confirm-email', {
          token: verificationTokenFromLastMessage(),
        })
      ).status,
      200,
    );
    assert.equal(
      (await post('login', { email: pendingEmail, password })).status,
      200,
    );
  } finally {
    mail.sendEmailVerification = original;
    await prisma.user.deleteMany({ where: { email: pendingEmail } });
  }
});

test('permite cadastro e sessão sem confirmar o e-mail quando a exigência está desativada', async () => {
  const previous = process.env.AUTH_REQUIRE_EMAIL_VERIFICATION;
  process.env.AUTH_REQUIRE_EMAIL_VERIFICATION = 'false';
  const mail = app.get(MailService);
  const auth = new AuthService(prisma, mail);
  if (previous === undefined)
    delete process.env.AUTH_REQUIRE_EMAIL_VERIFICATION;
  else process.env.AUTH_REQUIRE_EMAIL_VERIFICATION = previous;

  const address = `${randomUUID()}@example.test`;
  const sentBefore = messages.length;
  try {
    const registered = await auth.register('Teste', address, password);
    assert.ok('emailVerificationRequired' in registered);
    assert.equal(registered.emailVerificationRequired, false);
    assert.equal(registered.verificationEmailSent, false);
    assert.equal(messages.length, sentBefore);
    const loggedIn = await auth.login(address, password);
    assert.equal(
      (await auth.authenticate(loggedIn.token)).user.id,
      registered.id,
    );
    const stored = await prisma.user.findUniqueOrThrow({
      where: { email: address },
    });
    assert.equal(stored.emailVerifiedAt, null);
    assert.equal(stored.emailVerificationHash, null);
  } finally {
    await prisma.user.deleteMany({ where: { email: address } });
  }
});

test('login usa credenciais válidas, sessão opaca e cookie protegido', async () => {
  assert.equal(
    (await post('login', { email, password: 'senha errada' })).status,
    401,
  );
  const response = await post('login', { email, password });
  assert.equal(response.status, 200);
  const setCookie = response.headers.get('set-cookie') ?? '';
  assert.match(setCookie, /HttpOnly/);
  assert.match(setCookie, /SameSite=Strict/);
  cookie = setCookie.split(';')[0];
  const body = (await response.json()) as Record<string, unknown>;
  assert.deepEqual(Object.keys(body).sort(), [
    'canManageContent',
    'email',
    'id',
    'name',
  ]);
  assert.equal(body.canManageContent, false);
  assert.equal((await fetch(baseUrl + '/api/auth/me')).status, 401);
  const me = await fetch(baseUrl + '/api/auth/me', { headers: { cookie } });
  assert.equal(me.status, 200);
  assert.equal(me.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await me.json(), body);
  const session = await prisma.authSession.findFirstOrThrow({
    where: { user: { email } },
  });
  assert.notEqual(session.tokenHash, cookie.split('=')[1]);
});

test('consulta de assinatura desativada exige sessão e retorna 204', async () => {
  const url = baseUrl + '/api/billing/subscription';
  assert.equal((await fetch(url)).status, 401);
  const response = await fetch(url, { headers: { cookie } });
  assert.equal(response.status, 204);
  assert.equal(await response.text(), '');
});

test('ações de escrita rejeitam outra origem e preservam a sessão', async () => {
  assert.equal(
    (
      await post('logout', undefined, {
        origin: 'https://atacante.example',
        cookie,
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await fetch(baseUrl + '/api/auth/logout', {
        method: 'POST',
        headers: { cookie },
      })
    ).status,
    403,
  );
  assert.equal(
    (await fetch(baseUrl + '/api/auth/me', { headers: { cookie } })).status,
    200,
  );
});

test('recuperação responde igualmente e envia token aleatório por SMTP', async () => {
  const previousMessages = messages.length;
  const unknown = await post('forgot-password', {
    email: 'desconhecido@example.test',
  });
  const known = await post('forgot-password', { email });
  assert.equal(unknown.status, 202);
  assert.equal(known.status, 202);
  assert.equal(await unknown.text(), await known.text());
  assert.equal(messages.length, previousMessages + 1);
  const token = tokenFromLastMessage();
  const user = await prisma.user.findUniqueOrThrow({ where: { email } });
  assert.ok(
    user.passwordResetExpiresAt && user.passwordResetExpiresAt > new Date(),
  );
  assert.notEqual(user.passwordResetHash, token);
});

test('recuperação mantém resposta genérica se a conta for removida durante a solicitação', async () => {
  const removedEmail = `${randomUUID()}@example.test`;
  await prisma.user.create({
    data: {
      name: 'Conta temporária',
      email: removedEmail,
      passwordHash: 'fixture',
    },
  });
  const connection = new Client({ connectionString: process.env.DATABASE_URL });
  await connection.connect();
  let pending: Promise<Response> | undefined;
  try {
    await connection.query('BEGIN');
    await connection.query('DELETE FROM "User" WHERE email = $1', [
      removedEmail,
    ]);
    const previousMessages = messages.length;
    pending = post('forgot-password', { email: removedEmail });
    let waiting = false;
    for (let index = 0; index < 100 && !waiting; index++) {
      await connection.query('SELECT pg_stat_clear_snapshot()');
      const result = await connection.query<{ waiting: boolean }>(
        `SELECT EXISTS (
          SELECT 1 FROM pg_stat_activity
          WHERE datname = current_database() AND wait_event_type = 'Lock'
            AND query LIKE '%UPDATE%User%'
        ) AS waiting`,
      );
      waiting = result.rows[0].waiting;
      if (!waiting) await new Promise((resolve) => setTimeout(resolve, 50));
    }
    assert.ok(waiting, 'A solicitação deve aguardar a remoção concorrente.');
    await connection.query('COMMIT');
    const response = await pending;
    const unknown = await post('forgot-password', {
      email: 'ausente@example.test',
    });
    assert.equal(response.status, 202);
    assert.equal(await response.text(), await unknown.text());
    assert.equal(messages.length, previousMessages);
  } finally {
    await connection.query('ROLLBACK');
    if (pending) await pending.catch(() => undefined);
    await connection.end();
    await prisma.user.deleteMany({ where: { email: removedEmail } });
  }
});

test('token expira, só funciona uma vez e troca de senha invalida sessões', async () => {
  let token = tokenFromLastMessage();
  await prisma.user.update({
    where: { email },
    data: { passwordResetExpiresAt: new Date(Date.now() - 1000) },
  });
  assert.equal(
    (await post('reset-password', { token, password: newPassword })).status,
    400,
  );
  assert.equal((await post('forgot-password', { email })).status, 202);
  token = tokenFromLastMessage();
  const results = await Promise.all([
    post('reset-password', { token, password: newPassword }),
    post('reset-password', { token, password: newPassword }),
  ]);
  assert.deepEqual(
    results.map((response) => response.status).sort(),
    [200, 400],
  );
  assert.equal(
    (await fetch(baseUrl + '/api/auth/me', { headers: { cookie } })).status,
    401,
  );
  assert.equal((await post('login', { email, password })).status, 401);
  const login = await post('login', { email, password: newPassword });
  assert.equal(login.status, 200);
  const newCookie = (login.headers.get('set-cookie') ?? '').split(';')[0];
  assert.equal(
    (await post('logout', undefined, { cookie: newCookie })).status,
    200,
  );
  assert.equal(
    (await fetch(baseUrl + '/api/auth/me', { headers: { cookie: newCookie } }))
      .status,
    401,
  );
});

test('limita tentativas consecutivas de autenticação', async () => {
  const statuses: number[] = [];
  for (let index = 0; index < 12; index++)
    statuses.push(
      (await post('login', { email, password: 'incorreta' })).status,
    );
  assert.ok(statuses.includes(429));
});

test('variações de rota compartilham o limite de autenticação', async () => {
  const isolatedApp = await createApp();
  try {
    await isolatedApp.listen(0, '127.0.0.1');
    const base = await isolatedApp.getUrl();
    const request = (path: string) =>
      fetch(`${base}/api/auth/${path}`, {
        method: 'POST',
        headers: { origin, 'content-type': 'application/json' },
        body: '{}',
      });

    for (let index = 0; index < 10; index++)
      assert.equal((await request(index % 2 ? 'LOGIN/' : 'login')).status, 400);
    assert.equal((await request('LoGiN')).status, 429);
    assert.equal((await request('register')).status, 400);

    for (let index = 0; index < 12; index++)
      assert.equal((await request('LOGOUT/')).status, 401);
  } finally {
    await isolatedApp.close();
  }
});

test('falha atrasada de recuperação não invalida um link mais recente', async () => {
  const testEmail = `${randomUUID()}@example.test`;
  const mail = app.get(MailService);
  const original = mail.sendPasswordReset.bind(mail);
  const tokens: string[] = [];
  let started!: () => void;
  let release!: () => void;
  const firstStarted = new Promise<void>((resolve) => {
    started = resolve;
  });
  const firstRelease = new Promise<void>((resolve) => {
    release = resolve;
  });
  let first: Promise<Response> | undefined;
  try {
    await prisma.user.create({
      data: {
        name: 'Aluno fictício',
        email: testEmail,
        passwordHash: 'fixture',
      },
    });
    mail.sendPasswordReset = async (_email, token) => {
      tokens.push(token);
      if (tokens.length === 1) {
        started();
        await firstRelease;
        return false;
      }
      return true;
    };
    first = post('forgot-password', { email: testEmail });
    await firstStarted;
    assert.equal(
      (await post('forgot-password', { email: testEmail })).status,
      202,
    );
    release();
    assert.equal((await first).status, 202);
    assert.equal(tokens.length, 2);
    assert.equal(
      (await post('reset-password', { token: tokens[0], password })).status,
      400,
    );
    assert.equal(
      (await post('reset-password', { token: tokens[1], password })).status,
      200,
    );
    assert.equal(
      (await post('reset-password', { token: tokens[1], password })).status,
      400,
    );
  } finally {
    release();
    if (first) await first.catch(() => undefined);
    mail.sendPasswordReset = original;
    await prisma.user.deleteMany({ where: { email: testEmail } });
  }
});

test('falha atrasada de confirmação não invalida um link mais recente', async () => {
  const testEmail = `${randomUUID()}@example.test`;
  const mail = app.get(MailService);
  const original = mail.sendEmailVerification.bind(mail);
  const tokens: string[] = [];
  let started!: () => void;
  let release!: () => void;
  const firstStarted = new Promise<void>((resolve) => {
    started = resolve;
  });
  const firstRelease = new Promise<void>((resolve) => {
    release = resolve;
  });
  let first: Promise<Response> | undefined;
  try {
    await prisma.user.create({
      data: {
        name: 'Aluno fictício',
        email: testEmail,
        passwordHash: 'fixture',
      },
    });
    mail.sendEmailVerification = async (_email, token) => {
      tokens.push(token);
      if (tokens.length === 1) {
        started();
        await firstRelease;
        return false;
      }
      return true;
    };
    first = post('request-email-verification', { email: testEmail });
    await firstStarted;
    assert.equal(
      (await post('request-email-verification', { email: testEmail })).status,
      202,
    );
    release();
    assert.equal((await first).status, 202);
    assert.equal(tokens.length, 2);
    assert.equal(
      (await post('confirm-email', { token: tokens[0] })).status,
      400,
    );
    assert.equal(
      (await post('confirm-email', { token: tokens[1] })).status,
      200,
    );
    assert.equal(
      (await post('confirm-email', { token: tokens[1] })).status,
      400,
    );
    assert.ok(
      (await prisma.user.findUniqueOrThrow({ where: { email: testEmail } }))
        .emailVerifiedAt,
    );
  } finally {
    release();
    if (first) await first.catch(() => undefined);
    mail.sendEmailVerification = original;
    await prisma.user.deleteMany({ where: { email: testEmail } });
  }
});
