import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import { createApp } from '../src/create-app';
import {
  challengeDay,
  recordDailyActivity,
} from '../src/modules/assessments/daily-challenges';
import { ContentAccessService } from '../src/modules/plans/application/content-access.service';
import { ProgressService } from '../src/modules/progress/application/progress.service';
import { PrismaService } from '../src/platform/database/prisma.service';

let app: Awaited<ReturnType<typeof createApp>>;
let prisma: PrismaService;
let base: string;
const origin = 'http://127.0.0.1:5173';
const users = [randomUUID(), randomUUID()];
const cookies = users.map(
  () => 'codeclass_session=' + randomBytes(32).toString('base64url'),
);
const trackId = randomUUID();
const theoryId = randomUUID();
const codingId = randomUUID();
const hiddenId = randomUUID();
const moreIds = Array.from({ length: 9 }, () => randomUUID());

function completion(id: string) {
  return `${base}/api/tracks/${trackId}/activities/${id}/completion`;
}
function get(path: string, cookie = cookies[0]) {
  return fetch(`${base}${path}`, { headers: { cookie } });
}
function complete(id: string, cookie = cookies[0], requestOrigin = origin) {
  return fetch(completion(id), {
    method: 'POST',
    headers: { cookie, origin: requestOrigin },
  });
}

before(async () => {
  assert.ok(new URL(process.env.DATABASE_URL ?? '').pathname.endsWith('_test'));
  process.env.FRONTEND_ORIGIN = origin;
  app = await createApp();
  await app.listen(0, '127.0.0.1');
  base = await app.getUrl();
  prisma = app.get(PrismaService);
  await prisma.user.createMany({
    data: users.map((id) => ({
      id,
      name: 'Aluno teste',
      email: `${id}@example.test`,
      passwordHash: 'fixture',
      studentTestActive: true,
      emailVerifiedAt: new Date(),
    })),
  });
  await prisma.authSession.createMany({
    data: users.map((id, index) => ({
      userId: id,
      tokenHash: createHash('sha256')
        .update(cookies[index].split('=')[1])
        .digest('hex'),
      authVersion: 0,
      expiresAt: new Date(Date.now() + 60_000),
    })),
  });
  await prisma.learningTrack.create({
    data: {
      id: trackId,
      slug: trackId,
      title: 'Trilha',
      description: 'Teste',
      position: 930,
      published: true,
    },
  });
  await prisma.activity.createMany({
    data: [
      {
        id: theoryId,
        trackId,
        slug: theoryId,
        title: 'Teoria',
        content: 'Teste',
        position: 1,
        kind: 'THEORY',
        published: true,
      },
      {
        id: codingId,
        trackId,
        slug: codingId,
        title: 'Código',
        content: 'Teste',
        position: 2,
        kind: 'CODING',
        published: true,
      },
      {
        id: hiddenId,
        trackId,
        slug: hiddenId,
        title: 'Oculta',
        content: 'Teste',
        position: 3,
        kind: 'THEORY',
        published: false,
      },
      ...moreIds.map((id, index) => ({
        id,
        trackId,
        slug: id,
        title: 'Teoria',
        content: 'Teste',
        position: index + 4,
        kind: 'THEORY' as const,
        published: true,
      })),
    ],
  });
});

after(async () => {
  if (prisma) {
    await prisma.user.deleteMany({ where: { id: { in: users } } });
    await prisma.activity.deleteMany({ where: { trackId } });
    await prisma.learningTrack.deleteMany({ where: { id: trackId } });
  }
  if (app) await app.close();
});

test('protege progresso e restringe conclusão manual a atividades teóricas publicadas', async () => {
  assert.equal((await get('/api/progress', '')).status, 401);
  assert.equal((await complete(theoryId, '')).status, 401);
  assert.equal(
    (await complete(theoryId, cookies[0], 'https://atacante.example')).status,
    403,
  );
  assert.equal((await complete(codingId)).status, 404);
  assert.equal((await complete(hiddenId)).status, 404);
  assert.deepEqual(await (await get('/api/progress')).json(), {
    xp: 0,
    points: 0,
    level: 1,
    completedActivityCount: 0,
    averageActiveTimeMs: null,
    timedActivityCount: 0,
  });
});

