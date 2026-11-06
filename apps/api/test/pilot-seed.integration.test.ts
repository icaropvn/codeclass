import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { test } from 'node:test';
import { PrismaService } from '../src/platform/database/prisma.service';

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
    seed();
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
