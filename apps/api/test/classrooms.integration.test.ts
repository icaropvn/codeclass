import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import { createApp } from '../src/create-app';
import { PrismaService } from '../src/platform/database/prisma.service';
import { MailService } from '../src/modules/auth/infrastructure/mail.service';
import { ClassroomsService } from '../src/modules/classrooms/application/classrooms.service';
import { PlansService } from '../src/modules/plans/application/plans.service';

let app: Awaited<ReturnType<typeof createApp>>;
let prisma: PrismaService;
let base: string;
const origin = 'http://127.0.0.1:5173';
const users = [randomUUID(), randomUUID(), randomUUID()];
const cookies = users.map(
  () => 'codeclass_session=' + randomBytes(32).toString('base64url'),
);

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
      name: 'Mentor',
      email: `${id}@example.test`,
      passwordHash: 'fixture',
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
});

after(async () => {
  if (prisma) {
    await prisma.classroom.deleteMany({ where: { mentorId: { in: users } } });
    await prisma.user.deleteMany({ where: { id: { in: users } } });
  }
  if (app) await app.close();
});

function list(cookie: string) {
  return fetch(`${base}/api/classrooms`, { headers: { cookie } });
}
function create(cookie: string, body: unknown, requestOrigin = origin) {
  return fetch(`${base}/api/classrooms`, {
    method: 'POST',
    headers: {
      cookie,
      origin: requestOrigin,
      'content-type': 'application/json',
    },
    body: JSON.stringify(body),
  });
}
function setPlan(cookie: string, active: boolean) {
  return fetch(`${base}/api/plans/academic-test`, {
    method: 'PUT',
    headers: { cookie, origin, 'content-type': 'application/json' },
    body: JSON.stringify({ active }),
  });
}

test('apenas mentor com plano ativo cria e consulta suas turmas', async () => {
  assert.equal((await list('')).status, 401);
  assert.equal((await create('', { name: 'Turma' })).status, 401);
  assert.equal((await list(cookies[0])).status, 403);
  assert.equal((await create(cookies[0], { name: 'Turma' })).status, 403);
  assert.equal((await setPlan(cookies[0], true)).status, 200);
  assert.equal((await setPlan(cookies[1], true)).status, 200);
  assert.equal(
    (await create(cookies[0], { name: 'Turma' }, 'https://atacante.example'))
      .status,
    403,
  );
  assert.equal((await create(cookies[0], { name: '   ' })).status, 400);
  assert.equal(
    (await create(cookies[0], { name: 'Turma', mentorId: users[1] })).status,
    400,
  );
  const created = await create(cookies[0], { name: '  Turma A  ' });
  assert.equal(created.status, 201);
  assert.equal(created.headers.get('cache-control'), 'no-store');
  const classroom = (await created.json()) as { id: string; name: string };
  assert.equal(classroom.name, 'Turma A');
  const rename = (cookie: string, name: string) =>
    fetch(`${base}/api/classrooms/${classroom.id}`, {
      method: 'PATCH',
      headers: { cookie, origin, 'content-type': 'application/json' },
      body: JSON.stringify({ name }),
    });
  assert.equal((await rename(cookies[1], 'Não autorizado')).status, 404);
  assert.equal((await rename(cookies[0], '  ')).status, 400);
  assert.equal(
    ((await (await rename(cookies[0], ' Turma B ')).json()) as { name: string })
      .name,
    'Turma B',
  );
  assert.deepEqual(
    ((await (await list(cookies[0])).json()) as Array<{ id: string }>).map(
      (x) => x.id,
    ),
    [classroom.id],
  );
  assert.deepEqual(await (await list(cookies[1])).json(), []);
  assert.equal((await setPlan(cookies[0], false)).status, 200);
  assert.equal((await list(cookies[0])).status, 403);
  assert.equal((await create(cookies[0], { name: 'Outra' })).status, 403);
  assert.equal((await rename(cookies[0], 'Bloqueada')).status, 403);
  assert.equal((await setPlan(cookies[0], true)).status, 200);
  assert.equal(
    ((await (await list(cookies[0])).json()) as Array<{ id: string }>)[0].id,
    classroom.id,
  );
});

