import { spawnSync } from 'node:child_process';

const database = new URL(process.env.DATABASE_URL ?? '');
if (
  !['postgres:', 'postgresql:'].includes(database.protocol) ||
  database.hostname !== '127.0.0.1' ||
  database.port !== '55432'
) {
  throw new Error(
    'A demonstração requer o PostgreSQL local do Docker na porta 55432.',
  );
}
database.pathname = '/codeclass_demo';

const env = {
  ...process.env,
  NODE_ENV: 'development',
  DATABASE_URL: database.toString(),
  API_HOST: '127.0.0.1',
  API_PORT: '3101',
  WEB_PORT: '5175',
  FRONTEND_ORIGIN: 'http://localhost:5175',
  BILLING_MODE: 'disabled',
  SMTP_HOST: '127.0.0.1',
  SMTP_PORT: '1025',
  SMTP_SECURE: 'false',
  SMTP_USER: '',
  SMTP_PASSWORD: '',
  CODECLASS_DEMO: '1',
};

function run(command, args, input) {
  const result = spawnSync(command, args, {
    env,
    input,
    stdio: [input ? 'pipe' : 'inherit', 'inherit', 'inherit'],
  });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}

run('npm', ['run', 'db:up']);
run(
  'docker',
  [
    'compose',
    '-f',
    'infra/compose.yaml',
    'exec',
    '-T',
    'postgres',
    'psql',
    '-v',
    'ON_ERROR_STOP=1',
    '-U',
    'codeclass',
    '-d',
    'postgres',
  ],
  `SELECT 'CREATE DATABASE codeclass_demo'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'codeclass_demo')
\\gexec
`,
);
run('npm', ['run', 'db:generate']);
run('npm', ['run', 'db:migrate']);
run('npm', ['run', 'db:seed']);
run('npm', ['run', 'dev']);
