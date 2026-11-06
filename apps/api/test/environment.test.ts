import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readEnvironment } from '../src/platform/config/environment';
import { readAuthConfig } from '../src/modules/auth/application/auth-config';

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

test('em produção exige origem HTTPS e configuração SMTP explícita', () => {
  assert.throws(
    () => readAuthConfig({ NODE_ENV: 'production' }),
    /FRONTEND_ORIGIN/,
  );
  assert.throws(
    () =>
      readAuthConfig({
        NODE_ENV: 'production',
        FRONTEND_ORIGIN: 'http://example.test',
      }),
    /HTTPS/,
  );
  assert.throws(
    () =>
      readAuthConfig({
        NODE_ENV: 'production',
        FRONTEND_ORIGIN: 'https://example.test',
      }),
    /SMTP/,
  );
  const config = readAuthConfig({
    NODE_ENV: 'production',
    FRONTEND_ORIGIN: 'https://example.test',
    SMTP_HOST: 'smtp.example.test',
    SMTP_PORT: '587',
    SMTP_FROM: 'test@example.test',
    SMTP_USER: 'user',
    SMTP_PASSWORD: 'secret',
  });
  assert.equal(config.requireTLS, true);
});