test('sorteia três missões por usuário e reinicia à meia-noite de Brasília', async () => {
  assert.equal((await get('/api/challenges/journey', '')).status, 401);
  const beforeMidnight = await prisma.$transaction((tx) =>
    challengeDay(tx, new Date('2026-12-11T02:59:59.999Z')),
  );
  const midnight = await prisma.$transaction((tx) =>
    challengeDay(tx, new Date('2026-12-11T03:00:00.000Z')),
  );
  assert.equal(beforeMidnight.day, '2026-12-10');
  assert.equal(
    beforeMidnight.resetsAt.toISOString(),
    '2026-12-11T03:00:00.000Z',
  );
  assert.equal(midnight.day, '2026-12-11');
  assert.equal(midnight.resetsAt.toISOString(), '2026-12-12T03:00:00.000Z');

  const results = await Promise.all(
    [1, 2].map(async () => {
      const response = await get('/api/challenges/journey', cookies[1]);
      assert.equal(response.status, 200);
      return response.json();
    }),
  );
  const [first, second] = results;
  assert.equal(
    new Set(first.daily.map(({ key }: { key: string }) => key)).size,
    3,
  );
  assert.deepEqual(first.daily, second.daily);
  assert.deepEqual(
    first.general.map(
      ({ challenges }: { challenges: unknown[] }) => challenges.length,
    ),
    [10, 10, 10],
  );
  assert.equal(first.dailyMedals.length, 5);
  assert.equal(first.dailyCompletedTotal, 0);
});

test('conclui teoria uma vez mesmo com pedidos concorrentes e mantém progresso privado', async () => {
  const { day } = await prisma.$transaction((tx) =>
    challengeDay(tx, new Date()),
  );
  await prisma.dailyChallengeDay.create({
    data: {
      userId: users[0],
      day,
      missionKeys: ['first-step', 'daily-basics', 'guided-review'],
    },
  });
  const results = await Promise.all([complete(theoryId), complete(theoryId)]);
  assert.deepEqual(
    results.map((result) => result.status),
    [201, 201],
  );
  assert.deepEqual(await (await get('/api/progress')).json(), {
    xp: 18,
    points: 10,
    level: 1,
    completedActivityCount: 1,
    averageActiveTimeMs: null,
    timedActivityCount: 0,
  });
  assert.deepEqual(
    await (
      await fetch(completion(theoryId), { headers: { cookie: cookies[0] } })
    ).json(),
    { completed: true, reviewedToday: true },
  );
  assert.deepEqual(await (await get('/api/progress', cookies[1])).json(), {
    xp: 0,
    points: 0,
    level: 1,
    completedActivityCount: 0,
    averageActiveTimeMs: null,
    timedActivityCount: 0,
  });
  assert.deepEqual(
    await (
      await fetch(completion(theoryId), { headers: { cookie: cookies[1] } })
    ).json(),
    { completed: false },
  );
  assert.equal(
    await prisma.activityCompletion.count({
      where: { userId: users[0], activityId: theoryId },
    }),
    1,
  );
  assert.equal(
    await prisma.challengeXpAward.count({
      where: { userId: users[0], key: `daily:${day}:first-step` },
    }),
    1,
  );
  for (const [cookie, expected] of [
    [cookies[0], true],
    [cookies[1], false],
  ] as const) {
    const response = await get(`/api/tracks/${trackId}`, cookie);
    assert.equal(response.status, 200);
    const track = (await response.json()) as {
      activities: { id: string; completed: boolean }[];
    };
    assert.equal(
      track.activities.find(({ id }) => id === theoryId)?.completed,
      expected,
    );
    assert.ok(track.activities.every(({ id }) => id !== hiddenId));
  }
  const visitor = await get(`/api/tracks/${trackId}`, '');
  assert.equal(visitor.status, 200);
  assert.deepEqual((await visitor.json()).activities, []);
});

