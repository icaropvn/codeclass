import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { after, before, test } from 'node:test';
import { GradingWorker } from '../src/modules/execution/application/grading-worker';
import { Judge0Client } from '../src/modules/execution/infrastructure/judge0-client';
import { PrismaService } from '../src/platform/database/prisma.service';

const prisma = new PrismaService();
const userId = randomUUID();
const trackId = randomUUID();
const activityId = randomUUID();
let time = Date.now();

before(async () => {
  assert.ok(new URL(process.env.DATABASE_URL ?? '').pathname.endsWith('_test'));
  assert.ok(process.env.JUDGE0_AUTH_TOKEN);
  await prisma.$connect();
  await prisma.user.create({
    data: {
      id: userId,
      name: 'Aluno fictício',
      email: `${userId}@example.test`,
      passwordHash: 'fixture',
    },
  });
  await prisma.learningTrack.create({
    data: {
      id: trackId,
      slug: trackId,
      title: 'Teste',
      description: 'Teste',
      position: 940,
      published: true,
    },
  });
  await prisma.activity.create({
    data: {
      id: activityId,
      trackId,
      slug: activityId,
      title: 'Teste',
      content: 'Teste',
      kind: 'CODING',
      position: 1,
      published: true,
    },
  });
});
after(async () => {
  await prisma.user.deleteMany({ where: { id: userId } });
  await prisma.activity.deleteMany({ where: { trackId } });
  await prisma.learningTrack.deleteMany({ where: { id: trackId } });
  await prisma.$disconnect();
});

test(
  'processador registra resultados reais e recompensa somente a primeira conclusão',
  { timeout: 90_000 },
  async () => {
    const executor = new Judge0Client(
      process.env.JUDGE0_URL ?? 'http://127.0.0.1:2358',
      process.env.JUDGE0_AUTH_TOKEN ?? '',
    );
    await executor.verifyConfiguration();
    const worker = new GradingWorker(prisma, executor, () => new Date(time));
    const cases = [
      {
        source:
          '#include <stdio.h>\nint main(void) { printf("Olá, mundo!\\n"); return 0; }\n',
        expected: 'ACCEPTED',
      },
      {
        source:
          '#include <stdio.h>\nint main(void) { printf("Olá, mundo!"); return 0; }\n',
        expected: 'WRONG_ANSWER',
      },
      { source: 'int main( {\n', expected: 'COMPILATION_ERROR' },
      {
        source:
          '#include <stdio.h>\nint main(void) { printf("Olá, mundo!\\n"); return 0; }\n',
        expected: 'ACCEPTED',
      },
    ] as const;
    for (const example of cases) {
      const submission = await prisma.submission.create({
        data: {
          userId,
          activityId,
          requestKey: randomUUID(),
          sourceCode: example.source,
          activityTitle: 'Teste',
          trackTitle: 'Teste',
          status: 'QUEUED',
          gradingRevision: 1,
          nextCheckAt: new Date(time),
          testCases: {
            create: [
              { position: 1, stdin: '', expectedOutput: 'Olá, mundo!\n' },
            ],
          },
        },
      });
      let status = '';
      for (let attempt = 0; attempt < 120; attempt++) {
        await worker.processOnce();
        status = (
          await prisma.submission.findUniqueOrThrow({
            where: { id: submission.id },
          })
        ).status;
        if (!['QUEUED', 'RUNNING'].includes(status)) break;
        await delay(250);
        time += 1000;
      }
      assert.equal(status, example.expected);
      if (example.expected === 'WRONG_ANSWER') {
        const saved = await prisma.submission.findUniqueOrThrow({
          where: { id: submission.id },
        });
        assert.deepEqual(saved.feedback, {
          input: { base64: '', truncated: false },
          actual: {
            base64: Buffer.from('Olá, mundo!').toString('base64'),
            truncated: false,
          },
          expected: {
            base64: Buffer.from('Olá, mundo!\n').toString('base64'),
            truncated: false,
          },
        });
      }
    }
    const completions = await prisma.activityCompletion.findMany({
      where: { userId, activityId },
    });
    assert.equal(completions.length, 1);
    assert.equal(completions[0].xp, 10);
    assert.equal(completions[0].points, 10);
  },
);
