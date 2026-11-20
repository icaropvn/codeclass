import assert from 'node:assert/strict';
import { createHash, createHmac, randomBytes, randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import { createApp } from '../src/create-app';
import { PrismaService } from '../src/platform/database/prisma.service';

let app: Awaited<ReturnType<typeof createApp>>;
let prisma: PrismaService;
let base: string;
const origin = 'http://127.0.0.1:5173';
const users = [
  randomUUID(),
  randomUUID(),
  randomUUID(),
  randomUUID(),
  randomUUID(),
  randomUUID(),
];
const cookies = users.map(
  () => 'codeclass_session=' + randomBytes(32).toString('base64url'),
);
const trackId = randomUUID();
const hiddenTrackId = randomUUID();
const activityId = randomUUID();
const otherId = randomUUID();
const theoryId = randomUUID();
const hiddenId = randomUUID();
const draftId = randomUUID();
const key = randomUUID();
let submissionId = '';
let noCasesId = '';
let fixtureContentVersion = '';
let otherContentVersion = '';

function url(track = trackId, activity = activityId) {
  return `${base}/api/tracks/${track}/activities/${activity}/submissions`;
}
function post(
  cookie: string,
  body: unknown,
  track = trackId,
  activity = activityId,
  requestOrigin = origin,
) {
  return fetch(url(track, activity), {
    method: 'POST',
    headers: {
      cookie,
      origin: requestOrigin,
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      contentVersion:
        activity === otherId ? otherContentVersion : fixtureContentVersion,
      ...(body as object),
    }),
  });
}
function get(cookie: string, path = '') {
  return fetch(url() + path, { headers: { cookie } });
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
  await prisma.learningTrack.createMany({
    data: [
      {
        id: trackId,
        slug: trackId,
        title: 'Trilha',
        description: 'Fixture',
        position: 910,
        published: true,
      },
      {
        id: hiddenTrackId,
        slug: hiddenTrackId,
        title: 'Trilha privada',
        description: 'Fixture',
        position: 911,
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
        title: 'Código',
        content: 'Fixture',
        position: 1,
        kind: 'CODING',
        published: true,
        gradingRevision: 1,
      },
      {
        id: otherId,
        trackId,
        slug: otherId,
        title: 'Outro código',
        content: 'Fixture',
        position: 2,
        kind: 'CODING',
        published: true,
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
        id: draftId,
        trackId,
        slug: draftId,
        title: 'Rascunho',
        content: 'Fixture',
        position: 4,
        kind: 'CODING',
        published: false,
      },
      {
        id: hiddenId,
        trackId: hiddenTrackId,
        slug: hiddenId,
        title: 'Privado',
        content: 'Fixture',
        position: 1,
        kind: 'CODING',
        published: true,
      },
    ],
  });
  await prisma.activityTestCase.createMany({
    data: [
      {
        activityId,
        revision: 1,
        position: 1,
        stdin: 'entrada privada',
        expectedOutput: 'resultado privado\n',
      },
      {
        activityId,
        revision: 1,
        position: 2,
        stdin: 'outra entrada',
        expectedOutput: 'outro resultado\n',
      },
    ],
  });
  const activityResponse = await fetch(
    `${base}/api/tracks/${trackId}/activities/${activityId}`,
    { headers: { cookie: cookies[0] } },
  );
  assert.equal(activityResponse.status, 200);
  fixtureContentVersion = (
    (await activityResponse.json()) as { contentVersion: string }
  ).contentVersion;
  const otherResponse = await fetch(
    `${base}/api/tracks/${trackId}/activities/${otherId}`,
    { headers: { cookie: cookies[0] } },
  );
  assert.equal(otherResponse.status, 200);
  otherContentVersion = (
    (await otherResponse.json()) as { contentVersion: string }
  ).contentVersion;
});

after(async () => {
  if (prisma) {
    await prisma.user.deleteMany({ where: { id: { in: users } } });
    await prisma.activity.deleteMany({
      where: { trackId: { in: [trackId, hiddenTrackId] } },
    });
    await prisma.learningTrack.deleteMany({
      where: { id: { in: [trackId, hiddenTrackId] } },
    });
  }
  if (app) await app.close();
});

