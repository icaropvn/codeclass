import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { test } from 'node:test';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { PrismaService } from '../src/platform/database/prisma.service';
import { createApp } from '../src/create-app';
import { ContentEditorService } from '../src/modules/learning/application/content-editor.service';
import { reviewedCActivities } from '../prisma/reviewed-c-activities';

const reviewedSlugs = [
  'funcoes-em-c',
  'quadrado-com-funcao',
  'vetores-em-c',
  'soma-de-vetor',
  'matrizes-em-c',
  'diagonal-principal',
  'maior-valor-vetor',
  'busca-linear-vetor',
  'soma-colunas-matriz',
];

function seed() {
  execFileSync(process.execPath, ['--import', 'tsx', 'prisma/seed.ts'], {
    stdio: 'pipe',
  });
}

async function checkPrivateCasesStayHidden(response: Response) {
  const { publicExample, ...detail } = (await response.json()) as Record<
    string,
    unknown
  >;
  const body = JSON.stringify(detail);
  assert.ok(!body.includes('expectedOutput'));
  assert.ok(!body.includes('testCases'));
  if (publicExample != null) {
    const example = publicExample as Record<string, unknown>;
    assert.deepEqual(Object.keys(example).sort(), ['expectedOutput', 'stdin']);
    assert.equal(typeof example.stdin, 'string');
    assert.equal(typeof example.expectedOutput, 'string');
  }
}

async function createStudent(prisma: PrismaService) {
  const id = randomUUID();
  const token = randomBytes(32).toString('base64url');
  await prisma.user.create({
    data: {
      id,
      name: 'Aluno de teste',
      email: `${id}@example.test`,
      passwordHash: 'fixture',
      emailVerifiedAt: new Date(),
      studentTestActive: true,
    },
  });
  await prisma.authSession.create({
    data: {
      userId: id,
      tokenHash: createHash('sha256').update(token).digest('hex'),
      authVersion: 0,
      expiresAt: new Date(Date.now() + 60_000),
    },
  });
  return { id, cookie: `codeclass_session=${token}` };
}

test('configura o caso piloto de modo idempotente sem substituir edição existente', async () => {
  assert.ok(new URL(process.env.DATABASE_URL ?? '').pathname.endsWith('_test'));
  const prisma = new PrismaService();
  await prisma.$connect();
  let original:
    { id: string; content: string; gradingRevision: number | null } | undefined;
  try {
    const existing = await prisma.activity.findMany({
      where: { track: { slug: 'introducao-a-c' }, slug: { in: reviewedSlugs } },
      select: { slug: true },
    });
    seed();
    const inserted = await prisma.activity.findMany({
      where: {
        track: { slug: 'introducao-a-c' },
        slug: {
          in: reviewedSlugs.filter(
            (slug) => !existing.some((item) => item.slug === slug),
          ),
        },
      },
    });
    assert.ok(inserted.every((activity) => activity.published));
    assert.ok(
      inserted
        .filter((activity) => activity.kind === 'CODING')
        .every((activity) =>
          activity.content.includes('não confirma a estrutura do código'),
        ),
    );
    for (const slug of ['funcoes-em-c', 'vetores-em-c', 'matrizes-em-c']) {
      const activity = inserted.find((item) => item.slug === slug);
      if (activity)
        assert.ok(activity.content.includes('#include <stdio.h>\n'));
    }
    const activity = await prisma.activity.findFirstOrThrow({
      where: { slug: 'ola-mundo', track: { slug: 'introducao-a-c' } },
      select: { id: true, content: true, gradingRevision: true },
    });
    original = activity;
    assert.equal(activity.gradingRevision, 1);
    const cases = await prisma.activityTestCase.findMany({
      where: { activityId: activity.id, revision: 1 },
    });
    assert.equal(cases.length, 1);
    assert.equal(cases[0].stdin, '');
    assert.equal(cases[0].expectedOutput, 'Olá, mundo!\n');
    seed();
    assert.equal(
      await prisma.activityTestCase.count({
        where: { activityId: activity.id, revision: 1 },
      }),
      1,
    );

    await prisma.activity.update({
      where: { id: activity.id },
      data: { content: 'Enunciado editado', gradingRevision: null },
    });
    seed();
    const edited = await prisma.activity.findUniqueOrThrow({
      where: { id: activity.id },
      select: { content: true, gradingRevision: true },
    });
    assert.deepEqual(edited, {
      content: 'Enunciado editado',
      gradingRevision: null,
    });
  } finally {
    if (original)
      await prisma.activity.update({
        where: { id: original.id },
        data: {
          content: original.content,
          gradingRevision: original.gradingRevision,
        },
      });
    await prisma.$disconnect();
  }
});

