import assert from 'node:assert/strict';
import { test } from 'node:test';
import { localAddress, validateJudge0 } from './judge0-smoke.mjs';

const token = 'ab'.repeat(32);
const config = {
  allow_enable_network: false,
  enable_network: false,
  enable_compiler_options: false,
  enable_command_line_arguments: false,
  enable_callbacks: false,
  enable_additional_files: false,
  enable_batched_submissions: false,
  enable_wait_result: false,
  max_cpu_time_limit: 2,
  max_cpu_extra_time: 0.5,
  max_wall_time_limit: 6,
  max_memory_limit: 128000,
  max_stack_limit: 64000,
  max_number_of_runs: 1,
  max_max_processes_and_or_threads: 20,
  max_max_file_size: 512,
  max_queue_size: 10,
  enable_per_process_and_thread_time_limit: false,
  enable_per_process_and_thread_memory_limit: false,
  allow_enable_per_process_and_thread_time_limit: false,
  allow_enable_per_process_and_thread_memory_limit: false,
};

function fakeJudge0({
  alteredConfig = {},
  anonymousStatus = 401,
  rejectedStatus = 422,
  status = [3, 3, 3, 3, 3, 6, 5],
} = {}) {
  const submissions = [];
  const fetchImpl = async (url, options) => {
    assert.ok(url.startsWith('http://127.0.0.1:2358/'));
    assert.equal(options.redirect, 'error');
    if (url.endsWith('/languages') && !options.headers['X-Auth-Token'])
      return new Response(null, { status: anonymousStatus });
    assert.equal(options.headers['X-Auth-Token'], token);
    if (url.endsWith('/config_info'))
      return Response.json({ ...config, ...alteredConfig });
    if (url.endsWith('/languages'))
      return Response.json([{ id: 50, name: 'C (GCC teste)' }]);
    if (options.method === 'POST') {
      const body = JSON.parse(options.body);
      if (body.enable_network === true || body.cpu_time_limit === 3)
        return new Response(null, { status: rejectedStatus });
      assert.equal(body.enable_network, false);
      assert.equal(body.cpu_time_limit, 2);
      assert.equal(body.language_id, 50);
      assert.ok(
        Buffer.from(body.source_code, 'base64').toString().includes('int main'),
      );
      submissions.push(body);
      return Response.json(
        { token: `case-${submissions.length}` },
        { status: 201 },
      );
    }
    const index = Number(/case-(\d+)/.exec(url)?.[1]) - 1;
    const output = ['5\n', '1\n', '5\n', '5', '5 \n', '', ''][index];
    return Response.json({
      status: { id: status[index] },
      stdout: Buffer.from(output ?? '').toString('base64'),
    });
  };
  return { fetchImpl, submissions };
}

test('restringe o endereço à interface local e rejeita credenciais na URL', () => {
  assert.equal(localAddress('http://127.0.0.1:2358'), 'http://127.0.0.1:2358');
  for (const value of [
    'https://example.com',
    'http://192.168.0.2',
    'http://user:secret@127.0.0.1',
    'http://127.0.0.1/path',
  ]) {
    assert.throws(() => localAddress(value));
  }
});

test('exercita os sete casos com limites definidos e credencial no cabeçalho', async () => {
  const fake = fakeJudge0();
  const lines = [];
  await validateJudge0({
    url: 'http://127.0.0.1:2358',
    token,
    fetchImpl: fake.fetchImpl,
    report: (line) => lines.push(line),
  });
  assert.equal(fake.submissions.length, 7);
  assert.equal(lines.length, 10);
  assert.ok(!lines.join(' ').includes(token));
});

test('recusa acesso anônimo ou configuração insegura antes de enviar código', async () => {
  for (const options of [
    { anonymousStatus: 200 },
    { alteredConfig: { allow_enable_network: true } },
    { alteredConfig: { max_memory_limit: 512000 } },
  ]) {
    const fake = fakeJudge0(options);
    await assert.rejects(
      validateJudge0({
        url: 'http://127.0.0.1:2358',
        token,
        fetchImpl: fake.fetchImpl,
        report: () => {},
      }),
    );
    assert.equal(fake.submissions.length, 0);
  }
});

test('interrompe a validação se a instância aceitar opção proibida', async () => {
  const fake = fakeJudge0({ rejectedStatus: 201 });
  await assert.rejects(
    validateJudge0({
      url: 'http://127.0.0.1:2358',
      token,
      fetchImpl: fake.fetchImpl,
      report: () => {},
    }),
    /esperada rejeição/,
  );
  assert.equal(fake.submissions.length, 0);
});

test('erro interno não é apresentado como execução bem-sucedida', async () => {
  const fake = fakeJudge0({ status: [13] });
  await assert.rejects(
    validateJudge0({
      url: 'http://127.0.0.1:2358',
      token,
      fetchImpl: fake.fetchImpl,
      report: () => {},
    }),
    /recebido executor_error/,
  );
});
