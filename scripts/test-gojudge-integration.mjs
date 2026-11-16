import { spawnSync } from 'node:child_process';

if (
  process.env.GOJUDGE_URL !== 'http://127.0.0.1:15050' ||
  !process.env.GOJUDGE_AUTH_TOKEN
)
  throw new Error(
    'O teste exige túnel e credencial temporária do laboratório isolado.',
  );

for (const args of [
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
    'dist-test/test/go-judge-real.test.js',
  ],
]) {
  const result = spawnSync('npm', args, {
    env: { ...process.env, NODE_ENV: 'test' },
    stdio: 'inherit',
  });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}