test('exige sessão, origem confiável e atividade de código publicada', async () => {
  assert.equal((await fetch(url())).status, 401);
  assert.equal(
    (await post('', { requestKey: key, sourceCode: 'a' })).status,
    401,
  );
  assert.equal(
    (
      await post(
        cookies[0],
        { requestKey: key, sourceCode: 'a' },
        trackId,
        activityId,
        'https://atacante.example',
      )
    ).status,
    403,
  );
  for (const [track, activity] of [
    [trackId, theoryId],
    [trackId, draftId],
    [hiddenTrackId, hiddenId],
    [hiddenTrackId, activityId],
  ]) {
    assert.equal(
      (
        await post(
          cookies[0],
          { requestKey: randomUUID(), sourceCode: 'a' },
          track,
          activity,
        )
      ).status,
      404,
    );
    assert.equal(
      (await fetch(url(track, activity), { headers: { cookie: cookies[0] } }))
        .status,
      404,
    );
  }
});

test('registra idempotentemente em concorrência e preserva o código da tentativa', async () => {
  const body = { requestKey: key, sourceCode: 'int main(void) { return 0; }' };
  const responses = await Promise.all([
    post(cookies[0], body),
    post(cookies[0], body),
  ]);
  assert.deepEqual(
    responses.map((response) => response.status),
    [201, 201],
  );
  const first = (await responses[0].json()) as Record<string, string>;
  const second = await responses[1].json();
  assert.deepEqual(first, second);
  assert.equal(first.status, 'RECORDED');
  assert.equal(first.sourceCode, body.sourceCode);
  assert.equal(first.requestKey, key);
  submissionId = first.id;
  assert.equal(responses[0].headers.get('cache-control'), 'no-store');
  assert.equal(
    await prisma.submission.count({ where: { userId: users[0] } }),
    1,
  );
  assert.equal(
    (await post(cookies[0], { ...body, sourceCode: 'outro' })).status,
    409,
  );
  assert.equal((await post(cookies[0], body, trackId, otherId)).status, 409);
  assert.deepEqual(
    await (await get(cookies[0], `/${submissionId}`)).json(),
    first,
  );
  assert.deepEqual(await (await get(cookies[0])).json(), [first]);
});