test('convites são privados, substituídos, expiram e exigem conta e plano corretos', async () => {
  const mail = app.get(MailService);
  const original = mail.sendClassroomInvitation.bind(mail);
  const sent: string[] = [];
  let sendOk = true;
  mail.sendClassroomInvitation = async (_email, token) => {
    sent.push(token);
    return sendOk;
  };
  try {
    const classroom = await prisma.classroom.findFirstOrThrow({
      where: { mentorId: users[0] },
    });
    const invite = (
      cookie: string,
      email: string,
      classroomId = classroom.id,
    ) =>
      fetch(`${base}/api/classrooms/${classroomId}/invitations`, {
        method: 'POST',
        headers: { cookie, origin, 'content-type': 'application/json' },
        body: JSON.stringify({ email }),
      });
    const accept = (cookie: string, token: string) =>
      fetch(`${base}/api/classrooms/invitations/accept`, {
        method: 'POST',
        headers: { cookie, origin, 'content-type': 'application/json' },
        body: JSON.stringify({ token }),
      });
    const enrolled = (cookie: string) =>
      fetch(`${base}/api/classrooms/enrolled`, { headers: { cookie } });
    const email = `${users[1]}@example.test`;
    assert.equal((await invite(cookies[2], email)).status, 403);
    await setPlan(cookies[2], true);
    assert.equal((await invite(cookies[2], email)).status, 404);
    assert.equal((await invite(cookies[0], email.toUpperCase())).status, 201);
    const first = sent.at(-1)!;
    const saved = await prisma.classroomInvitation.findFirstOrThrow({
      where: { classroomId: classroom.id },
    });
    assert.notEqual(saved.tokenHash, first);
    assert.ok(saved.expiresAt.getTime() - Date.now() > 6 * 24 * 60 * 60 * 1000);
    assert.equal((await invite(cookies[0], email)).status, 201);
    const second = sent.at(-1)!;
    assert.notEqual(first, second);
    assert.equal((await accept(cookies[1], first)).status, 400);
    assert.equal((await accept(cookies[2], second)).status, 400);
    await prisma.classroomInvitation.updateMany({
      where: { classroomId: classroom.id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    assert.equal((await accept(cookies[1], second)).status, 400);
    assert.equal((await invite(cookies[0], email)).status, 201);
    const third = sent.at(-1)!;
    await setPlan(cookies[0], false);
    assert.equal((await accept(cookies[1], third)).status, 403);
    await setPlan(cookies[0], true);
    const responses = await Promise.all([
      accept(cookies[1], third),
      accept(cookies[1], third),
    ]);
    assert.deepEqual(
      responses.map((response) => response.status).sort(),
      [201, 400],
    );
    const members = (cookie: string) =>
      fetch(`${base}/api/classrooms/${classroom.id}/members`, {
        headers: { cookie },
      });
    assert.equal((await members(cookies[2])).status, 404);
    assert.deepEqual(
      ((await (await members(cookies[0])).json()) as Array<{ id: string }>).map(
        (member) => member.id,
      ),
      [users[1]],
    );
    await setPlan(cookies[0], false);
    assert.equal((await members(cookies[0])).status, 403);
    assert.equal(
      ((await (await enrolled(cookies[1])).json()) as Array<{ id: string }>)[0]
        .id,
      classroom.id,
    );
    await setPlan(cookies[0], true);
    sendOk = false;
    assert.equal(
      (await invite(cookies[0], `${users[2]}@example.test`)).status,
      503,
    );
    assert.equal((await accept(cookies[2], sent.at(-1)!)).status, 400);
  } finally {
    mail.sendClassroomInvitation = original;
  }
});

test('atribuições respeitam acesso, prazo e conclusão anterior ou tardia', async () => {
  const trackId = randomUUID();
  const ids = [randomUUID(), randomUUID(), randomUUID()];
  const classroom = await prisma.classroom.findFirstOrThrow({
    where: { mentorId: users[0] },
  });
  const assignments = (cookie: string) =>
    fetch(`${base}/api/classrooms/${classroom.id}/assignments`, {
      headers: { cookie },
    });
  const assign = (cookie: string, activityId: string, dueAt: string | null) =>
    fetch(`${base}/api/classrooms/${classroom.id}/assignments`, {
      method: 'POST',
      headers: { cookie, origin, 'content-type': 'application/json' },
      body: JSON.stringify({ activityId, dueAt }),
    });
  await prisma.learningTrack.create({
    data: {
      id: trackId,
      slug: trackId,
      title: 'Trilha teste',
      description: 'Teste',
      position: 281923,
      published: true,
    },
  });
  try {
    await prisma.activity.createMany({
      data: ids.map((id, index) => ({
        id,
        trackId,
        slug: id,
        title: `Atividade ${index}`,
        content: 'Teste',
        kind: 'THEORY',
        position: index + 1,
        published: true,
      })),
    });
    await prisma.activityCompletion.createMany({
      data: [
        {
          userId: users[1],
          activityId: ids[0],
          activityTitle: 'Atividade 0',
          trackTitle: 'Trilha teste',
          xp: 10,
          points: 10,
          completedAt: new Date('2026-01-01T10:00:00.000Z'),
        },
        {
          userId: users[1],
          activityId: ids[1],
          activityTitle: 'Atividade 1',
          trackTitle: 'Trilha teste',
          xp: 10,
          points: 10,
          completedAt: new Date('2026-01-03T10:00:00.000Z'),
        },
      ],
    });
    const due = '2026-01-02T23:59:59.999+00:00';
    await setPlan(cookies[1], false);
    assert.equal((await assign(cookies[2], ids[0], due)).status, 404);
    assert.equal((await assign(cookies[1], ids[0], due)).status, 403);
    assert.equal(
      (await assign(cookies[0], ids[0], '2026-01-02T10:00:00.000Z')).status,
      400,
    );
    assert.equal((await assign(cookies[0], ids[0], due)).status, 201);
    assert.equal((await assign(cookies[0], ids[0], null)).status, 409);
    assert.equal((await assign(cookies[0], ids[1], due)).status, 201);
    assert.equal((await assign(cookies[0], ids[2], null)).status, 201);
    assert.equal((await assignments(cookies[2])).status, 404);
    const rows = (await (await assignments(cookies[1])).json()) as Array<{
      activityId: string | null;
      completedAt: string | null;
      late: boolean;
      dueAt: string | null;
    }>;
    assert.equal(rows.length, 3);
    const before = rows.find((item) => item.activityId === ids[0])!;
    const after = rows.find((item) => item.activityId === ids[1])!;
    const pending = rows.find((item) => item.activityId === ids[2])!;
    assert.equal(before.dueAt, '2026-01-02T23:59:59.999Z');
    assert.equal(before.late, false);
    assert.ok(before.completedAt);
    assert.equal(after.late, true);
    assert.equal(pending.completedAt, null);
    const performance = (cookie: string, studentId: string) =>
      fetch(
        `${base}/api/classrooms/${classroom.id}/members/${studentId}/performance`,
        { headers: { cookie } },
      );
    assert.equal((await performance(cookies[2], users[1])).status, 404);
    assert.equal((await performance(cookies[0], users[2])).status, 404);
    assert.deepEqual(
      await (await performance(cookies[0], users[1])).json(),
      rows,
    );
    await prisma.activityCompletion.create({
      data: {
        userId: users[2],
        activityId: ids[2],
        activityTitle: 'Atividade 2',
        trackTitle: 'Trilha teste',
        xp: 10,
        points: 10,
      },
    });
    const collective = (cookie: string) =>
      fetch(`${base}/api/classrooms/${classroom.id}/summary`, {
        headers: { cookie },
      });
    assert.equal((await collective(cookies[2])).status, 404);
    const summary = (await (await collective(cookies[0])).json()) as Array<{
      activityTitle: string;
      studentCount: number;
      completedCount: number;
    }>;
    assert.equal(summary.length, 3);
    assert.equal(
      summary.find((item) => item.activityTitle === 'Atividade 0')!
        .completedCount,
      1,
    );
    assert.equal(
      summary.find((item) => item.activityTitle === 'Atividade 1')!
        .completedCount,
      1,
    );
    assert.equal(
      summary.find((item) => item.activityTitle === 'Atividade 2')!
        .completedCount,
      0,
    );
    assert.ok(summary.every((item) => item.studentCount === 1));
    const assignment = await prisma.classroomAssignment.findFirstOrThrow({
      where: { classroomId: classroom.id, activityId: ids[0] },
    });
    const member = await prisma.classroomMember.findFirstOrThrow({
      where: { classroomId: classroom.id, userId: users[1] },
    });
    const afterCutoff = new Date(
      Math.max(member.joinedAt.getTime(), assignment.createdAt.getTime()) +
        1000,
    );
    await prisma.classroomMember.update({
      where: { id: member.id },
      data: { joinedAt: new Date(afterCutoff.getTime() - 1) },
    });
    const attemptsData = Array.from({ length: 23 }, () => ({
      userId: users[1],
      activityId: ids[0],
      requestKey: randomUUID(),
      sourceCode: 'CODIGO_PRIVADO',
      activityTitle: 'Atividade 0',
      trackTitle: 'Trilha teste',
      status: 'WRONG_ANSWER' as const,
      createdAt: afterCutoff,
    }));
    await prisma.submission.createMany({
      data: [
        ...attemptsData,
        {
          ...attemptsData[0],
          requestKey: randomUUID(),
          createdAt: new Date(member.joinedAt.getTime() - 1000),
        },
        {
          ...attemptsData[0],
          requestKey: randomUUID(),
          createdAt: new Date(assignment.createdAt.getTime() - 1),
        },
        {
          ...attemptsData[0],
          requestKey: randomUUID(),
          createdAt: new Date(afterCutoff.getTime() - 500),
        },
      ],
    });
    const attempts = (
      cookie: string,
      studentId: string,
      assignmentId: string,
      cursor = '',
    ) =>
      fetch(
        `${base}/api/classrooms/${classroom.id}/members/${studentId}/assignments/${assignmentId}/attempts${cursor ? `?cursor=${cursor}` : ''}`,
        { headers: { cookie } },
      );
    assert.equal(
      (await attempts(cookies[2], users[1], assignment.id)).status,
      404,
    );
    assert.equal(
      (await attempts(cookies[0], users[2], assignment.id)).status,
      404,
    );
    assert.equal(
      (await attempts(cookies[0], users[1], randomUUID())).status,
      404,
    );
    const response = await attempts(cookies[0], users[1], assignment.id);
    const text = await response.text();
    assert.ok(!text.includes('CODIGO_PRIVADO'));
    const page = JSON.parse(text) as {
      items: Array<{ id: string; status: string }>;
      nextCursor: string | null;
    };
    assert.equal(page.items.length, 20);
    assert.ok(page.nextCursor);
    assert.ok(page.items.every((item) => item.status === 'WRONG_ANSWER'));
    const next = (await (
      await attempts(cookies[0], users[1], assignment.id, page.nextCursor!)
    ).json()) as typeof page;
    assert.equal(next.items.length, 3);
    assert.equal(next.nextCursor, null);
    assert.equal(
      new Set([...page.items, ...next.items].map((item) => item.id)).size,
      23,
    );
    assert.equal(
      (await attempts(cookies[0], users[1], assignment.id, randomUUID()))
        .status,
      400,
    );
    await setPlan(cookies[0], false);
    assert.equal((await collective(cookies[0])).status, 403);
    assert.equal(
      (await attempts(cookies[0], users[1], assignment.id)).status,
      403,
    );
    assert.equal((await performance(cookies[0], users[1])).status, 403);
    assert.equal((await assignments(cookies[0])).status, 403);
    assert.equal((await assignments(cookies[1])).status, 200);
    await prisma.activity.update({
      where: { id: ids[0] },
      data: { published: false },
    });
    const updated = (await (
      await assignments(cookies[1])
    ).json()) as typeof rows;
    const hidden = updated.find((item) => item.activityId === null)!;
    assert.ok(hidden.completedAt);
  } finally {
    await setPlan(cookies[0], true);
    await prisma.submission.deleteMany({ where: { activityId: { in: ids } } });
    await prisma.classroomAssignment.deleteMany({
      where: { activityId: { in: ids } },
    });
    await prisma.activityCompletion.deleteMany({
      where: { activityId: { in: ids } },
    });
    await prisma.activity.deleteMany({ where: { trackId } });
    await prisma.learningTrack.deleteMany({ where: { id: trackId } });
  }
});

for (const view of ['aluno', 'mentor'] as const) {
  test(`consulta de atribuições do ${view} não mistura dados após remoção concorrente`, async () => {
    const trackId = randomUUID();
    const activityId = randomUUID();
    const classroom = await prisma.classroom.create({
      data: { name: 'Turma concorrente', mentorId: users[0] },
    });
    let resume!: () => void;
    let observed!: () => void;
    const paused = new Promise<void>((resolve) => (resume = resolve));
    const checked = new Promise<void>((resolve) => (observed = resolve));
    let pending: ReturnType<ClassroomsService['assignments']> | undefined;
    try {
      assert.equal((await setPlan(cookies[0], true)).status, 200);
      await prisma.learningTrack.create({
        data: {
          id: trackId,
          slug: trackId,
          title: 'Trilha concorrente',
          description: 'Teste',
          position: view === 'aluno' ? 281926 : 281927,
          published: true,
        },
      });
      await prisma.activity.create({
        data: {
          id: activityId,
          trackId,
          slug: activityId,
          title: 'Atividade concorrente',
          content: 'Teste',
          kind: 'THEORY',
          position: 1,
          published: true,
        },
      });
      await prisma.classroomMember.create({
        data: { classroomId: classroom.id, userId: users[1] },
      });
      await prisma.classroomAssignment.create({
        data: { classroomId: classroom.id, activityId },
      });
      const intercepted = prisma.$extends({
        query: {
          classroom: {
            async findFirst({ args, query }) {
              const result = await query(args);
              observed();
              await paused;
              return result;
            },
          },
        },
      });
      const reader = new ClassroomsService(
        intercepted as unknown as PrismaService,
        app.get(PlansService),
        app.get(MailService),
      );
      const read = (service: ClassroomsService) =>
        view === 'aluno'
          ? service.assignments(users[1], classroom.id)
          : service.performance(users[0], classroom.id, users[1]);
      pending = read(reader);
      await checked;
      await app
        .get(ClassroomsService)
        .removeMember(users[0], classroom.id, users[1]);
      await prisma.activityCompletion.create({
        data: {
          userId: users[1],
          activityId,
          activityTitle: 'Atividade concorrente',
          trackTitle: 'Trilha concorrente',
          xp: 10,
          points: 10,
        },
      });
      resume();
      const rows = await pending;
      assert.equal(rows.length, 1);
      assert.equal(rows[0].completedAt, null);
      await assert.rejects(read(app.get(ClassroomsService)), { status: 404 });
    } finally {
      resume();
      await pending?.catch(() => undefined);
      await prisma.classroom.deleteMany({ where: { id: classroom.id } });
      await prisma.activityCompletion.deleteMany({ where: { activityId } });
      await prisma.activity.deleteMany({ where: { id: activityId } });
      await prisma.learningTrack.deleteMany({ where: { id: trackId } });
    }
  });
}

test('consulta de tentativas mantém retrato consistente durante o arquivamento', async () => {
  const trackId = randomUUID();
  const activityId = randomUUID();
  const past = new Date(Date.now() - 60_000);
  const classroom = await prisma.classroom.create({
    data: { name: 'Turma concorrente', mentorId: users[0] },
  });
  let resume!: () => void;
  let observed!: () => void;
  const paused = new Promise<void>((resolve) => (resume = resolve));
  const checked = new Promise<void>((resolve) => (observed = resolve));
  let pending: ReturnType<ClassroomsService['attempts']> | undefined;
  try {
    await setPlan(cookies[0], true);
    await prisma.learningTrack.create({
      data: {
        id: trackId,
        slug: trackId,
        title: 'Trilha concorrente',
        description: 'Teste',
        position: 281925,
        published: true,
      },
    });
    await prisma.activity.create({
      data: {
        id: activityId,
        trackId,
        slug: activityId,
        title: 'Atividade concorrente',
        content: 'Teste',
        kind: 'CODING',
        position: 1,
        published: true,
      },
    });
    await prisma.classroomMember.create({
      data: { classroomId: classroom.id, userId: users[1], joinedAt: past },
    });
    const assignment = await prisma.classroomAssignment.create({
      data: { classroomId: classroom.id, activityId, createdAt: past },
    });
    const submission = await prisma.submission.create({
      data: {
        userId: users[1],
        activityId,
        requestKey: randomUUID(),
        sourceCode: 'código privado',
        activityTitle: 'Atividade concorrente',
        trackTitle: 'Trilha concorrente',
        status: 'QUEUED',
        createdAt: new Date(Date.now() - 1000),
      },
    });
    const intercepted = prisma.$extends({
      query: {
        classroomAssignment: {
          async findFirst({ args, query }) {
            const result = await query(args);
            observed();
            await paused;
            return result;
          },
        },
      },
    });
    const reader = new ClassroomsService(
      intercepted as unknown as PrismaService,
      app.get(PlansService),
      app.get(MailService),
    );
    pending = reader.attempts(users[0], classroom.id, users[1], assignment.id);
    await checked;
    await app.get(ClassroomsService).setArchived(users[0], classroom.id, true);
    await prisma.submission.update({
      where: { id: submission.id },
      data: { status: 'ACCEPTED' },
    });
    resume();
    const page = await pending;
    assert.deepEqual(
      page.items.map((item) => item.status),
      ['QUEUED'],
    );
    const archived = await app
      .get(ClassroomsService)
      .attempts(users[0], classroom.id, users[1], assignment.id);
    assert.deepEqual(
      archived.items.map((item) => item.status),
      ['QUEUED'],
    );

    const pausedAgain = new Promise<void>((resolve) => (resume = resolve));
    const checkedAgain = new Promise<void>((resolve) => (observed = resolve));
    const interceptedAgain = prisma.$extends({
      query: {
        classroomAssignment: {
          async findFirst({ args, query }) {
            const result = await query(args);
            observed();
            await pausedAgain;
            return result;
          },
        },
      },
    });
    const archivedReader = new ClassroomsService(
      interceptedAgain as unknown as PrismaService,
      app.get(PlansService),
      app.get(MailService),
    );
    pending = archivedReader.attempts(
      users[0],
      classroom.id,
      users[1],
      assignment.id,
    );
    await checkedAgain;
    await app.get(ClassroomsService).setArchived(users[0], classroom.id, false);
    resume();
    const restoredPage = await pending;
    assert.deepEqual(
      restoredPage.items.map((item) => item.status),
      ['QUEUED'],
    );
    const current = await app
      .get(ClassroomsService)
      .attempts(users[0], classroom.id, users[1], assignment.id);
    assert.deepEqual(
      current.items.map((item) => item.status),
      ['ACCEPTED'],
    );
  } finally {
    resume();
    await pending?.catch(() => undefined);
    await prisma.classroom.deleteMany({ where: { id: classroom.id } });
    await prisma.submission.deleteMany({ where: { activityId } });
    await prisma.activity.deleteMany({ where: { id: activityId } });
    await prisma.learningTrack.deleteMany({ where: { id: trackId } });
  }
});

test('arquivamento congela histórico e exclusão preserva progresso individual', async () => {
  const trackId = randomUUID();
  const activityId = randomUUID();
  const secondId = randomUUID();
  const classroom = await prisma.classroom.create({
    data: { name: 'Turma arquivada', mentorId: users[0] },
  });
  const token = randomBytes(32).toString('base64url');
  await prisma.learningTrack.create({
    data: {
      id: trackId,
      slug: trackId,
      title: 'Trilha original',
      description: 'Teste',
      position: 281924,
      published: true,
    },
  });
  try {
    await prisma.activity.createMany({
      data: [activityId, secondId].map((id, index) => ({
        id,
        trackId,
        slug: id,
        title: `Original ${index}`,
        content: 'Teste',
        kind: 'CODING' as const,
        position: index + 1,
        published: true,
      })),
    });
    const past = new Date(Date.now() - 60_000);
    await prisma.classroomMember.create({
      data: { classroomId: classroom.id, userId: users[1], joinedAt: past },
    });
    const assignment = await prisma.classroomAssignment.create({
      data: { classroomId: classroom.id, activityId, createdAt: past },
    });
    await prisma.classroomAssignment.create({
      data: {
        classroomId: classroom.id,
        activityId: secondId,
        createdAt: past,
      },
    });
    const submission = await prisma.submission.create({
      data: {
        userId: users[1],
        activityId,
        requestKey: randomUUID(),
        sourceCode: 'PRIVADO',
        activityTitle: 'Original 0',
        trackTitle: 'Trilha original',
        status: 'QUEUED',
        createdAt: new Date(Date.now() - 1000),
      },
    });
    await prisma.classroomInvitation.create({
      data: {
        classroomId: classroom.id,
        email: `${users[2]}@example.test`,
        tokenHash: createHash('sha256').update(token).digest('hex'),
        expiresAt: new Date(Date.now() + 60_000),
      },
    });
    const archive = (cookie: string, archived: boolean) =>
      fetch(`${base}/api/classrooms/${classroom.id}/archive`, {
        method: 'PUT',
        headers: { cookie, origin, 'content-type': 'application/json' },
        body: JSON.stringify({ archived }),
      });
    const remove = (cookie: string) =>
      fetch(`${base}/api/classrooms/${classroom.id}`, {
        method: 'DELETE',
        headers: { cookie, origin },
      });
    const assignments = (cookie: string) =>
      fetch(`${base}/api/classrooms/${classroom.id}/assignments`, {
        headers: { cookie },
      });
    const attempts = () =>
      fetch(
        `${base}/api/classrooms/${classroom.id}/members/${users[1]}/assignments/${assignment.id}/attempts`,
        { headers: { cookie: cookies[0] } },
      );
    const collective = () =>
      fetch(`${base}/api/classrooms/${classroom.id}/summary`, {
        headers: { cookie: cookies[0] },
      });
    assert.equal((await archive(cookies[2], true)).status, 404);
    assert.equal((await remove(cookies[2])).status, 404);
    const result = await archive(cookies[0], true);
    assert.equal(result.status, 200);
    assert.ok(
      ((await result.json()) as { archivedAt: string | null }).archivedAt,
    );
    await prisma.submission.update({
      where: { id: submission.id },
      data: { status: 'ACCEPTED' },
    });
    await prisma.activity.update({
      where: { id: activityId },
      data: { title: 'Alterada' },
    });
    await prisma.learningTrack.update({
      where: { id: trackId },
      data: { title: 'Trilha alterada' },
    });
    await prisma.activityCompletion.create({
      data: {
        userId: users[1],
        activityId,
        activityTitle: 'Alterada',
        trackTitle: 'Trilha alterada',
        xp: 10,
        points: 10,
      },
    });
    await prisma.submission.create({
      data: {
        userId: users[1],
        activityId,
        requestKey: randomUUID(),
        sourceCode: 'NOVO_PRIVADO',
        activityTitle: 'Alterada',
        trackTitle: 'Trilha alterada',
        status: 'WRONG_ANSWER',
      },
    });
    const archivedRows = (await (
      await assignments(cookies[1])
    ).json()) as Array<{
      id: string;
      activityTitle: string;
      trackTitle: string;
      completedAt: string | null;
      activityId: string | null;
    }>;
    const archivedItem = archivedRows.find(
      (item) => item.id === assignment.id,
    )!;
    assert.equal(archivedItem.activityTitle, 'Original 0');
    assert.equal(archivedItem.trackTitle, 'Trilha original');
    assert.equal(archivedItem.completedAt, null);
    assert.equal(archivedItem.activityId, null);
    const archivedAttempts = (await (await attempts()).json()) as {
      items: Array<{ id: string; status: string }>;
    };
    assert.deepEqual(
      archivedAttempts.items.map((item) => [item.id, item.status]),
      [[submission.id, 'QUEUED']],
    );
    const archivedSummary = (await (await collective()).json()) as Array<{
      id: string;
      completedCount: number;
    }>;
    assert.equal(
      archivedSummary.find((item) => item.id === assignment.id)!.completedCount,
      0,
    );
    assert.equal(
      (
        await fetch(`${base}/api/classrooms/invitations/accept`, {
          method: 'POST',
          headers: {
            cookie: cookies[2],
            origin,
            'content-type': 'application/json',
          },
          body: JSON.stringify({ token }),
        })
      ).status,
      409,
    );
    assert.equal(
      (
        await fetch(`${base}/api/classrooms/${classroom.id}/assignments`, {
          method: 'POST',
          headers: {
            cookie: cookies[0],
            origin,
            'content-type': 'application/json',
          },
          body: JSON.stringify({ activityId, dueAt: null }),
        })
      ).status,
      409,
    );
    assert.equal((await archive(cookies[0], false)).status, 200);
    const liveRows = (await (
      await assignments(cookies[1])
    ).json()) as typeof archivedRows;
    assert.ok(liveRows.find((item) => item.id === assignment.id)!.completedAt);
    assert.equal(
      liveRows.find((item) => item.id === assignment.id)!.activityTitle,
      'Alterada',
    );
    assert.equal((await archive(cookies[0], true)).status, 200);
    const refrozen = (await (
      await attempts()
    ).json()) as typeof archivedAttempts;
    assert.equal(refrozen.items.length, 2);
    assert.equal(
      refrozen.items.find((item) => item.id === submission.id)!.status,
      'ACCEPTED',
    );
    const refrozenSummary = (await (
      await collective()
    ).json()) as typeof archivedSummary;
    assert.equal(
      refrozenSummary.find((item) => item.id === assignment.id)!.completedCount,
      1,
    );
    assert.equal((await remove(cookies[0])).status, 200);
    assert.equal(
      await prisma.activityCompletion.count({
        where: { userId: users[1], activityId },
      }),
      1,
    );
    assert.equal(
      await prisma.submission.count({
        where: { userId: users[1], activityId },
      }),
      2,
    );
  } finally {
    await prisma.classroom.deleteMany({ where: { id: classroom.id } });
    await prisma.submission.deleteMany({
      where: { activityId: { in: [activityId, secondId] } },
    });
    await prisma.activityCompletion.deleteMany({
      where: { activityId: { in: [activityId, secondId] } },
    });
    await prisma.activity.deleteMany({ where: { trackId } });
    await prisma.learningTrack.deleteMany({ where: { id: trackId } });
  }
});

test('remover aluno revoga acesso à turma e preserva seu progresso individual', async () => {
  const trackId = randomUUID();
  const activityId = randomUUID();
  const classroom = await prisma.classroom.create({
    data: { name: 'Remoção', mentorId: users[0] },
  });
  await prisma.learningTrack.create({
    data: {
      id: trackId,
      slug: trackId,
      title: 'Trilha',
      description: 'Teste',
      position: 281925,
      published: true,
    },
  });
  try {
    await prisma.activity.create({
      data: {
        id: activityId,
        trackId,
        slug: activityId,
        title: 'Atividade',
        content: 'Teste',
        kind: 'CODING',
        position: 1,
        published: true,
      },
    });
    await prisma.classroomMember.create({
      data: { classroomId: classroom.id, userId: users[1] },
    });
    await prisma.classroomAssignment.create({
      data: { classroomId: classroom.id, activityId },
    });
    await prisma.activityCompletion.create({
      data: {
        userId: users[1],
        activityId,
        activityTitle: 'Atividade',
        trackTitle: 'Trilha',
        xp: 10,
        points: 10,
      },
    });
    await prisma.submission.create({
      data: {
        userId: users[1],
        activityId,
        requestKey: randomUUID(),
        sourceCode: 'Teste',
        activityTitle: 'Atividade',
        trackTitle: 'Trilha',
      },
    });
    await prisma.classroomInvitation.create({
      data: {
        classroomId: classroom.id,
        email: `${users[1]}@example.test`,
        tokenHash: randomUUID(),
        expiresAt: new Date(Date.now() + 60_000),
      },
    });
    const remove = (cookie: string) =>
      fetch(`${base}/api/classrooms/${classroom.id}/members/${users[1]}`, {
        method: 'DELETE',
        headers: { cookie, origin },
      });
    const archive = (archived: boolean) =>
      fetch(`${base}/api/classrooms/${classroom.id}/archive`, {
        method: 'PUT',
        headers: {
          cookie: cookies[0],
          origin,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ archived }),
      });
    assert.equal((await remove('')).status, 401);
    assert.equal((await remove(cookies[2])).status, 404);
    assert.equal((await archive(true)).status, 200);
    assert.equal((await remove(cookies[0])).status, 409);
    assert.equal((await archive(false)).status, 200);
    assert.equal((await remove(cookies[0])).status, 200);
    assert.equal((await remove(cookies[0])).status, 404);
    assert.equal(
      (
        await fetch(`${base}/api/classrooms/${classroom.id}/assignments`, {
          headers: { cookie: cookies[1] },
        })
      ).status,
      404,
    );
    assert.equal(
      (
        await fetch(
          `${base}/api/classrooms/${classroom.id}/members/${users[1]}/performance`,
          { headers: { cookie: cookies[0] } },
        )
      ).status,
      404,
    );
    assert.equal(
      await prisma.classroomInvitation.count({
        where: { classroomId: classroom.id },
      }),
      0,
    );
    assert.equal(
      await prisma.activityCompletion.count({
        where: { userId: users[1], activityId },
      }),
      1,
    );
    assert.equal(
      await prisma.submission.count({
        where: { userId: users[1], activityId },
      }),
      1,
    );
  } finally {
    await prisma.classroom.deleteMany({ where: { id: classroom.id } });
    await prisma.submission.deleteMany({ where: { activityId } });
    await prisma.activityCompletion.deleteMany({ where: { activityId } });
    await prisma.activity.deleteMany({ where: { id: activityId } });
    await prisma.learningTrack.deleteMany({ where: { id: trackId } });
  }
});

test('média da turma dá o mesmo peso a cada aluno com resultado elegível e respeita acesso e arquivamento', async () => {
  const trackId = randomUUID();
  const activityId = randomUUID();
  const otherActivityId = randomUUID();
  const extraUserId = randomUUID();
  const past = new Date(Date.now() - 120_000);
  const recent = new Date(Date.now() - 60_000);
  const earlier = new Date(Date.now() - 180_000);
  await setPlan(cookies[0], true);
  await setPlan(cookies[2], true);
  const classroom = await prisma.classroom.create({
    data: { mentorId: users[0], name: 'Média' },
  });
  await prisma.user.create({
    data: {
      id: extraUserId,
      name: 'Sem tentativas',
      email: `${extraUserId}@example.test`,
      passwordHash: 'fixture',
    },
  });
  await prisma.learningTrack.create({
    data: {
      id: trackId,
      slug: trackId,
      title: 'Média',
      description: 'Teste',
      position: 283712,
      published: true,
    },
  });
  try {
    await prisma.activity.createMany({
      data: [activityId, otherActivityId].map((id, index) => ({
        id,
        trackId,
        slug: id,
        title: 'Código',
        content: 'Teste',
        kind: 'CODING' as const,
        position: index + 1,
        published: true,
      })),
    });
    await prisma.classroomMember.createMany({
      data: [users[1], users[2], extraUserId].map((userId) => ({
        classroomId: classroom.id,
        userId,
        joinedAt: past,
      })),
    });
    await prisma.classroomAssignment.create({
      data: { classroomId: classroom.id, activityId, createdAt: past },
    });
    const accuracy = (cookie: string) =>
      fetch(`${base}/api/classrooms/${classroom.id}/accuracy`, {
        headers: { cookie },
      });
    assert.equal((await accuracy('')).status, 401);
    assert.equal((await accuracy(cookies[2])).status, 404);
    const empty = await accuracy(cookies[0]);
    assert.equal(empty.headers.get('cache-control'), 'no-store');
    assert.deepEqual(await empty.json(), {
      studentCount: 0,
      accuracyPercent: null,
    });
    const submission = (
      userId: string,
      status:
        | 'ACCEPTED'
        | 'WRONG_ANSWER'
        | 'COMPILATION_ERROR'
        | 'TIME_LIMIT'
        | 'EXECUTOR_ERROR'
        | 'UNKNOWN'
        | 'QUEUED',
      createdAt = recent,
      id = activityId,
    ) => ({
      userId,
      activityId: id,
      requestKey: randomUUID(),
      sourceCode: 'PRIVADO',
      activityTitle: 'Código',
      trackTitle: 'Média',
      status,
      createdAt,
    });
    const queued = randomUUID();
    await prisma.submission.createMany({
      data: [
        submission(users[1], 'ACCEPTED'),
        submission(users[2], 'WRONG_ANSWER'),
        submission(users[2], 'COMPILATION_ERROR'),
        submission(users[2], 'TIME_LIMIT'),
        { ...submission(users[2], 'QUEUED'), id: queued },
        submission(users[2], 'EXECUTOR_ERROR'),
        submission(users[2], 'UNKNOWN'),
        submission(users[2], 'ACCEPTED', earlier),
        submission(users[2], 'ACCEPTED', recent, otherActivityId),
        submission(users[0], 'ACCEPTED'),
      ],
    });
    assert.deepEqual(await (await accuracy(cookies[0])).json(), {
      studentCount: 2,
      accuracyPercent: 50,
    });
    await setPlan(cookies[0], false);
    assert.equal((await accuracy(cookies[0])).status, 403);
    await setPlan(cookies[0], true);
    const archive = (archived: boolean) =>
      fetch(`${base}/api/classrooms/${classroom.id}/archive`, {
        method: 'PUT',
        headers: {
          cookie: cookies[0],
          origin,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ archived }),
      });
    assert.equal((await archive(true)).status, 200);
    await prisma.submission.update({
      where: { id: queued },
      data: { status: 'ACCEPTED' },
    });
    assert.deepEqual(await (await accuracy(cookies[0])).json(), {
      studentCount: 2,
      accuracyPercent: 50,
    });
    assert.equal((await archive(false)).status, 200);
    assert.deepEqual(await (await accuracy(cookies[0])).json(), {
      studentCount: 2,
      accuracyPercent: 62.5,
    });
    await prisma.classroomMember.deleteMany({
      where: { classroomId: classroom.id, userId: users[2] },
    });
    assert.deepEqual(await (await accuracy(cookies[0])).json(), {
      studentCount: 1,
      accuracyPercent: 100,
    });
  } finally {
    await prisma.classroom.deleteMany({ where: { id: classroom.id } });
    await prisma.submission.deleteMany({
      where: { activityId: { in: [activityId, otherActivityId] } },
    });
    await prisma.activity.deleteMany({ where: { trackId } });
    await prisma.learningTrack.deleteMany({ where: { id: trackId } });
    await prisma.user.deleteMany({ where: { id: extraUserId } });
  }
});

test('resumo informa percentual por atividade e preserva regras de vínculo e arquivamento', async () => {
  const trackId = randomUUID();
  const activityId = randomUUID();
  const extraUserId = randomUUID();
  const past = new Date(Date.now() - 120_000);
  const beforeAssignment = new Date(Date.now() - 180_000);
  await setPlan(cookies[0], true);
  await setPlan(cookies[2], true);
  const classroom = await prisma.classroom.create({
    data: { name: 'Conclusão', mentorId: users[0] },
  });
  try {
    await prisma.user.create({
      data: {
        id: extraUserId,
        name: 'Aluno',
        email: `${extraUserId}@example.test`,
        passwordHash: 'fixture',
      },
    });
    await prisma.learningTrack.create({
      data: {
        id: trackId,
        slug: trackId,
        title: 'Trilha',
        description: 'Teste',
        position: 281926,
        published: true,
      },
    });
    await prisma.activity.create({
      data: {
        id: activityId,
        trackId,
        slug: activityId,
        title: 'Atividade',
        content: 'Teste',
        kind: 'THEORY',
        position: 1,
        published: true,
      },
    });
    await prisma.classroomAssignment.create({
      data: { classroomId: classroom.id, activityId, createdAt: past },
    });
    const summary = (cookie: string) =>
      fetch(`${base}/api/classrooms/${classroom.id}/summary`, {
        headers: { cookie },
      });
    const read = async () =>
      (await (await summary(cookies[0])).json()) as Array<{
        completedCount: number;
        studentCount: number;
        completionPercent: number | null;
      }>;
    const archive = (archived: boolean) =>
      fetch(`${base}/api/classrooms/${classroom.id}/archive`, {
        method: 'PUT',
        headers: {
          cookie: cookies[0],
          origin,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ archived }),
      });
    assert.equal((await summary('')).status, 401);
    assert.equal((await summary(cookies[2])).status, 404);
    assert.deepEqual(
      (await read()).map(
        ({ completedCount, studentCount, completionPercent }) => [
          completedCount,
          studentCount,
          completionPercent,
        ],
      ),
      [[0, 0, null]],
    );
    await prisma.classroomMember.createMany({
      data: [users[1], users[2], extraUserId].map((userId) => ({
        classroomId: classroom.id,
        userId,
        joinedAt: past,
      })),
    });
    assert.equal((await read())[0].completionPercent, 0);
    const completion = (userId: string) => ({
      userId,
      activityId,
      activityTitle: 'Atividade',
      trackTitle: 'Trilha',
      xp: 10,
      points: 10,
      completedAt: beforeAssignment,
    });
    await prisma.activityCompletion.createMany({
      data: [completion(users[1]), completion(users[0])],
    });
    assert.deepEqual(
      (await read()).map(
        ({ completedCount, studentCount, completionPercent }) => [
          completedCount,
          studentCount,
          completionPercent,
        ],
      ),
      [[1, 3, 33.3]],
    );
    await setPlan(cookies[0], false);
    assert.equal((await summary(cookies[0])).status, 403);
    await setPlan(cookies[0], true);
    assert.equal((await archive(true)).status, 200);
    await prisma.activityCompletion.create({ data: completion(users[2]) });
    assert.equal((await read())[0].completionPercent, 33.3);
    assert.equal((await archive(false)).status, 200);
    assert.equal((await read())[0].completionPercent, 66.7);
    assert.equal(
      (
        await fetch(
          `${base}/api/classrooms/${classroom.id}/members/${users[2]}`,
          { method: 'DELETE', headers: { cookie: cookies[0], origin } },
        )
      ).status,
      200,
    );
    assert.equal((await read())[0].completionPercent, 50);
    await prisma.activityCompletion.create({ data: completion(extraUserId) });
    assert.equal((await read())[0].completionPercent, 100);
    await prisma.classroomMember.deleteMany({
      where: { classroomId: classroom.id },
    });
    assert.deepEqual(
      (await read()).map(
        ({ completedCount, studentCount, completionPercent }) => [
          completedCount,
          studentCount,
          completionPercent,
        ],
      ),
      [[0, 0, null]],
    );
  } finally {
    await setPlan(cookies[0], true);
    await prisma.classroom.deleteMany({ where: { id: classroom.id } });
    await prisma.activityCompletion.deleteMany({ where: { activityId } });
    await prisma.activity.deleteMany({ where: { id: activityId } });
    await prisma.learningTrack.deleteMany({ where: { id: trackId } });
    await prisma.user.deleteMany({ where: { id: extraUserId } });
  }
});

