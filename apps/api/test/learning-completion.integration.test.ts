import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import { HttpException } from '@nestjs/common';
import { GradingWorker } from '../src/modules/execution/application/grading-worker';
import { SubmissionsService } from '../src/modules/submissions/application/submissions.service';
import {
  gradingQueue,
  recentGradingResults,
} from '../src/platform/health/grading-queue';
import { createApp } from '../src/create-app';
import { PrismaService } from '../src/platform/database/prisma.service';
let app: Awaited<ReturnType<typeof createApp>>;
let prisma: PrismaService;
let base: string;
const users = [randomUUID(), randomUUID()];
const tokens = users.map(() => randomBytes(32).toString('base64url'));
let trackId: string;
let activityId: string;
const origin = 'http://127.0.0.1:5173';
async function request(
  path: string,
  index = 0,
  method = 'GET',
  body?: unknown,
) {
  return fetch(`${base}/api/${path}`, {
    method,
    headers: {
      cookie: `codeclass_session=${tokens[index]}`,
      origin,
      'content-type': 'application/json',
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}
before(async () => {
  assert.ok(new URL(process.env.DATABASE_URL ?? '').pathname.endsWith('_test'));
  process.env.FRONTEND_ORIGIN = origin;
  process.env.GRADING_MAX_PENDING = '3';
  process.env.GRADING_MAX_PENDING_PER_USER = '2';
  app = await createApp();
  await app.listen(0, '127.0.0.1');
  base = await app.getUrl();
  prisma = app.get(PrismaService);
  await prisma.user.createMany({
    data: users.map((id, i) => ({
      id,
      name: 'Teste',
      email: `${id}@example.test`,
      passwordHash: 'fixture',
      emailVerifiedAt: new Date(),
      contentAdmin: i === 0,
      studentTestActive: true,
    })),
  });
  await prisma.authSession.createMany({
    data: users.map((userId, i) => ({
      userId,
      tokenHash: createHash('sha256').update(tokens[i]).digest('hex'),
      authVersion: 0,
      expiresAt: new Date(Date.now() + 600000),
    })),
  });
});
after(async () => {
  if (prisma) {
    await prisma.user.deleteMany({ where: { id: { in: users } } });
    if (trackId) {
      await prisma.activityVersion.deleteMany({
        where: { activity: { trackId } },
      });
      await prisma.activity.deleteMany({ where: { trackId } });
      await prisma.learningTrack.delete({ where: { id: trackId } });
    }
  }
  await app?.close();
});
test('administração de trilhas, concorrência e múltipla escolha privada versionada', async () => {
  const input = {
    slug: `teste-${randomUUID()}`,
    title: 'Trilha',
    description: 'Teste',
    topic: 'C',
    difficulty: 'BEGINNER',
    position: 1998,
    published: true,
  };
  assert.equal((await request('content/tracks', 1, 'POST', input)).status, 403);
  const created = await request('content/tracks', 0, 'POST', input);
  assert.equal(created.status, 201);
  const track = await created.json();
  trackId = track.id;
  const edit = { ...input, title: 'Alterada', expectedRevision: 1 };
  const results = await Promise.all([
    request(`content/tracks/${trackId}`, 0, 'PUT', edit),
    request(`content/tracks/${trackId}`, 0, 'PUT', edit),
  ]);
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
  const activityInput = {
    trackId,
    slug: 'questao',
    title: 'Questão',
    content: 'Qual?',
    position: 1,
    starterCode: null,
    kind: 'MULTIPLE_CHOICE',
    choiceOptions: ['A', 'B'],
    correctOption: 1,
  };
  assert.equal(
    (
      await request('content/activities', 0, 'POST', {
        ...activityInput,
        correctOption: 2,
      })
    ).status,
    400,
  );
  const createdActivity = await request(
    'content/activities',
    0,
    'POST',
    activityInput,
  );
  assert.equal(createdActivity.status, 201);
  const activity = await createdActivity.json();
  activityId = activity.id;
  assert.equal(
    (
      await request(`content/activities/${activityId}/publication`, 0, 'PUT', {
        published: true,
        expectedPublished: false,
        expectedVersion: activity.contentVersion,
      })
    ).status,
    200,
  );
  const detail = await (
    await request(`tracks/${trackId}/activities/${activityId}`, 1)
  ).json();
  assert.deepEqual(detail.choiceOptions, ['A', 'B']);
  assert.equal(detail.correctOption, undefined);
  const body = {
    requestKey: randomUUID(),
    option: 1,
    contentVersion: detail.contentVersion,
  };
  const path = `tracks/${trackId}/activities/${activityId}/answers`;
  const answered = await Promise.all([
    request(path, 1, 'POST', body),
    request(path, 1, 'POST', body),
  ]);
  const attempts = await Promise.all(answered.map((r) => r.json()));
  assert.equal(attempts[0].status, 'ACCEPTED');
  assert.equal(attempts[0].id, attempts[1].id);
  assert.equal(
    await prisma.activityCompletion.count({
      where: { userId: users[1], activityId },
    }),
    1,
  );
  assert.equal(
    (await request(path, 1, 'POST', { ...body, option: 0 })).status,
    409,
  );
  const history = await (
    await request(`content/activities/${activityId}/versions`)
  ).json();
  assert.equal(history[0].correctOption, undefined);
  const changed = await request(`content/activities/${activityId}`, 0, 'PUT', {
    title: 'Questão',
    content: 'Qual?',
    starterCode: null,
    choiceOptions: ['A', 'B'],
    correctOption: 0,
    change: 'RELEVANT',
    expectedVersion: detail.contentVersion,
  });
  assert.equal(changed.status, 200);
  assert.equal(
    (await request(path, 1, 'POST', { ...body, requestKey: randomUUID() }))
      .status,
    409,
  );
  const next = await changed.json();
  const restored = await request(
    `content/activities/${activityId}/versions/${history[0].id}/restore`,
    0,
    'POST',
    { change: 'RELEVANT', expectedVersion: next.contentVersion },
  );
  assert.equal(restored.status, 200);
  assert.equal(
    (await prisma.activity.findUniqueOrThrow({ where: { id: activityId } }))
      .correctOption,
    1,
  );
  await prisma.user.update({
    where: { id: users[1] },
    data: { studentTestActive: false },
  });
  assert.equal(
    (await request(path, 1, 'POST', { ...body, requestKey: randomUUID() }))
      .status,
    404,
  );
});

test('prova preserva versões, retoma, encerra uma vez e não concede recompensas', async () => {
  await prisma.user.update({
    where: { id: users[1] },
    data: { studentTestActive: true },
  });
  const coding = await prisma.activity.create({
    data: {
      trackId,
      slug: 'codigo-prova',
      title: 'Código',
      content: 'Imprima ok',
      kind: 'CODING',
      position: 2,
      published: true,
      gradingRevision: 1,
      testCases: {
        create: { revision: 1, position: 1, stdin: '', expectedOutput: 'ok\n' },
      },
    },
  });
  const input = {
    title: 'Prova',
    published: true,
    activityIds: [activityId, coding.id],
    durationSeconds: 60,
  };
  assert.equal(
    (await request('content/assessments', 1, 'POST', input)).status,
    403,
  );
  const response = await request('content/assessments', 0, 'POST', input);
  assert.equal(response.status, 201);
  const assessment = await response.json();
  try {
    const started = await Promise.all([
      request(`assessments/${assessment.id}/runs`, 1, 'POST'),
      request(`assessments/${assessment.id}/runs`, 1, 'POST'),
    ]);
    const runs = await Promise.all(started.map((r) => r.json()));
    assert.equal(runs[0].id, runs[1].id);
    const run = runs[0];
    assert.equal(run.status, 'ACTIVE');
    assert.equal(run.scorePercent, null);
    assert.equal(JSON.stringify(run).includes('correctOption'), false);
    assert.equal(JSON.stringify(run).includes('expectedOutput'), false);
    assert.equal((await request(`assessment-runs/${run.id}`, 0)).status, 404);
    assert.equal(
      (
        await request(
          `assessment-runs/${run.id}/items/${run.items[1].id}`,
          1,
          'PUT',
          {
            answer: ' \n ',
          },
        )
      ).status,
      200,
    );
    const blank = await (await request(`assessment-runs/${run.id}`, 1)).json();
    assert.equal(blank.items[1].answer, null);
    assert.equal('result' in blank.items[1], false);
    for (const item of run.items) {
      assert.equal(
        (
          await request(
            `assessment-runs/${run.id}/items/${item.id}`,
            1,
            'PUT',
            { answer: item.kind === 'CODING' ? 'int main(void){}' : '1' },
          )
        ).status,
        200,
      );
    }
    const resumed = await (
      await request(`assessments/${assessment.id}/runs`, 1, 'POST')
    ).json();
    assert.equal(resumed.items[0].answer, '1');
    const current = await (
      await request(`tracks/${trackId}/activities/${activityId}`, 1)
    ).json();
    assert.equal(
      (
        await request(`content/activities/${activityId}`, 0, 'PUT', {
          title: 'Nova questão',
          content: 'Qual?',
          starterCode: null,
          correctOption: 0,
          change: 'RELEVANT',
          expectedVersion: current.contentVersion,
        })
      ).status,
      200,
    );
    const finished = await Promise.all([
      request(`assessment-runs/${run.id}/finish`, 1, 'POST'),
      request(`assessment-runs/${run.id}/finish`, 1, 'POST'),
    ]);
    assert.equal(finished[0].status, 201);
    const grading = await finished[0].json();
    assert.equal(grading.status, 'GRADING');
    assert.equal(grading.items[0].answer, '1');
    assert.equal(grading.items[0].correctOption, 1);
    assert.equal(grading.items[0].result, 'CORRECT');
    assert.equal(grading.items[1].result, 'PENDING');
    assert.equal('correctOption' in grading.items[1], false);
    assert.equal(JSON.stringify(grading).includes('expectedOutput'), false);
    assert.equal((await request(`assessment-runs/${run.id}`, 0)).status, 404);
    assert.equal(
      (
        await request(
          `assessment-runs/${run.id}/items/${run.items[0].id}`,
          1,
          'PUT',
          { answer: '0' },
        )
      ).status,
      409,
    );
    const saved = await prisma.assessmentRunItem.findMany({
      where: { runId: run.id },
      include: { submission: true },
      orderBy: { position: 'asc' },
    });
    assert.equal(saved[0].submission?.status, 'ACCEPTED');
    assert.equal(saved[0].submission?.rewardEligible, false);
    assert.equal(
      await prisma.submission.count({
        where: { assessmentAnswer: { runId: run.id } },
      }),
      2,
    );
    const { GradingWorker } =
      await import('../src/modules/execution/application/grading-worker.js');
    const worker = new GradingWorker(prisma, {
      findCLanguageId: async () => 50,
      submit: async () => 'token-test',
      status: async () => 'accepted',
    });
    for (let i = 0; i < 20; i++) {
      await prisma.submission.updateMany({
        where: { assessmentAnswer: { runId: run.id } },
        data: { nextCheckAt: new Date(0) },
      });
      await worker.processOnce();
      const state = await (
        await request(`assessment-runs/${run.id}`, 1)
      ).json();
      if (state.status === 'FINISHED') break;
    }
    const result = await (await request(`assessment-runs/${run.id}`, 1)).json();
    assert.equal(result.scorePercent, 100);
    assert.equal(result.items[0].title, 'Questão');
    assert.equal(result.items[1].result, 'CORRECT');
    assert.equal(
      await prisma.activityCompletion.count({
        where: { activityId: coding.id, userId: users[1] },
      }),
      0,
    );
    const examCode = saved.find(
      (item) => item.activityId === coding.id,
    )!.submission!;
    assert.equal(
      (
        await request(
          `tracks/${trackId}/activities/${coding.id}/submissions`,
          1,
          'POST',
          {
            requestKey: examCode.requestKey,
            sourceCode: examCode.sourceCode,
            contentVersion: examCode.contentVersionSnapshot,
          },
        )
      ).status,
      409,
    );
    const history = await (await request('progress/history', 1)).json();
    for (const item of saved)
      assert.equal(
        history.items.some(
          (event: { id: string }) => event.id === item.submissionId,
        ),
        false,
      );
    const achievements = await Promise.all([
      request('achievements', 1),
      request('achievements', 1),
    ]);
    assert.ok(
      (await achievements[0].json()).some(
        (a: { key: string }) => a.key === 'FIRST_ACTIVITY',
      ),
    );
    assert.equal(
      await prisma.userAchievement.count({
        where: { userId: users[1], key: 'FIRST_ACTIVITY' },
      }),
      1,
    );
  } finally {
    await prisma.assessmentRun.deleteMany({
      where: { assessmentId: assessment.id },
    });
    await prisma.assessmentItem.deleteMany({
      where: { assessmentId: assessment.id },
    });
    await prisma.assessment.delete({ where: { id: assessment.id } });
  }
});

test('provas novas priorizam erros individuais com amostra suficiente e preservam tentativas iniciadas', async () => {
  const adaptiveUser = randomUUID();
  const adaptiveToken = randomBytes(32).toString('base64url');
  const topicTracks: string[] = [];
  const examIds: string[] = [];
  async function topicActivity(title: string, position: number) {
    const track = await prisma.learningTrack.create({
      data: {
        slug: `tema-prova-${randomUUID()}`,
        title,
        topic: title,
        description: 'Teste',
        position,
        published: true,
      },
    });
    topicTracks.push(track.id);
    return prisma.activity.create({
      data: {
        trackId: track.id,
        slug: 'questao-tema',
        title,
        content: 'Qual opção?',
        kind: 'MULTIPLE_CHOICE',
        choiceOptions: ['A', 'B'],
        correctOption: 0,
        position: 1,
        published: true,
      },
    });
  }
  async function createExam() {
    const response = await request('content/assessments', 0, 'POST', {
      title: 'Prova por tema',
      published: true,
      activityIds: [activityId],
      durationSeconds: 1800,
    });
    assert.equal(response.status, 201);
    const { id } = await response.json();
    examIds.push(id);
    return id;
  }
  async function start(id: string, token = adaptiveToken) {
    const response = await fetch(`${base}/api/assessments/${id}/runs`, {
      method: 'POST',
      headers: { cookie: `codeclass_session=${token}`, origin },
    });
    assert.equal(response.status, 201);
    return response.json();
  }
  try {
    await prisma.user.create({
      data: {
        id: adaptiveUser,
        name: 'Aluno de prova adaptativa',
        email: `${adaptiveUser}@example.test`,
        passwordHash: 'fixture',
        emailVerifiedAt: new Date(),
        studentTestActive: true,
        sessions: {
          create: {
            tokenHash: createHash('sha256').update(adaptiveToken).digest('hex'),
            authVersion: 0,
            expiresAt: new Date(Date.now() + 600000),
          },
        },
      },
    });
    const weak = await topicActivity('Tema com mais erros', 935421);
    const other = await topicActivity('Tema com menos erros', 935422);
    const insufficient = await topicActivity(
      'Tema com amostra insuficiente',
      935423,
    );
    await prisma.submission.createMany({
      data: (
        [
          { activity: weak, status: 'WRONG_ANSWER', count: 10 },
          { activity: other, status: 'WRONG_ANSWER', count: 5 },
          { activity: other, status: 'ACCEPTED', count: 5 },
          { activity: insufficient, status: 'WRONG_ANSWER', count: 9 },
          { activity: insufficient, status: 'EXECUTOR_ERROR', count: 1 },
        ] as const
      ).flatMap(({ activity, status, count }) =>
        Array.from({ length: count }, () => ({
          userId: adaptiveUser,
          activityId: activity.id,
          status,
          requestKey: randomUUID(),
          sourceCode: '',
          activityTitle: activity.title,
          trackTitle: activity.title,
        })),
      ),
    });

    const first = await createExam();
    const editorial = await start(first, tokens[0]);
    assert.deepEqual(
      editorial.items.map((item: { activityId: string }) => item.activityId),
      [activityId],
    );
    const [chosen, simultaneous] = await Promise.all([
      start(first),
      start(first),
    ]);
    assert.deepEqual(
      chosen.items.map((item: { activityId: string }) => item.activityId),
      [weak.id],
    );
    assert.deepEqual(simultaneous, chosen);
    assert.equal(JSON.stringify(chosen).includes('correctOption'), false);

    await prisma.submission.updateMany({
      where: { userId: adaptiveUser, activityId: weak.id },
      data: { status: 'ACCEPTED' },
    });
    assert.deepEqual(await start(first), chosen);
    const next = await start(await createExam());
    assert.deepEqual(
      next.items.map((item: { activityId: string }) => item.activityId),
      [other.id],
    );
  } finally {
    await prisma.assessmentRun.deleteMany({
      where: { assessmentId: { in: examIds } },
    });
    await prisma.assessment.deleteMany({ where: { id: { in: examIds } } });
    await prisma.user.deleteMany({ where: { id: adaptiveUser } });
    await prisma.activity.deleteMany({
      where: { trackId: { in: topicTracks } },
    });
    await prisma.learningTrack.deleteMany({
      where: { id: { in: topicTracks } },
    });
  }
});

test('prazo da prova é do servidor; resposta tardia recusada e encerramento recuperável', async () => {
  const response = await request('content/assessments', 0, 'POST', {
    title: 'Prova prazo',
    published: true,
    activityIds: [activityId],
    durationSeconds: 60,
  });
  const assessment = await response.json();
  try {
    const run = await (
      await request(`assessments/${assessment.id}/runs`, 1, 'POST')
    ).json();
    await prisma.assessmentRun.update({
      where: { id: run.id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    assert.equal(
      (
        await request(
          `assessment-runs/${run.id}/items/${run.items[0].id}`,
          1,
          'PUT',
          { answer: '0' },
        )
      ).status,
      409,
    );
    const { AssessmentsService } =
      await import('../src/modules/assessments/assessments.service.js');
    await app.get(AssessmentsService).sweep();
    const result = await (await request(`assessment-runs/${run.id}`, 1)).json();
    assert.equal(result.status, 'FINISHED');
    assert.equal(result.scorePercent, 0);
    assert.equal(result.items[0].result, 'UNANSWERED');
    assert.equal(result.items[0].answer, null);
    assert.equal(typeof result.items[0].correctOption, 'number');
    const repeated = await (
      await request(`assessments/${assessment.id}/runs`, 1, 'POST')
    ).json();
    assert.equal(repeated.id, run.id);
  } finally {
    await prisma.assessmentRun.deleteMany({
      where: { assessmentId: assessment.id },
    });
    await prisma.assessmentItem.deleteMany({
      where: { assessmentId: assessment.id },
    });
    await prisma.assessment.delete({ where: { id: assessment.id } });
  }
});

test('catálogo editorial preserva o sorteio e exige permissão', async () => {
  const path = 'content/challenge-catalog';
  const mission = {
    title: 'Missao editorial',
    activities: 1,
    theory: 0,
    choices: 0,
    coding: 0,
  };
  assert.equal((await request(path, 1)).status, 403);
  assert.equal(
    (await request(path + '/daily', 1, 'POST', mission)).status,
    403,
  );
  assert.equal(
    (
      await request(path + '/daily', 0, 'POST', {
        ...mission,
        startsAt: '2030-01-01',
      })
    ).status,
    400,
  );
  const before = await (await request('challenges/journey', 1)).json();
  const dailyResponse = await request(path + '/daily', 0, 'POST', mission);
  assert.equal(dailyResponse.status, 201);
  const daily = await dailyResponse.json();
  const listResponse = await request(path + '/lists', 0, 'POST', {
    title: 'Lista editorial',
    description: '',
    medalTitle: 'Medalha editorial',
  });
  assert.equal(listResponse.status, 201);
  const list = await listResponse.json();
  try {
    const goal = await request(path + '/goals', 0, 'POST', {
      title: 'Uma atividade',
      listKey: list.id,
      metric: 'activities',
      target: 1,
    });
    assert.equal(goal.status, 201);
    const catalog = await (await request(path, 0)).json();
    assert.ok(
      catalog.daily.some(({ key }: { key: string }) => key === daily.id),
    );
    assert.equal(
      catalog.lists.find(({ key }: { key: string }) => key === list.id).goals
        .length,
      1,
    );
    const after = await (await request('challenges/journey', 1)).json();
    assert.deepEqual(after.daily, before.daily);
    const configured = after.general.find(
      ({ key }: { key: string }) => key === list.id,
    );
    assert.equal(configured.medal.earned, true);
    const medals = await (await request('achievements', 1)).json();
    assert.ok(
      medals.some(
        ({ title }: { title?: string }) => title === 'Medalha editorial',
      ),
    );
    const gallery = await (await request('achievements/catalog', 1)).json();
    assert.equal(gallery.length, 11);
    assert.deepEqual(
      gallery.find(({ key }: { key: string }) => key === 'LIST_' + list.id),
      {
        key: 'LIST_' + list.id,
        title: 'Medalha editorial',
        description: 'Complete todos os desafios da lista “Lista editorial”.',
        earned: true,
      },
    );
    assert.deepEqual(
      gallery.find(
        ({ key }: { key: string }) => key === 'DAILY_HUNDRED_MISSIONS',
      ),
      {
        key: 'DAILY_HUNDRED_MISSIONS',
        title: 'Cem Missões',
        description: 'Conclua 100 missões diárias no total.',
        earned: false,
      },
    );
  } finally {
    await prisma.generalChallengeDefinition.deleteMany({
      where: { listKey: list.id },
    });
    await prisma.generalChallengeList.delete({ where: { id: list.id } });
    await prisma.dailyMissionDefinition.delete({ where: { id: daily.id } });
    await prisma.userAchievement.deleteMany({
      where: { key: 'LIST_' + list.id },
    });
  }
});

test('conquista de trilha é única e persiste após despublicação sem XP extra', async () => {
  const activities = await prisma.activity.findMany({
    where: { trackId, published: true },
  });
  for (const activity of activities)
    await prisma.activityCompletion.createMany({
      data: [
        {
          userId: users[1],
          activityId: activity.id,
          activityTitle: activity.title,
          trackTitle: 'Trilha',
          xp: 10,
          points: 10,
        },
      ],
      skipDuplicates: true,
    });
  const beforeXp = await prisma.activityCompletion.aggregate({
    where: { userId: users[1] },
    _sum: { xp: true },
  });
  const results = await Promise.all([
    request('achievements', 1),
    request('achievements', 1),
  ]);
  assert.ok(
    (await results[0].json()).some(
      (a: { key: string }) => a.key === 'FIRST_TRACK',
    ),
  );
  assert.equal(
    await prisma.userAchievement.count({
      where: { userId: users[1], key: 'FIRST_TRACK' },
    }),
    1,
  );
  assert.equal(
    (
      await prisma.activityCompletion.aggregate({
        where: { userId: users[1] },
        _sum: { xp: true },
      })
    )._sum.xp,
    beforeXp._sum.xp,
  );
  await prisma.learningTrack.update({
    where: { id: trackId },
    data: { published: false },
  });
  assert.ok(
    (await (await request('achievements', 1)).json()).some(
      (a: { key: string }) => a.key === 'FIRST_TRACK',
    ),
  );
  await prisma.learningTrack.update({
    where: { id: trackId },
    data: { published: true },
  });
});

test('prova revoga acesso durante execução e não calcula nota se o executor falhar', async () => {
  const coding = await prisma.activity.findFirstOrThrow({
    where: { trackId, slug: 'codigo-prova' },
  });
  const response = await request('content/assessments', 0, 'POST', {
    title: 'Falha de executor',
    published: true,
    activityIds: [coding.id],
    durationSeconds: 60,
  });
  const assessment = await response.json();
  try {
    const run = await (
      await request(`assessments/${assessment.id}/runs`, 1, 'POST')
    ).json();
    assert.deepEqual(await (await request('assessment-runs', 1)).json(), [
      {
        id: run.id,
        assessmentId: assessment.id,
        title: 'Falha de executor',
        finishedAt: null,
        expiresAt: run.expiresAt,
      },
    ]);
    assert.deepEqual(await (await request('assessment-runs', 0)).json(), []);
    await prisma.user.update({
      where: { id: users[1] },
      data: { studentTestActive: false },
    });
    assert.equal((await request(`assessment-runs/${run.id}`, 1)).status, 404);
    assert.deepEqual(await (await request('assessment-runs', 1)).json(), []);
    assert.equal(
      (await request(`assessment-runs/${run.id}/finish`, 1, 'POST')).status,
      404,
    );
    assert.equal(
      (await prisma.assessmentRun.findUniqueOrThrow({ where: { id: run.id } }))
        .finishedAt,
      null,
    );
    assert.equal(
      (
        await request(
          `assessment-runs/${run.id}/items/${run.items[0].id}`,
          1,
          'PUT',
          { answer: 'int main(void){}' },
        )
      ).status,
      404,
    );
    await prisma.user.update({
      where: { id: users[1] },
      data: { studentTestActive: true },
    });
    assert.equal(
      (
        await request(
          `assessment-runs/${run.id}/items/${run.items[0].id}`,
          1,
          'PUT',
          { answer: 'int main(void){}' },
        )
      ).status,
      200,
    );
    await request(`assessment-runs/${run.id}/finish`, 1, 'POST');
    await prisma.submission.updateMany({
      where: { assessmentAnswer: { runId: run.id } },
      data: { status: 'EXECUTOR_ERROR' },
    });
    const result = await (await request(`assessment-runs/${run.id}`, 1)).json();
    assert.equal(result.status, 'ERROR');
    assert.equal(result.scorePercent, null);
    await prisma.user.update({
      where: { id: users[1] },
      data: { studentTestActive: false },
    });
    assert.equal((await request(`assessment-runs/${run.id}`, 1)).status, 404);
    assert.equal(
      (await request(`assessment-runs/${run.id}/finish`, 1, 'POST')).status,
      404,
    );
    await prisma.user.update({
      where: { id: users[1] },
      data: { studentTestActive: true },
    });
    assert.equal((await request(`assessment-runs/${run.id}`, 1)).status, 200);
  } finally {
    await prisma.user.update({
      where: { id: users[1] },
      data: { studentTestActive: true },
    });
    await prisma.assessmentRun.deleteMany({
      where: { assessmentId: assessment.id },
    });
    await prisma.assessmentItem.deleteMany({
      where: { assessmentId: assessment.id },
    });
    await prisma.assessment.delete({ where: { id: assessment.id } });
  }
});

test('prova expirada é encerrada mesmo após revogação de acesso', async () => {
  const response = await request('content/assessments', 0, 'POST', {
    title: 'Prazo após revogação',
    published: true,
    activityIds: [activityId],
    durationSeconds: 60,
  });
  assert.equal(response.status, 201);
  const assessment = await response.json();
  try {
    const run = await (
      await request(`assessments/${assessment.id}/runs`, 1, 'POST')
    ).json();
    assert.equal(
      (
        await request(
          `assessment-runs/${run.id}/items/${run.items[0].id}`,
          1,
          'PUT',
          { answer: '0' },
        )
      ).status,
      200,
    );
    await prisma.user.update({
      where: { id: users[1] },
      data: { studentTestActive: false },
    });
    await prisma.assessmentRun.update({
      where: { id: run.id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    const { AssessmentsService } =
      await import('../src/modules/assessments/assessments.service.js');
    await app.get(AssessmentsService).sweep();
    assert.ok(
      (await prisma.assessmentRun.findUniqueOrThrow({ where: { id: run.id } }))
        .finishedAt,
    );
    assert.equal((await request(`assessment-runs/${run.id}`, 1)).status, 404);
    await prisma.user.update({
      where: { id: users[1] },
      data: { studentTestActive: true },
    });
    const result = await (await request(`assessment-runs/${run.id}`, 1)).json();
    assert.equal(result.status, 'FINISHED');
    assert.equal(result.scorePercent, 100);
  } finally {
    await prisma.user.update({
      where: { id: users[1] },
      data: { studentTestActive: true },
    });
    await prisma.assessmentRun.deleteMany({
      where: { assessmentId: assessment.id },
    });
    await prisma.assessmentItem.deleteMany({
      where: { assessmentId: assessment.id },
    });
    await prisma.assessment.delete({ where: { id: assessment.id } });
  }
});

test('conclusões simultâneas concedem a primeira trilha sem depender de consulta posterior', async () => {
  const track = await prisma.learningTrack.create({
    data: {
      slug: `conquistas-${randomUUID()}`,
      title: 'Concorrência',
      description: 'Fixture',
      position: 1997,
      published: true,
      activities: {
        create: [
          {
            slug: 'a',
            title: 'A',
            content: 'Teoria',
            kind: 'THEORY',
            position: 1,
            published: true,
          },
          {
            slug: 'b',
            title: 'B',
            content: 'Teoria',
            kind: 'THEORY',
            position: 2,
            published: true,
          },
        ],
      },
    },
    include: { activities: true },
  });
  try {
    assert.equal(
      await prisma.userAchievement.count({
        where: { userId: users[0], key: 'FIRST_TRACK' },
      }),
      0,
    );
    const results = await Promise.all(
      track.activities.map((a) =>
        request(`tracks/${track.id}/activities/${a.id}/completion`, 0, 'POST'),
      ),
    );
    assert.deepEqual(
      results.map((r) => r.status),
      [201, 201],
    );
    assert.equal(
      await prisma.userAchievement.count({
        where: { userId: users[0], key: 'FIRST_TRACK' },
      }),
      1,
    );
    assert.equal(
      await prisma.activityCompletion.count({
        where: { userId: users[0], activity: { trackId: track.id } },
      }),
      2,
    );
  } finally {
    await prisma.activityCompletion.deleteMany({
      where: { activity: { trackId: track.id } },
    });
    await prisma.activity.deleteMany({ where: { trackId: track.id } });
    await prisma.learningTrack.delete({ where: { id: track.id } });
  }
});

test('controla admissões concorrentes e retoma provas e exercícios após indisponibilidade', async () => {
  const coding = await prisma.activity.findFirstOrThrow({
    where: { trackId, slug: 'codigo-prova' },
  });
  const submissions = app.get(SubmissionsService);
  const activityPath = `tracks/${trackId}/activities/${coding.id}`;
  const detail = await (await request(activityPath, 1)).json();
  const sourceCode = 'int main(void) { return 0; }';
  async function record(userId: string) {
    return submissions.record(
      userId,
      trackId,
      coding.id,
      randomUUID(),
      sourceCode,
      detail.contentVersion,
      false,
    );
  }
  const jobs = await Promise.all(
    users.flatMap((userId) =>
      Array.from({ length: 3 }, async () => ({
        userId,
        id: (await record(userId)).id,
      })),
    ),
  );
  const queue = ({ userId, id }: (typeof jobs)[number]) =>
    submissions.queue(userId, trackId, coding.id, id);
  const assessmentResponse = await request('content/assessments', 0, 'POST', {
    title: 'Prova sob carga',
    activityIds: [coding.id],
    published: true,
    durationSeconds: 60,
  });
  assert.equal(assessmentResponse.status, 201);
  const assessment = await assessmentResponse.json();
  try {
    const admissions = await Promise.allSettled(jobs.map(queue));
    const admitted = jobs.filter(
      (_, i) => admissions[i].status === 'fulfilled',
    );
    assert.equal(admitted.length, 3);
    for (const userId of users)
      assert.ok(admitted.filter((job) => job.userId === userId).length <= 2);
    const rejected = admissions.filter((r) => r.status === 'rejected');
    const codes = rejected.map((r) => {
      assert.ok(r.reason instanceof HttpException);
      return r.reason.getStatus();
    });
    assert.ok(codes.includes(429));
    assert.ok(codes.includes(503));
    assert.equal((await queue(admitted[0])).status, 'QUEUED');

    const run = await (
      await request(`assessments/${assessment.id}/runs`, 1, 'POST')
    ).json();
    assert.equal(
      (
        await request(
          `assessment-runs/${run.id}/items/${run.items[0].id}`,
          1,
          'PUT',
          { answer: sourceCode },
        )
      ).status,
      200,
    );
    const finished = await (
      await request(`assessment-runs/${run.id}/finish`, 1, 'POST')
    ).json();
    assert.equal(finished.status, 'GRADING');
    assert.equal((await gradingQueue(prisma)).deferredAssessments, 1);

    let now = new Date();
    let available = false;
    const worker = new GradingWorker(
      prisma,
      {
        verifyConfiguration: async () => {
          if (!available) throw new Error('Executor fictício indisponível.');
        },
        executeCase: async () => 'accepted',
      },
      () => now,
    );
    await worker.processOnce();
    const unavailable = await gradingQueue(prisma);
    assert.equal(unavailable.queued, 3);
    assert.equal(unavailable.deferredAssessments, 1);
    assert.ok(unavailable.oldestPendingAt);

    available = true;
    now = new Date(now.getTime() + 6000);
    for (let i = 0; i < 40 && (await worker.processOnce()); i++) {
      const pending = await gradingQueue(prisma);
      assert.ok(pending.queued + pending.running <= 3);
    }
    const result = await (await request(`assessment-runs/${run.id}`, 1)).json();
    assert.equal(result.scorePercent, 100);
    assert.equal((await gradingQueue(prisma)).deferredAssessments, 0);
    assert.ok(
      (await recentGradingResults(prisma, now)).some(
        (entry) => entry.status === 'ACCEPTED' && entry.averageResultMs >= 0,
      ),
    );
    const retry = jobs.find((job) => !admitted.includes(job));
    assert.ok(retry);
    assert.equal((await queue(retry)).id, retry.id);
    assert.equal((await queue(retry)).status, 'QUEUED');
  } finally {
    await prisma.assessmentRun.deleteMany({
      where: { assessmentId: assessment.id },
    });
    await prisma.assessmentItem.deleteMany({
      where: { assessmentId: assessment.id },
    });
    await prisma.assessment.delete({ where: { id: assessment.id } });
  }
});

test('encerra as demais provas e respeita a repetição persistida quando uma tentativa falha', async (t) => {
  const { AssessmentsService } =
    await import('../src/modules/assessments/assessments.service.js');
  const { ContentAccessService } =
    await import('../src/modules/plans/application/content-access.service.js');
  app.get(AssessmentsService).onModuleDestroy();
  const access = app.get(ContentAccessService);
  const firstSweep = new AssessmentsService(prisma, access);
  const response = await request('content/assessments', 0, 'POST', {
    title: 'Provas expiradas com falha isolada',
    published: true,
    activityIds: [activityId],
    durationSeconds: 60,
  });
  assert.equal(response.status, 201);
  const assessment = await response.json();
  try {
    const runs = [];
    for (const index of [0, 1]) {
      const started = await request(
        `assessments/${assessment.id}/runs`,
        index,
        'POST',
      );
      assert.equal(started.status, 201);
      const run = await started.json();
      assert.equal(
        (
          await request(
            `assessment-runs/${run.id}/items/${run.items[0].id}`,
            index,
            'PUT',
            { answer: '0' },
          )
        ).status,
        200,
      );
      await prisma.assessmentRun.update({
        where: { id: run.id },
        data: { expiresAt: new Date(Date.now() - (2 - index) * 10_000) },
      });
      runs.push(run.id as string);
    }
    const [failedId, healthyId] = runs;
    const finish = firstSweep.finish.bind(firstSweep);
    const attempted: string[] = [];
    const failOne = async (
      userId: string,
      id: string,
      onlyExpired?: boolean,
    ) => {
      attempted.push(id);
      if (id === failedId) throw new Error('Falha fictícia persistente.');
      await finish(userId, id, onlyExpired);
    };
    t.mock.method(firstSweep, 'finish', failOne);
    await firstSweep.sweep();
    assert.deepEqual(attempted, [failedId, healthyId]);

    const failed = await prisma.assessmentRun.findUniqueOrThrow({
      where: { id: failedId },
    });
    assert.equal(failed.finishedAt, null);
    assert.equal(failed.sweepFailures, 1);
    assert.ok(
      failed.sweepRetryAt && failed.sweepRetryAt.getTime() > Date.now(),
    );
    assert.equal(
      await prisma.submission.count({
        where: { assessmentAnswer: { runId: healthyId } },
      }),
      1,
    );

    const restarted = new AssessmentsService(prisma, access);
    t.mock.method(restarted, 'finish', failOne);
    await restarted.sweep();
    assert.deepEqual(attempted, [failedId, healthyId]);
    await prisma.assessmentRun.update({
      where: { id: failedId },
      data: { sweepRetryAt: new Date(0) },
    });
    await restarted.sweep();
    assert.deepEqual(attempted, [failedId, healthyId, failedId]);
    assert.equal(
      (
        await prisma.assessmentRun.findUniqueOrThrow({
          where: { id: failedId },
        })
      ).sweepFailures,
      2,
    );
    assert.equal(
      await prisma.submission.count({
        where: { assessmentAnswer: { runId: healthyId } },
      }),
      1,
    );
  } finally {
    await prisma.assessmentRun.deleteMany({
      where: { assessmentId: assessment.id },
    });
    await prisma.assessmentItem.deleteMany({
      where: { assessmentId: assessment.id },
    });
    await prisma.assessment.delete({ where: { id: assessment.id } });
  }
});
