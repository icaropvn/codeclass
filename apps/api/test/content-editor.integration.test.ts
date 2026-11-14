import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { after, before, test } from 'node:test';
import { createApp } from '../src/create-app';
import { PrismaService } from '../src/platform/database/prisma.service';
import { AuthService } from '../src/modules/auth/application/auth.service';

let app: Awaited<ReturnType<typeof createApp>>;
let prisma: PrismaService;
let base: string;
const origin = 'http://127.0.0.1:5173';
const users = [randomUUID(), randomUUID()];
const cookies = users.map(
  () => 'codeclass_session=' + randomBytes(32).toString('base64url'),
);
const trackId = randomUUID();
const activityId = randomUUID();
const classroomId = randomUUID();
const submissionId = randomUUID();

function request(
  cookie: string,
  method = 'GET',
  body?: unknown,
  path = '',
  requestOrigin = origin,
) {
  return fetch(`${base}/api/content/activities/${activityId}${path}`, {
    method,
    headers: {
      cookie,
      origin: requestOrigin,
      ...(body ? { 'content-type': 'application/json' } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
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
    data: users.map((id, index) => ({
      id,
      name: 'Pessoa teste',
      email: `${id}@example.test`,
      passwordHash: 'fixture',
      studentTestActive: true,
      emailVerifiedAt: new Date(),
      contentAdmin: index === 0,
      academicTestActive: index === 1,
    })),
  });
  await prisma.authSession.createMany({
    data: users.map((userId, index) => ({
      userId,
      tokenHash: createHash('sha256')
        .update(cookies[index].split('=')[1])
        .digest('hex'),
      authVersion: 0,
      expiresAt: new Date(Date.now() + 60_000),
    })),
  });
  await prisma.classroom.create({
    data: { id: classroomId, name: 'Turma de teste', mentorId: users[1] },
  });
  await prisma.learningTrack.create({
    data: {
      id: trackId,
      slug: trackId,
      title: 'Trilha teste',
      description: 'Fixture',
      position: 995,
      published: true,
    },
  });
  await prisma.activity.create({
    data: {
      id: activityId,
      trackId,
      slug: activityId,
      title: 'Título inicial',
      content: 'Enunciado inicial',
      starterCode: 'int main(void) {}',
      kind: 'CODING',
      position: 1,
      published: true,
      gradingRevision: 1,
    },
  });
  await prisma.activityTestCase.create({
    data: {
      activityId,
      revision: 1,
      position: 1,
      stdin: 'ENTRADA_PRIVADA',
      expectedOutput: 'SAIDA_PRIVADA',
    },
  });
  await prisma.activityTestCase.create({
    data: {
      activityId,
      revision: 1,
      position: 3,
      stdin: 'OUTRA_ENTRADA',
      expectedOutput: 'OUTRA_SAIDA',
    },
  });
  await prisma.submission.create({
    data: {
      id: submissionId,
      userId: users[1],
      activityId,
      requestKey: randomUUID(),
      sourceCode: 'código da tentativa',
      activityTitle: 'Título inicial',
      trackTitle: 'Trilha teste',
      activityContentSnapshot: 'Enunciado inicial',
      starterCodeSnapshot: 'int main(void) {}',
      gradingRevision: 1,
      testCases: {
        create: [
          {
            position: 1,
            stdin: 'ENTRADA_PRIVADA',
            expectedOutput: 'SAIDA_PRIVADA',
          },
        ],
      },
    },
  });
  await prisma.activityDraft.create({
    data: { userId: users[1], activityId, sourceCode: 'RASCU NHO' },
  });
  await prisma.activityCompletion.create({
    data: {
      userId: users[1],
      activityId,
      activityTitle: 'Título inicial',
      trackTitle: 'Trilha teste',
      xp: 10,
      points: 10,
    },
  });
});

after(async () => {
  if (prisma) {
    await prisma.classroom.deleteMany({ where: { id: classroomId } });
    await prisma.user.deleteMany({ where: { id: { in: users } } });
    await prisma.activityVersion.deleteMany({ where: { activityId } });
    await prisma.activity.deleteMany({ where: { id: activityId } });
    await prisma.learningTrack.deleteMany({ where: { id: trackId } });
  }
  if (app) await app.close();
});

test('administrador cria atividade versionada em rascunho sem expor os casos', async () => {
  const create = (cookie: string, body: unknown) =>
    fetch(`${base}/api/content/activities`, {
      method: 'POST',
      headers: { cookie, origin, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
  const body = {
    trackId,
    slug: `atividade-${randomUUID()}`,
    position: 2,
    kind: 'CODING',
    title: 'Nova atividade',
    content: 'Enunciado em revisão',
    starterCode: null,
    testCases: [{ stdin: 'SEGREDO_ENTRADA', expectedOutput: 'SEGREDO_SAIDA' }],
  };
  assert.equal((await create(cookies[1], body)).status, 403);
  assert.equal(
    (await create(cookies[0], { ...body, published: true })).status,
    400,
  );
  const response = await create(cookies[0], body);
  assert.equal(response.status, 201);
  const text = await response.text();
  assert.ok(!text.includes('SEGREDO_ENTRADA'));
  assert.ok(!text.includes('SEGREDO_SAIDA'));
  const created = JSON.parse(text) as {
    id: string;
    versionId: string;
    contentVersion: string;
  };
  try {
    assert.equal((await create(cookies[0], body)).status, 409);
    const activity = await prisma.activity.findUniqueOrThrow({
      where: { id: created.id },
    });
    assert.equal(activity.published, false);
    assert.equal(activity.gradingRevision, 1);
    const listing = await fetch(`${base}/api/content/activities`, {
      headers: { cookie: cookies[0] },
    });
    const listingText = await listing.text();
    assert.equal(listing.status, 200);
    assert.ok(listingText.includes(created.id));
    assert.ok(!listingText.includes('SEGREDO_ENTRADA'));
    assert.ok(!listingText.includes('SEGREDO_SAIDA'));
    const baseline = await prisma.activityVersion.findUniqueOrThrow({
      where: { id: created.versionId },
    });
    assert.equal(baseline.change, 'BASELINE');
    assert.deepEqual(baseline.testCases, [
      {
        position: 1,
        stdin: 'SEGREDO_ENTRADA',
        expectedOutput: 'SEGREDO_SAIDA',
      },
    ]);
    assert.equal(
      (await fetch(`${base}/api/tracks/${trackId}/activities/${created.id}`))
        .status,
      404,
    );
    const history = await fetch(
      `${base}/api/content/activities/${created.id}/versions`,
      { headers: { cookie: cookies[0] } },
    );
    const historyText = await history.text();
    assert.equal(history.status, 200);
    assert.ok(!historyText.includes('SEGREDO_ENTRADA'));
    assert.ok(!historyText.includes('SEGREDO_SAIDA'));
    const publish = (
      cookie: string,
      expectedVersion: string,
      published: boolean,
      expectedPublished = !published,
    ) =>
      fetch(`${base}/api/content/activities/${created.id}/publication`, {
        method: 'PUT',
        headers: { cookie, origin, 'content-type': 'application/json' },
        body: JSON.stringify({ expectedVersion, published, expectedPublished }),
      });
    assert.equal(
      (await publish(cookies[1], created.contentVersion, true)).status,
      403,
    );
    assert.equal((await publish(cookies[0], '0'.repeat(64), true)).status, 409);
    assert.equal(
      (await publish(cookies[0], created.contentVersion, true)).status,
      200,
    );
    assert.equal(
      (await publish(cookies[0], created.contentVersion, true)).status,
      409,
    );
    const publicActivity = await fetch(
      `${base}/api/tracks/${trackId}/activities/${created.id}`,
      { headers: { cookie: cookies[0] } },
    );
    assert.equal(publicActivity.status, 200);
    const publicText = await publicActivity.text();
    assert.ok(!publicText.includes('SEGREDO_ENTRADA'));
    assert.ok(!publicText.includes('SEGREDO_SAIDA'));
    assert.equal(
      (await publish(cookies[0], created.contentVersion, false)).status,
      200,
    );
    assert.equal(
      (await fetch(`${base}/api/tracks/${trackId}/activities/${created.id}`))
        .status,
      404,
    );
  } finally {
    await prisma.activityVersion.deleteMany({
      where: { activityId: created.id },
    });
    await prisma.activity.deleteMany({ where: { id: created.id } });
  }
});

test('restaura versão inicial sem casos sem inventar uma correção', async () => {
  const create = await fetch(`${base}/api/content/activities`, {
    method: 'POST',
    headers: { cookie: cookies[0], origin, 'content-type': 'application/json' },
    body: JSON.stringify({
      trackId,
      slug: `sem-casos-${randomUUID()}`,
      position: 2,
      kind: 'CODING',
      title: 'Sem casos',
      content: 'Rascunho',
      starterCode: null,
    }),
  });
  assert.equal(create.status, 201);
  const created = (await create.json()) as {
    id: string;
    versionId: string;
    contentVersion: string;
  };
  const endpoint = `${base}/api/content/activities/${created.id}`;
  const send = (path: string, method: string, body: unknown) =>
    fetch(endpoint + path, {
      method,
      headers: {
        cookie: cookies[0],
        origin,
        'content-type': 'application/json',
      },
      body: JSON.stringify(body),
    });
  try {
    assert.equal(
      (
        await send('/publication', 'PUT', {
          expectedVersion: created.contentVersion,
          published: true,
          expectedPublished: false,
        })
      ).status,
      409,
    );
    const edited = await send('', 'PUT', {
      title: 'Sem casos',
      content: 'Rascunho',
      starterCode: null,
      change: 'RELEVANT',
      expectedVersion: created.contentVersion,
      testCases: [{ stdin: '', expectedOutput: 'x' }],
    });
    assert.equal(edited.status, 200);
    const version = (await edited.json()) as { contentVersion: string };
    const restored = await send(
      `/versions/${created.versionId}/restore`,
      'POST',
      { expectedVersion: version.contentVersion, change: 'RELEVANT' },
    );
    assert.equal(restored.status, 200);
    assert.equal(
      (await prisma.activity.findUniqueOrThrow({ where: { id: created.id } }))
        .gradingRevision,
      null,
    );
    const final = await prisma.activityVersion.findFirstOrThrow({
      where: { activityId: created.id },
      orderBy: { number: 'desc' },
    });
    assert.deepEqual(final.testCases, []);
    assert.equal(final.gradingRevision, null);
  } finally {
    await prisma.activityVersion.deleteMany({
      where: { activityId: created.id },
    });
    await prisma.activity.deleteMany({ where: { id: created.id } });
  }
});

test('consulta editorial respeita revogação concorrente de sessão e de administrador', async () => {
  const auth = app.get(AuthService);
  const original = auth.authenticate.bind(auth);
  async function checkRevocation(
    data: { authVersion?: { increment: number }; contentAdmin?: boolean },
    expected: number,
  ) {
    let unlock!: () => void;
    let started!: () => void;
    let authenticated!: () => void;
    const locked = new Promise<void>((resolve) => {
      started = resolve;
    });
    const gate = new Promise<void>((resolve) => {
      unlock = resolve;
    });
    const guardRead = new Promise<void>((resolve) => {
      authenticated = resolve;
    });
    const pendingUpdate = prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id: users[0] }, data });
      started();
      await gate;
    });
    await locked;
    auth.authenticate = async (token) => {
      const identity = await original(token);
      authenticated();
      return identity;
    };
    let timeout: ReturnType<typeof setTimeout> | undefined;
    try {
      const response = request(cookies[0]);
      await Promise.race([
        guardRead,
        new Promise<never>((_, reject) => {
          timeout = setTimeout(
            () => reject(new Error('Autenticação não ocorreu a tempo.')),
            3000,
          );
        }),
      ]);
      unlock();
      await pendingUpdate;
      assert.equal((await response).status, expected);
    } finally {
      clearTimeout(timeout);
      unlock();
      await pendingUpdate;
      auth.authenticate = original;
    }
  }
  await checkRevocation({ authVersion: { increment: 1 } }, 401);
  await prisma.user.update({
    where: { id: users[0] },
    data: { authVersion: 0 },
  });
  await checkRevocation({ contentAdmin: false }, 403);
  await prisma.user.update({
    where: { id: users[0] },
    data: { contentAdmin: true },
  });
});