test('mentor consulta acerto por trilha apenas nas tentativas autorizadas, inclusive com turma arquivada', async () => {
  const tracks = [randomUUID(), randomUUID()];
  const activities = [randomUUID(), randomUUID(), randomUUID()];
  const past = new Date(Date.now() - 180_000);
  const assignedAt = new Date(Date.now() - 120_000);
  const beforeAssignment = new Date(Date.now() - 150_000);
  const beforeMembership = new Date(Date.now() - 240_000);
  const recent = new Date(Date.now() - 60_000);
  await setPlan(cookies[0], true);
  await setPlan(cookies[2], true);
  const classroom = await prisma.classroom.create({
    data: { mentorId: users[0], name: 'Acertos por trilha' },
  });
  try {
    for (const [index, id] of tracks.entries()) {
      await prisma.learningTrack.create({
        data: {
          id,
          slug: id,
          title: `Trilha ${index}`,
          description: 'Teste',
          position: 283720 + index,
          published: true,
        },
      });
    }
    await prisma.activity.createMany({
      data: activities.map((id, index) => ({
        id,
        trackId: tracks[index === 2 ? 1 : 0],
        slug: id,
        title: 'Código',
        content: 'Teste',
        kind: 'CODING' as const,
        position: index === 1 ? 2 : 1,
        published: true,
      })),
    });
    await prisma.classroomMember.create({
      data: { classroomId: classroom.id, userId: users[1], joinedAt: past },
    });
    await prisma.classroomAssignment.createMany({
      data: [activities[0], activities[2]].map((activityId) => ({
        classroomId: classroom.id,
        activityId,
        createdAt: assignedAt,
      })),
    });
    const results = (cookie: string, studentId = users[1]) =>
      fetch(
        `${base}/api/classrooms/${classroom.id}/members/${studentId}/track-accuracy`,
        { headers: { cookie } },
      );
    assert.equal((await results('')).status, 401);
    assert.equal((await results(cookies[2])).status, 404);
    assert.equal((await results(cookies[0], users[2])).status, 404);
    const empty = await results(cookies[0]);
    assert.equal(empty.headers.get('cache-control'), 'no-store');
    assert.deepEqual(await empty.json(), []);
    const makeSubmission = (
      activityId: string,
      status:
        | 'ACCEPTED'
        | 'WRONG_ANSWER'
        | 'COMPILATION_ERROR'
        | 'TIME_LIMIT'
        | 'UNKNOWN'
        | 'QUEUED'
        | 'EXECUTOR_ERROR',
      createdAt = recent,
      userId = users[1],
    ) => ({
      userId,
      activityId,
      status,
      createdAt,
      requestKey: randomUUID(),
      sourceCode: 'CÓDIGO PRIVADO',
      activityTitle: 'Código',
      trackTitle: 'Trilha',
    });
    const queued = randomUUID();
    await prisma.submission.createMany({
      data: [
        makeSubmission(activities[0], 'ACCEPTED'),
        makeSubmission(activities[0], 'WRONG_ANSWER'),
        makeSubmission(activities[0], 'COMPILATION_ERROR'),
        makeSubmission(activities[0], 'ACCEPTED', beforeAssignment),
        makeSubmission(activities[0], 'ACCEPTED', beforeMembership),
        makeSubmission(activities[0], 'ACCEPTED', recent, users[2]),
        makeSubmission(activities[1], 'ACCEPTED'),
        { ...makeSubmission(activities[2], 'QUEUED'), id: queued },
        makeSubmission(activities[2], 'TIME_LIMIT'),
        makeSubmission(activities[2], 'UNKNOWN'),
        makeSubmission(activities[2], 'EXECUTOR_ERROR'),
      ],
    });
    const response = await results(cookies[0]);
    const body = await response.text();
    assert.ok(!body.includes('CÓDIGO PRIVADO'));
    assert.deepEqual(JSON.parse(body), [
      {
        trackId: tracks[0],
        trackTitle: 'Trilha 0',
        attempts: 3,
        correct: 1,
        accuracyPercent: 33.3,
      },
      {
        trackId: tracks[1],
        trackTitle: 'Trilha 1',
        attempts: 1,
        correct: 0,
        accuracyPercent: 0,
      },
    ]);
    await setPlan(cookies[0], false);
    assert.equal((await results(cookies[0])).status, 403);
    await setPlan(cookies[0], true);
    const archive = (archived: boolean) =>
      fetch(`${base}/api/classrooms/${classroom.id}/archive`, {
        method: 'PUT',
        headers: {
          cookie: cookies[0],
          origin,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ archived }),
      });
    assert.equal((await archive(true)).status, 200);
    await prisma.submission.update({
      where: { id: queued },
      data: { status: 'ACCEPTED' },
    });
    await prisma.learningTrack.update({
      where: { id: tracks[1] },
      data: { title: 'Trilha alterada' },
    });
    assert.deepEqual(await (await results(cookies[0])).json(), [
      {
        trackId: null,
        trackTitle: 'Trilha 0',
        attempts: 3,
        correct: 1,
        accuracyPercent: 33.3,
      },
      {
        trackId: null,
        trackTitle: 'Trilha 1',
        attempts: 1,
        correct: 0,
        accuracyPercent: 0,
      },
    ]);
    assert.equal((await archive(false)).status, 200);
    assert.deepEqual(await (await results(cookies[0])).json(), [
      {
        trackId: tracks[0],
        trackTitle: 'Trilha 0',
        attempts: 3,
        correct: 1,
        accuracyPercent: 33.3,
      },
      {
        trackId: tracks[1],
        trackTitle: 'Trilha alterada',
        attempts: 2,
        correct: 1,
        accuracyPercent: 50,
      },
    ]);
    await prisma.activity.update({
      where: { id: activities[0] },
      data: { published: false },
    });
    const hidden = (await (await results(cookies[0])).json()) as Array<{
      trackTitle: string;
      trackId: string | null;
    }>;
    assert.equal(
      hidden.find((item) => item.trackTitle === 'Trilha 0')?.trackId,
      null,
    );
    assert.equal(
      (
        await fetch(
          `${base}/api/classrooms/${classroom.id}/members/${users[1]}`,
          { method: 'DELETE', headers: { cookie: cookies[0], origin } },
        )
      ).status,
      200,
    );
    assert.equal((await results(cookies[0])).status, 404);
  } finally {
    await setPlan(cookies[0], true);
    await prisma.classroom.deleteMany({ where: { id: classroom.id } });
    await prisma.submission.deleteMany({
      where: { activityId: { in: activities } },
    });
    await prisma.activity.deleteMany({ where: { id: { in: activities } } });
    await prisma.learningTrack.deleteMany({ where: { id: { in: tracks } } });
  }
});

