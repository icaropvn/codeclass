import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  ExecutionConfigurationError,
  ExecutionRequestError,
  Judge0Client,
} from '../src/modules/execution/infrastructure/judge0-client';

const token = 'ab'.repeat(32);
const origin = 'http://127.0.0.1:2358';
const safeConfig = {
  allow_enable_network: false,
  enable_network: false,
  enable_compiler_options: false,
  enable_command_line_arguments: false,
  enable_callbacks: false,
  enable_additional_files: false,
  enable_batched_submissions: false,
  enable_wait_result: false,
  enable_per_process_and_thread_time_limit: false,
  enable_per_process_and_thread_memory_limit: false,
  allow_enable_per_process_and_thread_time_limit: false,
  allow_enable_per_process_and_thread_memory_limit: false,
  max_cpu_time_limit: 2,
  max_cpu_extra_time: 0.5,
  max_wall_time_limit: 6,
  max_memory_limit: 128000,
  max_stack_limit: 64000,
  max_number_of_runs: 1,
  max_max_processes_and_or_threads: 20,
  max_max_file_size: 512,
  max_queue_size: 10,
};

function withSafePreflight(fetchImpl: typeof fetch): typeof fetch {
  return async (url, options) => {
    if (url === `${origin}/languages`) {
      assert.equal(
        (options?.headers as Record<string, string>)['X-Auth-Token'],
        undefined,
      );
      return new Response(null, { status: 401 });
    }
    if (url === `${origin}/config_info`) {
      assert.equal(
        (options?.headers as Record<string, string>)['X-Auth-Token'],
        token,
      );
      return Response.json(safeConfig);
    }
    return fetchImpl(url, options);
  };
}

test('identifica compilador C sem confundi-lo com C++ ou IDs inválidos', async () => {
  const client = new Judge0Client(origin, token, async (url, options) => {
    assert.equal(url, `${origin}/languages`);
    assert.equal(
      (options?.headers as Record<string, string>)['X-Auth-Token'],
      token,
    );
    return Response.json([
      { id: 54, name: 'C++ (GCC)' },
      { id: '50', name: 'C (GCC)' },
      { id: -1, name: 'C (GCC)' },
      { id: 50, name: 'C (GCC teste)' },
    ]);
  });
  assert.equal(await client.findCLanguageId(), 50);
  const missing = new Judge0Client(origin, token, async () =>
    Response.json([{ id: 54, name: 'C++ (GCC)' }]),
  );
  await assert.rejects(missing.findCLanguageId(), ExecutionConfigurationError);
  const malformed = new Judge0Client(origin, token, async () =>
    Response.json({}),
  );
  await assert.rejects(
    malformed.findCLanguageId(),
    (error: unknown) =>
      error instanceof ExecutionRequestError && error.outcome === 'unavailable',
  );
});

