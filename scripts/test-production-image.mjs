import { execFileSync } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { chmodSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const name = `codeclass-image-test-${randomUUID().slice(0, 8)}`;
const appImage = `${name}:api`;
const proxyImage = `${name}:proxy`;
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
async function smtpFixture() {
  const { createServer } = await import('node:http');
  const { readFileSync } = await import('node:fs');
  const { SMTPServer } = await import('smtp-server');
  let message = '';
  new SMTPServer({
    cert: readFileSync('/smtp/trust.crt'),
    key: readFileSync('/smtp/mail.key'),
    onAuth(auth, _session, done) {
      if (auth.username !== 'fixture' || auth.password !== 'fixture')
        return done(new Error('Credencial SMTP inválida.'));
      done(null, { user: auth.username });
    },
    onData(stream, session, done) {
      if (!session.secure) {
        stream.resume();
        return done(new Error('STARTTLS obrigatório.'));
      }
      const chunks = [];
      stream.on('data', (chunk) => chunks.push(chunk));
      stream.on('end', () => {
        message = Buffer.concat(chunks).toString();
        done();
      });
      stream.on('error', done);
    },
  }).listen(2525, '0.0.0.0');
  createServer((_request, response) => response.end(message)).listen(
    8080,
    '0.0.0.0',
  );
}

async function checkProxy() {
  const { default: assert } = await import('node:assert/strict');
  const { request } = await import('node:https');
  const origin = 'https://localhost';
  function get(path, { body, cookie } = {}) {
    return new Promise((resolve, reject) => {
      const req = request(
        {
          hostname: 'proxy',
          servername: 'localhost',
          path,
          ca: process.env.CODECLASS_PROXY_CA,
          method: body ? 'POST' : 'GET',
          headers: {
            host: 'localhost',
            origin,
            ...(body ? { 'content-type': 'application/json' } : {}),
            ...(cookie ? { cookie } : {}),
          },
        },
        (res) => {
          const chunks = [];
          res.on('data', (chunk) => chunks.push(chunk));
          res.on('end', () =>
            resolve({
              status: res.statusCode,
              headers: res.headers,
              body: Buffer.concat(chunks).toString(),
            }),
          );
          res.on('error', reject);
        },
      );
      req.on('error', reject);
      req.end(body ? JSON.stringify(body) : undefined);
    });
  }

  const home = await get('/');
  assert.equal(home.status, 200);
  const accounts = await get('/conta');
  assert.equal(accounts.status, 200);
  assert.equal(accounts.body, home.body);
  const asset = home.body.match(/src="(\/assets\/[^"]+\.js)"/)?.[1];
  assert.ok(asset);
  assert.equal((await get(asset)).status, 200);
  assert.equal((await get('/assets/inexistente.js')).status, 404);
  const catalog = await get('/api/tracks');
  assert.equal(catalog.status, 200);
  const [track] = JSON.parse(catalog.body);
  assert.ok(track.id);
  assert.equal((await get('/trilhas/' + track.id)).body, home.body);
  const missing = await get('/api/inexistente');
  assert.equal(missing.status, 404);
  assert.match(missing.headers['content-type'], /json/);

  const credentials = {
    email: 'piloto@example.test',
    password: 'Senha de teste 123!',
  };
  const registered = await get('/api/auth/register', {
    body: { ...credentials, name: 'Conta fictícia' },
  });
  assert.equal(registered.status, 201);
  const message = await (await fetch('http://mail:8080')).text();
  const token = message
    .replace(/=\r?\n/g, '')
    .replace(/=3D/gi, '=')
    .match(/https:\/\/localhost\/#confirmar-email=([A-Za-z0-9_-]+)/)?.[1];
  assert.ok(token);
  assert.equal(
    (await get('/api/auth/confirm-email', { body: { token } })).status,
    200,
  );
  const login = await get('/api/auth/login', { body: credentials });
  assert.equal(login.status, 200);
  const cookie = login.headers['set-cookie']?.[0];
  assert.match(cookie, /\bSecure\b/);
  assert.match(cookie, /\bHttpOnly\b/);
  assert.match(cookie, /\bSameSite=Strict\b/);
  const session = await get('/api/auth/me', { cookie: cookie.split(';')[0] });
  assert.equal(session.status, 200);
  assert.equal(JSON.parse(session.body).email, credentials.email);
}

const pause = () => new Promise((resolve) => setTimeout(resolve, 500));
try {
  const dbEnv = join(directory, 'database.env');
  const appEnv = join(directory, 'application.env');
  const smtpCert = join(directory, 'trust.crt');
  const smtpKey = join(directory, 'mail.key');
  execFileSync(
    'openssl',
    [
      'req',
      '-x509',
      '-newkey',
      'rsa:2048',
      '-nodes',
      '-days',
      '1',
      '-subj',
      '/CN=mail',
      '-addext',
      'subjectAltName=DNS:mail',
      '-keyout',
      smtpKey,
      '-out',
      smtpCert,
    ],
    { stdio: 'ignore' },
  );
  chmodSync(smtpKey, 0o644);
  writeFileSync(
    dbEnv,
    `POSTGRES_USER=codeclass\nPOSTGRES_DB=codeclass_validation\nPOSTGRES_PASSWORD=${password}\n`,
    { mode: 0o600 },
  );
  writeFileSync(
    appEnv,
    `NODE_ENV=production\nDATABASE_URL=postgresql://codeclass:${password}@${name}-db:5432/codeclass_validation\nAPI_HOST=0.0.0.0\nAPI_PORT=3000\nFRONTEND_ORIGIN=https://localhost\nSMTP_HOST=mail\nSMTP_PORT=2525\nNODE_EXTRA_CA_CERTS=/smtp/trust.crt\nSMTP_FROM=CodeClass <no-reply@example.test>\nSMTP_USER=fixture\nSMTP_PASSWORD=fixture\nBILLING_MODE=disabled\n`,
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
  run('build proxy e frontend', [
    'build',
    '--target',
    'proxy',
    '-f',
    'infra/production/Dockerfile',
    '-t',
    proxyImage,
    '.',
  ]);
  images.push(proxyImage);
  const composeEnv = join(directory, 'compose.env');
  writeFileSync(
    composeEnv,
    `APP_IMAGE=${appImage}\nMAINTENANCE_IMAGE=${maintenanceImage}\nPROXY_IMAGE=${proxyImage}\nAPP_ENV_FILE=${appEnv}\nPOSTGRES_ENV_FILE=${dbEnv}\nAPI_DOMAIN=localhost\n`,
    { mode: 0o600 },
  );
  run('configuração Compose', [
    'compose',
    '--env-file',
    composeEnv,
    '-f',
    'infra/production/compose.yaml',
    'config',
    '--quiet',
  ]);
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
  run('SMTP fictício com STARTTLS', [
    'run',
    '-d',
    '--name',
    `${name}-mail`,
    '--network',
    name,
    '--network-alias',
    'mail',
    '-v',
    `${smtpKey}:/smtp/mail.key:ro`,
    '-v',
    `${smtpCert}:/smtp/trust.crt:ro`,
    maintenanceImage,
    'node',
    '-e',
    `(${smtpFixture.toString()})()`,
  ]);
  containers.push(`${name}-mail`);
  run('API protegida', [
    'run',
    '-d',
    '--name',
    `${name}-api`,
    '--network',
    name,
    '--network-alias',
    'api',
    '-v',
    `${smtpCert}:/smtp/trust.crt:ro`,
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
  run('proxy HTTPS', [
    'run',
    '-d',
    '--name',
    `${name}-proxy`,
    '--network',
    name,
    '--network-alias',
    'proxy',
    '-e',
    'API_DOMAIN=localhost',
    proxyImage,
  ]);
  containers.push(`${name}-proxy`);
  let ca;
  for (let i = 0; i < 60; i++) {
    const root = run(
      'CA do laboratório',
      [
        'exec',
        `${name}-proxy`,
        'cat',
        '/data/caddy/pki/authorities/local/root.crt',
      ],
      true,
    );
    if (root.ok) {
      ca = root.output;
      break;
    }
    await pause();
  }
  if (!ca) throw new Error('O proxy não configurou HTTPS no laboratório.');
  run('frontend, HTTPS, sessão e confirmação por SMTP', [
    'exec',
    '-e',
    `CODECLASS_PROXY_CA=${ca}`,
    `${name}-api`,
    'node',
    '-e',
    `(${checkProxy.toString()})().catch((error) => { console.error(error.message); process.exit(1); })`,
  ]);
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
    'Imagens de produção: migration, catálogo, frontend, HTTPS, sessão, SMTP e bloqueio do executor conferidos.',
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