test('mentor consulta contagens de resultados por atividade com recorte da turma e arquivamento', async () => {
  const trackId = randomUUID();
  const activities = [randomUUID(), randomUUID(), randomUUID()];
  const assignments = [randomUUID(), randomUUID()];
  const joinedAt = new Date(Date.now() - 180_000);
  const assignedAt = new Date(Date.now() - 120_000);
  const recent = new Date(Date.now() - 60_000);
  const pendingId = randomUUID();
  await setPlan(cookies[0], true);
  await setPlan(cookies[2], true);
  const classroom = await prisma.classroom.create({
    data: { mentorId: users[0], name: 'Resultados por atividade' },
  });
  try {
    await prisma.learningTrack.create({
      data: {
        id: trackId,
        slug: trackId,
        title: 'Trilha original',
        description: 'Teste',
        position: 283830,
        published: true,
      },
    });
    await prisma.activity.createMany({
      data: activities.map((id, index) => ({
        id,
        trackId,
        slug: id,
        title: `Atividade ${index}`,
        content: 'Teste',
        kind: 'CODING' as const,
        position: index + 1,
        published: true,
      })),
    });
    await prisma.classroomMember.createMany({
      data: [users[1], users[2]].map((userId) => ({
        classroomId: classroom.id,
        userId,
        joinedAt,
      })),
    });
    await prisma.classroomAssignment.createMany({
      data: assignments.map((id, index) => ({
        id,
        classroomId: classroom.id,
        activityId: activities[index],
        createdAt: assignedAt,
      })),
    });
    const results = (cookie: string) =>
      fetch(`${base}/api/classrooms/${classroom.id}/activity-results`, {
        headers: { cookie },
      });
    const individual = (cookie: string, studentId: string) =>
      fetch(
        `${base}/api/classrooms/${classroom.id}/members/${studentId}/activity-results`,
        {
          headers: { cookie },
        },
      );
    assert.equal((await results('')).status, 401);
    assert.equal((await results(cookies[2])).status, 404);
    assert.equal((await individual('', users[1])).status, 401);
    assert.equal((await individual(cookies[2], users[1])).status, 404);
    assert.equal((await individual(cookies[0], randomUUID())).status, 404);
    const individualEmpty = await individual(cookies[0], users[1]);
    assert.equal(individualEmpty.headers.get('cache-control'), 'no-store');
    const individualEmptyRows = (await individualEmpty.json()) as Array<{
      attemptCount: number;
      errorRatePercent: number | null;
      insufficientSample: boolean;
    }>;
    assert.equal(individualEmptyRows.length, 2);
    assert.ok(
      individualEmptyRows.every(
        (row) =>
          row.attemptCount === 0 &&
          row.errorRatePercent === null &&
          row.insufficientSample,
      ),
    );
    const empty = await results(cookies[0]);
    assert.equal(empty.headers.get('cache-control'), 'no-store');
    const emptyRows = (await empty.json()) as Array<{
      assignmentId: string;
      attemptCount: number;
      studentCount: number;
      errorRatePercent: number | null;
      insufficientSample: boolean;
    }>;
    assert.equal(emptyRows.length, 2);
    assert.ok(
      emptyRows.every(
        (row) =>
          row.attemptCount === 0 &&
          row.studentCount === 0 &&
          row.errorRatePercent === null &&
          row.insufficientSample,
      ),
    );

    const submission = (
      status:
        | 'ACCEPTED'
        | 'WRONG_ANSWER'
        | 'COMPILATION_ERROR'
        | 'RUNTIME_ERROR'
        | 'TIME_LIMIT'
        | 'UNKNOWN'
        | 'QUEUED'
        | 'EXECUTOR_ERROR',
      userId = users[1],
      activityId = activities[0],
      createdAt = recent,
    ) => ({
      userId,
      activityId,
      status,
      createdAt,
      requestKey: randomUUID(),
      sourceCode: 'CÓDIGO PRIVADO',
      activityTitle: 'Atividade',
      trackTitle: 'Trilha',
    });
    await prisma.submission.createMany({
      data: [
        submission('ACCEPTED'),
        submission('ACCEPTED', users[2]),
        submission('WRONG_ANSWER'),
        submission('COMPILATION_ERROR'),
        submission('RUNTIME_ERROR'),
        submission('TIME_LIMIT'),
        submission('UNKNOWN'),
        submission('EXECUTOR_ERROR'),
        { ...submission('QUEUED'), id: pendingId },
        submission('ACCEPTED', users[1], activities[2]),
        submission(
          'ACCEPTED',
          users[1],
          activities[0],
          new Date(Date.now() - 150_000),
        ),
        submission(
          'ACCEPTED',
          users[2],
          activities[0],
          new Date(Date.now() - 240_000),
        ),
        submission('ACCEPTED', users[0]),
      ],
    });
    const expected = {
      assignmentId: assignments[0],
      activityTitle: 'Atividade 0',
      trackTitle: 'Trilha original',
      studentCount: 2,
      attemptCount: 6,
      acceptedCount: 2,
      wrongAnswerCount: 1,
      compilationErrorCount: 1,
      runtimeErrorCount: 1,
      timeLimitCount: 1,
      errorRatePercent: 66.7,
      insufficientSample: true,
    };
    const response = await results(cookies[0]);
    const body = await response.text();
    assert.ok(!body.includes('CÓDIGO PRIVADO'));
    const rows = JSON.parse(body) as Array<{ assignmentId: string }>;
    assert.deepEqual(
      rows.find((row) => row.assignmentId === assignments[0]),
      expected,
    );
    const individualExpected = {
      assignmentId: assignments[0],
      activityTitle: 'Atividade 0',
      trackTitle: 'Trilha original',
      attemptCount: 5,
      acceptedCount: 1,
      wrongAnswerCount: 1,
      compilationErrorCount: 1,
      runtimeErrorCount: 1,
      timeLimitCount: 1,
      errorRatePercent: 80,
      insufficientSample: true,
    };
    const individualResponse = await individual(cookies[0], users[1]);
    const individualBody = await individualResponse.text();
    assert.ok(!individualBody.includes('CÓDIGO PRIVADO'));
    const individualRows = JSON.parse(individualBody) as Array<{
      assignmentId: string;
    }>;
    assert.deepEqual(
      individualRows.find((row) => row.assignmentId === assignments[0]),
      individualExpected,
    );
    const secondStudent = (await (
      await individual(cookies[0], users[2])
    ).json()) as Array<{
      assignmentId: string;
      attemptCount: number;
      errorRatePercent: number;
    }>;
    assert.equal(
      secondStudent.find((row) => row.assignmentId === assignments[0])
        ?.attemptCount,
      1,
    );
    assert.equal(
      secondStudent.find((row) => row.assignmentId === assignments[0])
        ?.errorRatePercent,
      0,
    );
    await setPlan(cookies[0], false);
    assert.equal((await results(cookies[0])).status, 403);
    assert.equal((await individual(cookies[0], users[1])).status, 403);
    await setPlan(cookies[0], true);

    const archive = (archived: boolean) =>
      fetch(`${base}/api/classrooms/${classroom.id}/archive`, {
        method: 'PUT',
        headers: {
          cookie: cookies[0],
          origin,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ archived }),
      });
    assert.equal((await archive(true)).status, 200);
    await prisma.submission.update({
      where: { id: pendingId },
      data: { status: 'ACCEPTED' },
    });
    await prisma.activity.update({
      where: { id: activities[0] },
      data: { title: 'Atividade alterada' },
    });
    const frozen = (await (await results(cookies[0])).json()) as Array<{
      assignmentId: string;
    }>;
    assert.deepEqual(
      frozen.find((row) => row.assignmentId === assignments[0]),
      expected,
    );
    const individualFrozen = (await (
      await individual(cookies[0], users[1])
    ).json()) as Array<{ assignmentId: string }>;
    assert.deepEqual(
      individualFrozen.find((row) => row.assignmentId === assignments[0]),
      individualExpected,
    );
    assert.equal((await archive(false)).status, 200);
    const current = (await (await results(cookies[0])).json()) as Array<{
      assignmentId: string;
    }>;
    assert.deepEqual(
      current.find((row) => row.assignmentId === assignments[0]),
      {
        ...expected,
        activityTitle: 'Atividade alterada',
        attemptCount: 7,
        acceptedCount: 3,
        errorRatePercent: 57.1,
      },
    );
    const individualCurrent = (await (
      await individual(cookies[0], users[1])
    ).json()) as Array<{ assignmentId: string }>;
    assert.deepEqual(
      individualCurrent.find((row) => row.assignmentId === assignments[0]),
      {
        ...individualExpected,
        activityTitle: 'Atividade alterada',
        attemptCount: 6,
        acceptedCount: 2,
        errorRatePercent: 66.7,
      },
    );
    assert.equal(
      (
        await fetch(
          `${base}/api/classrooms/${classroom.id}/members/${users[2]}`,
          {
            method: 'DELETE',
            headers: { cookie: cookies[0], origin },
          },
        )
      ).status,
      200,
    );
    const afterRemoval = (await (await results(cookies[0])).json()) as Array<{
      assignmentId: string;
    }>;
    assert.equal((await individual(cookies[0], users[2])).status, 404);
    assert.deepEqual(
      afterRemoval.find((row) => row.assignmentId === assignments[0]),
      {
        ...expected,
        activityTitle: 'Atividade alterada',
        studentCount: 1,
        attemptCount: 6,
        acceptedCount: 2,
      },
    );
  } finally {
    await setPlan(cookies[0], true);
    await prisma.classroom.deleteMany({ where: { id: classroom.id } });
    await prisma.submission.deleteMany({
      where: { activityId: { in: activities } },
    });
    await prisma.activity.deleteMany({ where: { id: { in: activities } } });
    await prisma.learningTrack.deleteMany({ where: { id: trackId } });
  }
});

