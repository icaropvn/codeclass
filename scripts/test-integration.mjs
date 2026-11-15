import { spawnSync } from 'node:child_process';

const databaseUrl = process.env.TEST_DATABASE_URL;
if (!databaseUrl || !new URL(databaseUrl).pathname.endsWith('_test')) {
  throw new Error(
    'TEST_DATABASE_URL deve apontar para um banco exclusivo com sufixo _test.',
  );
}
if (databaseUrl === process.env.DATABASE_URL) {
  throw new Error('O banco de teste deve ser diferente do banco da aplicacao.');
}
const env = {
  ...process.env,
  DATABASE_URL: databaseUrl,
  BILLING_MODE: 'disabled',
};
for (const script of ['db:migrate', 'test:integration']) {
  const result = spawnSync('npm', ['run', script, '-w', '@codeclass/api'], {
    env,
    stdio: 'inherit',
  });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}
