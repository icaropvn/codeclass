import { setTimeout as delay } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { Judge0Client } from '../apps/api/src/modules/execution/infrastructure/judge0-client.ts';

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
    const response = await fetchImpl(base + path, {
      method: options.body ? 'POST' : 'GET',
      headers: {
        'X-Auth-Token': token,
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: options.body ? JSON.stringify(options.body) : undefined,
      redirect: 'error',
      signal: AbortSignal.timeout(10000),
    });
    if (options.returnResponse) return response;
    if (!response.ok)
      throw new Error(
        `Judge0 retornou HTTP ${response.status} em ${path.split('?')[0]}.`,
      );
    return response.json();
  }

  const executor = new Judge0Client(base, token, fetchImpl);
  await executor.verifyConfiguration();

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
      name: 'quebra de linha ausente',
      code: '#include <stdio.h>\nint main(void) { printf("5"); return 0; }\n',
      input: '',
      output: '5\n',
      expected: 'wrong_answer',
    },
    {
      name: 'espaço adicional',
      code: '#include <stdio.h>\nint main(void) { printf("5 \\n"); return 0; }\n',
      input: '',
      output: '5\n',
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
    });
    const end = Date.now() + 60000;
    let status;
    do {
      status = await executor.status(id, item.output);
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
