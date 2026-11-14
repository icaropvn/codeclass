import assert from 'node:assert/strict';
import { randomBytes, randomUUID, createHash } from 'node:crypto';
import { after, before, test } from 'node:test';
import { createApp } from '../src/create-app';
import { PrismaService } from '../src/platform/database/prisma.service';

let app: Awaited<ReturnType<typeof createApp>>;
let prisma: PrismaService;
let base: string;
const userIds = [randomUUID(), randomUUID()];
const cookies = userIds.map(
  () => 'codeclass_session=' + randomBytes(32).toString('base64url'),
);
const trackId = randomUUID();
const privateTrackId = randomUUID();
const activityId = randomUUID();
const draftActivityId = randomUUID();
const theoryId = randomUUID();
const hiddenActivityId = randomUUID();
const origin = 'http://127.0.0.1:5173';
let savedCode = '';

function endpoint(track = trackId, activity = activityId) {
  return `${base}/api/tracks/${track}/activities/${activity}/draft`;
}

function get(cookie?: string, track = trackId, activity = activityId) {
  return fetch(endpoint(track, activity), {
    headers: cookie ? { cookie } : {},
  });
}

function put(
  cookie: string,
  body: unknown,
  track = trackId,
  activity = activityId,
  requestOrigin = origin,
) {
  return fetch(endpoint(track, activity), {
    method: 'PUT',
    headers: {
      cookie,
      origin: requestOrigin,
      'content-type': 'application/json',
    },
    body: JSON.stringify(body),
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
    data: userIds.map((id) => ({
      id,
      name: 'Aluno teste',
      email: `${id}@example.test`,
      passwordHash: 'fixture',
      studentTestActive: true,
      emailVerifiedAt: new Date(),
    })),
  });
  await prisma.authSession.createMany({
    data: userIds.map((id, index) => ({
      userId: id,
      tokenHash: createHash('sha256')
        .update(cookies[index].split('=')[1])
        .digest('hex'),
      authVersion: 0,
      expiresAt: new Date(Date.now() + 60_000),
    })),
  });
  await prisma.learningTrack.createMany({
    data: [
      {
        id: trackId,
        slug: trackId,
        title: 'Trilha publicada',
        description: 'Fixture',
        position: 900,
        published: true,
      },
      {
        id: privateTrackId,
        slug: privateTrackId,
        title: 'Trilha privada',
        description: 'Fixture',
        position: 901,
        published: false,
      },
    ],
  });
  await prisma.activity.createMany({
    data: [
      {
        id: activityId,
        trackId,
        slug: activityId,
        title: 'Exercício',
        content: 'Fixture',
        position: 1,
        kind: 'CODING',
        published: true,
      },
      {
        id: draftActivityId,
        trackId,
        slug: draftActivityId,
        title: 'Rascunho editorial',
        content: 'Privado',
        position: 2,
        kind: 'CODING',
        published: false,
      },
      {
        id: theoryId,
        trackId,
        slug: theoryId,
        title: 'Teoria',
        content: 'Fixture',
        position: 3,
        kind: 'THEORY',
        published: true,
      },
      {
        id: hiddenActivityId,
        trackId: privateTrackId,
        slug: hiddenActivityId,
        title: 'Exercício privado',
        content: 'Privado',
        position: 1,
        kind: 'CODING',
        published: true,
      },
    ],
  });
});

after(async () => {
  if (prisma) {
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await prisma.activity.deleteMany({
      where: { trackId: { in: [trackId, privateTrackId] } },
    });
    await prisma.learningTrack.deleteMany({
      where: { id: { in: [trackId, privateTrackId] } },
    });
  }
  if (app) await app.close();
});

test('exige sessão, origem confiável e atividade de código publicada', async () => {
  assert.equal((await get()).status, 401);
  assert.equal(
    (
      await put(
        cookies[0],
        { sourceCode: 'x', expectedVersion: null },
        trackId,
        activityId,
        'https://atacante.example',
      )
    ).status,
    403,
  );
  for (const [track, activity] of [
    [trackId, draftActivityId],
    [privateTrackId, hiddenActivityId],
    [trackId, theoryId],
    [privateTrackId, activityId],
  ]) {
    assert.equal((await get(cookies[0], track, activity)).status, 404);
    assert.equal(
      (
        await put(
          cookies[0],
          { sourceCode: 'x', expectedVersion: null },
          track,
          activity,
        )
      ).status,
      404,
    );
  }
});