test('XP da turma considera apenas atividades atribuídas e congela novos arquivamentos', async () => {
  const trackId = randomUUID();
  const activities = Array.from({ length: 3 }, () => randomUUID());
  const assignedAt = new Date('2026-01-10T12:00:00Z');
  await setPlan(cookies[0], true);
  await setPlan(cookies[2], true);
  const classroom = await prisma.classroom.create({
    data: { mentorId: users[0], name: 'XP da turma' },
  });
  try {
    await prisma.learningTrack.create({
      data: {
        id: trackId,
        slug: trackId,
        title: 'Trilha de XP',
        description: 'Teste',
        position: 283833,
        published: true,
      },
    });
    await prisma.activity.createMany({
      data: activities.map((id, index) => ({
        id,
        trackId,
        slug: id,
        title: `Atividade ${index}`,
        content: 'Teste',
        kind: 'THEORY' as const,
        position: index + 1,
        published: true,
      })),
    });
    await prisma.classroomMember.createMany({
      data: [users[1], users[2]].map((userId) => ({
        classroomId: classroom.id,
        userId,
      })),
    });
    const assignments = await Promise.all(
      activities.slice(0, 2).map((activityId) =>
        prisma.classroomAssignment.create({
          data: {
            classroomId: classroom.id,
            activityId,
            createdAt: assignedAt,
          },
        }),
      ),
    );
    const results = (cookie: string) =>
      fetch(`${base}/api/classrooms/${classroom.id}/assigned-activity-xp`, {
        headers: { cookie },
      });
    const individual = (cookie: string, studentId: string) =>
      fetch(
        `${base}/api/classrooms/${classroom.id}/members/${studentId}/assigned-activity-xp`,
        { headers: { cookie } },
      );
    assert.equal((await results('')).status, 401);
    assert.equal((await results(cookies[2])).status, 404);
    assert.equal((await individual('', users[1])).status, 401);
    assert.equal((await individual(cookies[2], users[1])).status, 404);
    assert.equal((await individual(cookies[0], randomUUID())).status, 404);
    const individualEmpty = await individual(cookies[0], users[1]);
    assert.equal(individualEmpty.headers.get('cache-control'), 'no-store');
    assert.deepEqual(await individualEmpty.json(), { assignedActivityXp: 0 });
    const empty = await results(cookies[0]);
    assert.equal(empty.headers.get('cache-control'), 'no-store');
    assert.deepEqual(await empty.json(), {
      studentCount: 2,
      assignedActivityXp: 0,
    });
    await app.get(ClassroomsService).setArchived(users[0], classroom.id, true);
    assert.deepEqual(await (await results(cookies[0])).json(), {
      studentCount: 2,
      assignedActivityXp: 0,
    });
    await prisma.classroom.update({
      where: { id: classroom.id },
      data: { archivedXpCaptured: false },
    });
    assert.deepEqual(await (await results(cookies[0])).json(), {
      studentCount: 2,
      assignedActivityXp: null,
    });
    assert.deepEqual(await (await individual(cookies[0], users[1])).json(), {
      assignedActivityXp: null,
    });
    await app.get(ClassroomsService).setArchived(users[0], classroom.id, false);
    const completion = (
      userId: string,
      activityId: string,
      xp: number,
      completedAt: string,
    ) => ({
      userId,
      activityId,
      completedAt: new Date(completedAt),
      activityTitle: 'Atividade',
      trackTitle: 'Trilha',
      xp,
      points: 10,
    });
    await prisma.activityCompletion.createMany({
      data: [
        completion(users[1], activities[0], 10, '2026-01-09T12:00:00Z'),
        completion(users[2], activities[0], 17, '2026-01-12T12:00:00Z'),
        completion(users[1], activities[1], 30, '2026-01-12T12:00:00Z'),
        completion(users[1], activities[2], 999, '2026-01-12T12:00:00Z'),
        completion(users[0], activities[0], 888, '2026-01-12T12:00:00Z'),
      ],
    });
    const timing = (cookie: string, studentId: string) =>
      fetch(
        `${base}/api/classrooms/${classroom.id}/members/${studentId}/active-time`,
        { headers: { cookie } },
      );
    await prisma.activityCompletion.update({
      where: {
        userId_activityId: { userId: users[1], activityId: activities[0] },
      },
      data: { activeTimeMs: 4000 },
    });
    await prisma.activityCompletion.update({
      where: {
        userId_activityId: { userId: users[1], activityId: activities[1] },
      },
      data: { activeTimeMs: 8000 },
    });
    await prisma.activityCompletion.update({
      where: {
        userId_activityId: { userId: users[1], activityId: activities[2] },
      },
      data: { activeTimeMs: 900000 },
    });
    assert.equal((await timing('', users[1])).status, 401);
    assert.equal((await timing(cookies[2], users[1])).status, 404);
    assert.deepEqual(await (await timing(cookies[0], users[1])).json(), {
      averageActiveTimeMs: 6000,
      timedActivityCount: 2,
    });
    assert.deepEqual(await (await timing(cookies[0], users[2])).json(), {
      averageActiveTimeMs: null,
      timedActivityCount: 0,
    });
    assert.deepEqual(await (await results(cookies[0])).json(), {
      studentCount: 2,
      assignedActivityXp: 57,
    });
    assert.deepEqual(await (await individual(cookies[0], users[1])).json(), {
      assignedActivityXp: 40,
    });
    assert.deepEqual(await (await individual(cookies[0], users[2])).json(), {
      assignedActivityXp: 17,
    });
    await setPlan(cookies[0], false);
    assert.equal((await results(cookies[0])).status, 403);
    assert.equal((await individual(cookies[0], users[1])).status, 403);
    assert.equal((await timing(cookies[0], users[1])).status, 403);
    await setPlan(cookies[0], true);
    await app
      .get(ClassroomsService)
      .removeMember(users[0], classroom.id, users[2]);
    assert.equal((await individual(cookies[0], users[2])).status, 404);
    assert.equal((await timing(cookies[0], users[2])).status, 404);
    assert.deepEqual(await (await results(cookies[0])).json(), {
      studentCount: 1,
      assignedActivityXp: 40,
    });
    await prisma.classroomMember.create({
      data: { classroomId: classroom.id, userId: users[2] },
    });
    await app.get(ClassroomsService).setArchived(users[0], classroom.id, true);
    await prisma.activityCompletion.update({
      where: {
        userId_activityId: { userId: users[1], activityId: activities[0] },
      },
      data: { xp: 1000, activeTimeMs: 50000 },
    });
    await prisma.activityCompletion.create({
      data: completion(users[2], activities[1], 90, '2026-01-13T12:00:00Z'),
    });
    assert.deepEqual(await (await results(cookies[0])).json(), {
      studentCount: 2,
      assignedActivityXp: 57,
    });
    assert.deepEqual(await (await individual(cookies[0], users[1])).json(), {
      assignedActivityXp: 40,
    });
    assert.deepEqual(await (await timing(cookies[0], users[1])).json(), {
      averageActiveTimeMs: 6000,
      timedActivityCount: 2,
    });
    assert.deepEqual(await (await individual(cookies[0], users[2])).json(), {
      assignedActivityXp: 17,
    });
    await prisma.classroom.update({
      where: { id: classroom.id },
      data: { archivedXpCaptured: false },
    });
    assert.deepEqual(await (await results(cookies[0])).json(), {
      studentCount: 2,
      assignedActivityXp: null,
    });
    assert.deepEqual(await (await individual(cookies[0], users[1])).json(), {
      assignedActivityXp: null,
    });
    await prisma.classroom.update({
      where: { id: classroom.id },
      data: { archivedXpCaptured: true },
    });
    await prisma.classroomArchivedCompletion.update({
      where: {
        assignmentId_userId: {
          assignmentId: assignments[0].id,
          userId: users[1],
        },
      },
      data: { xp: null },
    });
    assert.deepEqual(await (await results(cookies[0])).json(), {
      studentCount: 2,
      assignedActivityXp: null,
    });
    assert.deepEqual(await (await individual(cookies[0], users[1])).json(), {
      assignedActivityXp: null,
    });
    assert.deepEqual(await (await individual(cookies[0], users[2])).json(), {
      assignedActivityXp: 17,
    });
    await app.get(ClassroomsService).setArchived(users[0], classroom.id, false);
    assert.deepEqual(await (await results(cookies[0])).json(), {
      studentCount: 2,
      assignedActivityXp: 1137,
    });
    assert.deepEqual(await (await individual(cookies[0], users[1])).json(), {
      assignedActivityXp: 1030,
    });
  } finally {
    await setPlan(cookies[0], true);
    await prisma.classroom.deleteMany({ where: { id: classroom.id } });
    await prisma.activityCompletion.deleteMany({
      where: { activityId: { in: activities } },
    });
    await prisma.activity.deleteMany({ where: { trackId } });
    await prisma.learningTrack.deleteMany({ where: { id: trackId } });
  }
});