test('soma XP dos desafios ao nível e preserva os pontos das atividades', async () => {
  for (const id of moreIds) assert.equal((await complete(id)).status, 201);
  assert.deepEqual(await (await get('/api/progress')).json(), {
    xp: 142,
    points: 100,
    level: 2,
    completedActivityCount: 10,
    averageActiveTimeMs: null,
    timedActivityCount: 0,
  });
});

test('histórico privado é paginado e preserva títulos de atividades despublicadas', async () => {
  assert.equal((await get('/api/progress/history', '')).status, 401);
  const timestamp = new Date('2026-01-02T12:00:00.000Z');
  await prisma.activityCompletion.updateMany({
    where: { userId: users[0] },
    data: { completedAt: timestamp },
  });
  await prisma.submission.createMany({
    data: Array.from({ length: 25 }, () => ({
      userId: users[0],
      activityId: codingId,
      requestKey: randomUUID(),
      sourceCode: 'CODIGO_PRIVADO',
      activityTitle: 'Código',
      trackTitle: 'Trilha',
      createdAt: timestamp,
    })),
  });
  await prisma.activity.update({
    where: { id: codingId },
    data: { title: 'Título alterado', published: false },
  });
  const inaccessible = await fetch(
    `${base}/api/tracks/${trackId}/activities/${codingId}`,
  );
  assert.equal(inaccessible.status, 404);
  const firstResponse = await get('/api/progress/history');
  assert.equal(firstResponse.status, 200);
  assert.equal(firstResponse.headers.get('cache-control'), 'no-store');
  const firstText = await firstResponse.text();
  assert.ok(!firstText.includes('CODIGO_PRIVADO'));
  const first = JSON.parse(firstText) as {
    items: Array<{
      id: string;
      kind: string;
      activityTitle: string;
      activityId: string | null;
      trackId: string | null;
    }>;
    nextCursor: string | null;
  };
  assert.equal(first.items.length, 20);
  assert.ok(first.nextCursor);
  for (const item of first.items) {
    assert.equal(item.kind, 'SUBMISSION');
    assert.equal(item.activityTitle, 'Código');
    assert.equal(item.activityId, null);
    assert.equal(item.trackId, null);
  }
  const second = (await (
    await get(
      `/api/progress/history?cursor=${encodeURIComponent(first.nextCursor!)}`,
    )
  ).json()) as typeof first;
  assert.equal(second.items.length, 15);
  assert.equal(second.nextCursor, null);
  assert.equal(
    new Set(
      [...first.items, ...second.items].map(
        (item) => `${item.kind}:${item.id}`,
      ),
    ).size,
    35,
  );
  const other = (await (
    await get('/api/progress/history', cookies[1])
  ).json()) as { items: unknown[] };
  assert.deepEqual(other.items, []);
  assert.equal(
    (await get('/api/progress/history?cursor=invalido')).status,
    400,
  );
});

test('taxa de acerto considera apenas resultados do aluno e mantém os dados privados', async () => {
  assert.equal((await get('/api/progress/tracks', '')).status, 401);
  const statuses = [
    'ACCEPTED',
    'ACCEPTED',
    'WRONG_ANSWER',
    'COMPILATION_ERROR',
    'RUNTIME_ERROR',
    'TIME_LIMIT',
    'EXECUTOR_ERROR',
    'UNKNOWN',
    'QUEUED',
    'RUNNING',
  ] as const;
  await prisma.submission.createMany({
    data: statuses.map((status) => ({
      userId: users[0],
      activityId: codingId,
      requestKey: randomUUID(),
      sourceCode: 'PRIVADO',
      activityTitle: 'Código',
      trackTitle: 'Trilha',
      status,
    })),
  });
  const response = await get('/api/progress/tracks');
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await response.json(), [
    {
      trackId,
      trackTitle: 'Trilha',
      attempts: 6,
      correct: 2,
      accuracyPercent: 33.3,
    },
  ]);
  assert.deepEqual(
    await (await get('/api/progress/tracks', cookies[1])).json(),
    [],
  );
});

