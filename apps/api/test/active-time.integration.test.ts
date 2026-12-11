import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { after, before, beforeEach, test } from 'node:test';
import { createApp } from '../src/create-app';
import { PrismaService } from '../src/platform/database/prisma.service';
import { activeTimeSnapshot } from '../src/modules/progress/application/active-time.service';
import {
  GradingWorker,
  type CodeExecutor,
} from '../src/modules/execution/application/grading-worker';

let app: Awaited<ReturnType<typeof createApp>>;
let prisma: PrismaService;
let base: string;
const origin = 'http://127.0.0.1:5173';
const userId = randomUUID();
const otherId = randomUUID();
const trackId = randomUUID();
const activityId = randomUUID();
const sessionTokens = [userId, otherId].map(() =>
  randomBytes(32).toString('base64url'),
);
const cookies = sessionTokens.map((token) => `codeclass_session=${token}`);
const path = `/api/tracks/${trackId}/activities/${activityId}`;

before(async () => {
  assert.ok(new URL(process.env.DATABASE_URL ?? '').pathname.endsWith('_test'));
  process.env.FRONTEND_ORIGIN = origin;
  app = await createApp();
  await app.listen(0, '127.0.0.1');
  base = await app.getUrl();
  prisma = app.get(PrismaService);
  for (const [index, id] of [userId, otherId].entries()) {
    await prisma.user.create({
      data: {
        id,
        name: 'Aluno teste',
        email: `${id}@example.test`,
        passwordHash: 'fixture',
        studentTestActive: true,
        emailVerifiedAt: new Date(),
      },
    });
    await prisma.authSession.create({
      data: {
        userId: id,
        tokenHash: createHash('sha256')
          .update(sessionTokens[index])
          .digest('hex'),
        authVersion: 0,
        expiresAt: new Date(Date.now() + 120_000),
      },
    });
  }
  await prisma.learningTrack.create({
    data: {
      id: trackId,
      slug: trackId,
      title: 'Teste',
      description: 'Teste',
      position: 981,
      published: true,
    },
  });
  await prisma.activity.createMany({
    data: Array.from({ length: 4 }, (_, index) => ({
      trackId,
      slug: `previa-${index + 1}`,
      title: `Prévia ${index + 1}`,
      content: 'Teste',
      kind: 'THEORY',
      position: index + 1,
      published: true,
    })),
  });
  await prisma.activity.create({
    data: {
      id: activityId,
      trackId,
      slug: activityId,
      title: 'Código',
      content: 'Teste',
      kind: 'CODING',
      position: 5,
      published: true,
      gradingRevision: 1,
      testCases: {
        create: [
          { position: 1, revision: 1, stdin: '', expectedOutput: 'ok\n' },
        ],
      },
    },
  });
});

beforeEach(async () => {
  await prisma.activityCompletion.deleteMany({
    where: { userId: { in: [userId, otherId] } },
  });
  await prisma.submission.deleteMany({
    where: { userId: { in: [userId, otherId] } },
  });
  await prisma.activityTimeSession.deleteMany({
    where: { userId: { in: [userId, otherId] } },
  });
});

after(async () => {
  if (prisma) {
    await prisma.user.deleteMany({ where: { id: { in: [userId, otherId] } } });
    await prisma.activity.deleteMany({ where: { trackId } });
    await prisma.learningTrack.deleteMany({ where: { id: trackId } });
  }
  if (app) await app.close();
});

function event(
  cookie: string,
  sessionId: string,
  sequence: number,
  active: boolean,
) {
  return fetch(`${base}${path}/active-time`, {
    method: 'POST',
    headers: { cookie, origin, 'content-type': 'application/json' },
    body: JSON.stringify({ sessionId, sequence, active }),
  });
}

async function addSession(
  id: string,
  intervals: Array<[number, number]>,
  incomplete = false,
) {
  await prisma.activityTimeSession.create({
    data: { id, userId, activityId, lastSequence: 0, incomplete },
  });
  await prisma.activityTimeInterval.createMany({
    data: intervals.map(([start, end]) => ({
      sessionId: id,
      userId,
      activityId,
      startedAt: new Date(start),
      endedAt: new Date(end),
    })),
  });
}

async function snapshot() {
  return prisma.$transaction((tx) =>
    activeTimeSnapshot(tx, userId, activityId),
  );
}

test('eventos exigem sessão, plano, propriedade da aba e não duplicam intervalos', async () => {
  const tab = randomUUID();
  assert.equal((await event('', tab, 0, true)).status, 401);
  assert.equal((await event(cookies[0], tab, 0, true)).status, 201);
  assert.equal((await event(cookies[1], tab, 0, true)).status, 404);
  await prisma.activityTimeSession.update({
    where: { id: tab },
    data: { lastSeenAt: new Date(Date.now() - 3000) },
  });
  assert.equal((await event(cookies[0], tab, 1, false)).status, 201);
  assert.equal((await event(cookies[0], tab, 1, false)).status, 201);
  assert.equal(
    await prisma.activityTimeInterval.count({ where: { sessionId: tab } }),
    1,
  );
  await prisma.user.update({
    where: { id: userId },
    data: { studentTestActive: false },
  });
  assert.equal((await event(cookies[0], randomUUID(), 0, true)).status, 404);
  await prisma.user.update({
    where: { id: userId },
    data: { studentTestActive: true },
  });
});

