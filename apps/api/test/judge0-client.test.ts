import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  ExecutionRequestError,
  Judge0Client,
} from '../src/modules/execution/infrastructure/judge0-client';

const token = 'ab'.repeat(32);
const origin = 'http://127.0.0.1:2358';

test('envia C e casos em base64 com limites, sem esperar execução', async () => {
  let calls = 0;
  const client = new Judge0Client(origin, token, async (url, options) => {
    calls++;
    assert.equal(url, `${origin}/submissions?base64_encoded=true&wait=false`);
    assert.equal(options?.redirect, 'error');
    assert.ok(options?.signal);
    assert.equal(
      (options?.headers as Record<string, string>)['X-Auth-Token'],
      token,
    );
    const body = JSON.parse(options?.body as string) as Record<string, unknown>;
    assert.equal(
      Buffer.from(body.source_code as string, 'base64').toString(),
      'código',
    );
    assert.equal(
      Buffer.from(body.stdin as string, 'base64').toString(),
      'entrada',
    );
    assert.equal(
      Buffer.from(body.expected_output as string, 'base64').toString(),
      'saída',
    );
    assert.equal(body.enable_network, false);
    assert.equal(body.cpu_time_limit, 2);
    assert.equal(body.wall_time_limit, 6);
    assert.equal(body.memory_limit, 128000);
    assert.equal(body.max_processes_and_or_threads, 20);
    assert.equal(body.max_file_size, 512);
    return Response.json({ token: 'id-123' }, { status: 201 });
  });
  assert.equal(
    await client.submit({
      languageId: 50,
      sourceCode: 'código',
      stdin: 'entrada',
      expectedOutput: 'saída',
    }),
    'id-123',
  );
  assert.equal(calls, 1);
});

test('traduz estados conhecidos e não confunde erro interno com resultado do aluno', async () => {
  for (const [id, expected] of [
    [1, 'queued'],
    [2, 'running'],
    [3, 'accepted'],
    [4, 'wrong_answer'],
    [5, 'time_limit'],
    [6, 'compilation_error'],
    [7, 'runtime_error'],
    [12, 'runtime_error'],
    [13, 'executor_error'],
    [99, 'executor_error'],
  ] as const) {
    const client = new Judge0Client(origin, token, async () =>
      Response.json({ status: { id } }),
    );
    assert.equal(await client.status('id-123'), expected);
  }
});

test('não repete envio incerto e não expõe credenciais ou resposta do executor', async () => {
  for (const response of [
    () => {
      throw new Error(`segredo ${token}`);
    },
    () => Response.json({ token: '../invalid' }),
    () => new Response(`segredo ${token}`, { status: 500 }),
  ]) {
    let calls = 0;
    const client = new Judge0Client(origin, token, async () => {
      calls++;
      return response();
    });
    await assert.rejects(
      client.submit({
        languageId: 50,
        sourceCode: '',
        stdin: '',
        expectedOutput: '',
      }),
      (error: unknown) => {
        assert.ok(error instanceof ExecutionRequestError);
        assert.equal(error.outcome, 'unknown');
        assert.ok(!error.message.includes(token));
        return true;
      },
    );
    assert.equal(calls, 1);
  }
});

test('rejeita origem não local, identificador inseguro e resposta de estado inválida', async () => {
  for (const url of [
    'http://example.test',
    'http://user:pass@127.0.0.1',
    'http://127.0.0.1/path',
    'https://127.0.0.1',
  ])
    assert.throws(() => new Judge0Client(url, token));
  assert.throws(() => new Judge0Client(origin, 'invalid'));
  let calls = 0;
  const client = new Judge0Client(origin, token, async () => {
    calls++;
    return Response.json({ status: { id: '3' } });
  });
  await assert.rejects(client.status('../outro'));
  assert.equal(calls, 0);
  await assert.rejects(
    client.status('id-123'),
    (error: unknown) =>
      error instanceof ExecutionRequestError && error.outcome === 'unavailable',
  );
});