test('sequência conta dias com qualquer tentativa e preserva ontem até o fim de hoje', async () => {
  assert.equal(
    (await get('/api/progress/streak?timeZone=UTC', '')).status,
    401,
  );
  assert.equal((await get('/api/progress/streak')).status, 400);
  assert.equal(
    (await get('/api/progress/streak?timeZone=Invalido')).status,
    400,
  );
  assert.deepEqual(
    await (await get('/api/progress/streak?timeZone=UTC', cookies[1])).json(),
    { days: 0 },
  );
  const today = new Date();
  const oldDate = (days: number) =>
    new Date(
      Date.UTC(
        today.getUTCFullYear(),
        today.getUTCMonth(),
        today.getUTCDate() - days,
        12,
      ),
    );
  await prisma.submission.createMany({
    data: [1, 2, 4].map((days) => ({
      userId: users[1],
      activityId: codingId,
      requestKey: randomUUID(),
      sourceCode: 'Teste',
      activityTitle: 'Código',
      trackTitle: 'Trilha',
      status: 'EXECUTOR_ERROR' as const,
      createdAt: oldDate(days),
    })),
  });
  const response = await get('/api/progress/streak?timeZone=UTC', cookies[1]);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await response.json(), { days: 2 });
  await prisma.submission.create({
    data: {
      userId: users[1],
      activityId: codingId,
      requestKey: randomUUID(),
      sourceCode: 'Teste',
      activityTitle: 'Código',
      trackTitle: 'Trilha',
    },
  });
  assert.deepEqual(
    await (await get('/api/progress/streak?timeZone=UTC', cookies[1])).json(),
    { days: 3 },
  );
});

test('progresso por trilha considera somente atividades publicadas', async () => {
  const emptyId = randomUUID();
  await prisma.learningTrack.create({
    data: {
      id: emptyId,
      slug: emptyId,
      title: 'Trilha vazia',
      description: 'Teste',
      position: 932,
      published: true,
    },
  });
  try {
    assert.equal(
      (await get('/api/progress/tracks/completion', '')).status,
      401,
    );
    const response = await get('/api/progress/tracks/completion');
    assert.equal(response.headers.get('cache-control'), 'no-store');
    const items = (await response.json()) as Array<{
      trackId: string;
      total: number;
      completed: number;
      completionPercent: number | null;
    }>;
    const track = items.find((item) => item.trackId === trackId)!;
    assert.equal(track.total, 10);
    assert.equal(track.completed, 10);
    assert.equal(track.completionPercent, 100);
    const empty = items.find((item) => item.trackId === emptyId)!;
    assert.equal(empty.total, 0);
    assert.equal(empty.completionPercent, null);
    const other = (await (
      await get('/api/progress/tracks/completion', cookies[1])
    ).json()) as typeof items;
    assert.equal(other.find((item) => item.trackId === trackId)!.completed, 0);
  } finally {
    await prisma.learningTrack.deleteMany({ where: { id: emptyId } });
  }
});

test('resumo usa o mesmo retrato quando uma conclusão com tempo é registrada durante a consulta', async () => {
  let inserted = false;
  const intercepted = prisma.$extends({
    query: {
      activityCompletion: {
        async aggregate({ args, query }) {
          const snapshot = await query(args);
          if (!inserted) {
            // Confirma a conclusão depois da primeira leitura e antes de o resumo continuar.
            await prisma.activityCompletion.create({
              data: {
                userId: users[1],
                activityId: codingId,
                activityTitle: 'Código',
                trackTitle: 'Trilha',
                xp: 10,
                points: 10,
                activeTimeMs: 3200,
              },
            });
            inserted = true;
          }
          return snapshot;
        },
      },
    },
  });
  const reader = new ProgressService(
    intercepted as unknown as PrismaService,
    app.get(ContentAccessService),
  );

  const summary = await reader.summary(users[1]);
  assert.equal(inserted, true);
  assert.deepEqual(summary, {
    xp: 0,
    points: 0,
    level: 1,
    completedActivityCount: 0,
    averageActiveTimeMs: null,
    timedActivityCount: 0,
  });
  assert.deepEqual(await (await get('/api/progress', cookies[1])).json(), {
    xp: 10,
    points: 10,
    level: 1,
    completedActivityCount: 1,
    averageActiveTimeMs: 3200,
    timedActivityCount: 1,
  });
});

