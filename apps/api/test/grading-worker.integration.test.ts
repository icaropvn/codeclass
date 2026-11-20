import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, afterEach, before, test } from 'node:test';
import {
  GradingWorker,
  type CodeExecutor,
  type SynchronousCodeExecutor,
} from '../src/modules/execution/application/grading-worker';
import {
  ExecutionRequestError,
  type ExecutionStatus,
} from '../src/modules/execution/infrastructure/judge0-client';
import { PrismaService } from '../src/platform/database/prisma.service';
import { countRecentExecutorFailures } from '../src/platform/health/executor-alerts';

const prisma = new PrismaService();
const userId = randomUUID();
const trackId = randomUUID();
const activityId = randomUUID();
let time = new Date('2026-11-06T12:00:00.000Z');
const now = () => new Date(time);
function advance(ms: number) {
  time = new Date(time.getTime() + ms);
}

class FakeExecutor implements CodeExecutor {
  sends = 0;
  lookups = 0;
  send: () => Promise<string> = async () => 'executor-id';
  lookup: (capture?: (output: Buffer) => void) => Promise<ExecutionStatus> =
    async () => 'accepted';
  async findCLanguageId() {
    return 50;
  }
  async submit() {
    this.sends++;
    return this.send();
  }
  async status(
    _id: string,
    _expected: string,
    capture?: (output: Buffer) => void,
  ) {
    this.lookups++;
    return this.lookup(capture);
  }
}

class FakeSynchronousExecutor implements SynchronousCodeExecutor {
  executions = 0;
  verify: () => Promise<void> = async () => {};
  run: () => Promise<ExecutionStatus> = async () => 'accepted';
  async verifyConfiguration() {
    await this.verify();
  }
  async executeCase() {
    this.executions++;
    return this.run();
  }
}

async function submission() {
  return prisma.submission.create({
    data: {
      userId,
      activityId,
      requestKey: randomUUID(),
      sourceCode: 'int main(void) { return 0; }',
      activityTitle: 'Código',
      trackTitle: 'Trilha',
      status: 'QUEUED',
      gradingRevision: 1,
      nextCheckAt: now(),
      testCases: {
        create: [
          { position: 1, stdin: 'privado', expectedOutput: 'resposta\n' },
        ],
      },
    },
    include: { testCases: true },
  });
}

before(async () => {
  assert.ok(new URL(process.env.DATABASE_URL ?? '').pathname.endsWith('_test'));
  await prisma.$connect();
  await prisma.user.create({
    data: {
      id: userId,
      name: 'Aluno teste',
      email: `${userId}@example.test`,
      passwordHash: 'fixture',
    },
  });
  await prisma.learningTrack.create({
    data: {
      id: trackId,
      slug: trackId,
      title: 'Trilha',
      description: 'Teste',
      position: 920,
      published: true,
    },
  });
  await prisma.activity.create({
    data: {
      id: activityId,
      trackId,
      slug: activityId,
      title: 'Código',
      content: 'Teste',
      kind: 'CODING',
      position: 1,
      published: true,
    },
  });
});
afterEach(async () => {
  await prisma.activityCompletion.deleteMany({ where: { userId } });
  await prisma.submission.deleteMany({ where: { userId } });
  time = new Date('2026-11-06T12:00:00.000Z');
});
after(async () => {
  await prisma.user.deleteMany({ where: { id: userId } });
  await prisma.activity.deleteMany({ where: { trackId } });
  await prisma.learningTrack.deleteMany({ where: { id: trackId } });
  await prisma.$disconnect();
});

