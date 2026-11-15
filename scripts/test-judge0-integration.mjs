import { spawnSync } from 'node:child_process';

const databaseUrl = process.env.TEST_DATABASE_URL;
if (
  !databaseUrl ||
  !new URL(databaseUrl).pathname.endsWith('_test') ||
  databaseUrl === process.env.DATABASE_URL
)
  throw new Error(
    'TEST_DATABASE_URL deve apontar para um banco de teste isolado.',
  );
if (!process.env.JUDGE0_AUTH_TOKEN)
  throw new Error('Credencial local do executor ausente.');
const env = {
  ...process.env,
  DATABASE_URL: databaseUrl,
  NODE_ENV: 'test',
  BILLING_MODE: 'disabled',
};
for (const args of [
  ['run', 'db:migrate', '-w', '@codeclass/api'],
  ['run', 'db:seed', '-w', '@codeclass/api'],
  [
    'exec',
    '--workspace',
    '@codeclass/api',
    'tsc',
    '--',
    '-p',
    'tsconfig.test.json',
  ],
  [
    'exec',
    '--workspace',
    '@codeclass/api',
    'node',
    '--',
    '--test',
    'dist-test/test/judge0-real.test.js',
    'dist-test/test/pilot-content-real.test.js',
  ],
]) {
  const result = spawnSync('npm', args, { env, stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}