test('evolução semanal respeita fuso, linha de base, vínculo e arquivamento', async () => {
  const trackId = randomUUID();
  const activities = Array.from({ length: 3 }, () => randomUUID());
  await setPlan(cookies[0], true);
  await setPlan(cookies[2], true);
  const classroom = await prisma.classroom.create({
    data: { mentorId: users[0], name: 'Evolução semanal' },
  });
  try {
    await prisma.learningTrack.create({
      data: {
        id: trackId,
        slug: trackId,
        title: 'Trilha semanal',
        description: 'Teste',
        position: 283832,
        published: true,
      },
    });
    await prisma.activity.createMany({
      data: activities.map((id, index) => ({
        id,
        trackId,
        slug: id,
        title: `Atividade ${index}`,
        content: 'Teste',
        kind: 'THEORY' as const,
        position: index + 1,
        published: true,
      })),
    });
    await prisma.classroomMember.createMany({
      data: [
        {
          classroomId: classroom.id,
          userId: users[1],
          joinedAt: new Date('2026-01-16T12:00:00Z'),
        },
        {
          classroomId: classroom.id,
          userId: users[2],
          joinedAt: new Date('2026-01-08T12:00:00Z'),
        },
      ],
    });
    await prisma.classroomAssignment.createMany({
      data: [
        {
          classroomId: classroom.id,
          activityId: activities[0],
          createdAt: new Date('2026-01-10T12:00:00Z'),
        },
        {
          classroomId: classroom.id,
          activityId: activities[1],
          createdAt: new Date('2026-01-12T12:00:00Z'),
        },
      ],
    });
    const results = (cookie: string, timeZone?: string) =>
      fetch(
        `${base}/api/classrooms/${classroom.id}/weekly-progress${timeZone ? `?timeZone=${encodeURIComponent(timeZone)}` : ''}`,
        { headers: { cookie } },
      );
    assert.equal((await results('', 'UTC')).status, 401);
    assert.equal((await results(cookies[2], 'UTC')).status, 404);
    assert.equal((await results(cookies[0])).status, 400);
    assert.equal((await results(cookies[0], 'Invalido')).status, 400);
    const empty = await results(cookies[0], 'UTC');
    assert.equal(empty.headers.get('cache-control'), 'no-store');
    assert.deepEqual(await empty.json(), {
      studentCount: 2,
      baselineCount: 0,
      weeks: [],
    });
    const completion = (userId: string, activityId: string, date: string) => ({
      userId,
      activityId,
      completedAt: new Date(date),
      activityTitle: 'Atividade',
      trackTitle: 'Trilha',
      xp: 10,
      points: 10,
    });
    await prisma.activityCompletion.createMany({
      data: [
        completion(users[2], activities[0], '2026-01-09T12:00:00Z'),
        completion(users[1], activities[0], '2026-01-12T01:00:00Z'),
        completion(users[1], activities[1], '2026-01-20T12:00:00Z'),
        completion(users[1], activities[2], '2026-01-21T12:00:00Z'),
      ],
    });
    const local = {
      studentCount: 2,
      baselineCount: 1,
      weeks: [
        { weekStart: '2026-01-05', completionCount: 1 },
        { weekStart: '2026-01-19', completionCount: 1 },
      ],
    };
    assert.deepEqual(
      await (await results(cookies[0], 'America/Sao_Paulo')).json(),
      local,
    );
    assert.deepEqual(await (await results(cookies[0], 'UTC')).json(), {
      ...local,
      weeks: [
        { weekStart: '2026-01-12', completionCount: 1 },
        { weekStart: '2026-01-19', completionCount: 1 },
      ],
    });
    await setPlan(cookies[0], false);
    assert.equal((await results(cookies[0], 'UTC')).status, 403);
    await setPlan(cookies[0], true);
    await app.get(ClassroomsService).setArchived(users[0], classroom.id, true);
    await prisma.activityCompletion.create({
      data: completion(users[2], activities[1], '2026-01-13T12:00:00Z'),
    });
    assert.deepEqual(
      await (await results(cookies[0], 'America/Sao_Paulo')).json(),
      local,
    );
    await app.get(ClassroomsService).setArchived(users[0], classroom.id, false);
    assert.deepEqual(
      await (await results(cookies[0], 'America/Sao_Paulo')).json(),
      {
        ...local,
        weeks: [
          { weekStart: '2026-01-05', completionCount: 1 },
          { weekStart: '2026-01-12', completionCount: 1 },
          { weekStart: '2026-01-19', completionCount: 1 },
        ],
      },
    );
    await app
      .get(ClassroomsService)
      .removeMember(users[0], classroom.id, users[1]);
    assert.deepEqual(
      await (await results(cookies[0], 'America/Sao_Paulo')).json(),
      {
        studentCount: 1,
        baselineCount: 1,
        weeks: [{ weekStart: '2026-01-12', completionCount: 1 }],
      },
    );
  } finally {
    await setPlan(cookies[0], true);
    await prisma.classroom.deleteMany({ where: { id: classroom.id } });
    await prisma.activityCompletion.deleteMany({
      where: { activityId: { in: activities } },
    });
    await prisma.activity.deleteMany({ where: { trackId } });
    await prisma.learningTrack.deleteMany({ where: { id: trackId } });
  }
});

