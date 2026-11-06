import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readEnvironment } from '../src/platform/config/environment';

const databaseUrl = 'postgresql://user:password@localhost/codeclass_test';

test('aceita configuracao PostgreSQL e padroes locais', () => {
  assert.deepEqual(readEnvironment({ DATABASE_URL: databaseUrl }), {
    databaseUrl,
    host: '127.0.0.1',
    port: 3000,
  });
});

test('rejeita URLs ausentes ou de outros protocolos sem revelar credenciais', () => {
  for (const url of [
    undefined,
    '',
    'invalid',
    'https://user:secret@localhost/db',
    'postgresql://localhost',
  ]) {
    assert.throws(
      () => readEnvironment({ DATABASE_URL: url }),
      /^Error: DATABASE_URL deve ser uma URL PostgreSQL valida\.$/,
    );
  }
});

test('rejeita portas invalidas em vez de converter parcialmente a entrada', () => {
  for (const port of ['', '0', '-1', '65536', '3000abc', '3.5']) {
    assert.throws(
      () => readEnvironment({ DATABASE_URL: databaseUrl, API_PORT: port }),
      /API_PORT/,
    );
  }
});
