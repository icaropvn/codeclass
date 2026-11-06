import { setTimeout as delay } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { Judge0Client } from '../apps/api/src/modules/execution/infrastructure/judge0-client.ts';

const disabledFeatures = [
  'allow_enable_network',
  'enable_network',
  'enable_compiler_options',
  'enable_command_line_arguments',
  'enable_callbacks',
  'enable_additional_files',
  'enable_batched_submissions',
  'enable_wait_result',
];
const limits = {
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

export function localAddress(value) {
  const url = new URL(value);
  if (
    url.protocol !== 'http:' ||
    !['127.0.0.1', '[::1]'].includes(url.hostname) ||
    url.username ||
    url.password ||
    url.pathname !== '/' ||
    url.search ||
    url.hash
  ) {
    throw new Error(
      'A validação aceita somente uma origem HTTP local, sem credenciais na URL.',
    );
  }
  return url.origin;
}

export async function validateJudge0({
  url,
  token,
  fetchImpl = fetch,
  sleep = delay,
  report = console.log,
}) {
  const base = localAddress(url);
  if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token))
    throw new Error('Defina um token local de autenticação válido.');

  async function request(path, options = {}) {
    const headers = options.auth === false ? {} : { 'X-Auth-Token': token };
    const response = await fetchImpl(base + path, {
      method: options.body ? 'POST' : 'GET',
      headers: {
        ...headers,
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: options.body ? JSON.stringify(options.body) : undefined,
      redirect: 'error',
      signal: AbortSignal.timeout(10000),
    });
    if (options.auth === false || options.returnResponse) return response;
    if (!response.ok)
      throw new Error(
        `Judge0 retornou HTTP ${response.status} em ${path.split('?')[0]}.`,
      );
    return response.json();
  }

  const anonymous = await request('/languages', { auth: false });
  if (anonymous.status !== 401)
    throw new Error('A instância não recusou acesso sem autenticação.');

  const config = await request('/config_info');
  for (const feature of disabledFeatures)
    if (config[feature] !== false)
      throw new Error(`Configuração insegura ou ausente: ${feature}.`);
  for (const [field, max] of Object.entries(limits)) {
    if (
      typeof config[field] !== 'number' ||
      config[field] <= 0 ||
      config[field] > max
    )
      throw new Error(`Limite inválido ou ausente: ${field}.`);
  }
  if (
    config.enable_per_process_and_thread_time_limit !== false ||
    config.enable_per_process_and_thread_memory_limit !== false ||
    config.allow_enable_per_process_and_thread_time_limit !== false ||
    config.allow_enable_per_process_and_thread_memory_limit !== false
  ) {
    throw new Error(
      'Os limites precisam ser aplicados ao conjunto de processos.',
    );
  }

  const languages = await request('/languages');
  if (!Array.isArray(languages))
    throw new Error('Lista de linguagens inválida.');
  const language = languages.find(
    (item) =>
      typeof item.name === 'string' &&
      /^C \((?:GCC|Clang)/i.test(item.name) &&
      Number.isInteger(item.id),
  );
  if (!language) throw new Error('Compilador de C não encontrado.');

  const base64 = (value) => Buffer.from(value, 'utf8').toString('base64');
  const executor = new Judge0Client(base, token, fetchImpl);
  for (const probe of [
    { name: 'pedido de habilitação de rede', values: { enable_network: true } },
    { name: 'limite de CPU acima do máximo', values: { cpu_time_limit: 3 } },
  ]) {
    const response = await request(
      '/submissions?base64_encoded=true&wait=false',
      {
        body: {
          language_id: language.id,
          source_code: base64('int main(void) { return 0; }\n'),
          ...probe.values,
        },
        returnResponse: true,
      },
    );
    if (response.status !== 422)
      throw new Error(
        `${probe.name}: esperada rejeição, recebido HTTP ${response.status}.`,
      );
    report(`OK: ${probe.name} rejeitado`);
  }

  const sum =
    '#include <stdio.h>\nint main(void) { int a, b; if (scanf("%d %d", &a, &b) != 2) return 1; printf("%d\\n", a + b); return 0; }\n';
  const cases = [
    {
      name: 'soma positiva',
      code: sum,
      input: '2 3\n',
      output: '5\n',
      expected: 'accepted',
    },
    {
      name: 'soma com negativo',
      code: sum,
      input: '-2 3\n',
      output: '1\n',
      expected: 'accepted',
    },
    {
      name: 'resposta incorreta',
      code: sum,
      input: '2 3\n',
      output: '6\n',
      expected: 'wrong_answer',
    },
    {
      name: 'erro de compilação',
      code: 'int main( {\n',
      input: '',
      output: '',
      expected: 'compilation_error',
    },
    {
      name: 'limite de tempo',
      code: 'int main(void) { for (;;) {} }\n',
      input: '',
      output: '',
      expected: 'time_limit',
    },
  ];
  for (const item of cases) {
    const id = await executor.submit({
      languageId: language.id,
      sourceCode: item.code,
      stdin: item.input,
      expectedOutput: item.output,
    });
    const end = Date.now() + 60000;
    let status;
    do {
      status = await executor.status(id);
      if (!['queued', 'running'].includes(status)) break;
      await sleep(250);
    } while (Date.now() < end);
    if (status !== item.expected)
      throw new Error(
        `${item.name}: esperado estado ${item.expected}, recebido ${status}.`,
      );
    report(`OK: ${item.name}`);
  }
  report(
    'Validação funcional concluída; isso não certifica o isolamento contra códigos maliciosos.',
  );
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  validateJudge0({
    url: process.env.JUDGE0_URL ?? 'http://127.0.0.1:2358',
    token: process.env.JUDGE0_AUTH_TOKEN,
  }).catch((error) => {
    console.error(`Validação não concluída: ${error.message}`);
    process.exitCode = 1;
  });
}
