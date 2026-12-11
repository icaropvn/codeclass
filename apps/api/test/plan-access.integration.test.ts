import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { after, before, test } from 'node:test';
import { createApp } from '../src/create-app';
import { PrismaService } from '../src/platform/database/prisma.service';
import { ContentAccessService } from '../src/modules/plans/application/content-access.service';

let app: Awaited<ReturnType<typeof createApp>>;
let prisma: PrismaService;
let base: string;
const origin = 'http://127.0.0.1:5173';
const users = [randomUUID(), randomUUID(), randomUUID()];
const tokens = users.map(() => randomBytes(32).toString('base64url'));
const cookies = tokens.map((token) => `codeclass_session=${token}`);
const trackId = randomUUID();
const codingId = randomUUID();
const theoryId = randomUUID();
const otherId = randomUUID();
const classroomId = randomUUID();
const secondClassroomId = randomUUID();
let preview: { id: string; trackId: string }[];

function request(
  path: string,
  cookie?: string,
  method = 'GET',
  body?: unknown,
) {
  return fetch(`${base}${path}`, {
    method,
    headers: {
      ...(cookie ? { cookie } : {}),
      ...(method !== 'GET'
        ? { origin, 'content-type': 'application/json' }
        : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}
const activityPath = (id: string) => `/api/tracks/${trackId}/activities/${id}`;

before(async () => {
  assert.ok(new URL(process.env.DATABASE_URL ?? '').pathname.endsWith('_test'));
  process.env.FRONTEND_ORIGIN = origin;
  execFileSync(process.execPath, ['--import', 'tsx', 'prisma/seed.ts'], {
    stdio: 'pipe',
  });
  app = await createApp();
  await app.listen(0, '127.0.0.1');
  base = await app.getUrl();
  prisma = app.get(PrismaService);
  await prisma.user.createMany({
    data: users.map((id, index) => ({
      id,
      name: 'Pessoa de teste',
      email: `${id}@example.test`,
      passwordHash: 'fixture',
      emailVerifiedAt: new Date(),
      academicTestActive: index === 2,
    })),
  });
  await prisma.authSession.createMany({
    data: users.map((userId, index) => ({
      userId,
      tokenHash: createHash('sha256').update(tokens[index]).digest('hex'),
      authVersion: 0,
      expiresAt: new Date(Date.now() + 60_000),
    })),
  });
  preview = await prisma.activity.findMany({
    where: { track: { slug: 'introducao-a-c' }, published: true },
    orderBy: { position: 'asc' },
    take: 5,
    select: { id: true, trackId: true },
  });
  assert.equal(preview.length, 5);
  const max = await prisma.learningTrack.aggregate({
    _max: { position: true },
  });
  await prisma.learningTrack.create({
    data: {
      id: trackId,
      slug: trackId,
      title: 'Trilha para permissões',
      description: 'Teste',
      position: (max._max.position ?? 0) + 1,
      published: true,
    },
  });
  await prisma.activity.createMany({
    data: [
      ...Array.from({ length: 4 }, (_, index) => ({
        trackId,
        slug: `previa-${index}`,
        title: `Prévia ${index + 1}`,
        content: 'Texto teórico',
        kind: 'THEORY' as const,
        position: index + 1,
        published: true,
      })),
      {
        id: codingId,
        trackId,
        slug: codingId,
        title: 'Código atribuído',
        content: 'Texto atribuído',
        kind: 'CODING',
        position: 5,
        published: true,
        gradingRevision: 1,
      },
      {
        id: theoryId,
        trackId,
        slug: theoryId,
        title: 'Teoria atribuída',
        content: 'Texto teórico',
        kind: 'THEORY',
        position: 6,
        published: true,
      },
      {
        id: otherId,
        trackId,
        slug: otherId,
        title: 'Não atribuída',
        content: 'Texto restrito',
        kind: 'THEORY',
        position: 7,
        published: true,
      },
    ],
  });
  await prisma.activityTestCase.create({
    data: {
      activityId: codingId,
      revision: 1,
      position: 1,
      stdin: '',
      expectedOutput: 'correto\n',
    },
  });
  await prisma.classroom.create({
    data: { id: classroomId, mentorId: users[2], name: 'Turma de teste' },
  });
  await prisma.classroomMember.create({
    data: { classroomId, userId: users[0] },
  });
  await prisma.classroomAssignment.createMany({
    data: [
      { classroomId, activityId: codingId },
      { classroomId, activityId: theoryId },
    ],
  });
});

after(async () => {
  if (prisma) {
    await prisma.classroom.deleteMany({
      where: { id: { in: [classroomId, secondClassroomId] } },
    });
    await prisma.user.deleteMany({ where: { id: { in: users } } });
    await prisma.activity.deleteMany({ where: { trackId } });
    await prisma.learningTrack.deleteMany({ where: { id: trackId } });
  }
  if (app) await app.close();
});

test('novas trilhas respeitam plano e não expõem casos privados', async () => {
  for (const slug of ['memoria-dinamica-em-c', 'pilhas-e-filas-em-c']) {
    const track = await prisma.learningTrack.findUniqueOrThrow({
      where: { slug },
      include: {
        activities: { where: { kind: 'CODING' }, orderBy: { position: 'asc' } },
      },
    });
    const path = `/api/tracks/${track.id}/activities/${track.activities[0].id}`;
    assert.equal((await request(path)).status, 404);
    assert.equal((await request(path, cookies[1])).status, 200);
    const response = await request(path, cookies[2]);
    assert.equal(response.status, 200);
    const body = (await response.json()) as Record<string, unknown>;
    assert.equal('testCases' in body, false);
    assert.equal('expectedOutput' in body, false);
    const preview = await request(`/api/tracks/${track.id}`);
    assert.deepEqual(
      ((await preview.json()) as { activities: unknown[] }).activities,
      [],
    );
    const freeTrack = await (
      await request(`/api/tracks/${track.id}`, cookies[1])
    ).json();
    const firstFour = await prisma.activity.findMany({
      where: { trackId: track.id, published: true },
      orderBy: { position: 'asc' },
      take: 4,
      select: { id: true },
    });
    assert.deepEqual(
      freeTrack.activities.map(({ id }: { id: string }) => ({ id })),
      firstFour,
    );
    assert.equal(freeTrack.hasLockedActivities, true);
  }
});

test('aplica limites pessoais, acesso por atribuição e revogação preservando histórico', async () => {
  const track = await request(`/api/tracks/${preview[0].trackId}`);
  assert.equal(track.status, 200);
  assert.equal(track.headers.get('cache-control'), 'no-store');
  const trackBody = (await track.json()) as { activities: { id: string }[] };
  assert.deepEqual(
    trackBody.activities.map(({ id }) => id),
    preview.slice(0, 3).map(({ id }) => id),
  );
  assert.equal(
    (
      await request(
        `/api/tracks/${preview[3].trackId}/activities/${preview[3].id}`,
      )
    ).status,
    404,
  );
  const enthusiast = await (
    await request(`/api/tracks/${preview[0].trackId}`, cookies[1])
  ).json();
  assert.deepEqual(
    enthusiast.activities.map(({ id }: { id: string }) => id),
    preview.slice(0, 4).map(({ id }) => id),
  );
  assert.equal(
    (
      await request(
        `/api/tracks/${preview[4].trackId}/activities/${preview[4].id}`,
        cookies[1],
      )
    ).status,
    404,
  );
  assert.equal((await request(activityPath(codingId))).status, 404);
  assert.equal((await request(activityPath(codingId), cookies[1])).status, 404);
  assert.equal((await request(activityPath(otherId), cookies[0])).status, 404);
  assert.equal((await request('/api/plans/learning-test')).status, 401);
  assert.equal(
    (
      await request('/api/plans/learning-test', cookies[0], 'PUT', {
        plan: 'INVALIDO',
      })
    ).status,
    400,
  );
  assert.deepEqual(
    await (await request('/api/plans/learning-test', cookies[0])).json(),
    { available: true, plan: 'ENTUSIASTA' },
  );
  const allowed = await request(activityPath(codingId), cookies[0]);
  assert.equal(allowed.status, 200);
  const content = (await allowed.json()) as { contentVersion: string };
  assert.equal(
    (
      await request(`${activityPath(codingId)}/draft`, cookies[0], 'PUT', {
        sourceCode: 'código privado',
        expectedVersion: null,
        contentVersion: content.contentVersion,
      })
    ).status,
    200,
  );
  const key = randomUUID();
  const recorded = await request(
    `${activityPath(codingId)}/submissions`,
    cookies[0],
    'POST',
    {
      requestKey: key,
      sourceCode: 'código privado',
      contentVersion: content.contentVersion,
    },
  );
  assert.equal(recorded.status, 201);
  const submission = (await recorded.json()) as { id: string };
  assert.equal(
    (await request(`${activityPath(theoryId)}/completion`, cookies[0], 'POST'))
      .status,
    201,
  );
  assert.equal(
    (await request(`${activityPath(otherId)}/completion`, cookies[0], 'POST'))
      .status,
    404,
  );
  await prisma.classroom.update({
    where: { id: classroomId },
    data: { archivedAt: new Date() },
  });
  assert.equal((await request(activityPath(codingId), cookies[0])).status, 404);
  await prisma.classroom.update({
    where: { id: classroomId },
    data: { archivedAt: null },
  });
  assert.equal((await request(activityPath(codingId), cookies[0])).status, 200);
  await prisma.classroom.create({
    data: {
      id: secondClassroomId,
      mentorId: users[2],
      name: 'Outra turma de teste',
    },
  });
  await prisma.classroomMember.create({
    data: { classroomId: secondClassroomId, userId: users[0] },
  });
  await prisma.classroomAssignment.create({
    data: { classroomId: secondClassroomId, activityId: codingId },
  });
  await prisma.classroomMember.delete({
    where: { classroomId_userId: { classroomId, userId: users[0] } },
  });
  assert.equal((await request(activityPath(codingId), cookies[0])).status, 200);
  assert.equal((await request(activityPath(theoryId), cookies[0])).status, 404);
  await prisma.classroomMember.delete({
    where: {
      classroomId_userId: { classroomId: secondClassroomId, userId: users[0] },
    },
  });
  for (const path of [
    activityPath(codingId),
    `${activityPath(codingId)}/draft`,
    `${activityPath(codingId)}/submissions`,
    `${activityPath(theoryId)}/completion`,
  ])
    assert.equal((await request(path, cookies[0])).status, 404);
  assert.equal(
    (
      await request(
        `${activityPath(codingId)}/submissions/${submission.id}/queue`,
        cookies[0],
        'POST',
      )
    ).status,
    404,
  );
  assert.equal(
    (
      await request(
        `${activityPath(codingId)}/submissions`,
        cookies[0],
        'POST',
        {
          requestKey: key,
          sourceCode: 'código privado',
          contentVersion: content.contentVersion,
        },
      )
    ).status,
    404,
  );
  const history = (await (
    await request('/api/progress/history', cookies[0])
  ).json()) as {
    items: { activityTitle: string; activityId: string | null }[];
  };
  assert.ok(
    history.items.some(
      (item) =>
        item.activityTitle === 'Teoria atribuída' && item.activityId === null,
    ),
  );
  assert.ok(
    history.items.some(
      (item) =>
        item.activityTitle === 'Código atribuído' && item.activityId === null,
    ),
  );
  assert.equal(
    (
      await request('/api/plans/learning-test', cookies[0], 'PUT', {
        plan: 'ESTUDANTE',
      })
    ).status,
    200,
  );
  assert.equal((await request(activityPath(otherId), cookies[0])).status, 200);
  assert.equal(
    (await request(`${activityPath(codingId)}/draft`, cookies[0])).status,
    200,
  );
  assert.equal(
    (
      await request('/api/plans/learning-test', cookies[0], 'PUT', {
        plan: 'ACADEMICO',
      })
    ).status,
    200,
  );
  assert.equal((await request('/api/classrooms', cookies[0])).status, 200);
  assert.equal(
    (
      await request('/api/plans/learning-test', cookies[0], 'PUT', {
        plan: 'ENTUSIASTA',
      })
    ).status,
    200,
  );
  assert.equal((await request(activityPath(otherId), cookies[0])).status, 404);
  assert.equal((await request('/api/classrooms', cookies[0])).status, 403);
});

test('Entusiasta acumula progresso e recompensas privadas e a troca de plano libera a visualização', async () => {
  const cookie = cookies[1];
  const id = randomUUID();
  for (const path of [
    '/api/assessments',
    '/api/assessment-runs',
    `/api/assessment-runs/${id}`,
    '/api/achievements',
    '/api/achievements/catalog',
  ]) {
    assert.equal((await request(path, cookie)).status, 403);
  }
  for (const path of [
    `/api/assessments/${id}/runs`,
    `/api/assessment-runs/${id}/finish`,
  ]) {
    assert.equal((await request(path, cookie, 'POST')).status, 403);
  }
  assert.equal(
    (
      await request('/api/classrooms', cookie, 'POST', {
        name: 'Turma bloqueada',
      })
    ).status,
    403,
  );
  assert.equal((await request('/api/classrooms/enrolled', cookie)).status, 200);
  const theory = await prisma.activity.findFirstOrThrow({
    where: { trackId, position: 1 },
  });
  assert.equal(
    (await request(`${activityPath(theory.id)}/completion`, cookie, 'POST'))
      .status,
    201,
  );
  assert.equal((await request('/api/progress', cookie)).status, 200);
  assert.ok(
    await prisma.userAchievement.findUnique({
      where: { userId_key: { userId: users[1], key: 'FIRST_ACTIVITY' } },
    }),
  );
  assert.ok(
    await prisma.challengeXpAward.findUnique({
      where: { userId_key: { userId: users[1], key: 'general:basics:debut' } },
    }),
  );
  const restricted = await (
    await request('/api/challenges/journey', cookie)
  ).json();
  assert.equal(restricted.daily.length, 3);
  assert.equal(restricted.general, null);
  assert.deepEqual(restricted.dailyMedals, []);
  try {
    assert.equal(
      (
        await request('/api/plans/learning-test', cookie, 'PUT', {
          plan: 'ESTUDANTE',
        })
      ).status,
      200,
    );
    const unlocked = await (
      await request('/api/challenges/journey', cookie)
    ).json();
    assert.deepEqual(unlocked.daily, restricted.daily);
    assert.equal(unlocked.general[0].challenges[0].completed, true);
    const gallery = await (
      await request('/api/achievements/catalog', cookie)
    ).json();
    assert.equal(
      gallery.find(({ key }: { key: string }) => key === 'FIRST_ACTIVITY')
        .earned,
      true,
    );
    assert.equal((await request('/api/assessments', cookie)).status, 200);
  } finally {
    await request('/api/plans/learning-test', cookie, 'PUT', {
      plan: 'ENTUSIASTA',
    });
  }
});

test('remoção de vínculo e troca de plano aguardam operações autorizadas em andamento', async () => {
  const access = app.get(ContentAccessService);
  async function verify(activityId: string, revoke: () => Promise<unknown>) {
    let resume!: () => void;
    let observed!: () => void;
    const ready = new Promise<void>((resolve) => {
      observed = resolve;
    });
    const gate = new Promise<void>((resolve) => {
      resume = resolve;
    });
    const reading = prisma.$transaction(async (tx) => {
      await access.require(users[0], trackId, activityId, tx);
      observed();
      await gate;
    });
    let revoked = false;
    try {
      await Promise.race([
        ready,
        new Promise<never>((_, reject) => {
          const timer = setTimeout(
            () => reject(new Error('Autorização não iniciou.')),
            3000,
          );
          timer.unref();
        }),
      ]);
      const pending = revoke().then(() => {
        revoked = true;
      });
      await new Promise((resolve) => setTimeout(resolve, 100));
      assert.equal(revoked, false);
      resume();
      await reading;
      await pending;
      assert.equal(
        (await request(activityPath(activityId), cookies[0])).status,
        404,
      );
    } finally {
      resume();
      await reading;
    }
  }
  await prisma.classroomMember.create({
    data: { classroomId, userId: users[0] },
  });
  await verify(codingId, () =>
    prisma.classroomMember.delete({
      where: { classroomId_userId: { classroomId, userId: users[0] } },
    }),
  );
  await prisma.user.update({
    where: { id: users[0] },
    data: { studentTestActive: true },
  });
  await verify(otherId, () =>
    prisma.user.update({
      where: { id: users[0] },
      data: { studentTestActive: false },
    }),
  );
});

test('planos simulados não concedem acesso fora do ambiente local', async () => {
  assert.equal(
    (
      await request('/api/plans/learning-test', cookies[0], 'PUT', {
        plan: 'ESTUDANTE',
      })
    ).status,
    200,
  );
  assert.deepEqual(
    await (await request('/api/plans/learning-test', cookies[1])).json(),
    { available: true, plan: 'ENTUSIASTA' },
  );
  const previous = process.env.NODE_ENV;
  try {
    process.env.NODE_ENV = 'production';
    assert.deepEqual(
      await (await request('/api/plans/learning-test', cookies[0])).json(),
      { available: false, plan: 'ENTUSIASTA' },
    );
    assert.equal(
      (
        await request('/api/plans/learning-test', cookies[0], 'PUT', {
          plan: 'ACADEMICO',
        })
      ).status,
      403,
    );
    assert.equal(
      (await request(activityPath(otherId), cookies[0])).status,
      404,
    );
  } finally {
    if (previous === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previous;
  }
});

test('consulta iniciada durante remoção concorrente não recupera o acesso revogado', async () => {
  await prisma.user.update({
    where: { id: users[0] },
    data: { studentTestActive: false, academicTestActive: false },
  });
  await prisma.classroomMember.create({
    data: { classroomId, userId: users[0] },
  });
  let deleted!: () => void;
  let commit!: () => void;
  const ready = new Promise<void>((resolve) => {
    deleted = resolve;
  });
  const gate = new Promise<void>((resolve) => {
    commit = resolve;
  });
  const removal = prisma.$transaction(async (tx) => {
    await tx.classroomMember.delete({
      where: { classroomId_userId: { classroomId, userId: users[0] } },
    });
    deleted();
    await gate;
  });
  try {
    await ready;
    const response = request(activityPath(codingId), cookies[0]);
    await new Promise((resolve) => setTimeout(resolve, 100));
    commit();
    await removal;
    assert.equal((await response).status, 404);
  } finally {
    commit();
    await removal;
  }
});
