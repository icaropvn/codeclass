import { readFile } from 'node:fs/promises';
import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';

class OperatorError extends Error {}

function settings(env) {
  const port = env.API_PORT ?? '3000';
  const origin = env.FRONTEND_ORIGIN ?? 'http://127.0.0.1:5173';
  let parsed;
  try {
    parsed = new URL(origin);
  } catch {
    throw new OperatorError('Origem local inválida.');
  }
  if (
    env.NODE_ENV === 'production' ||
    !/^\d+$/.test(port) ||
    Number(port) < 1 ||
    Number(port) > 65535 ||
    parsed.origin !== origin ||
    parsed.protocol !== 'http:' ||
    !['127.0.0.1', 'localhost', '[::1]'].includes(parsed.hostname)
  )
    throw new OperatorError(
      'Este comando exige API e interface locais de desenvolvimento.',
    );
  return { base: `http://127.0.0.1:${Number(port)}`, origin };
}

async function passwordFromStdin() {
  const silent = new Writable({
    write(_chunk, _encoding, done) {
      done();
    },
  });
  const readline = createInterface({
    input: process.stdin,
    output: silent,
    terminal: !!process.stdin.isTTY,
  });
  try {
    process.stderr.write('Senha da conta administradora: ');
    const value = await readline.question('');
    process.stderr.write('\n');
    if (!value || value.length > 128)
      throw new OperatorError('Senha inválida.');
    return value;
  } finally {
    readline.close();
  }
}

async function readCases(path) {
  let value;
  try {
    const text = await readFile(path, 'utf8');
    if (Buffer.byteLength(text) > 100 * 1024) throw new Error();
    value = JSON.parse(text);
  } catch {
    throw new OperatorError('Não foi possível ler o arquivo de casos JSON.');
  }
  if (
    !Array.isArray(value) ||
    value.length < 1 ||
    value.length > 100 ||
    value.some(
      (item) =>
        !item ||
        typeof item !== 'object' ||
        Array.isArray(item) ||
        Object.keys(item).sort().join(',') !== 'expectedOutput,stdin' ||
        typeof item.stdin !== 'string' ||
        item.stdin.length > 65536 ||
        typeof item.expectedOutput !== 'string' ||
        item.expectedOutput.length > 65536,
    )
  )
    throw new OperatorError(
      'Informe de 1 a 100 casos com stdin e expectedOutput em texto.',
    );
  return value;
}

async function main() {
  const [email, activityId, path, ...extra] = process.argv.slice(2);
  if (
    !email ||
    !activityId ||
    !path ||
    extra.length ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      activityId,
    )
  )
    throw new OperatorError(
      'Uso: npm run content:cases -- EMAIL ID_DA_ATIVIDADE ARQUIVO_JSON',
    );
  const { base, origin } = settings(process.env);
  const cases = await readCases(path);
  const password = await passwordFromStdin();
  const call = (path, options = {}) =>
    fetch(`${base}${path}`, {
      ...options,
      redirect: 'error',
      signal: AbortSignal.timeout(10_000),
    });
  let cookie;
  try {
    const login = await call('/api/auth/login', {
      method: 'POST',
      headers: { origin, 'content-type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    const match = login.headers
      .get('set-cookie')
      ?.match(/^codeclass_session=([A-Za-z0-9_-]{43});/);
    if (!login.ok || !match)
      throw new OperatorError(
        'Não foi possível autenticar a conta administradora.',
      );
    cookie = `codeclass_session=${match[1]}`;
    const read = await call(`/api/content/activities/${activityId}`, {
      headers: { cookie },
    });
    if (!read.ok)
      throw new OperatorError(
        'Não foi possível consultar a atividade como administradora.',
      );
    const activity = await read.json();
    if (activity.kind !== 'CODING')
      throw new OperatorError('A atividade precisa ser de código.');
    const body = JSON.stringify({
      title: activity.title,
      content: activity.content,
      starterCode: activity.starterCode,
      change: 'RELEVANT',
      expectedVersion: activity.contentVersion,
      testCases: cases,
    });
    if (Buffer.byteLength(body) > 100 * 1024)
      throw new OperatorError(
        'A edição excede o limite de dados aceito pela API.',
      );
    const result = await call(`/api/content/activities/${activityId}`, {
      method: 'PUT',
      headers: { cookie, origin, 'content-type': 'application/json' },
      body,
    });
    if (result.status === 409)
      throw new OperatorError(
        'A atividade mudou ou está inconsistente. Recarregue e tente novamente.',
      );
    if (!result.ok)
      throw new OperatorError(
        'Não foi possível salvar os casos. Confirme os dados e a autorização.',
      );
    const saved = await result.json();
    process.stdout.write(`Casos salvos na versão ${saved.number}.\n`);
  } finally {
    if (cookie) {
      try {
        const logout = await call('/api/auth/logout', {
          method: 'POST',
          headers: { cookie, origin },
        });
        if (!logout.ok)
          process.stderr.write(
            'Não foi possível encerrar a sessão temporária.\n',
          );
      } catch {
        process.stderr.write(
          'Não foi possível encerrar a sessão temporária.\n',
        );
      }
    }
  }
}

void main().catch((error) => {
  process.stderr.write(
    `${error instanceof OperatorError ? error.message : 'Não foi possível concluir a operação.'}\n`,
  );
  process.exitCode = 1;
});