test('a correção pausa todas as abas e retoma a coleta após resultado incorreto', async () => {
  const first = randomUUID();
  const second = randomUUID();
  assert.equal((await event(cookies[0], first, 0, true)).status, 201);
  assert.equal((await event(cookies[0], second, 0, true)).status, 201);
  const submission = await prisma.submission.create({
    data: {
      userId,
      activityId,
      requestKey: randomUUID(),
      sourceCode: 'teste',
      activityTitle: 'Código',
      trackTitle: 'Teste',
      gradingRevision: 1,
      testCases: { create: { position: 1, stdin: '', expectedOutput: 'ok\n' } },
    },
  });
  const queued = await fetch(
    `${base}${path}/submissions/${submission.id}/queue`,
    { method: 'POST', headers: { cookie: cookies[0], origin } },
  );
  assert.equal(queued.status, 201);
  assert.equal(
    await prisma.activityTimeSession.count({
      where: { userId, activityId, lastSeenAt: { not: null } },
    }),
    0,
  );
  assert.equal((await event(cookies[0], second, 1, true)).status, 201);
  assert.equal(
    (
      await prisma.activityTimeSession.findUniqueOrThrow({
        where: { id: second },
      })
    ).lastSeenAt,
    null,
  );
  await prisma.submission.update({
    where: { id: submission.id },
    data: { status: 'WRONG_ANSWER' },
  });
  assert.equal((await event(cookies[0], second, 2, true)).status, 201);
  await prisma.activityTimeSession.update({
    where: { id: second },
    data: { lastSeenAt: new Date(Date.now() - 2000) },
  });
  assert.equal((await event(cookies[0], second, 3, false)).status, 201);
  assert.equal(
    await prisma.activityTimeInterval.count({ where: { userId, activityId } }),
    1,
  );
});

test('lacunas e eventos fora de ordem tornam a medição indisponível', async () => {
  const tab = randomUUID();
  assert.equal((await event(cookies[0], tab, 0, true)).status, 201);
  await prisma.activityTimeSession.update({
    where: { id: tab },
    data: { lastSeenAt: new Date(Date.now() - 31_000) },
  });
  assert.equal((await event(cookies[0], tab, 1, true)).status, 201);
  assert.equal(
    (await prisma.activityTimeSession.findUniqueOrThrow({ where: { id: tab } }))
      .incomplete,
    true,
  );
  assert.equal(await snapshot(), null);
  const skipped = randomUUID();
  assert.equal((await event(cookies[0], skipped, 0, true)).status, 201);
  assert.equal((await event(cookies[0], skipped, 2, false)).status, 201);
  assert.equal(
    (
      await prisma.activityTimeSession.findUniqueOrThrow({
        where: { id: skipped },
      })
    ).incomplete,
    true,
  );
});

test('união de abas evita contagem dupla e rejeita medições interrompidas ou históricas', async () => {
  const now = Date.now();
  await addSession(randomUUID(), [
    [now - 10_000, now - 5000],
    [now - 4000, now - 2000],
  ]);
  await addSession(randomUUID(), [[now - 8000, now - 3000]]);
  assert.equal(await snapshot(), 8000);
  const incomplete = randomUUID();
  await addSession(incomplete, [], true);
  assert.equal(await snapshot(), null);
  await prisma.activityTimeSession.delete({ where: { id: incomplete } });
  await prisma.submission.create({
    data: {
      userId,
      activityId,
      requestKey: randomUUID(),
      sourceCode: 'teste',
      activityTitle: 'Código',
      trackTitle: 'Teste',
      createdAt: new Date(now - 60_000),
    },
  });
  assert.equal(await snapshot(), null);
});

test('a primeira conclusão congela a medição enviada e mantém a média privada', async () => {
  const now = Date.now();
  await addSession(randomUUID(), [[now - 4000, now - 1000]]);
  const detail = await fetch(`${base}${path}`, {
    headers: { cookie: cookies[0] },
  });
  assert.equal(detail.status, 200);
  const { contentVersion } = (await detail.json()) as {
    contentVersion: string;
  };
  const send = await fetch(`${base}${path}/submissions`, {
    method: 'POST',
    headers: { cookie: cookies[0], origin, 'content-type': 'application/json' },
    body: JSON.stringify({
      requestKey: randomUUID(),
      sourceCode: 'int main(void){return 0;}',
      contentVersion,
      activeTimeReliable: true,
    }),
  });
  assert.equal(send.status, 201);
  const recorded = (await send.json()) as { id: string };
  const saved = await prisma.submission.findUniqueOrThrow({
    where: { id: recorded.id },
  });
  assert.equal(saved.activeTimeMsSnapshot, 3000);
  const queued = await fetch(
    `${base}${path}/submissions/${recorded.id}/queue`,
    { method: 'POST', headers: { cookie: cookies[0], origin } },
  );
  assert.equal(queued.status, 201);
  const executor: CodeExecutor = {
    findCLanguageId: async () => 50,
    submit: async () => 'id',
    status: async () => 'accepted',
  };
  const worker = new GradingWorker(prisma, executor);
  await worker.processOnce();
  await prisma.submission.update({
    where: { id: recorded.id },
    data: { nextCheckAt: new Date(0) },
  });
  await worker.processOnce();
  const completed = await prisma.activityCompletion.findUniqueOrThrow({
    where: { userId_activityId: { userId, activityId } },
  });
  assert.equal(completed.activeTimeMs, 3000);
  assert.equal(
    await prisma.activityTimeSession.count({ where: { userId, activityId } }),
    0,
  );
  const summary = (await (
    await fetch(`${base}/api/progress`, { headers: { cookie: cookies[0] } })
  ).json()) as { averageActiveTimeMs: number; timedActivityCount: number };
  assert.equal(summary.averageActiveTimeMs, 3000);
  assert.equal(summary.timedActivityCount, 1);
  const other = (await (
    await fetch(`${base}/api/progress`, { headers: { cookie: cookies[1] } })
  ).json()) as {
    averageActiveTimeMs: number | null;
    timedActivityCount: number;
  };
  assert.equal(other.averageActiveTimeMs, null);
  assert.equal(other.timedActivityCount, 0);
});