test('amplia a trilha com casos variados sem expor dados privados nem sobrescrever edições', async () => {
  assert.ok(new URL(process.env.DATABASE_URL ?? '').pathname.endsWith('_test'));
  const prisma = new PrismaService();
  await prisma.$connect();
  const calculations: Record<string, (input: number[]) => number | string> = {
    'dobro-de-um-inteiro': ([n]) => n * 2,
    'soma-de-dois-inteiros': ([a, b]) => a + b,
    'par-ou-impar': ([n]) => (n % 2 === 0 ? 'PAR' : 'IMPAR'),
    'soma-de-1-ate-n': ([n]) => (n * (n + 1)) / 2,
  };
  let original:
    | { id: string; content: string; caseId: string; expectedOutput: string }
    | undefined;
  let app: Awaited<ReturnType<typeof createApp>> | undefined;
  let student: Awaited<ReturnType<typeof createStudent>> | undefined;
  try {
    student = await createStudent(prisma);
    seed();
    const track = await prisma.learningTrack.findUniqueOrThrow({
      where: { slug: 'introducao-a-c' },
      include: {
        activities: {
          orderBy: { position: 'asc' },
          include: { testCases: { orderBy: { position: 'asc' } } },
        },
      },
    });
    assert.equal(
      track.activities.filter((item) => item.position <= 10 && item.published)
        .length,
      10,
    );
    for (const [slug, calculate] of Object.entries(calculations)) {
      const activity = track.activities.find((item) => item.slug === slug);
      assert.ok(activity);
      assert.equal(activity.kind, 'CODING');
      assert.equal(activity.gradingRevision, 1);
      assert.ok(activity.testCases.length >= 3);
      for (const item of activity.testCases) {
        assert.equal(item.revision, 1);
        const input = item.stdin.trim().split(/\s+/).map(Number);
        assert.equal(item.expectedOutput, `${calculate(input)}\n`);
      }
    }
    app = await createApp();
    await app.listen(0, '127.0.0.1');
    const base = await app.getUrl();
    for (const slug of Object.keys(calculations)) {
      const activity = track.activities.find((item) => item.slug === slug)!;
      const response: Response = await fetch(
        `${base}/api/tracks/${track.id}/activities/${activity.id}`,
        { headers: { cookie: student.cookie } },
      );
      assert.equal(response.status, 200);
      await checkPrivateCasesStayHidden(response);
    }
    const activity = track.activities.find(
      (item) => item.slug === 'dobro-de-um-inteiro',
    )!;
    const first = activity.testCases[0];
    original = {
      id: activity.id,
      content: activity.content,
      caseId: first.id,
      expectedOutput: first.expectedOutput,
    };
    await prisma.activity.update({
      where: { id: activity.id },
      data: { content: 'Editado para teste' },
    });
    await prisma.activityTestCase.update({
      where: { id: first.id },
      data: { expectedOutput: 'editado\n' },
    });
    seed();
    const unchanged = await prisma.activity.findUniqueOrThrow({
      where: { id: activity.id },
      include: { testCases: { orderBy: { position: 'asc' } } },
    });
    assert.equal(unchanged.content, 'Editado para teste');
    assert.equal(unchanged.testCases[0].expectedOutput, 'editado\n');
    assert.equal(unchanged.testCases.length, activity.testCases.length);
  } finally {
    if (student) await prisma.user.deleteMany({ where: { id: student.id } });
    if (app) await app.close();
    if (original) {
      await prisma.activity.update({
        where: { id: original.id },
        data: { content: original.content },
      });
      await prisma.activityTestCase.update({
        where: { id: original.caseId },
        data: { expectedOutput: original.expectedOutput },
      });
    }
    await prisma.$disconnect();
  }
});