test('revisões contam uma vez por dia e a medalha diária sobrevive à virada', async () => {
  const userId = users[0];
  // Reconcile general rewards from fixtures inserted directly in earlier tests.
  assert.equal((await get('/api/achievements')).status, 200);
  const initialProgress = await (await get('/api/progress')).json();
  const dates = [
    new Date('2026-11-29T02:59:59.999Z'),
    new Date('2026-11-29T03:00:00.000Z'),
  ];
  const access = app.get(ContentAccessService);
  for (const now of dates) {
    await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId}::uuid FOR UPDATE`;
      const { day } = await challengeDay(tx, now);
      await tx.dailyChallengeDay.create({
        data: {
          userId,
          day,
          missionKeys: ['first-step', 'daily-basics', 'guided-review'],
        },
      });
      await recordDailyActivity(tx, access, userId, theoryId, 'THEORY', now);
      await recordDailyActivity(tx, access, userId, theoryId, 'THEORY', now);
      const saved = await tx.dailyChallengeDay.findUniqueOrThrow({
        where: { userId_day: { userId, day } },
      });
      assert.deepEqual(saved.theoryIds, [theoryId]);
      assert.deepEqual(saved.completedKeys, ['first-step']);
    });
  }
  const medals = (await (await get('/api/achievements')).json()) as {
    key: string;
  }[];
  assert.equal(
    medals.filter(({ key }) => key === 'DAILY_FIRST_MISSION').length,
    1,
  );
  assert.deepEqual(await (await get('/api/progress')).json(), {
    ...initialProgress,
    xp: initialProgress.xp + 4,
    level: 1 + Math.floor((initialProgress.xp + 4) / 100),
  });
});

test('lista geral usa conclusões antigas e concede a medalha apenas uma vez', async () => {
  const choices = Array.from({ length: 10 }, () => randomUUID());
  await prisma.activity.createMany({
    data: choices.map((id, index) => ({
      id,
      trackId,
      slug: id,
      title: 'Questão de teste',
      content: 'Teste',
      position: index + 100,
      kind: 'MULTIPLE_CHOICE',
      published: true,
      choiceOptions: ['A', 'B'],
      correctOption: 0,
    })),
  });
  await prisma.activityCompletion.createMany({
    data: [theoryId, ...moreIds, ...choices].map((activityId) => ({
      activityId,
      userId: users[0],
      activityTitle: 'Fixture',
      trackTitle: 'Trilha',
      xp: 10,
      points: 10,
      completedAt: new Date('2026-11-01T15:00:00Z'),
    })),
    skipDuplicates: true,
  });
  let grantedXp = 0;
  for (let index = 0; index < 2; index++) {
    const response = await get('/api/challenges/journey');
    assert.equal(response.status, 200);
    const { general } = await response.json();
    assert.equal(general[0].medal.earned, true);
    assert.equal(general[0].bonusXp, 50);
    const { _sum } = await prisma.challengeXpAward.aggregate({
      where: { userId: users[0] },
      _sum: { xp: true },
    });
    if (index === 0) grantedXp = _sum.xp ?? 0;
    assert.equal(_sum.xp, grantedXp);
    assert.equal(
      general[0].challenges.filter(
        ({ completed }: { completed: boolean }) => completed,
      ).length,
      10,
    );
  }
  assert.equal(
    await prisma.userAchievement.count({
      where: { userId: users[0], key: 'CHALLENGE_C_FOUNDATION' },
    }),
    1,
  );
  assert.equal(
    (
      await prisma.challengeXpAward.findUniqueOrThrow({
        where: { userId_key: { userId: users[0], key: 'list:basics' } },
      })
    ).xp,
    50,
  );
});