test('executor síncrono preserva concessão única e impede execução concorrente', async () => {
  const item = await submission();
  await prisma.submission.update({
    where: { id: item.id },
    data: { activeTimeMsSnapshot: 12000 },
  });
  await prisma.activityTimeSession.create({
    data: { id: randomUUID(), userId, activityId, lastSequence: 0 },
  });
  const executor = new FakeSynchronousExecutor();
  let started!: () => void;
  let finish!: () => void;
  const running = new Promise<void>((resolve) => (started = resolve));
  const gate = new Promise<void>((resolve) => (finish = resolve));
  executor.run = async () => {
    started();
    await gate;
    return 'accepted';
  };
  const a = new GradingWorker(prisma, executor, now);
  const b = new GradingWorker(prisma, executor, now);
  const first = a.processOnce();
  await running;
  await b.processOnce();
  finish();
  await first;
  assert.equal(executor.executions, 1);
  assert.equal(
    (await prisma.submission.findUniqueOrThrow({ where: { id: item.id } }))
      .status,
    'ACCEPTED',
  );
  assert.equal(
    await prisma.activityCompletion.count({ where: { userId, activityId } }),
    1,
  );
  assert.equal(
    (
      await prisma.activityCompletion.findUniqueOrThrow({
        where: { userId_activityId: { userId, activityId } },
      })
    ).activeTimeMs,
    12000,
  );
  assert.equal(
    await prisma.activityTimeSession.count({ where: { userId } }),
    0,
  );
});

test('executor síncrono preserva envio incerto e não repete após interrupção', async () => {
  const item = await submission();
  const executor = new FakeSynchronousExecutor();
  executor.run = async () => {
    throw new ExecutionRequestError('unknown');
  };
  const worker = new GradingWorker(prisma, executor, now);
  await worker.processOnce();
  assert.equal(
    (await prisma.submission.findUniqueOrThrow({ where: { id: item.id } }))
      .status,
    'UNKNOWN',
  );
  advance(100_000);
  await worker.processOnce();
  assert.equal(executor.executions, 1);
  assert.equal(
    await prisma.activityCompletion.count({ where: { userId, activityId } }),
    0,
  );
});

test('executor síncrono concede recompensa somente após todos os casos corretos', async () => {
  const item = await submission();
  await prisma.submissionTestCase.create({
    data: {
      submissionId: item.id,
      position: 2,
      stdin: 'outro caso',
      expectedOutput: 'outra resposta\n',
    },
  });
  const executor = new FakeSynchronousExecutor();
  const worker = new GradingWorker(prisma, executor, now);
  await worker.processOnce();
  assert.equal(
    (await prisma.submission.findUniqueOrThrow({ where: { id: item.id } }))
      .status,
    'QUEUED',
  );
  assert.equal(
    await prisma.activityCompletion.count({ where: { userId, activityId } }),
    0,
  );
  await worker.processOnce();
  assert.equal(
    (await prisma.submission.findUniqueOrThrow({ where: { id: item.id } }))
      .status,
    'ACCEPTED',
  );
  assert.equal(executor.executions, 2);
  assert.equal(
    await prisma.activityCompletion.count({ where: { userId, activityId } }),
    1,
  );
});

test('executor síncrono não recompensa resposta incorreta', async () => {
  const item = await submission();
  const executor = new FakeSynchronousExecutor();
  executor.run = async () => 'wrong_answer';
  await new GradingWorker(prisma, executor, now).processOnce();
  assert.equal(
    (await prisma.submission.findUniqueOrThrow({ where: { id: item.id } }))
      .status,
    'WRONG_ANSWER',
  );
  assert.equal(
    await prisma.activityCompletion.count({ where: { userId, activityId } }),
    0,
  );
});

test('indisponibilidade antes do envio síncrono mantém a tentativa na fila', async () => {
  const item = await submission();
  const executor = new FakeSynchronousExecutor();
  executor.verify = async () => {
    throw new ExecutionRequestError('unavailable');
  };
  await new GradingWorker(prisma, executor, now).processOnce();
  const saved = await prisma.submission.findUniqueOrThrow({
    where: { id: item.id },
    include: { testCases: true },
  });
  assert.equal(saved.status, 'QUEUED');
  assert.equal(saved.testCases[0].status, 'PENDING');
  assert.equal(executor.executions, 0);
});

test('troca experimental preserva token anterior para retomada pelo Judge0', async () => {
  const item = await submission();
  const original = new FakeExecutor();
  await new GradingWorker(prisma, original, now).processOnce();
  advance(1_000);
  const alternative = new FakeSynchronousExecutor();
  await new GradingWorker(prisma, alternative, now).processOnce();
  assert.equal(
    (await prisma.submission.findUniqueOrThrow({ where: { id: item.id } }))
      .status,
    'RUNNING',
  );
  assert.equal(alternative.executions, 0);
  advance(5_000);
  await new GradingWorker(prisma, original, now).processOnce();
  assert.equal(
    (await prisma.submission.findUniqueOrThrow({ where: { id: item.id } }))
      .status,
    'ACCEPTED',
  );
});

