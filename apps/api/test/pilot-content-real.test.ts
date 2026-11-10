import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import { after, before, test } from 'node:test';
import { Judge0Client } from '../src/modules/execution/infrastructure/judge0-client';
import { PrismaService } from '../src/platform/database/prisma.service';

const prisma = new PrismaService();
const solutions: Record<string, string> = {
  'dobro-de-um-inteiro':
    '#include <stdio.h>\nint main(void) { int n; if (scanf("%d", &n) != 1) return 1; printf("%d\\n", n * 2); return 0; }\n',
  'soma-de-dois-inteiros':
    '#include <stdio.h>\nint main(void) { int a, b; if (scanf("%d %d", &a, &b) != 2) return 1; printf("%d\\n", a + b); return 0; }\n',
  'par-ou-impar':
    '#include <stdio.h>\nint main(void) { int n; if (scanf("%d", &n) != 1) return 1; printf("%s\\n", n % 2 == 0 ? "PAR" : "IMPAR"); return 0; }\n',
  'soma-de-1-ate-n':
    '#include <stdio.h>\nint main(void) { int n, total = 0; if (scanf("%d", &n) != 1) return 1; for (int i = 1; i <= n; i++) total += i; printf("%d\\n", total); return 0; }\n',
};
before(async () => {
  assert.ok(new URL(process.env.DATABASE_URL ?? '').pathname.endsWith('_test'));
  assert.ok(process.env.JUDGE0_AUTH_TOKEN);
  await prisma.$connect();
});
after(async () => {
  await prisma.$disconnect();
});

test(
  'exercícios piloto aceitam soluções C e rejeitam saída diferente no Judge0',
  { timeout: 300_000 },
  async () => {
    const executor = new Judge0Client(
      process.env.JUDGE0_URL ?? 'http://127.0.0.1:2358',
      process.env.JUDGE0_AUTH_TOKEN ?? '',
    );
    const languageId = await executor.findCLanguageId();
    async function run(
      sourceCode: string,
      stdin: string,
      expectedOutput: string,
    ) {
      const token = await executor.submit({ languageId, sourceCode, stdin });
      const end = Date.now() + 60_000;
      do {
        const status = await executor.status(token, expectedOutput);
        if (status !== 'queued' && status !== 'running') return status;
        await delay(250);
      } while (Date.now() < end);
      throw new Error('Executor não respondeu a tempo.');
    }
    for (const [slug, sourceCode] of Object.entries(solutions)) {
      const activity = await prisma.activity.findFirstOrThrow({
        where: { slug, track: { slug: 'introducao-a-c' } },
        include: {
          testCases: { where: { revision: 1 }, orderBy: { position: 'asc' } },
        },
      });
      assert.equal(activity.gradingRevision, 1);
      assert.ok(activity.testCases.length >= 3);
      for (const item of activity.testCases)
        assert.equal(
          await run(sourceCode, item.stdin, item.expectedOutput),
          'accepted',
          slug,
        );
      assert.equal(
        await run(
          '#include <stdio.h>\nint main(void) { puts("INCORRETO"); return 0; }\n',
          activity.testCases[0].stdin,
          activity.testCases[0].expectedOutput,
        ),
        'wrong_answer',
        slug,
      );
    }
  },
);