test('preserva os casos originais privadamente e recusa revisão incompleta', async () => {
  const saved = await prisma.submission.findUniqueOrThrow({
    where: { id: submissionId },
    select: {
      gradingRevision: true,
      activityContentSnapshot: true,
      testCases: {
        orderBy: { position: 'asc' },
        select: { position: true, stdin: true, expectedOutput: true },
      },
    },
  });
  assert.deepEqual(saved, {
    gradingRevision: 1,
    activityContentSnapshot: 'Fixture',
    testCases: [
      {
        position: 1,
        stdin: 'entrada privada',
        expectedOutput: 'resultado privado\n',
      },
      {
        position: 2,
        stdin: 'outra entrada',
        expectedOutput: 'outro resultado\n',
      },
    ],
  });
  const response = await (await get(cookies[0], `/${submissionId}`)).text();
  assert.ok(!response.includes('entrada privada'));
  assert.ok(!response.includes('resultado privado'));
  assert.ok(!response.includes('gradingRevision'));
  assert.ok(!response.includes('activityContentSnapshot'));
  assert.ok(!response.includes('contentVersionSnapshot'));
  const activity = await (
    await fetch(`${base}/api/tracks/${trackId}/activities/${activityId}`, {
      headers: { cookie: cookies[0] },
    })
  ).text();
  const { versionSecret } = await prisma.activity.findUniqueOrThrow({
    where: { id: activityId },
    select: { versionSecret: true },
  });
  assert.ok(!activity.includes('entrada privada'));
  assert.ok(!activity.includes('resultado privado'));
  assert.ok(!activity.includes('gradingRevision'));
  assert.ok(!activity.includes('versionSecret'));
  assert.ok(!activity.includes(versionSecret));

  await prisma.activity.update({
    where: { id: activityId },
    data: { content: 'Enunciado atualizado' },
  });
  const changed = await fetch(
    `${base}/api/tracks/${trackId}/activities/${activityId}`,
    { headers: { cookie: cookies[0] } },
  );
  const changedVersion = ((await changed.json()) as { contentVersion: string })
    .contentVersion;
  assert.notEqual(changedVersion, fixtureContentVersion);
  assert.equal(
    (await post(cookies[4], { requestKey: randomUUID(), sourceCode: 'antigo' }))
      .status,
    409,
  );
  assert.equal(
    await prisma.submission.count({ where: { userId: users[4] } }),
    0,
  );
  const nextBody = {
    requestKey: randomUUID(),
    sourceCode: 'nova tentativa',
    contentVersion: changedVersion,
  };
  const nextResponse = await post(cookies[3], nextBody);
  assert.equal(nextResponse.status, 201);
  const next = (await nextResponse.json()) as { id: string };
  assert.equal(
    (await prisma.submission.findUniqueOrThrow({ where: { id: submissionId } }))
      .activityContentSnapshot,
    'Fixture',
  );
  assert.equal(
    (await prisma.submission.findUniqueOrThrow({ where: { id: next.id } }))
      .activityContentSnapshot,
    'Enunciado atualizado',
  );
  await prisma.activity.update({
    where: { id: activityId },
    data: { content: 'Outra alteração' },
  });
  const retried = await post(cookies[3], nextBody);
  assert.equal(retried.status, 201);
  assert.equal(((await retried.json()) as { id: string }).id, next.id);
  assert.equal(
    (
      await post(cookies[3], {
        ...nextBody,
        contentVersion: fixtureContentVersion,
      })
    ).status,
    409,
  );
  await prisma.activity.update({
    where: { id: activityId },
    data: { content: 'Fixture' },
  });

  await prisma.activityTestCase.update({
    where: {
      activityId_revision_position: { activityId, revision: 1, position: 1 },
    },
    data: { expectedOutput: 'alterado depois\n' },
  });
  const changedCases = (await (
    await fetch(`${base}/api/tracks/${trackId}/activities/${activityId}`, {
      headers: { cookie: cookies[0] },
    })
  ).json()) as { contentVersion: string };
  assert.notEqual(changedCases.contentVersion, fixtureContentVersion);
  assert.equal(
    (
      await post(cookies[4], {
        requestKey: randomUUID(),
        sourceCode: 'versão antiga',
      })
    ).status,
    409,
  );
  assert.equal(
    (
      await post(cookies[0], {
        requestKey: key,
        sourceCode: 'int main(void) { return 0; }',
      })
    ).status,
    201,
  );
  assert.equal(
    (
      await prisma.submissionTestCase.findFirstOrThrow({
        where: { submissionId, position: 1 },
      })
    ).expectedOutput,
    'resultado privado\n',
  );
  await prisma.activityTestCase.update({
    where: {
      activityId_revision_position: { activityId, revision: 1, position: 1 },
    },
    data: { expectedOutput: 'resultado privado\n' },
  });
  await prisma.activity.update({
    where: { id: activityId },
    data: { gradingRevision: 2 },
  });
  const original = {
    requestKey: key,
    sourceCode: 'int main(void) { return 0; }',
  };
  const legacyVersion = createHash('sha256')
    .update(JSON.stringify([activityId, 'Fixture']), 'utf8')
    .digest('hex');
  assert.equal(
    (await post(cookies[0], { ...original, contentVersion: legacyVersion }))
      .status,
    201,
  );
  const current = await fetch(
    `${base}/api/tracks/${trackId}/activities/${activityId}`,
    { headers: { cookie: cookies[0] } },
  );
  const currentVersion = ((await current.json()) as { contentVersion: string })
    .contentVersion;
  assert.notEqual(currentVersion, fixtureContentVersion);
  assert.equal(
    (
      await post(cookies[4], {
        requestKey: randomUUID(),
        sourceCode: 'versão de correção anterior',
      })
    ).status,
    409,
  );
  assert.equal(
    (
      await post(cookies[4], {
        requestKey: randomUUID(),
        sourceCode: 'cliente anterior',
        contentVersion: legacyVersion,
      })
    ).status,
    409,
  );
  assert.equal(
    (
      await post(cookies[4], {
        ...original,
        requestKey: randomUUID(),
        contentVersion: currentVersion,
      })
    ).status,
    503,
  );
  await prisma.activity.update({
    where: { id: activityId },
    data: { gradingRevision: 1 },
  });
});

