import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  GoJudgeLabClient,
  configuredGoJudgeLabClient,
} from '../src/modules/execution/infrastructure/go-judge-lab-client';
import {
  ExecutionConfigurationError,
  ExecutionRequestError,
} from '../src/modules/execution/infrastructure/judge0-client';

const token = 'a'.repeat(64);
const config = {
  runnerConfig: {
    cgroupType: 1,
    cgroupControllers: ['cpu', 'cpuacct', 'memory', 'pids'],
    seccomp: true,
    memorySwapLimitEnabled: true,
  },
};

function fakeExecutor(stdout: Uint8Array, compileStatus = 'Accepted') {
  const deleted: string[] = [];
  let runs = 0;
  const fetchImpl: typeof fetch = async (url, options) => {
    const path = new URL(String(url)).pathname;
    const headers = new Headers(options?.headers);
    if (!headers.has('Authorization'))
      return new Response(null, { status: 401 });
    assert.equal(headers.get('Authorization'), `Bearer ${token}`);
    if (path === '/file') return Response.json({});
    if (path === '/config') return Response.json(config);
    if (path === '/run') {
      runs++;
      const body = JSON.parse(String(options?.body)) as {
        cmd: { args: string[]; copyOutCached: string[] }[];
      };
      if (runs === 1) {
        assert.deepEqual(body.cmd[0].args.slice(0, 2), [
          '/usr/bin/gcc',
          '-std=c17',
        ]);
        return Response.json([
          {
            status: compileStatus,
            ...(compileStatus === 'Accepted'
              ? { fileIds: { programa: 'Binary1' } }
              : {}),
          },
        ]);
      }
      assert.deepEqual(body.cmd[0].args, ['./programa']);
      assert.deepEqual(body.cmd[0].copyOutCached, ['stdout']);
      return Response.json([
        { status: 'Accepted', fileIds: { stdout: 'Output1' } },
      ]);
    }
    if (options?.method === 'DELETE') {
      deleted.push(path);
      return new Response(null, { status: 204 });
    }
    if (path === '/file/Output1')
      return new Response(new Uint8Array(stdout).buffer);
    throw new Error('Requisição inesperada.');
  };
  return {
    client: new GoJudgeLabClient('http://127.0.0.1:5050', token, fetchImpl),
    deleted,
  };
}

test('valida autenticação e controles antes da execução', async () => {
  const { client } = fakeExecutor(Buffer.from('ok\n'));
  await client.verifyConfiguration();
  const unsafe: typeof fetch = async (url, options) => {
    if (!new Headers(options?.headers).has('Authorization'))
      return new Response(null, { status: 401 });
    if (new URL(String(url)).pathname === '/file') return Response.json({});
    assert.equal(new URL(String(url)).pathname, '/config');
    return Response.json({
      runnerConfig: { ...config.runnerConfig, seccomp: false },
    });
  };
  await assert.rejects(
    new GoJudgeLabClient(
      'http://127.0.0.1:5050',
      token,
      unsafe,
    ).verifyConfiguration(),
    ExecutionConfigurationError,
  );
  const anonymous: typeof fetch = async () => new Response('{}');
  await assert.rejects(
    new GoJudgeLabClient(
      'http://127.0.0.1:5050',
      token,
      anonymous,
    ).verifyConfiguration(),
    ExecutionConfigurationError,
  );
  const invalidToken: typeof fetch = async () =>
    new Response(null, { status: 401 });
  await assert.rejects(
    new GoJudgeLabClient(
      'http://127.0.0.1:5050',
      token,
      invalidToken,
    ).verifyConfiguration(),
    ExecutionConfigurationError,
  );
});

test('compara bytes reais da saída e remove arquivos temporários', async () => {
  const { client, deleted } = fakeExecutor(Buffer.from('Olá\n'));
  assert.equal(
    await client.executeCase({
      sourceCode: 'código',
      stdin: '',
      expectedOutput: 'Olá\n',
    }),
    'accepted',
  );
  assert.deepEqual(deleted, ['/file/Output1', '/file/Binary1']);
  const invalid = fakeExecutor(Buffer.from([0xff]));
  let captured: Buffer | undefined;
  assert.equal(
    await invalid.client.executeCase(
      { sourceCode: 'código', stdin: '', expectedOutput: '\ufffd' },
      (output) => {
        captured = output;
      },
    ),
    'wrong_answer',
  );
  assert.deepEqual(captured, Buffer.from([0xff]));
  assert.deepEqual(invalid.deleted, ['/file/Output1', '/file/Binary1']);
});

test('classifica erro de compilação e falha incerta de transporte', async () => {
  const invalid = fakeExecutor(Buffer.alloc(0), 'Nonzero Exit Status');
  assert.equal(
    await invalid.client.executeCase({
      sourceCode: 'inválido',
      stdin: '',
      expectedOutput: '',
    }),
    'compilation_error',
  );
  const failing: typeof fetch = async () => {
    throw new Error('Conexão interrompida.');
  };
  await assert.rejects(
    new GoJudgeLabClient('http://127.0.0.1:5050', token, failing).executeCase({
      sourceCode: 'código',
      stdin: '',
      expectedOutput: '',
    }),
    (error) =>
      error instanceof ExecutionRequestError && error.outcome === 'unknown',
  );
});

test('rejeita saída excessiva e tenta remover os arquivos temporários', async () => {
  const excessive = fakeExecutor(Buffer.alloc(512 * 1024 + 1));
  await assert.rejects(
    excessive.client.executeCase({
      sourceCode: 'código',
      stdin: '',
      expectedOutput: '',
    }),
    (error) =>
      error instanceof ExecutionRequestError && error.outcome === 'unknown',
  );
  assert.deepEqual(excessive.deleted, ['/file/Output1', '/file/Binary1']);
});

test('recusa servidor remoto e uso do executor experimental em produção', () => {
  assert.throws(() => new GoJudgeLabClient('http://192.168.1.4:5050', token));
  assert.throws(() =>
    configuredGoJudgeLabClient({
      NODE_ENV: 'production',
      GOJUDGE_URL: 'http://127.0.0.1:5050',
      GOJUDGE_AUTH_TOKEN: token,
    }),
  );
});
