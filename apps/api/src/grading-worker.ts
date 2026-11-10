import { setTimeout as delay } from 'node:timers/promises';
import { PrismaService } from './platform/database/prisma.service';
import { Judge0Client } from './modules/execution/infrastructure/judge0-client';
import { GradingWorker } from './modules/execution/application/grading-worker';

async function main() {
  if (process.env.NODE_ENV === 'production')
    throw new Error(
      'O processamento de correções está disponível apenas para validação local.',
    );
  const executor = new Judge0Client(
    process.env.JUDGE0_URL ?? 'http://127.0.0.1:2358',
    process.env.JUDGE0_AUTH_TOKEN ?? '',
  );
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
  console.log('Processador local de correções iniciado.');
  try {
    while (!stopping) {
      try {
        if (!(await worker.processOnce())) await delay(1000);
      } catch {
        console.error('Falha temporária no processador de correções.');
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