test('mudança apenas de título altera a versão e preserva repetição de tentativa antiga', async () => {
  const priorKey = randomUUID();
  const activity = await prisma.activity.findUniqueOrThrow({
    where: { id: activityId },
    select: {
      title: true,
      content: true,
      starterCode: true,
      gradingRevision: true,
      versionSecret: true,
    },
  });
  const cases = await prisma.activityTestCase.findMany({
    where: { activityId, revision: activity.gradingRevision! },
    orderBy: { position: 'asc' },
  });
  const oldVersion = createHmac('sha256', activity.versionSecret)
    .update(
      JSON.stringify([
        activityId,
        activity.content,
        activity.gradingRevision,
        activity.starterCode,
        cases.map((item) => [item.position, item.stdin, item.expectedOutput]),
      ]),
      'utf8',
    )
    .digest('hex');
  const prior = await prisma.submission.create({
    data: {
      userId: users[5],
      activityId,
      requestKey: priorKey,
      sourceCode: 'tentativa anterior',
      activityTitle: activity.title,
      trackTitle: 'Trilha',
      activityContentSnapshot: activity.content,
      starterCodeSnapshot: activity.starterCode,
      contentVersionSnapshot: oldVersion,
      gradingRevision: activity.gradingRevision,
    },
  });
  const activityUrl = `${base}/api/tracks/${trackId}/activities/${activityId}`;
  const original = (await (
    await fetch(activityUrl, { headers: { cookie: cookies[0] } })
  ).json()) as {
    contentVersion: string;
  };
  try {
    await prisma.activity.update({
      where: { id: activityId },
      data: { title: 'Título atualizado' },
    });
    const updated = (await (
      await fetch(activityUrl, { headers: { cookie: cookies[0] } })
    ).json()) as {
      contentVersion: string;
    };
    assert.notEqual(updated.contentVersion, original.contentVersion);
    assert.equal(
      (
        await post(cookies[5], {
          requestKey: randomUUID(),
          sourceCode: 'desatualizado',
          contentVersion: original.contentVersion,
        })
      ).status,
      409,
    );
    const repeated = await post(cookies[5], {
      requestKey: priorKey,
      sourceCode: 'tentativa anterior',
      contentVersion: oldVersion,
    });
    assert.equal(repeated.status, 201);
    assert.equal(((await repeated.json()) as { id: string }).id, prior.id);
    const current = await post(cookies[5], {
      requestKey: randomUUID(),
      sourceCode: 'versão atual',
      contentVersion: updated.contentVersion,
    });
    assert.equal(current.status, 201);
    const id = ((await current.json()) as { id: string }).id;
    assert.equal(
      (await prisma.submission.findUniqueOrThrow({ where: { id } }))
        .activityTitle,
      'Título atualizado',
    );
    assert.equal(
      (await prisma.submission.findUniqueOrThrow({ where: { id: prior.id } }))
        .activityTitle,
      activity.title,
    );
  } finally {
    await prisma.activity.update({
      where: { id: activityId },
      data: { title: activity.title },
    });
  }
});

test('somente o aluno dono pode acessar suas tentativas e cada aluno tem suas próprias chaves', async () => {
  assert.equal((await get(cookies[1], `/${submissionId}`)).status, 404);
  assert.deepEqual(await (await get(cookies[1])).json(), []);
  const response = await post(cookies[1], {
    requestKey: key,
    sourceCode: 'outra conta',
  });
  assert.equal(response.status, 201);
  const own = (await response.json()) as Record<string, string>;
  assert.notEqual(own.id, submissionId);
  assert.equal(own.sourceCode, 'outra conta');
  assert.equal((await get(cookies[0], `/${own.id}`)).status, 404);
  const noCases = await post(
    cookies[1],
    { requestKey: randomUUID(), sourceCode: 'sem testes ainda' },
    trackId,
    otherId,
  );
  assert.equal(noCases.status, 201);
  noCasesId = ((await noCases.json()) as { id: string }).id;
  const stored = await prisma.submission.findUniqueOrThrow({
    where: { id: noCasesId },
    select: { gradingRevision: true, _count: { select: { testCases: true } } },
  });
  assert.equal(stored.gradingRevision, null);
  assert.equal(stored._count.testCases, 0);
});