test('taxa de erro sinaliza os limites de alunos e tentativas elegíveis', async () => {
  const trackId = randomUUID();
  const activityId = randomUUID();
  const students = Array.from({ length: 5 }, () => randomUUID());
  const past = new Date(Date.now() - 60_000);
  const recent = new Date(Date.now() - 30_000);
  await setPlan(cookies[0], true);
  const classroom = await prisma.classroom.create({
    data: { mentorId: users[0], name: 'Amostra de resultados' },
  });
  try {
    await prisma.user.createMany({
      data: students.map((id) => ({
        id,
        name: 'Aluno fictício',
        email: `${id}@example.test`,
        passwordHash: 'fixture',
      })),
    });
    await prisma.learningTrack.create({
      data: {
        id: trackId,
        slug: trackId,
        title: 'Trilha de teste',
        description: 'Teste',
        position: 283831,
        published: true,
      },
    });
    await prisma.activity.create({
      data: {
        id: activityId,
        trackId,
        slug: activityId,
        title: 'Atividade de teste',
        content: 'Teste',
        kind: 'CODING',
        position: 1,
        published: true,
      },
    });
    await prisma.classroomMember.createMany({
      data: students.map((userId) => ({
        classroomId: classroom.id,
        userId,
        joinedAt: past,
      })),
    });
    await prisma.classroomAssignment.create({
      data: { classroomId: classroom.id, activityId, createdAt: past },
    });
    const submission = (
      userId: string,
      status: 'ACCEPTED' | 'WRONG_ANSWER',
    ) => ({
      userId,
      activityId,
      requestKey: randomUUID(),
      sourceCode: 'código privado',
      activityTitle: 'Atividade de teste',
      trackTitle: 'Trilha de teste',
      status,
      createdAt: recent,
    });
    await prisma.submission.createMany({
      data: [
        ...students.map((id) => submission(id, 'WRONG_ANSWER')),
        submission(students[0], 'WRONG_ANSWER'),
        ...Array.from({ length: 3 }, () => submission(students[0], 'ACCEPTED')),
      ],
    });
    const results = async () => {
      const response = await fetch(
        `${base}/api/classrooms/${classroom.id}/activity-results`,
        { headers: { cookie: cookies[0] } },
      );
      assert.equal(response.status, 200);
      return (
        (await response.json()) as Array<{
          studentCount: number;
          attemptCount: number;
          errorRatePercent: number | null;
          insufficientSample: boolean;
        }>
      )[0];
    };
    const fewAttempts = await results();
    assert.equal(fewAttempts.studentCount, 5);
    assert.equal(fewAttempts.attemptCount, 9);
    assert.equal(fewAttempts.errorRatePercent, 66.7);
    assert.equal(fewAttempts.insufficientSample, true);
    await prisma.submission.create({
      data: submission(students[0], 'ACCEPTED'),
    });
    const enough = await results();
    assert.equal(enough.studentCount, 5);
    assert.equal(enough.attemptCount, 10);
    assert.equal(enough.errorRatePercent, 60);
    assert.equal(enough.insufficientSample, false);
    await prisma.classroomMember.delete({
      where: {
        classroomId_userId: { classroomId: classroom.id, userId: students[4] },
      },
    });
    await prisma.submission.createMany({
      data: [
        submission(students[0], 'ACCEPTED'),
        submission(students[0], 'ACCEPTED'),
      ],
    });
    const fewStudents = await results();
    assert.equal(fewStudents.studentCount, 4);
    assert.equal(fewStudents.attemptCount, 11);
    assert.equal(fewStudents.insufficientSample, true);
    const individual = async () => {
      const response = await fetch(
        `${base}/api/classrooms/${classroom.id}/members/${students[0]}/activity-results`,
        { headers: { cookie: cookies[0] } },
      );
      assert.equal(response.status, 200);
      return (
        (await response.json()) as Array<{
          attemptCount: number;
          errorRatePercent: number | null;
          insufficientSample: boolean;
        }>
      )[0];
    };
    await prisma.submission.create({
      data: submission(students[0], 'ACCEPTED'),
    });
    const nineAttempts = await individual();
    assert.equal(nineAttempts.attemptCount, 9);
    assert.equal(nineAttempts.insufficientSample, true);
    await prisma.submission.create({
      data: submission(students[0], 'ACCEPTED'),
    });
    const tenAttempts = await individual();
    assert.equal(tenAttempts.attemptCount, 10);
    assert.equal(tenAttempts.errorRatePercent, 20);
    assert.equal(tenAttempts.insufficientSample, false);
    await prisma.submission.updateMany({
      where: { activityId },
      data: { status: 'ACCEPTED' },
    });
    assert.equal((await results()).errorRatePercent, 0);
    await prisma.submission.updateMany({
      where: { activityId },
      data: { status: 'WRONG_ANSWER' },
    });
    assert.equal((await results()).errorRatePercent, 100);
  } finally {
    await prisma.classroom.deleteMany({ where: { id: classroom.id } });
    await prisma.submission.deleteMany({ where: { activityId } });
    await prisma.activity.deleteMany({ where: { id: activityId } });
    await prisma.learningTrack.deleteMany({ where: { id: trackId } });
    await prisma.user.deleteMany({ where: { id: { in: students } } });
  }
});

