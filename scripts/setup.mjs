import { copyFileSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

if (!existsSync('.env')) copyFileSync('.env.example', '.env');

for (const script of ['db:up', 'generate', 'db:migrate', 'db:seed']) {
  const result = spawnSync('npm', ['run', script], { stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}
