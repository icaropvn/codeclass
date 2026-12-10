import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import { createApp } from '../src/create-app';
import { PrismaService } from '../src/platform/database/prisma.service';

let app: Awaited<ReturnType<typeof createApp>>;
let prisma: PrismaService;
let baseUrl: string;
const trackId = randomUUID();
const draftTrackId = randomUUID();
const activityId = randomUUID();
const draftActivityId = randomUUID();
const hiddenActivityId = randomUUID();
const userId = randomUUID();
const token = randomBytes(32).toString('base64url');
const headers = { cookie: `codeclass_session=${token}` };

before(async () => {
  const database = new URL(process.env.DATABASE_URL ?? '');
  assert.ok(
    database.pathname.endsWith('_test'),
    'Banco de integracao precisa terminar em _test.',
  );
  app = await createApp();
  await app.listen(0, '127.0.0.1');
  baseUrl = await app.getUrl();
  prisma = app.get(PrismaService);
  await prisma.user.create({
    data: {
      id: userId,
      name: 'Aluno de teste',
      email: `${userId}@example.test`,
      passwordHash: 'fixture',
      emailVerifiedAt: new Date(),
      studentTestActive: true,
    },
  });
  await prisma.authSession.create({
    data: {
      userId,
      tokenHash: createHash('sha256').update(token).digest('hex'),
      authVersion: 0,
      expiresAt: new Date(Date.now() + 60_000),
    },
  });
  await prisma.learningTrack.createMany({
    data: [
      {
        id: trackId,
        slug: trackId,
        title: 'Trilha publicada',
        description: 'Fixture',
        position: 100,
        published: true,
      },
      {
        id: draftTrackId,
        slug: draftTrackId,
        title: 'Trilha rascunho',
        description: 'Fixture privada',
        position: 101,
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
        title: 'Atividade publicada',
        content: 'Enunciado publico',
        position: 1,
        kind: 'CODING',
        published: true,
      },
      {
        id: draftActivityId,
        trackId,
        slug: draftActivityId,
        title: 'Atividade rascunho',
        content: 'Nao divulgar',
        position: 2,
        kind: 'THEORY',
        published: false,
      },
      {
        id: hiddenActivityId,
        trackId: draftTrackId,
        slug: hiddenActivityId,
        title: 'Publicada em trilha privada',
        content: 'Nao divulgar',
        position: 1,
        kind: 'THEORY',
        published: true,
      },
    ],
  });
});

after(async () => {
  if (prisma) {
    await prisma.user.deleteMany({ where: { id: userId } });
    await prisma.activity.deleteMany({
      where: { trackId: { in: [trackId, draftTrackId] } },
    });
    await prisma.learningTrack.deleteMany({
      where: { id: { in: [trackId, draftTrackId] } },
    });
  }
  if (app) await app.close();
});

test('saude verifica o processo e a conexao real ao PostgreSQL', async () => {
  for (const path of ['/api/health/live', '/api/health/ready']) {
    const response = await fetch(baseUrl + path);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { status: 'ok' });
  }
});

test('catalogo omite rascunhos e conta somente atividades publicadas', async () => {
  const response = await fetch(baseUrl + '/api/tracks', { headers });
  assert.equal(response.status, 200);
  const tracks = (await response.json()) as {
    id: string;
    activityCount: number;
    nextActivity: { id: string; title: string } | null;
  }[];
  assert.ok(!tracks.some((track) => track.id === draftTrackId));
  const listed = tracks.find((track) => track.id === trackId);
  assert.equal(listed?.activityCount, 1);
  assert.deepEqual(listed?.nextActivity, {
    id: activityId,
    title: 'Atividade publicada',
  });
  const publicTracks = (await (
    await fetch(baseUrl + '/api/tracks')
  ).json()) as typeof tracks;
  assert.equal(
    publicTracks.find((track) => track.id === trackId)?.nextActivity,
    null,
  );
  const detail = await fetch(baseUrl + '/api/tracks/' + trackId, { headers });
  assert.equal(detail.status, 200);
  const body = (await detail.json()) as { activities: { id: string }[] };
  assert.deepEqual(
    body.activities.map((activity) => activity.id),
    [activityId],
  );
});

test('atividade exige trilha correta e publicacao em ambos os niveis', async () => {
  const response = await fetch(
    `${baseUrl}/api/tracks/${trackId}/activities/${activityId}`,
    { headers },
  );
  assert.equal(response.status, 200);
  assert.equal(
    ((await response.json()) as { content: string }).content,
    'Enunciado publico',
  );
  for (const [track, activity] of [
    [trackId, draftActivityId],
    [draftTrackId, hiddenActivityId],
    [draftTrackId, activityId],
  ]) {
    assert.equal(
      (await fetch(`${baseUrl}/api/tracks/${track}/activities/${activity}`))
        .status,
      404,
    );
  }
  assert.equal(
    (await fetch(`${baseUrl}/api/tracks/${draftTrackId}`)).status,
    404,
  );
});

test('valida IDs e diferencia recurso inexistente de entrada invalida', async () => {
  assert.equal((await fetch(baseUrl + '/api/tracks/invalid')).status, 400);
  assert.equal(
    (await fetch(baseUrl + '/api/tracks/' + randomUUID())).status,
    404,
  );
  assert.equal(
    (await fetch(`${baseUrl}/api/tracks/${trackId}/activities/invalid`)).status,
    400,
  );
});
