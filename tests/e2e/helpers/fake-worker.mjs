import { createRequire } from 'node:module';
import { setTimeout as delay } from 'node:timers/promises';
import { randomUUID } from 'node:crypto';

if (!new URL(process.env.DATABASE_URL ?? '').pathname.endsWith('_test'))
  throw new Error('O processador de teste exige banco isolado.');
const require = createRequire(import.meta.url);
const {
  PrismaService,
} = require('../../../apps/api/dist/platform/database/prisma.service.js');
const {
  GradingWorker,
} = require('../../../apps/api/dist/modules/execution/application/grading-worker.js');
const prisma = new PrismaService();
const results = new Map();
const executor = {
  async findCLanguageId() {
    return 50;
  },
  async submit(input) {
    const id = randomUUID();
    results.set(
      id,
      input.sourceCode.includes('E2E_INCORRETO') ? 'wrong_answer' : 'accepted',
    );
    return id;
  },
  async status(id, _expected, captureOutput) {
    const result = results.get(id) ?? 'executor_error';
    if (result === 'wrong_answer')
      captureOutput?.(Buffer.from('Olá, Mundo!\n'));
    return result;
  },
};
let stopping = false;
process.once('SIGTERM', () => {
  stopping = true;
});
process.once('SIGINT', () => {
  stopping = true;
});
await prisma.$connect();
try {
  const worker = new GradingWorker(prisma, executor);
  while (!stopping) {
    if (!(await worker.processOnce())) await delay(100);
  }
} finally {
  await prisma.$disconnect();
}