test('prepara conteúdos aprovados e preserva atividades existentes ao repetir o seed', async () => {
  assert.ok(new URL(process.env.DATABASE_URL ?? '').pathname.endsWith('_test'));
  const prisma = new PrismaService();
  await prisma.$connect();
  let app: Awaited<ReturnType<typeof createApp>> | undefined;
  let student: Awaited<ReturnType<typeof createStudent>> | undefined;
  try {
    student = await createStudent(prisma);
    const existing = await prisma.activity.findMany({
      where: { track: { slug: 'introducao-a-c' }, slug: { in: reviewedSlugs } },
      select: { slug: true, published: true, content: true },
    });
    seed();
    seed();
    const activities = await prisma.activity.findMany({
      where: {
        track: { slug: 'introducao-a-c' },
        slug: {
          in: reviewedSlugs,
        },
      },
      include: { testCases: true },
    });
    assert.equal(activities.length, 9);
    for (const activity of activities) {
      const before = existing.find((item) => item.slug === activity.slug);
      if (before) {
        assert.equal(activity.published, before.published);
        assert.equal(activity.content, before.content);
      } else assert.equal(activity.published, true);
    }
    const calculations: Record<string, (input: number[]) => number | string> = {
      'quadrado-com-funcao': ([n]) => n * n,
      'soma-de-vetor': ([n, ...values]) =>
        values.slice(0, n).reduce((sum, value) => sum + value, 0),
      'diagonal-principal': (values) => values[0] + values[4] + values[8],
      'maior-valor-vetor': ([n, ...values]) => Math.max(...values.slice(0, n)),
      'busca-linear-vetor': ([n, ...values]) =>
        values.slice(0, n).indexOf(values[n]),
      'soma-colunas-matriz': (values) =>
        [0, 1, 2]
          .map((i) => values[i] + values[i + 3] + values[i + 6])
          .join(' '),
    };
    for (const [slug, calculate] of Object.entries(calculations)) {
      const activity = activities.find((item) => item.slug === slug);
      assert.ok(activity);
      assert.equal(activity.gradingRevision, 1);
      assert.equal(activity.testCases.length, 4);
      for (const item of activity.testCases) {
        const input = item.stdin.trim().split(/\s+/).map(Number);
        assert.equal(item.expectedOutput, `${calculate(input)}\n`);
      }
    }
    app = await createApp();
    await app.listen(0, '127.0.0.1');
    const base = await app.getUrl();
    for (const activity of activities) {
      const response: Response = await fetch(
        `${base}/api/tracks/${activity.trackId}/activities/${activity.id}`,
        { headers: { cookie: student.cookie } },
      );
      assert.equal(response.status, activity.published ? 200 : 404);
      await checkPrivateCasesStayHidden(response);
    }
  } finally {
    if (student) await prisma.user.deleteMany({ where: { id: student.id } });
    if (app) await app.close();
    await prisma.$disconnect();
  }
});

test('publica a sequência aprovada de strings com casos corretos e preserva edições no seed', async () => {
  assert.ok(new URL(process.env.DATABASE_URL ?? '').pathname.endsWith('_test'));
  const prisma = new PrismaService();
  await prisma.$connect();
  let app: Awaited<ReturnType<typeof createApp>> | undefined;
  let student: Awaited<ReturnType<typeof createStudent>> | undefined;
  let original: { id: string; content: string } | undefined;
  try {
    student = await createStudent(prisma);
    seed();
    const activities = await prisma.activity.findMany({
      where: {
        track: { slug: 'introducao-a-c' },
        slug: {
          in: [
            'strings-em-c',
            'tamanho-da-palavra',
            'contar-vogais',
            'palavra-invertida',
          ],
        },
      },
      include: { testCases: { orderBy: { position: 'asc' } } },
      orderBy: { position: 'asc' },
    });
    assert.deepEqual(
      activities.map(({ slug, position }) => [slug, position]),
      [
        ['strings-em-c', 20],
        ['tamanho-da-palavra', 21],
        ['contar-vogais', 22],
        ['palavra-invertida', 23],
      ],
    );
    assert.ok(activities.every(({ published }) => published));
    assert.match(activities[0].content, /scanf\("%100s", palavra\)/);
    assert.ok(activities[0].content.includes("palavra[tamanho] != '\\0'"));
    const calculate: Record<string, (word: string) => string> = {
      'tamanho-da-palavra': (word) => String(word.length),
      'contar-vogais': (word) =>
        String([...word].filter((letter) => 'aeiou'.includes(letter)).length),
      'palavra-invertida': (word) => [...word].reverse().join(''),
    };
    for (const activity of activities.slice(1)) {
      assert.equal(activity.kind, 'CODING');
      assert.equal(activity.gradingRevision, 1);
      assert.equal(activity.testCases.length, 4);
      assert.ok(
        activity.content.includes('não confirma a estrutura do código'),
      );
      for (const item of activity.testCases) {
        assert.equal(item.revision, 1);
        assert.match(item.stdin, /^[a-z]{1,100}\n$/);
        assert.equal(
          item.expectedOutput,
          `${calculate[activity.slug](item.stdin.trim())}\n`,
        );
      }
      assert.ok(
        activity.testCases.some(({ stdin }) => stdin.trim().length === 100),
      );
    }
    app = await createApp();
    await app.listen(0, '127.0.0.1');
    const base = await app.getUrl();
    for (const activity of activities) {
      const response: Response = await fetch(
        `${base}/api/tracks/${activity.trackId}/activities/${activity.id}`,
        { headers: { cookie: student.cookie } },
      );
      assert.equal(response.status, 200);
      await checkPrivateCasesStayHidden(response);
    }
    original = { id: activities[0].id, content: activities[0].content };
    await prisma.activity.update({
      where: { id: original.id },
      data: { content: 'Edição preservada' },
    });
    seed();
    assert.equal(
      (await prisma.activity.findUniqueOrThrow({ where: { id: original.id } }))
        .content,
      'Edição preservada',
    );
    assert.equal(
      await prisma.activityTestCase.count({
        where: { activityId: activities[1].id, revision: 1 },
      }),
      4,
    );
  } finally {
    if (student) await prisma.user.deleteMany({ where: { id: student.id } });
    if (original)
      await prisma.activity.update({
        where: { id: original.id },
        data: { content: original.content },
      });
    if (app) await app.close();
    await prisma.$disconnect();
  }
});

