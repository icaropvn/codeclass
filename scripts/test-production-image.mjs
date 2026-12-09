import { execFileSync } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import {
  chmodSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
  rmSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const name = `codeclass-image-test-${randomUUID().slice(0, 8)}`;
const appImage = `${name}:api`;
const proxyImage = `${name}:proxy`;
const maintenanceImage = `${name}:maintenance`;
const directory = mkdtempSync(join(tmpdir(), 'codeclass-image-test-'));
const password = randomBytes(24).toString('hex');
const images = [];
let compose;
let mailStarted = false;
function run(label, args, optional = false, input) {
  try {
    return {
      ok: true,
      output: execFileSync('docker', args, {
        encoding: 'utf8',
        stdio: [input ? 'pipe' : 'ignore', 'pipe', 'pipe'],
        input,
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
  assert.equal(process.env.JUDGE0_AUTH_TOKEN, undefined);

  const trackPath = '/api/tracks/' + track.id;
  const trackDetail = JSON.parse(
    (await get(trackPath, { cookie: cookie.split(';')[0] })).body,
  );
  const coding = trackDetail.activities.find((item) => item.kind === 'CODING');
  assert.ok(coding);
  const activityPath = trackPath + '/activities/' + coding.id;
  const headers = { cookie: cookie.split(';')[0] };
  const detail = JSON.parse((await get(activityPath, headers)).body);
  const original = await get(activityPath + '/submissions', {
    ...headers,
    body: {
      requestKey: crypto.randomUUID(),
      sourceCode: 'int main(void) { return 0; }',
      contentVersion: detail.contentVersion,
    },
  });
  assert.equal(original.status, 201);
  const queued = await get(
    activityPath + '/submissions/' + JSON.parse(original.body).id + '/queue',
    {
      ...headers,
      body: {},
    },
  );
  assert.equal(queued.status, 201);
  assert.equal(JSON.parse(queued.body).status, 'QUEUED');
}

async function checkWorker() {
  const { default: assert } = await import('node:assert/strict');
  const { PrismaService } =
    await import('./apps/api/dist/platform/database/prisma.service.js');
  const { GradingWorker } =
    await import('./apps/api/dist/modules/execution/application/grading-worker.js');
  assert.equal(process.env.SMTP_PASSWORD, undefined);
  assert.equal(process.env.STRIPE_SECRET_KEY, undefined);
  assert.match(process.env.JUDGE0_AUTH_TOKEN, /^[a-f0-9]{64}$/);
  const prisma = new PrismaService();
  await prisma.$connect();
  try {
    const [role] = await prisma.$queryRaw`
      SELECT current_user AS name,
        has_column_privilege(current_user, 'public."User"', 'passwordHash', 'SELECT') AS "readsHash",
        has_column_privilege(current_user, 'public."Submission"', 'sourceCode', 'UPDATE') AS "editsCode"
    `;
    assert.deepEqual(role, {
      name: 'codeclass_worker',
      readsHash: false,
      editsCode: false,
    });
    const submission = await prisma.submission.findFirstOrThrow({
      where: { status: 'QUEUED' },
      select: { id: true },
    });
    const worker = new GradingWorker(prisma, {
      verifyConfiguration: async () => {},
      executeCase: async () => 'accepted',
    });
    for (let i = 0; i < 20; i++) if (!(await worker.processOnce())) break;
    assert.equal(
      await prisma.submission.count({
        where: { id: submission.id, status: 'ACCEPTED' },
      }),
      1,
    );
    assert.equal(
      await prisma.activityCompletion.count({
        where: { submissionId: submission.id },
      }),
      1,
    );
    await prisma.workerHeartbeat.upsert({
      where: { name: 'grading' },
      create: { name: 'grading' },
      update: { updatedAt: new Date() },
    });
  } finally {
    await prisma.$disconnect();
  }
}

const pause = () => new Promise((resolve) => setTimeout(resolve, 500));
try {
  const dbEnv = join(directory, 'database.env');
  const appEnv = join(directory, 'api.env');
  const workerEnv = join(directory, 'worker.env');
  const maintenanceEnv = join(directory, 'maintenance.env');
  const monitorEnv = join(directory, 'monitor.env');
  const roles = {
    codeclass_api: randomBytes(24).toString('hex'),
    codeclass_worker: randomBytes(24).toString('hex'),
    codeclass_monitor: randomBytes(24).toString('hex'),
  };
  const database = (role, secret) =>
    `DATABASE_URL=postgresql://${role}:${secret}@postgres:5432/codeclass_validation\n`;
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
    `NODE_ENV=production\n${database('codeclass_api', roles.codeclass_api)}API_HOST=0.0.0.0\nAPI_PORT=3000\nFRONTEND_ORIGIN=https://localhost\nSMTP_HOST=mail\nSMTP_PORT=2525\nNODE_EXTRA_CA_CERTS=/smtp/trust.crt\nSMTP_FROM=CodeClass <no-reply@example.test>\nSMTP_USER=fixture\nSMTP_PASSWORD=fixture\nBILLING_MODE=disabled\n`,
    { mode: 0o600 },
  );
  writeFileSync(
    workerEnv,
    database('codeclass_worker', roles.codeclass_worker) +
      `JUDGE0_AUTH_TOKEN=${randomBytes(32).toString('hex')}\n`,
    { mode: 0o600 },
  );
  writeFileSync(maintenanceEnv, database('codeclass', password), {
    mode: 0o600,
  });
  writeFileSync(
    monitorEnv,
    database('codeclass_monitor', roles.codeclass_monitor),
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
    `APP_IMAGE=${appImage}\nMAINTENANCE_IMAGE=${maintenanceImage}\nPROXY_IMAGE=${proxyImage}\nAPI_ENV_FILE=${appEnv}\nWORKER_ENV_FILE=${workerEnv}\nMAINTENANCE_ENV_FILE=${maintenanceEnv}\nMONITOR_ENV_FILE=${monitorEnv}\nPOSTGRES_ENV_FILE=${dbEnv}\nAPI_DOMAIN=localhost\n`,
    { mode: 0o600 },
  );
  const override = join(directory, 'compose.test.yaml');
  writeFileSync(
    override,
    `services:
  api:
    volumes:
      - type: bind
        source: ${JSON.stringify(smtpCert)}
        target: /smtp/trust.crt
        read_only: true
  proxy:
    ports: !reset []
`,
    { mode: 0o600 },
  );
  compose = [
    'compose',
    '-p',
    name,
    '--env-file',
    composeEnv,
    '-f',
    'infra/production/compose.yaml',
    '-f',
    override,
  ];
  run('configuração Compose', [...compose, 'config', '--quiet']);
  run('banco temporário', [...compose, 'up', '-d', '--wait', 'postgres']);
  run('migration limpa', [...compose, 'run', '--rm', 'migrate']);
  run('seed', [...compose, 'run', '--rm', 'seed']);
  const psql = [
    ...compose,
    'exec',
    '-T',
    'postgres',
    'psql',
    '-X',
    '-v',
    'ON_ERROR_STOP=1',
    '-U',
    'codeclass',
    '-d',
    'codeclass_validation',
  ];
  run(
    'criação dos papéis descartáveis',
    psql,
    false,
    Object.entries(roles)
      .map(
        ([role, secret]) => `CREATE ROLE ${role} LOGIN PASSWORD '${secret}';`,
      )
      .join('\n'),
  );
  run(
    'privilégios dos serviços',
    psql,
    false,
    readFileSync('infra/production/database-access.sql'),
  );
  run('SMTP fictício com STARTTLS', [
    'run',
    '-d',
    '--name',
    `${name}-mail`,
    '--network',
    `${name}_default`,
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
  mailStarted = true;
  run('API protegida', [...compose, 'up', '-d', 'api']);
  const check = `Promise.all(['/health/ready','/tracks'].map(p=>fetch('http://127.0.0.1:3000/api'+p))).then(async r=>{if(!r.every(x=>x.ok))process.exit(1);const t=await r[1].json();if(!t.length||t[0].activityCount!==3)process.exit(2)}).catch(()=>process.exit(1))`;
  let ready = false;
  for (let i = 0; i < 60; i++) {
    if (
      run(
        'saúde e catálogo',
        [...compose, 'exec', '-T', 'api', 'node', '-e', check],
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
  run('proxy HTTPS', [...compose, 'up', '-d', 'proxy']);
  let ca;
  for (let i = 0; i < 60; i++) {
    const root = run(
      'CA do laboratório',
      [
        ...compose,
        'exec',
        '-T',
        'proxy',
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
    ...compose,
    'exec',
    '-T',
    '-e',
    `CODECLASS_PROXY_CA=${ca}`,
    'api',
    'node',
    '-e',
    `(${checkProxy.toString()})().catch((error) => { console.error(error.message); process.exit(1); })`,
  ]);
  run('correção com privilégios do worker', [
    ...compose,
    'run',
    '--rm',
    '--no-deps',
    'worker',
    'node',
    '-e',
    `(${checkWorker.toString()})().catch((error) => { console.error(error.message); process.exit(1); })`,
  ]);
  const monitor = run('monitor com papel de leitura', [
    ...compose,
    'run',
    '--rm',
    '--no-deps',
    'monitor',
  ]);
  if (!monitor.output.includes('"event":"operations_ok"'))
    throw new Error('Monitor não confirmou a saúde do laboratório.');
  const worker = run(
    'bloqueio executor',
    [...compose, 'run', '--rm', '--no-deps', 'worker'],
    true,
  );
  if (worker.ok)
    throw new Error('Worker aceitou produção sem avaliação de executor.');
  console.log(
    'Imagens de produção: migration, catálogo, frontend, HTTPS, sessão, SMTP, papéis de banco e bloqueio do executor conferidos.',
  );
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  if (mailStarted) run('limpeza SMTP', ['rm', '-f', `${name}-mail`], true);
  if (compose) run('limpeza Compose', [...compose, 'down', '--volumes'], true);
  for (const image of images)
    run('limpeza tag temporária', ['image', 'rm', image], true);
  rmSync(directory, { recursive: true, force: true });
}
