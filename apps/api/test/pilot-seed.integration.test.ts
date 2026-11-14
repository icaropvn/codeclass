import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { test } from 'node:test';
import { PrismaService } from '../src/platform/database/prisma.service';
import { createApp } from '../src/create-app';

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
  try {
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
      const response = await fetch(
        `${base}/api/tracks/${track.id}/activities/${activity.id}`,
      );
      assert.equal(response.status, 200);
      const body = await response.text();
      assert.ok(!body.includes('expectedOutput'));
      assert.ok(!body.includes('testCases'));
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
  try {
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
      const response = await fetch(
        `${base}/api/tracks/${activity.trackId}/activities/${activity.id}`,
      );
      assert.equal(response.status, activity.published ? 200 : 404);
      const body = await response.text();
      assert.ok(!body.includes('expectedOutput'));
      assert.ok(!body.includes('testCases'));
    }
  } finally {
    if (app) await app.close();
    await prisma.$disconnect();
  }
});
