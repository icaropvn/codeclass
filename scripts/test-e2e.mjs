import { spawnSync } from 'node:child_process';

const url = process.env.TEST_DATABASE_URL;
if (
  !url ||
  !new URL(url).pathname.endsWith('_test') ||
  url === process.env.DATABASE_URL
) {
  throw new Error(
    'TEST_DATABASE_URL deve apontar para um banco exclusivo com sufixo _test.',
  );
}
const env = {
  ...process.env,
  DATABASE_URL: url,
  API_PORT: '3100',
  WEB_PORT: '5174',
  FRONTEND_ORIGIN: 'http://127.0.0.1:5174',
  SMTP_HOST: '127.0.0.1',
  SMTP_PORT: '11025',
  SMTP_SECURE: 'false',
  SMTP_USER: '',
  SMTP_PASSWORD: '',
  NODE_ENV: 'test',
  BILLING_MODE: 'disabled',
  E2E_BROWSER: process.argv.includes('--edge') ? 'edge' : 'default',
  E2E_REAL_JUDGE0:
    process.argv.includes('--judge0') || process.argv.includes('--gojudge')
      ? '1'
      : '0',
  EXECUTOR_PROVIDER: process.argv.includes('--gojudge')
    ? 'gojudge-lab'
    : 'judge0',
};
for (const args of [
  ['run', 'db:migrate', '-w', '@codeclass/api'],
  ['run', 'db:seed', '-w', '@codeclass/api'],
  [
    'exec',
    '--',
    'playwright',
    'test',
    ...(process.argv.includes('--firefox') ? ['--browser=firefox'] : []),
  ],
]) {
  const result = spawnSync('npm', args, { env, stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}