test('publica conteúdo de strings pelo fluxo editorial preservando a versão e a correção', async () => {
  assert.ok(new URL(process.env.DATABASE_URL ?? '').pathname.endsWith('_test'));
  const prisma = new PrismaService();
  await prisma.$connect();
  const userId = randomUUID();
  const trackId = randomUUID();
  const sessionId = randomUUID();
  try {
    await prisma.user.create({
      data: {
        id: userId,
        name: 'Editora de teste',
        email: `${userId}@example.test`,
        passwordHash: 'fixture',
        contentAdmin: true,
        emailVerifiedAt: new Date(),
      },
    });
    await prisma.authSession.create({
      data: {
        id: sessionId,
        userId,
        tokenHash: randomUUID(),
        authVersion: 0,
        expiresAt: new Date(Date.now() + 60_000),
      },
    });
    const max = await prisma.learningTrack.aggregate({
      _max: { position: true },
    });
    await prisma.learningTrack.create({
      data: {
        id: trackId,
        slug: trackId,
        title: 'Trilha de teste',
        description: 'Conteúdo fictício',
        position: (max._max.position ?? 0) + 1,
        published: true,
      },
    });
    const service = new ContentEditorService(prisma);
    const actor = { userId, sessionId };
    const activities = reviewedCActivities('código inicial').filter(
      ({ position }) => position >= 20,
    );
    assert.equal(activities.length, 4);
    for (const { cases, ...activity } of activities) {
      const created = await service.create(actor, {
        ...activity,
        trackId,
        ...(activity.kind === 'CODING' ? { testCases: cases } : {}),
      });
      const before = await service.read(actor, created.id);
      assert.equal(before.published, false);
      assert.ok(!JSON.stringify(before).includes('expectedOutput'));
      await service.setPublication(actor, created.id, {
        published: true,
        expectedPublished: false,
        expectedVersion: created.contentVersion,
      });
      const stored = await prisma.activity.findUniqueOrThrow({
        where: { id: created.id },
        include: {
          versions: true,
          testCases: { orderBy: { position: 'asc' } },
        },
      });
      assert.equal(stored.published, true);
      assert.equal(stored.versions.length, 1);
      assert.equal(stored.versions[0].change, 'BASELINE');
      assert.deepEqual(
        stored.testCases.map(({ stdin, expectedOutput }) => ({
          stdin,
          expectedOutput,
        })),
        cases,
      );
      assert.deepEqual(
        stored.versions[0].testCases,
        cases.map((item, index) => ({ ...item, position: index + 1 })),
      );
    }
  } finally {
    await prisma.activityVersion.deleteMany({
      where: { activity: { trackId } },
    });
    await prisma.activity.deleteMany({ where: { trackId } });
    await prisma.learningTrack.deleteMany({ where: { id: trackId } });
    await prisma.user.deleteMany({ where: { id: userId } });
    await prisma.$disconnect();
  }
});