test('processadores concorrentes não duplicam envio nem recompensa por repetição', async () => {
  const first = await submission();
  const executor = new FakeExecutor();
  const a = new GradingWorker(prisma, executor, now);
  const b = new GradingWorker(prisma, executor, now);
  await Promise.all([a.processOnce(), b.processOnce()]);
  assert.equal(executor.sends, 1);
  advance(1000);
  await a.processOnce();
  assert.equal(
    (await prisma.submission.findUniqueOrThrow({ where: { id: first.id } }))
      .status,
    'ACCEPTED',
  );
  const second = await submission();
  await b.processOnce();
  advance(1000);
  await b.processOnce();
  assert.equal(
    (await prisma.submission.findUniqueOrThrow({ where: { id: second.id } }))
      .status,
    'ACCEPTED',
  );
  const completions = await prisma.activityCompletion.findMany({
    where: { userId, activityId },
  });
  assert.equal(completions.length, 1);
  assert.equal(completions[0].xp, 10);
  assert.equal(completions[0].points, 10);
});

test(
  'aceites simultâneos da mesma atividade geram uma única recompensa',
  { timeout: 10000 },
  async () => {
    const first = await submission();
    const second = await submission();
    await prisma.submissionTestCase.updateMany({
      where: { submissionId: { in: [first.id, second.id] } },
      data: { status: 'SENT', executorToken: 'executor-id', sentAt: now() },
    });
    const executor = new FakeExecutor();
    let firstStarted!: () => void;
    let secondStarted!: () => void;
    const firstWait = new Promise<void>((resolve) => {
      firstStarted = resolve;
    });
    const secondWait = new Promise<void>((resolve) => {
      secondStarted = resolve;
    });
    let unblock!: () => void;
    const gate = new Promise<void>((resolve) => {
      unblock = resolve;
    });
    let started = 0;
    executor.lookup = async () => {
      if (++started === 1) firstStarted();
      else secondStarted();
      await gate;
      return 'accepted';
    };
    const firstWork = new GradingWorker(prisma, executor, now).processOnce();
    await firstWait;
    const secondWork = new GradingWorker(prisma, executor, now).processOnce();
    await secondWait;
    unblock();
    await Promise.all([firstWork, secondWork]);
    const results = await prisma.submission.findMany({
      where: { id: { in: [first.id, second.id] } },
      select: { status: true },
    });
    assert.deepEqual(
      results.map((item) => item.status),
      ['ACCEPTED', 'ACCEPTED'],
    );
    const rewards = await prisma.activityCompletion.findMany({
      where: { userId, activityId },
    });
    assert.equal(rewards.length, 1);
    assert.equal(rewards[0].xp, 10);
    assert.equal(rewards[0].points, 10);
  },
);

test('aguarda indisponibilidade antes do envio e retoma sem criar resultado duplicado', async () => {
  const item = await submission();
  const executor = new FakeExecutor();
  executor.send = async () => {
    throw new ExecutionRequestError('unavailable');
  };
  const worker = new GradingWorker(prisma, executor, now);
  await worker.processOnce();
  assert.equal(
    (await prisma.submission.findUniqueOrThrow({ where: { id: item.id } }))
      .status,
    'QUEUED',
  );
  assert.equal(
    (
      await prisma.submissionTestCase.findUniqueOrThrow({
        where: { id: item.testCases[0].id },
      })
    ).status,
    'PENDING',
  );
  assert.equal(await worker.processOnce(), false);
  executor.send = async () => 'executor-id';
  advance(5000);
  await worker.processOnce();
  advance(1000);
  await worker.processOnce();
  assert.equal(
    (await prisma.submission.findUniqueOrThrow({ where: { id: item.id } }))
      .status,
    'ACCEPTED',
  );
});