test('detalhes do caso divergente são acessíveis somente ao dono da tentativa', async () => {
  const created = await prisma.submission.create({
    data: {
      userId: users[0],
      activityId,
      requestKey: randomUUID(),
      sourceCode: 'fixture feedback',
      activityTitle: 'Código',
      trackTitle: 'Trilha',
    },
  });
  assert.equal(
    (
      (await (await get(cookies[0], `/${created.id}`)).json()) as {
        feedback: unknown;
      }
    ).feedback,
    null,
  );
  const feedback = {
    input: {
      base64: Buffer.from('entrada').toString('base64'),
      truncated: false,
    },
    expected: {
      base64: Buffer.from('esperado').toString('base64'),
      truncated: false,
    },
    actual: {
      base64: Buffer.from('obtido').toString('base64'),
      truncated: false,
    },
  };
  await prisma.submission.update({
    where: { id: created.id },
    data: { status: 'WRONG_ANSWER', feedback },
  });
  const own = await get(cookies[0], `/${created.id}`);
  assert.equal(own.status, 200);
  assert.deepEqual(
    ((await own.json()) as { feedback: unknown }).feedback,
    feedback,
  );
  assert.equal((await get(cookies[1], `/${created.id}`)).status, 404);
});

test('preserva o código inicial e recusa nova tentativa com versão desatualizada', async () => {
  const requestKey = randomUUID();
  const sourceCode = 'solução do aluno';
  const activityUrl = `${base}/api/tracks/${trackId}/activities/${activityId}`;
  try {
    await prisma.activity.update({
      where: { id: activityId },
      data: { starterCode: 'código inicial A' },
    });
    const first = (await (
      await fetch(activityUrl, { headers: { cookie: cookies[0] } })
    ).json()) as {
      contentVersion: string;
      starterCode: string;
    };
    assert.equal(first.starterCode, 'código inicial A');
    const body = {
      requestKey,
      sourceCode,
      contentVersion: first.contentVersion,
    };
    const response = await post(cookies[3], body);
    assert.equal(response.status, 201);
    const saved = (await response.json()) as { id: string };
    assert.equal(
      (await prisma.submission.findUniqueOrThrow({ where: { id: saved.id } }))
        .starterCodeSnapshot,
      'código inicial A',
    );
    assert.ok(
      !(await (await get(cookies[3], `/${saved.id}`)).text()).includes(
        'starterCodeSnapshot',
      ),
    );

    await prisma.activity.update({
      where: { id: activityId },
      data: { starterCode: 'código inicial B' },
    });
    const current = (await (
      await fetch(activityUrl, { headers: { cookie: cookies[0] } })
    ).json()) as {
      contentVersion: string;
    };
    assert.notEqual(current.contentVersion, first.contentVersion);
    assert.equal(
      (await post(cookies[3], { ...body, requestKey: randomUUID() })).status,
      409,
    );
    assert.equal(
      ((await (await post(cookies[3], body)).json()) as { id: string }).id,
      saved.id,
    );

    const previousVersion = createHash('sha256')
      .update(JSON.stringify([activityId, 'Fixture', 1]), 'utf8')
      .digest('hex');
    const previousWithStarter = createHash('sha256')
      .update(
        JSON.stringify([activityId, 'Fixture', 1, 'código inicial A']),
        'utf8',
      )
      .digest('hex');
    assert.equal(
      (await post(cookies[3], { ...body, contentVersion: previousWithStarter }))
        .status,
      201,
    );
    assert.equal(
      (await post(cookies[3], { ...body, contentVersion: previousVersion }))
        .status,
      201,
    );
    assert.equal(
      (
        await post(cookies[3], {
          ...body,
          requestKey: randomUUID(),
          contentVersion: previousVersion,
        })
      ).status,
      409,
    );
    const next = await post(cookies[3], {
      ...body,
      requestKey: randomUUID(),
      contentVersion: current.contentVersion,
    });
    assert.equal(next.status, 201);
    const nextId = ((await next.json()) as { id: string }).id;
    assert.equal(
      (await prisma.submission.findUniqueOrThrow({ where: { id: nextId } }))
        .starterCodeSnapshot,
      'código inicial B',
    );
    assert.equal(
      (await prisma.submission.findUniqueOrThrow({ where: { id: saved.id } }))
        .starterCodeSnapshot,
      'código inicial A',
    );
  } finally {
    await prisma.activity.update({
      where: { id: activityId },
      data: { starterCode: null },
    });
  }
});