test('isola o conteúdo entre usuários e impede criação simultânea', async () => {
  const empty = await get(cookies[0]);
  assert.equal(empty.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await empty.json(), {
    sourceCode: null,
    version: null,
    contentVersion: null,
  });
  const responses = await Promise.all([
    put(cookies[0], { sourceCode: 'int a = 1;', expectedVersion: null }),
    put(cookies[0], { sourceCode: 'int a = 2;', expectedVersion: null }),
  ]);
  assert.deepEqual(
    responses.map((response) => response.status).sort(),
    [200, 409],
  );
  const winner = responses.find((response) => response.status === 200)!;
  savedCode = ((await winner.json()) as { sourceCode: string }).sourceCode;
  assert.deepEqual(await (await get(cookies[1])).json(), {
    sourceCode: null,
    version: null,
    contentVersion: null,
  });
  assert.equal(
    (await put(cookies[1], { sourceCode: 'int b = 3;', expectedVersion: null }))
      .status,
    200,
  );
  assert.deepEqual(await (await get(cookies[0])).json(), {
    sourceCode: savedCode,
    version: 1,
    contentVersion: null,
  });
  assert.deepEqual(await (await get(cookies[1])).json(), {
    sourceCode: 'int b = 3;',
    version: 1,
    contentVersion: null,
  });
});

test('rejeita gravação desatualizada e conflitos concorrentes sem perder dados', async () => {
  const first = await put(cookies[0], {
    sourceCode: 'int a = 4;',
    expectedVersion: 1,
  });
  assert.deepEqual(await first.json(), {
    sourceCode: 'int a = 4;',
    version: 2,
    contentVersion: null,
  });
  assert.equal(
    (await put(cookies[0], { sourceCode: 'desatualizado', expectedVersion: 1 }))
      .status,
    409,
  );
  const competing = await Promise.all([
    put(cookies[0], { sourceCode: 'atualização 1', expectedVersion: 2 }),
    put(cookies[0], { sourceCode: 'atualização 2', expectedVersion: 2 }),
  ]);
  assert.deepEqual(
    competing.map((response) => response.status).sort(),
    [200, 409],
  );
  const winner = await competing
    .find((response) => response.status === 200)!
    .json();
  assert.deepEqual(await (await get(cookies[0])).json(), winner);
  assert.deepEqual(await (await get(cookies[1])).json(), {
    sourceCode: 'int b = 3;',
    version: 1,
    contentVersion: null,
  });
});

test('valida versão, tamanho e tentativa de atribuir rascunho a outra conta', async () => {
  for (const body of [
    { sourceCode: 'x' },
    { sourceCode: 'x', expectedVersion: -1 },
    { sourceCode: 'x', expectedVersion: 1, userId: userIds[1] },
    { sourceCode: 'x'.repeat(65537), expectedVersion: 1 },
    { sourceCode: 'x', expectedVersion: 1, contentVersion: 'inválida' },
  ])
    assert.equal((await put(cookies[0], body)).status, 400);
  const activity = await fetch(
    `${base}/api/tracks/${trackId}/activities/${activityId}`,
    { headers: { cookie: cookies[0] } },
  );
  const body = (await activity.json()) as Record<string, unknown>;
  assert.ok(!('sourceCode' in body));
});

test('preserva a versão aberta com o rascunho, inclusive após mudança da atividade', async () => {
  const url = `${base}/api/tracks/${trackId}/activities/${activityId}`;
  const original = (await (
    await fetch(url, { headers: { cookie: cookies[0] } })
  ).json()) as {
    contentVersion: string;
  };
  const draft = (await (await get(cookies[0])).json()) as { version: number };
  const saved = await put(cookies[0], {
    sourceCode: 'código preservado',
    expectedVersion: draft.version,
    contentVersion: original.contentVersion,
  });
  assert.equal(saved.status, 200);
  await prisma.activity.update({
    where: { id: activityId },
    data: { title: 'Título alterado' },
  });
  const current = (await (
    await fetch(url, { headers: { cookie: cookies[0] } })
  ).json()) as {
    contentVersion: string;
  };
  assert.notEqual(current.contentVersion, original.contentVersion);
  assert.deepEqual(await (await get(cookies[0])).json(), {
    sourceCode: 'código preservado',
    version: draft.version + 1,
    contentVersion: original.contentVersion,
  });
  const stale = await put(cookies[0], {
    sourceCode: 'não deve sobrescrever',
    expectedVersion: draft.version,
    contentVersion: current.contentVersion,
  });
  assert.equal(stale.status, 409);
  assert.equal(
    ((await (await get(cookies[0])).json()) as { contentVersion: string })
      .contentVersion,
    original.contentVersion,
  );
});