test('só concede recompensa se todos os casos de uma tentativa forem aceitos', async () => {
  const item = await submission();
  await prisma.submissionTestCase.create({
    data: {
      submissionId: item.id,
      position: 2,
      stdin: 'segunda entrada',
      expectedOutput: 'outra saída\n',
    },
  });
  const executor = new FakeExecutor();
  let results = 0;
  executor.lookup = async () => (++results === 1 ? 'accepted' : 'wrong_answer');
  const worker = new GradingWorker(prisma, executor, now);
  await worker.processOnce();
  advance(1000);
  await worker.processOnce();
  assert.equal(await prisma.activityCompletion.count({ where: { userId } }), 0);
  await worker.processOnce();
  advance(1000);
  await worker.processOnce();
  assert.equal(
    (await prisma.submission.findUniqueOrThrow({ where: { id: item.id } }))
      .status,
    'WRONG_ANSWER',
  );
  assert.equal(executor.sends, 2);
  assert.equal(await prisma.activityCompletion.count({ where: { userId } }), 0);
});

test('guarda apenas o caso divergente com saída limitada; provas não recebem detalhes', async () => {
  const item = await submission();
  const executor = new FakeExecutor();
  executor.lookup = async (capture) => {
    capture?.(Buffer.from('x'.repeat(16_385)));
    return 'wrong_answer';
  };
  const worker = new GradingWorker(prisma, executor, now);
  await worker.processOnce();
  advance(1000);
  await worker.processOnce();
  const saved = await prisma.submission.findUniqueOrThrow({
    where: { id: item.id },
  });
  assert.equal(saved.status, 'WRONG_ANSWER');
  assert.deepEqual(saved.feedback, {
    input: {
      base64: Buffer.from('privado').toString('base64'),
      truncated: false,
    },
    expected: {
      base64: Buffer.from('resposta\n').toString('base64'),
      truncated: false,
    },
    actual: {
      base64: Buffer.from('x'.repeat(16_384)).toString('base64'),
      truncated: true,
    },
  });
  assert.equal(await prisma.activityCompletion.count({ where: { userId } }), 0);

  const assessment = await submission();
  await prisma.submission.update({
    where: { id: assessment.id },
    data: { rewardEligible: false },
  });
  await worker.processOnce();
  advance(1000);
  await worker.processOnce();
  const protectedResult = await prisma.submission.findUniqueOrThrow({
    where: { id: assessment.id },
  });
  assert.equal(protectedResult.status, 'WRONG_ANSWER');
  assert.equal(protectedResult.feedback, null);
});

test('recompensa após o último caso correto', async () => {
  const item = await submission();
  await prisma.submissionTestCase.create({
    data: {
      submissionId: item.id,
      position: 2,
      stdin: 'segunda entrada',
      expectedOutput: 'outra saída\n',
    },
  });
  const executor = new FakeExecutor();
  const worker = new GradingWorker(prisma, executor, now);
  await worker.processOnce();
  advance(1000);
  await worker.processOnce();
  assert.equal(await prisma.activityCompletion.count({ where: { userId } }), 0);
  await worker.processOnce();
  advance(1000);
  await worker.processOnce();
  assert.equal(
    (await prisma.submission.findUniqueOrThrow({ where: { id: item.id } }))
      .status,
    'ACCEPTED',
  );
  assert.equal(
    await prisma.activityCompletion.count({ where: { userId, activityId } }),
    1,
  );
});

test('não repete envio de resultado incerto ou interrompido', async () => {
  const item = await submission();
  const executor = new FakeExecutor();
  executor.send = async () => {
    throw new ExecutionRequestError('unknown');
  };
  const worker = new GradingWorker(prisma, executor, now);
  await worker.processOnce();
  assert.equal(
    (await prisma.submission.findUniqueOrThrow({ where: { id: item.id } }))
      .status,
    'UNKNOWN',
  );
  advance(600_000);
  assert.equal(await worker.processOnce(), false);
  assert.equal(executor.sends, 1);
  assert.equal(await prisma.activityCompletion.count({ where: { userId } }), 0);
});

test('retoma consulta com token após reinício sem reenviar código', async () => {
  const item = await submission();
  const executor = new FakeExecutor();
  const worker = new GradingWorker(prisma, executor, now);
  await worker.processOnce();
  await prisma.submission.update({
    where: { id: item.id },
    data: {
      leaseOwner: randomUUID(),
      leaseUntil: new Date(now().getTime() - 1),
    },
  });
  advance(1000);
  await new GradingWorker(prisma, executor, now).processOnce();
  assert.equal(executor.sends, 1);
  assert.equal(
    (await prisma.submission.findUniqueOrThrow({ where: { id: item.id } }))
      .status,
    'ACCEPTED',
  );
});