test('permite repetição idempotente de tentativa anterior sem enunciado preservado', async () => {
  const requestKey = randomUUID();
  const sourceCode = 'tentativa antiga';
  const legacy = await prisma.submission.create({
    data: {
      userId: users[4],
      activityId,
      requestKey,
      sourceCode,
      activityTitle: 'Código',
      trackTitle: 'Trilha',
      activityContentSnapshot: null,
    },
  });
  const repeated = await post(cookies[4], { requestKey, sourceCode });
  assert.equal(repeated.status, 201);
  assert.equal(((await repeated.json()) as { id: string }).id, legacy.id);
  assert.equal(
    (await post(cookies[4], { requestKey, sourceCode: 'outro código' })).status,
    409,
  );
  assert.equal(
    await prisma.submission.count({ where: { userId: users[4] } }),
    1,
  );
});

test('valida campos e impede dados arbitrários ou identificação de outro aluno', async () => {
  for (const body of [
    { sourceCode: 'x' },
    { requestKey: 'invalid', sourceCode: 'x' },
    { requestKey: randomUUID(), sourceCode: 'x'.repeat(65537) },
    { requestKey: randomUUID(), sourceCode: 'x', userId: users[0] },
    { requestKey: randomUUID(), sourceCode: 'x', status: 'ACCEPTED' },
    { requestKey: randomUUID(), sourceCode: 'x', contentVersion: undefined },
    { requestKey: randomUUID(), sourceCode: 'x', contentVersion: 'inválida' },
  ])
    assert.equal((await post(cookies[1], body)).status, 400);
  assert.equal((await get(cookies[1], '/not-a-uuid')).status, 400);
});

test('limita tentativas de escrita por aluno sem afetar a consulta', async () => {
  for (let i = 0; i < 10; i++) {
    assert.equal(
      (
        await post(cookies[2], {
          requestKey: randomUUID(),
          sourceCode: 'teste',
        })
      ).status,
      201,
    );
  }
  assert.equal(
    (await post(cookies[2], { requestKey: randomUUID(), sourceCode: 'teste' }))
      .status,
    429,
  );
  const list = await get(cookies[2]);
  assert.equal(list.status, 200);
  assert.equal(((await list.json()) as unknown[]).length, 10);
});

test('mantém a tentativa após reiniciar a API', async () => {
  await app.close();
  app = await createApp();
  await app.listen(0, '127.0.0.1');
  base = await app.getUrl();
  prisma = app.get(PrismaService);
  const response = await get(cookies[0], `/${submissionId}`);
  assert.equal(response.status, 200);
  assert.equal(
    ((await response.json()) as { requestKey: string }).requestKey,
    key,
  );
});

test('enfileira somente a tentativa do aluno com casos, sem duplicar pedidos concorrentes', async () => {
  function queue(cookie: string, id: string, requestOrigin = origin) {
    return fetch(`${url()}/${id}/queue`, {
      method: 'POST',
      headers: { cookie, origin: requestOrigin },
    });
  }
  assert.equal((await queue('', submissionId)).status, 401);
  assert.equal((await queue(cookies[1], submissionId)).status, 404);
  assert.equal(
    (await queue(cookies[0], submissionId, 'https://atacante.example')).status,
    403,
  );
  const otherActivity = await fetch(
    `${url(trackId, otherId)}/${noCasesId}/queue`,
    { method: 'POST', headers: { cookie: cookies[1], origin } },
  );
  assert.equal(otherActivity.status, 409);
  const results = await Promise.all([
    queue(cookies[0], submissionId),
    queue(cookies[0], submissionId),
  ]);
  assert.deepEqual(
    results.map((result) => result.status),
    [201, 201],
  );
  const payloads = await Promise.all(results.map((result) => result.json()));
  assert.deepEqual(payloads[0], payloads[1]);
  assert.equal((payloads[0] as { status: string }).status, 'QUEUED');
  assert.equal(
    (await prisma.submission.findUniqueOrThrow({ where: { id: submissionId } }))
      .status,
    'QUEUED',
  );
});
