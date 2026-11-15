import { execFileSync } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const name = `codeclass-image-test-${randomUUID().slice(0, 8)}`;
const appImage = `${name}:api`;
const maintenanceImage = `${name}:maintenance`;
const directory = mkdtempSync(join(tmpdir(), 'codeclass-image-test-'));
const password = randomBytes(24).toString('hex');
const containers = [];
const images = [];
let network = false;
function run(label, args, optional = false) {
  try {
    return {
      ok: true,
      output: execFileSync('docker', args, {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
      }),
    };
  } catch {
    if (optional) return { ok: false, output: '' };
    throw new Error(`Falha na verificação de imagem: ${label}.`);
  }
}
const pause = () => new Promise((resolve) => setTimeout(resolve, 500));
try {
  const dbEnv = join(directory, 'database.env');
  const appEnv = join(directory, 'application.env');
  writeFileSync(
    dbEnv,
    `POSTGRES_USER=codeclass\nPOSTGRES_DB=codeclass_validation\nPOSTGRES_PASSWORD=${password}\n`,
    { mode: 0o600 },
  );
  writeFileSync(
    appEnv,
    `NODE_ENV=production\nDATABASE_URL=postgresql://codeclass:${password}@${name}-db:5432/codeclass_validation\nAPI_HOST=0.0.0.0\nAPI_PORT=3000\nFRONTEND_ORIGIN=https://example.test\nSMTP_HOST=example.test\nSMTP_PORT=587\nSMTP_FROM=CodeClass <no-reply@example.test>\nSMTP_USER=fixture\nSMTP_PASSWORD=fixture\nBILLING_MODE=disabled\n`,
    { mode: 0o600 },
  );
  run('build API', [
    'build',
    '-f',
    'infra/production/Dockerfile',
    '-t',
    appImage,
    '.',
  ]);
  images.push(appImage);
  run('build manutenção', [
    'build',
    '--target',
    'maintenance',
    '-f',
    'infra/production/Dockerfile',
    '-t',
    maintenanceImage,
    '.',
  ]);
  images.push(maintenanceImage);
  run('rede isolada', ['network', 'create', name]);
  network = true;
  run('banco temporário', [
    'run',
    '-d',
    '--name',
    `${name}-db`,
    '--network',
    name,
    '--env-file',
    dbEnv,
    '--tmpfs',
    '/var/lib/postgresql/data',
    'postgres:16-alpine@sha256:aa6cb33cf4c19c765cefcf48d96176258800870a9a1e930ad126200f9d825139',
  ]);
  containers.push(`${name}-db`);
  let ready = false;
  for (let i = 0; i < 60; i++) {
    if (
      run(
        'saúde banco',
        [
          'exec',
          `${name}-db`,
          'pg_isready',
          '-U',
          'codeclass',
          '-d',
          'codeclass_validation',
        ],
        true,
      ).ok
    ) {
      ready = true;
      break;
    }
    await pause();
  }
  if (!ready) throw new Error('Banco temporário indisponível.');
  const maintenance = [
    'run',
    '--rm',
    '--network',
    name,
    '--env-file',
    appEnv,
    '-w',
    '/app/apps/api',
    maintenanceImage,
  ];
  run('migration limpa', [
    ...maintenance,
    'node',
    '../../node_modules/prisma/build/index.js',
    'migrate',
    'deploy',
  ]);
  run('seed', [...maintenance, 'node', '--import', 'tsx', 'prisma/seed.ts']);
  run('API protegida', [
    'run',
    '-d',
    '--name',
    `${name}-api`,
    '--network',
    name,
    '--env-file',
    appEnv,
    '--read-only',
    '--tmpfs',
    '/tmp:noexec,nosuid,size=64m',
    '--cap-drop',
    'ALL',
    '--security-opt',
    'no-new-privileges:true',
    appImage,
  ]);
  containers.push(`${name}-api`);
  const check = `Promise.all(['/health/ready','/tracks'].map(p=>fetch('http://127.0.0.1:3000/api'+p))).then(async r=>{if(!r.every(x=>x.ok))process.exit(1);const t=await r[1].json();if(!t.length||t[0].activityCount!==3)process.exit(2)}).catch(()=>process.exit(1))`;
  ready = false;
  for (let i = 0; i < 60; i++) {
    if (
      run(
        'saúde e catálogo',
        ['exec', `${name}-api`, 'node', '-e', check],
        true,
      ).ok
    ) {
      ready = true;
      break;
    }
    await pause();
  }
  if (!ready)
    throw new Error('API não passou na verificação de saúde/catálogo.');
  const worker = run(
    'bloqueio executor',
    [
      'run',
      '--rm',
      '--network',
      name,
      '--env-file',
      appEnv,
      appImage,
      'node',
      'apps/api/dist/grading-worker.js',
    ],
    true,
  );
  if (worker.ok)
    throw new Error('Worker aceitou produção sem avaliação de executor.');
  console.log(
    'Imagens de produção: migration limpa, seed, API protegida, catálogo e bloqueio do executor conferidos.',
  );
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  for (const container of containers.reverse())
    run('limpeza contêiner', ['rm', '-f', container], true);
  if (network) run('limpeza rede', ['network', 'rm', name], true);
  for (const image of images)
    run('limpeza tag temporária', ['image', 'rm', image], true);
  rmSync(directory, { recursive: true, force: true });
}