test('preserva linha de base atual sem alterar publicação ou inventar edições passadas', async () => {
  const legacyId = randomUUID();
  try {
    await prisma.activity.create({
      data: {
        id: legacyId,
        trackId,
        slug: `legado-${legacyId}`,
        title: 'Atividade legada',
        content: 'Conteúdo atual',
        kind: 'CODING',
        position: 78,
        published: true,
        gradingRevision: 1,
        testCases: {
          create: [
            {
              revision: 1,
              position: 1,
              stdin: 'ENTRADA_LEGADA',
              expectedOutput: 'SAIDA_LEGADA',
            },
          ],
        },
      },
    });
    const endpoint = `${base}/api/content/activities/${legacyId}`;
    const read = await fetch(endpoint, { headers: { cookie: cookies[0] } });
    assert.equal(read.status, 200);
    const current = (await read.json()) as { contentVersion: string };
    const preserve = () =>
      fetch(`${endpoint}/publication`, {
        method: 'PUT',
        headers: {
          cookie: cookies[0],
          origin,
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          published: true,
          expectedPublished: true,
          expectedVersion: current.contentVersion,
        }),
      });
    assert.equal((await preserve()).status, 200);
    assert.equal((await preserve()).status, 200);
    const versions = await prisma.activityVersion.findMany({
      where: { activityId: legacyId },
    });
    assert.equal(versions.length, 1);
    assert.equal(versions[0].change, 'BASELINE');
    assert.equal(versions[0].content, 'Conteúdo atual');
    assert.deepEqual(versions[0].testCases, [
      { position: 1, stdin: 'ENTRADA_LEGADA', expectedOutput: 'SAIDA_LEGADA' },
    ]);
    assert.equal(
      (await prisma.activity.findUniqueOrThrow({ where: { id: legacyId } }))
        .published,
      true,
    );
  } finally {
    await prisma.activityVersion.deleteMany({
      where: { activityId: legacyId },
    });
    await prisma.activity.deleteMany({ where: { id: legacyId } });
  }
});

