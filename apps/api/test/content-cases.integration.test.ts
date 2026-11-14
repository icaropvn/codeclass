import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve, join } from 'node:path';
import { spawn } from 'node:child_process';
import { after, before, test } from 'node:test';
import { createApp } from '../src/create-app';
import { PrismaService } from '../src/platform/database/prisma.service';
import { hashPassword } from '../src/modules/auth/application/credentials';

let app: Awaited<ReturnType<typeof createApp>>;
let prisma: PrismaService;
let base: string;
let directory: string;
const users = [randomUUID(), randomUUID()];
const trackId = randomUUID();
const activityId = randomUUID();
const password = 'Senha fictícia de teste longa';
const origin = 'http://127.0.0.1:5173';

async function command(email: string, path: string) {
  const script = resolve(process.cwd(), '../../scripts/content-cases.mjs');
  const child = spawn(process.execPath, [script, email, activityId, path], {
    env: {
      ...process.env,
      API_PORT: new URL(base).port,
      FRONTEND_ORIGIN: origin,
      NODE_ENV: 'test',
    },
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  const output: Buffer[] = [];
  child.stdout.on('data', (chunk: Buffer) => output.push(chunk));
  child.stderr.on('data', (chunk: Buffer) => output.push(chunk));
  child.stdin.end(`${password}\n`);
  const code = await new Promise<number | null>((resolvePromise, reject) => {
    child.once('error', reject);
    child.once('close', resolvePromise);
  });
  return { code, text: Buffer.concat(output).toString('utf8') };
}

before(async () => {
  assert.ok(new URL(process.env.DATABASE_URL ?? '').pathname.endsWith('_test'));
  process.env.FRONTEND_ORIGIN = origin;
  directory = await mkdtemp(join(tmpdir(), 'codeclass-content-cases-'));
  app = await createApp();
  await app.listen(0, '127.0.0.1');
  base = await app.getUrl();
  prisma = app.get(PrismaService);
  const hash = await hashPassword(password);
  await prisma.user.createMany({
    data: users.map((id, index) => ({
      id,
      name: 'Pessoa de teste',
      email: `${id}@example.test`,
      passwordHash: hash,
      emailVerifiedAt: new Date(),
      contentAdmin: index === 0,
    })),
  });
  const max = await prisma.learningTrack.aggregate({
    _max: { position: true },
  });
  await prisma.learningTrack.create({
    data: {
      id: trackId,
      slug: trackId,
      title: 'Trilha de teste',
      description: 'Teste',
      position: (max._max.position ?? 0) + 1,
      published: true,
    },
  });
  await prisma.activity.create({
    data: {
      id: activityId,
      trackId,
      slug: activityId,
      title: 'Código de teste',
      content: 'Teste',
      kind: 'CODING',
      position: 1,
      published: true,
      gradingRevision: 1,
      testCases: {
        create: [
          {
            revision: 1,
            position: 1,
            stdin: 'ANTIGA_PRIVADA',
            expectedOutput: 'ANTIGA_SAIDA',
          },
        ],
      },
    },
  });
});

after(async () => {
  if (prisma) {
    await prisma.activityVersion.deleteMany({ where: { activityId } });
    await prisma.activity.deleteMany({ where: { id: activityId } });
    await prisma.learningTrack.deleteMany({ where: { id: trackId } });
    await prisma.user.deleteMany({ where: { id: { in: users } } });
  }
  if (app) await app.close();
  if (directory) await rm(directory, { recursive: true, force: true });
});

test('operador autenticado substitui casos por nova versão sem exibir dados privados', async () => {
  const path = join(directory, 'casos.json');
  const cases = [
    { stdin: 'ENTRADA_PRIVADA\n', expectedOutput: 'SAIDA_PRIVADA\n' },
    { stdin: '', expectedOutput: 'OUTRA_SAIDA\n' },
  ];
  await writeFile(path, JSON.stringify(cases), { mode: 0o600 });
  const denied = await command(`${users[1]}@example.test`, path);
  assert.equal(denied.code, 1);
  assert.equal(
    await prisma.activityVersion.count({ where: { activityId } }),
    0,
  );
  const result = await command(`${users[0]}@example.test`, path);
  assert.equal(result.code, 0);
  assert.match(result.text, /versão 2/);
  for (const text of [denied.text, result.text]) {
    for (const secret of [
      password,
      'ENTRADA_PRIVADA',
      'SAIDA_PRIVADA',
      'OUTRA_SAIDA',
    ])
      assert.ok(!text.includes(secret));
  }
  const versions = await prisma.activityVersion.findMany({
    where: { activityId },
    orderBy: { number: 'asc' },
  });
  assert.deepEqual(
    versions.map((item) => item.change),
    ['BASELINE', 'RELEVANT'],
  );
  assert.deepEqual(versions[0].testCases, [
    { position: 1, stdin: 'ANTIGA_PRIVADA', expectedOutput: 'ANTIGA_SAIDA' },
  ]);
  assert.deepEqual(
    versions[1].testCases,
    cases.map((item, index) => ({ ...item, position: index + 1 })),
  );
  assert.deepEqual(
    (
      await prisma.activityTestCase.findMany({
        where: { activityId, revision: 2 },
        orderBy: { position: 'asc' },
      })
    ).map(({ stdin, expectedOutput }) => ({ stdin, expectedOutput })),
    cases,
  );
  assert.equal(
    await prisma.authSession.count({ where: { userId: { in: users } } }),
    0,
  );
  await writeFile(
    path,
    JSON.stringify([
      { stdin: 'ERRO_PRIVADO', expectedOutput: 'X', extra: true },
    ]),
  );
  const invalid = await command(`${users[0]}@example.test`, path);
  assert.equal(invalid.code, 1);
  assert.ok(!invalid.text.includes('ERRO_PRIVADO'));
  assert.equal(
    await prisma.activityVersion.count({ where: { activityId } }),
    2,
  );
});