test('encerra como falha após cinco minutos sem resultado e não concede recompensa', async () => {
  const item = await submission();
  const executor = new FakeExecutor();
  executor.lookup = async () => {
    throw new ExecutionRequestError('unavailable');
  };
  const worker = new GradingWorker(prisma, executor, now);
  await worker.processOnce();
  advance(300_000);
  await worker.processOnce();
  const failed = await prisma.submission.findUniqueOrThrow({
    where: { id: item.id },
  });
  assert.equal(failed.status, 'EXECUTOR_ERROR');
  assert.equal(failed.nextCheckAt.getTime(), now().getTime());
  assert.equal(await prisma.activityCompletion.count({ where: { userId } }), 0);
});

test('prazo de resultado pendente registra o instante de falha sem atraso de consulta', async () => {
  const item = await submission();
  const executor = new FakeExecutor();
  executor.lookup = async () => 'running';
  const worker = new GradingWorker(prisma, executor, now);
  await worker.processOnce();
  advance(300_000);
  await worker.processOnce();
  const failed = await prisma.submission.findUniqueOrThrow({
    where: { id: item.id },
  });
  assert.equal(failed.status, 'EXECUTOR_ERROR');
  assert.equal(failed.nextCheckAt.getTime(), now().getTime());
});

test('monitor alerta por falhas recentes mesmo em tentativas antigas', async () => {
  time = new Date();
  const baseline = await countRecentExecutorFailures(prisma, now());
  const uncertain = await submission();
  await prisma.submission.update({
    where: { id: uncertain.id },
    data: { createdAt: new Date(now().getTime() - 60 * 60000) },
  });
  const firstExecutor = new FakeExecutor();
  firstExecutor.send = async () => {
    throw new ExecutionRequestError('unknown');
  };
  await new GradingWorker(prisma, firstExecutor, now).processOnce();

  const failed = await submission();
  await prisma.submission.update({
    where: { id: failed.id },
    data: { createdAt: new Date(now().getTime() - 60 * 60000) },
  });
  const secondExecutor = new FakeExecutor();
  secondExecutor.lookup = async () => 'executor_error';
  const worker = new GradingWorker(prisma, secondExecutor, now);
  await worker.processOnce();
  advance(1000);
  await worker.processOnce();
  assert.equal(
    (await prisma.submission.findUniqueOrThrow({ where: { id: uncertain.id } }))
      .status,
    'UNKNOWN',
  );
  assert.equal(
    (await prisma.submission.findUniqueOrThrow({ where: { id: failed.id } }))
      .status,
    'EXECUTOR_ERROR',
  );
  assert.equal(await countRecentExecutorFailures(prisma, now()), baseline + 2);
  await prisma.submission.updateMany({
    where: { id: { in: [uncertain.id, failed.id] } },
    data: { nextCheckAt: new Date(now().getTime() - 16 * 60000) },
  });
  assert.equal(await countRecentExecutorFailures(prisma, now()), baseline);
});

test('um envio atrasado não sobrescreve resultado incerto após perda da concessão', async () => {
  const item = await submission();
  const executor = new FakeExecutor();
  let started!: () => void;
  const sent = new Promise<void>((resolve) => {
    started = resolve;
  });
  let finish!: (value: string) => void;
  executor.send = async () => {
    started();
    return new Promise<string>((resolve) => {
      finish = resolve;
    });
  };
  const a = new GradingWorker(prisma, executor, now);
  const b = new GradingWorker(prisma, executor, now);
  const running = a.processOnce();
  await sent;
  advance(90_001);
  await b.processOnce();
  finish('executor-id');
  await running;
  assert.equal(
    (await prisma.submission.findUniqueOrThrow({ where: { id: item.id } }))
      .status,
    'UNKNOWN',
  );
  assert.equal(executor.sends, 1);
  assert.equal(await prisma.activityCompletion.count({ where: { userId } }), 0);
});