test('falha atrasada de convite não invalida o convite mais recente', async () => {
  await setPlan(cookies[0], true);
  const classroom = await prisma.classroom.create({
    data: { mentorId: users[0], name: 'Convites concorrentes' },
  });
  const mail = app.get(MailService);
  const original = mail.sendClassroomInvitation.bind(mail);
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
    mail.sendClassroomInvitation = async (_email, token) => {
      tokens.push(token);
      if (tokens.length === 1) {
        started();
        await firstRelease;
        return false;
      }
      return true;
    };
    const invite = () =>
      fetch(`${base}/api/classrooms/${classroom.id}/invitations`, {
        method: 'POST',
        headers: {
          cookie: cookies[0],
          origin,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ email: `${users[1]}@example.test` }),
      });
    const accept = (token: string) =>
      fetch(`${base}/api/classrooms/invitations/accept`, {
        method: 'POST',
        headers: {
          cookie: cookies[1],
          origin,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ token }),
      });
    first = invite();
    await firstStarted;
    assert.equal((await invite()).status, 201);
    release();
    assert.equal((await first).status, 503);
    assert.equal(tokens.length, 2);
    assert.equal((await accept(tokens[0])).status, 400);
    assert.equal((await accept(tokens[1])).status, 201);
    assert.equal((await accept(tokens[1])).status, 400);
    assert.equal(
      await prisma.classroomMember.count({
        where: { classroomId: classroom.id, userId: users[1] },
      }),
      1,
    );
  } finally {
    release();
    if (first) await first.catch(() => undefined);
    mail.sendClassroomInvitation = original;
    await prisma.classroom.deleteMany({ where: { id: classroom.id } });
  }
});