test('edição versionada exige administrador, preserva versões e dados privados sob concorrência', async () => {
  const list = (cookie: string) =>
    fetch(`${base}/api/content/activities`, { headers: { cookie, origin } });
  assert.equal((await list('')).status, 401);
  assert.equal((await list(cookies[1])).status, 403);
  const listing = await list(cookies[0]);
  assert.equal(listing.status, 200);
  assert.equal(listing.headers.get('cache-control'), 'no-store');
  const listingText = await listing.text();
  assert.ok(!listingText.includes('ENTRADA_PRIVADA'));
  assert.ok(!listingText.includes('SAIDA_PRIVADA'));
  assert.ok(listingText.includes(activityId));
  assert.equal((await request('')).status, 401);
  assert.equal((await request(cookies[1])).status, 403);
  const initial = await request(cookies[0]);
  assert.equal(initial.status, 200);
  assert.equal(initial.headers.get('cache-control'), 'no-store');
  const initialText = await initial.text();
  assert.ok(!initialText.includes('ENTRADA_PRIVADA'));
  assert.ok(!initialText.includes('SAIDA_PRIVADA'));
  const initialBody = JSON.parse(initialText) as {
    title: string;
    content: string;
    starterCode: string;
    contentVersion: string;
  };
  const edit = {
    title: 'Título corrigido',
    content: initialBody.content,
    starterCode: initialBody.starterCode,
    change: 'EDITORIAL',
    expectedVersion: initialBody.contentVersion,
  };
  assert.equal((await request(cookies[1], 'PUT', edit)).status, 403);
  assert.equal(
    (await request(cookies[0], 'PUT', edit, '', 'https://atacante.example'))
      .status,
    403,
  );
  assert.equal(
    (await request(cookies[0], 'PUT', { ...edit, starterCode: 'outro código' }))
      .status,
    400,
  );
  assert.equal(
    (await request(cookies[0], 'PUT', { ...edit, change: 'BASELINE' })).status,
    400,
  );
  assert.equal(
    (
      await request(cookies[0], 'PUT', {
        ...edit,
        testCases: [{ stdin: 'x', expectedOutput: 'y' }],
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await request(cookies[0], 'PUT', {
        ...edit,
        change: 'RELEVANT',
        testCases: [],
      })
    ).status,
    400,
  );
  assert.equal(
    await prisma.activityVersion.count({ where: { activityId } }),
    0,
  );
  const competing = await Promise.all([
    request(cookies[0], 'PUT', edit),
    request(cookies[0], 'PUT', { ...edit, title: 'Outra edição' }),
  ]);
  assert.deepEqual(
    competing.map((response) => response.status).sort(),
    [200, 409],
  );
  const success = competing.find((response) => response.status === 200)!;
  const saved = (await success.json()) as {
    number: number;
    contentVersion: string;
  };
  assert.equal(saved.number, 2);
  assert.notEqual(saved.contentVersion, initialBody.contentVersion);
  const snapshots = await prisma.activityVersion.findMany({
    where: { activityId },
    orderBy: { number: 'asc' },
  });
  assert.equal(snapshots.length, 2);
  assert.equal(snapshots[0].change, 'BASELINE');
  assert.equal(snapshots[0].title, 'Título inicial');
  assert.equal(snapshots[1].change, 'EDITORIAL');
  assert.deepEqual(snapshots[0].testCases, [
    { position: 1, stdin: 'ENTRADA_PRIVADA', expectedOutput: 'SAIDA_PRIVADA' },
    { position: 3, stdin: 'OUTRA_ENTRADA', expectedOutput: 'OUTRA_SAIDA' },
  ]);
  assert.deepEqual(snapshots[1].testCases, snapshots[0].testCases);
  const history = await request(cookies[0], 'GET', undefined, '/versions');
  assert.equal(history.status, 200);
  const historyText = await history.text();
  assert.ok(!historyText.includes('ENTRADA_PRIVADA'));
  assert.ok(!historyText.includes('SAIDA_PRIVADA'));
  assert.equal((JSON.parse(historyText) as unknown[]).length, 2);
  assert.equal(
    (await request(cookies[1], 'GET', undefined, '/versions')).status,
    403,
  );
  assert.equal(
    (
      await prisma.activityDraft.findUniqueOrThrow({
        where: { userId_activityId: { userId: users[1], activityId } },
      })
    ).sourceCode,
    'RASCU NHO',
  );
  const completion = await prisma.activityCompletion.findUniqueOrThrow({
    where: { userId_activityId: { userId: users[1], activityId } },
  });
  assert.equal(completion.xp, 10);
  assert.equal(completion.activityTitle, 'Título inicial');
  const current = (await (await request(cookies[0])).json()) as {
    title: string;
    content: string;
    starterCode: string;
    contentVersion: string;
  };
  const relevant = await request(cookies[0], 'PUT', {
    title: current.title,
    content: current.content,
    change: 'RELEVANT',
    expectedVersion: current.contentVersion,
    starterCode: 'int main(void) { return 0; }',
    testCases: [
      { stdin: 'NOVA_ENTRADA_PRIVADA', expectedOutput: 'NOVA_SAIDA_PRIVADA' },
    ],
  });
  assert.equal(relevant.status, 200);
  assert.equal(((await relevant.json()) as { number: number }).number, 3);
  assert.equal(
    (
      await prisma.activityVersion.findFirstOrThrow({
        where: { activityId, number: 3 },
      })
    ).change,
    'RELEVANT',
  );
  const changedRevision = await prisma.activity.findUniqueOrThrow({
    where: { id: activityId },
    select: { gradingRevision: true },
  });
  assert.equal(changedRevision.gradingRevision, 2);
  const newSnapshot = await prisma.activityVersion.findFirstOrThrow({
    where: { activityId, number: 3 },
  });
  assert.deepEqual(newSnapshot.testCases, [
    {
      position: 1,
      stdin: 'NOVA_ENTRADA_PRIVADA',
      expectedOutput: 'NOVA_SAIDA_PRIVADA',
    },
  ]);
  assert.equal(
    (
      await prisma.activityTestCase.findUniqueOrThrow({
        where: {
          activityId_revision_position: {
            activityId,
            revision: 1,
            position: 1,
          },
        },
      })
    ).expectedOutput,
    'SAIDA_PRIVADA',
  );
  assert.equal(
    (
      await prisma.submissionTestCase.findFirstOrThrow({
        where: { submissionId, position: 1 },
      })
    ).expectedOutput,
    'SAIDA_PRIVADA',
  );
  const updatedHistory = await (
    await request(cookies[0], 'GET', undefined, '/versions')
  ).text();
  assert.ok(!updatedHistory.includes('NOVA_ENTRADA_PRIVADA'));
  assert.ok(!updatedHistory.includes('NOVA_SAIDA_PRIVADA'));
  const beforeRestore = (await (await request(cookies[0])).json()) as {
    contentVersion: string;
  };
  const restorePath = `/versions/${snapshots[0].id}/restore`;
  const restoreBody = {
    expectedVersion: beforeRestore.contentVersion,
    change: 'RELEVANT',
  };
  assert.equal(
    (await request(cookies[1], 'POST', restoreBody, restorePath)).status,
    403,
  );
  assert.equal(
    (
      await request(
        cookies[0],
        'POST',
        { ...restoreBody, expectedVersion: initialBody.contentVersion },
        restorePath,
      )
    ).status,
    409,
  );
  assert.equal(
    (
      await request(
        cookies[0],
        'POST',
        { ...restoreBody, change: 'EDITORIAL' },
        restorePath,
      )
    ).status,
    400,
  );
  const restored = await request(cookies[0], 'POST', restoreBody, restorePath);
  assert.equal(restored.status, 200);
  const restoredText = await restored.text();
  assert.ok(!restoredText.includes('ENTRADA_PRIVADA'));
  assert.ok(!restoredText.includes('SAIDA_PRIVADA'));
  assert.equal((JSON.parse(restoredText) as { number: number }).number, 4);
  const restoredActivity = await prisma.activity.findUniqueOrThrow({
    where: { id: activityId },
  });
  assert.equal(restoredActivity.title, 'Título inicial');
  assert.equal(restoredActivity.gradingRevision, 3);
  assert.equal(
    (
      await prisma.activityTestCase.findUniqueOrThrow({
        where: {
          activityId_revision_position: {
            activityId,
            revision: 3,
            position: 1,
          },
        },
      })
    ).expectedOutput,
    'SAIDA_PRIVADA',
  );
  assert.equal(
    (
      await prisma.activityTestCase.findUniqueOrThrow({
        where: {
          activityId_revision_position: {
            activityId,
            revision: 3,
            position: 3,
          },
        },
      })
    ).expectedOutput,
    'OUTRA_SAIDA',
  );
  const restoredVersion = (
    JSON.parse(restoredText) as { contentVersion: string }
  ).contentVersion;
  const restoreEditorial = await request(
    cookies[0],
    'POST',
    { expectedVersion: restoredVersion, change: 'EDITORIAL' },
    `/versions/${snapshots[1].id}/restore`,
  );
  assert.equal(restoreEditorial.status, 200);
  assert.equal(
    (await prisma.activity.findUniqueOrThrow({ where: { id: activityId } }))
      .gradingRevision,
    3,
  );
  await prisma.activityTestCase.update({
    where: {
      activityId_revision_position: { activityId, revision: 3, position: 1 },
    },
    data: { expectedOutput: 'ALTERAÇÃO_FORA_DO_FLUXO' },
  });
  const changed = (await (await request(cookies[0])).json()) as {
    title: string;
    content: string;
    starterCode: string;
    contentVersion: string;
  };
  const untracked = await request(cookies[0], 'PUT', {
    title: changed.title,
    content: 'Outra edição',
    starterCode: changed.starterCode,
    change: 'RELEVANT',
    expectedVersion: changed.contentVersion,
  });
  assert.equal(untracked.status, 409);
  assert.equal(
    await prisma.activityVersion.count({ where: { activityId } }),
    5,
  );
  assert.equal(
    (
      await request(
        cookies[0],
        'PUT',
        {
          expectedVersion: changed.contentVersion,
          published: true,
          expectedPublished: true,
        },
        '/publication',
      )
    ).status,
    409,
  );
  assert.equal(
    (
      await request(
        cookies[0],
        'PUT',
        {
          expectedVersion: changed.contentVersion,
          published: false,
          expectedPublished: true,
        },
        '/publication',
      )
    ).status,
    200,
  );
  assert.equal(
    (await prisma.activity.findUniqueOrThrow({ where: { id: activityId } }))
      .published,
    false,
  );
  await prisma.user.update({
    where: { id: users[0] },
    data: { contentAdmin: false },
  });
  assert.equal((await request(cookies[0])).status, 403);
});

test('operador concede e revoga acesso apenas para conta confirmada', async () => {
  const command = resolve(__dirname, '../src/content-admin.js');
  const run = (action: string, email: string) =>
    execFileSync(process.execPath, [command, action, email], {
      encoding: 'utf8',
      stdio: 'pipe',
    });
  const email = `${users[1]}@example.test`;
  assert.match(run('grant', email.toUpperCase()), /concedida/);
  assert.equal((await request(cookies[1])).status, 200);
  assert.match(run('revoke', email), /revogada/);
  assert.equal((await request(cookies[1])).status, 403);
  await prisma.user.update({
    where: { id: users[1] },
    data: { emailVerifiedAt: null },
  });
  assert.throws(() => run('grant', email));
  assert.equal(
    (await prisma.user.findUniqueOrThrow({ where: { id: users[1] } }))
      .contentAdmin,
    false,
  );
});