test('envia C e casos em base64 com limites, sem esperar execução', async () => {
  let calls = 0;
  const client = new Judge0Client(
    origin,
    token,
    withSafePreflight(async (url, options) => {
      calls++;
      assert.equal(url, `${origin}/submissions?base64_encoded=true&wait=false`);
      assert.equal(options?.redirect, 'error');
      assert.ok(options?.signal);
      assert.equal(
        (options?.headers as Record<string, string>)['X-Auth-Token'],
        token,
      );
      const body = JSON.parse(options?.body as string) as Record<
        string,
        unknown
      >;
      assert.equal(
        Buffer.from(body.source_code as string, 'base64').toString(),
        'código',
      );
      assert.equal(
        Buffer.from(body.stdin as string, 'base64').toString(),
        'entrada',
      );
      assert.ok(!('expected_output' in body));
      assert.equal(body.enable_network, false);
      assert.equal(body.cpu_time_limit, 2);
      assert.equal(body.wall_time_limit, 6);
      assert.equal(body.memory_limit, 128000);
      assert.equal(body.max_processes_and_or_threads, 20);
      assert.equal(body.max_file_size, 512);
      return Response.json({ token: 'id-123' }, { status: 201 });
    }),
  );
  assert.equal(
    await client.submit({
      languageId: 50,
      sourceCode: 'código',
      stdin: 'entrada',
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
      Response.json({ status: { id }, stdout: null }),
    );
    assert.equal(await client.status('id-123', ''), expected);
  }
});

test('compara os bytes da saída exatamente, inclusive espaços e quebras de linha', async () => {
  const expected = 'Olá, mundo!\n';
  for (const [output, status] of [
    ['Olá, mundo!\n', 'accepted'],
    ['Olá, mundo!', 'wrong_answer'],
    ['Olá, mundo! \n', 'wrong_answer'],
    ['Olá, mundo!\r\n', 'wrong_answer'],
    [' Olá, mundo!\n', 'wrong_answer'],
    ['Olá, mundo!\n\n', 'wrong_answer'],
  ] as const) {
    const client = new Judge0Client(origin, token, async () =>
      Response.json({
        status: { id: 3 },
        stdout: Buffer.from(output).toString('base64'),
      }),
    );
    assert.equal(await client.status('id-123', expected), status);
  }
  const empty = new Judge0Client(origin, token, async () =>
    Response.json({ status: { id: 3 }, stdout: null }),
  );
  assert.equal(await empty.status('id-123', ''), 'accepted');
  assert.equal(await empty.status('id-123', '\n'), 'wrong_answer');
  const wrapped = new Judge0Client(origin, token, async () =>
    Response.json({ status: { id: 3 }, stdout: 'T2zDoSwg\nbXVuZG8hCg==\n' }),
  );
  assert.equal(await wrapped.status('id-123', expected), 'accepted');
  const invalidUtf8 = new Judge0Client(origin, token, async () =>
    Response.json({ status: { id: 3 }, stdout: '/w==' }),
  );
  assert.equal(await invalidUtf8.status('id-123', '\uFFFD'), 'wrong_answer');
});

test('disponibiliza os bytes reais apenas quando a saída diverge', async () => {
  const output = Buffer.from('Olá, Mundo!\n');
  const client = new Judge0Client(origin, token, async () =>
    Response.json({ status: { id: 3 }, stdout: output.toString('base64') }),
  );
  let captured: Buffer | undefined;
  assert.equal(
    await client.status('id-123', 'Olá, mundo!\n', (value) => {
      captured = value;
    }),
    'wrong_answer',
  );
  assert.deepEqual(captured, output);
  captured = undefined;
  assert.equal(
    await client.status('id-123', output.toString(), (value) => {
      captured = value;
    }),
    'accepted',
  );
  assert.equal(captured, undefined);
});

test('não aceita saída ausente ou base64 inválido como resultado correto', async () => {
  for (const result of [
    { status: { id: 3 } },
    { status: { id: 3 }, stdout: 42 },
    { status: { id: 3 }, stdout: 'inválido!' },
    { status: { id: 3 }, stdout: 'YR==' },
  ]) {
    const client = new Judge0Client(origin, token, async () =>
      Response.json(result),
    );
    await assert.rejects(
      client.status('id-123', ''),
      (error: unknown) =>
        error instanceof ExecutionRequestError &&
        error.outcome === 'unavailable',
    );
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
    const client = new Judge0Client(
      origin,
      token,
      withSafePreflight(async () => {
        calls++;
        return response();
      }),
    );
    await assert.rejects(
      client.submit({
        languageId: 50,
        sourceCode: '',
        stdin: '',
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

test('bloqueia envios se autenticação ou limites mudarem, e confere novamente a cada envio', async () => {
  for (const override of [
    { anonymous: 200 },
    { config: { enable_network: true } },
    { config: { max_memory_limit: 512000 } },
    { config: { max_queue_size: null } },
    { config: { enable_per_process_and_thread_time_limit: true } },
  ]) {
    let posts = 0;
    const client = new Judge0Client(origin, token, async (url) => {
      if (url === `${origin}/languages`)
        return new Response(null, { status: override.anonymous ?? 401 });
      if (url === `${origin}/config_info`)
        return Response.json({ ...safeConfig, ...override.config });
      posts++;
      return Response.json({ token: 'id-123' });
    });
    await assert.rejects(
      client.submit({
        languageId: 50,
        sourceCode: '',
        stdin: '',
      }),
      ExecutionConfigurationError,
    );
    assert.equal(posts, 0);
  }

  let configSafe = true;
  let posts = 0;
  const client = new Judge0Client(origin, token, async (url) => {
    if (url === `${origin}/languages`)
      return new Response(null, { status: 401 });
    if (url === `${origin}/config_info`)
      return Response.json({ ...safeConfig, enable_network: !configSafe });
    posts++;
    return Response.json({ token: 'id-123' });
  });
  const input = {
    languageId: 50,
    sourceCode: '',
    stdin: '',
  };
  await client.submit(input);
  configSafe = false;
  await assert.rejects(client.submit(input), ExecutionConfigurationError);
  assert.equal(posts, 1);
});

test('falha de verificação é indisponibilidade, sem enviar código ao executor', async () => {
  let calls = 0;
  const client = new Judge0Client(origin, token, async () => {
    calls++;
    throw new Error(`segredo ${token}`);
  });
  await assert.rejects(
    client.submit({
      languageId: 50,
      sourceCode: '',
      stdin: '',
    }),
    (error: unknown) => {
      assert.ok(error instanceof ExecutionRequestError);
      assert.equal(error.outcome, 'unavailable');
      assert.ok(!error.message.includes(token));
      return true;
    },
  );
  assert.equal(calls, 1);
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
  await assert.rejects(client.status('../outro', ''));
  assert.equal(calls, 0);
  await assert.rejects(
    client.status('id-123', ''),
    (error: unknown) =>
      error instanceof ExecutionRequestError && error.outcome === 'unavailable',
  );
});

test('limita resposta do executor antes de interpretar JSON', async () => {
  const client = new Judge0Client(
    origin,
    token,
    async () => new Response('x'.repeat(2 * 1024 * 1024 + 1)),
  );
  await assert.rejects(client.findCLanguageId(), ExecutionRequestError);
});

test('produção exige origem privada HTTPS e registro vigente de avaliação', async () => {
  const { configuredJudge0Client } =
    await import('../src/modules/execution/infrastructure/judge0-client.js');
  const env = {
    NODE_ENV: 'production',
    EXECUTOR_MODE: 'validated-private',
    JUDGE0_PRIVATE_ORIGIN: 'https://judge.internal',
    JUDGE0_URL: 'https://judge.internal',
    JUDGE0_AUTH_TOKEN: token,
    EXECUTOR_REVIEW_ID: 'review-fixture',
    EXECUTOR_REVIEW_EXPIRES_AT: new Date(Date.now() + 60000).toISOString(),
    EXECUTOR_APPROVED_IMAGE: `sha256:${'a'.repeat(64)}`,
  };
  assert.doesNotThrow(() => configuredJudge0Client(env));
  for (const patch of [
    { EXECUTOR_REVIEW_ID: '' },
    { EXECUTOR_REVIEW_EXPIRES_AT: new Date(0).toISOString() },
    { JUDGE0_URL: 'http://judge.internal' },
    {
      JUDGE0_PRIVATE_ORIGIN: 'https://public.example.com',
      JUDGE0_URL: 'https://public.example.com',
    },
    { EXECUTOR_MODE: 'local' },
    { EXECUTOR_APPROVED_IMAGE: 'latest' },
  ])
    assert.throws(() => configuredJudge0Client({ ...env, ...patch }));
});
