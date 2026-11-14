import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import { createApp } from '../src/create-app';
import { PrismaService } from '../src/platform/database/prisma.service';
import { PlansService } from '../src/modules/plans/application/plans.service';
import { ClassroomsService } from '../src/modules/classrooms/application/classrooms.service';
import { ForbiddenException, UnauthorizedException } from '@nestjs/common';

let app: Awaited<ReturnType<typeof createApp>>;
let prisma: PrismaService;
let base: string;
const origin = 'http://127.0.0.1:5173';
const users = [randomUUID(), randomUUID()];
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
      name: 'Aluno',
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
  if (prisma) await prisma.user.deleteMany({ where: { id: { in: users } } });
  if (app) await app.close();
});

function request(cookie: string, active?: unknown, requestOrigin = origin) {
  return fetch(
    `${base}/api/plans/academic-test`,
    active === undefined
      ? {
          headers: { cookie },
        }
      : {
          method: 'PUT',
          headers: {
            cookie,
            origin: requestOrigin,
            'content-type': 'application/json',
          },
          body: JSON.stringify({ active }),
        },
  );
}

test('plano de teste é privado, validado e persiste por conta', async () => {
  assert.equal((await request('')).status, 401);
  assert.equal((await request('', true)).status, 401);
  assert.equal(
    (await request(cookies[0], true, 'https://atacante.example')).status,
    403,
  );
  assert.equal((await request(cookies[0], 'true')).status, 400);
  assert.deepEqual(await (await request(cookies[0])).json(), {
    available: true,
    active: false,
  });
  const activated = await request(cookies[0], true);
  assert.equal(activated.status, 200);
  assert.equal(activated.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await activated.json(), { available: true, active: true });
  assert.deepEqual(await (await request(cookies[0])).json(), {
    available: true,
    active: true,
  });
  assert.deepEqual(await (await request(cookies[1])).json(), {
    available: true,
    active: false,
  });
  assert.deepEqual(await (await request(cookies[0], false)).json(), {
    available: true,
    active: false,
  });
});

test('plano de teste não pode ser utilizado fora da configuração local', async () => {
  await request(cookies[0], true);
  const oldHost = process.env.API_HOST;
  try {
    process.env.API_HOST = '0.0.0.0';
    assert.deepEqual(await (await request(cookies[0])).json(), {
      available: false,
      active: false,
    });
    assert.equal((await request(cookies[0], true)).status, 403);
  } finally {
    if (oldHost === undefined) delete process.env.API_HOST;
    else process.env.API_HOST = oldHost;
  }
  const oldEnv = process.env.NODE_ENV;
  try {
    process.env.NODE_ENV = 'production';
    assert.deepEqual(await (await request(cookies[0])).json(), {
      available: false,
      active: false,
    });
    assert.equal((await request(cookies[0], false)).status, 403);
  } finally {
    if (oldEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = oldEnv;
  }
});

test('conta removida durante a requisição não gera erro interno no plano', async () => {
  const plans = app.get(PlansService);
  const missingUser = randomUUID();
  await assert.rejects(plans.status(missingUser), UnauthorizedException);
  await assert.rejects(
    plans.setStatus(missingUser, true),
    UnauthorizedException,
  );
});

test('consultas de turmas e alunos usam o mesmo retrato do plano sob concorrência', async () => {
  const plans = app.get(PlansService);
  const classrooms = app.get(ClassroomsService);
  const classroomId = randomUUID();
  const concurrentClassroomId = randomUUID();
  const status = plans.status.bind(plans);
  try {
    await prisma.user.update({
      where: { id: users[0] },
      data: { academicTestActive: true },
    });
    await prisma.classroom.create({
      data: { id: classroomId, name: 'Turma inicial', mentorId: users[0] },
    });
    async function checkSnapshot<T>(
      read: () => Promise<T>,
      change: () => Promise<void>,
    ) {
      let proceed!: () => void;
      let observed!: () => void;
      const paused = new Promise<void>((resolve) => {
        observed = resolve;
      });
      const resume = new Promise<void>((resolve) => {
        proceed = resolve;
      });
      plans.status = async (...args) => {
        const result = await status(...args);
        observed();
        await resume;
        return result;
      };
      const request = read();
      try {
        await Promise.race([
          paused,
          new Promise<never>((_, reject) => {
            const timer = setTimeout(
              () => reject(new Error('Consulta de plano não iniciou.')),
              3000,
            );
            timer.unref();
          }),
        ]);
        await prisma.user.update({
          where: { id: users[0] },
          data: { academicTestActive: false },
        });
        await change();
      } finally {
        plans.status = status;
        proceed();
      }
      return request;
    }
    const beforeClassroom = await checkSnapshot(
      () => classrooms.list(users[0]),
      async () => {
        await prisma.classroom.create({
          data: {
            id: concurrentClassroomId,
            name: 'Turma posterior',
            mentorId: users[0],
          },
        });
      },
    );
    assert.deepEqual(
      beforeClassroom.map(({ id }) => id),
      [classroomId],
    );
    await assert.rejects(classrooms.list(users[0]), ForbiddenException);

    await prisma.user.update({
      where: { id: users[0] },
      data: { academicTestActive: true },
    });
    const beforeMembership = await checkSnapshot(
      () => classrooms.members(users[0], classroomId),
      async () => {
        await prisma.classroomMember.create({
          data: { classroomId, userId: users[1] },
        });
      },
    );
    assert.deepEqual(beforeMembership, []);
    await assert.rejects(
      classrooms.members(users[0], classroomId),
      ForbiddenException,
    );
  } finally {
    plans.status = status;
    await prisma.classroom.deleteMany({
      where: { id: { in: [classroomId, concurrentClassroomId] } },
    });
  }
});
