import { setTimeout as delay } from 'node:timers/promises';
import { PrismaService } from './platform/database/prisma.service';
import { configuredJudge0Client } from './modules/execution/infrastructure/judge0-client';
import { configuredGoJudgeLabClient } from './modules/execution/infrastructure/go-judge-lab-client';
import { GradingWorker } from './modules/execution/application/grading-worker';

async function main() {
  const provider = process.env.EXECUTOR_PROVIDER ?? 'judge0';
  if (provider !== 'judge0' && provider !== 'gojudge-lab')
    throw new Error('Executor desconhecido.');
  const executor =
    provider === 'gojudge-lab'
      ? configuredGoJudgeLabClient()
      : configuredJudge0Client();
  if (process.env.NODE_ENV === 'production')
    await executor.verifyConfiguration();
  const prisma = new PrismaService();
  await prisma.$connect();
  const worker = new GradingWorker(prisma, executor);
  let stopping = false;
  process.once('SIGINT', () => {
    stopping = true;
  });
  process.once('SIGTERM', () => {
    stopping = true;
  });
  console.log(JSON.stringify({ event: 'worker_started' }));
  let heartbeat = 0;
  try {
    while (!stopping) {
      try {
        if (Date.now() - heartbeat > 10000) {
          await prisma.workerHeartbeat.upsert({
            where: { name: 'grading' },
            create: { name: 'grading' },
            update: { updatedAt: new Date() },
          });
          heartbeat = Date.now();
        }
        if (!(await worker.processOnce())) await delay(1000);
      } catch {
        console.error(JSON.stringify({ event: 'worker_error' }));
        await delay(5000);
      }
    }
  } finally {
    await prisma.$disconnect();
  }
}

void main().catch(() => {
  console.error('Não foi possível iniciar o processador local de correções.');
  process.exitCode = 1;
});
