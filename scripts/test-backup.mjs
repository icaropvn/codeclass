import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { closeSync, mkdtempSync, openSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import pg from 'pg';

// Run after `npm run db:test:up`: node --env-file-if-exists=.env scripts/test-backup.mjs
const testValue = process.env.TEST_DATABASE_URL;
const applicationValue = process.env.DATABASE_URL;
let testUrl;
let applicationUrl;
let testDatabase;
let applicationDatabase;
try {
  testUrl = new URL(testValue ?? '');
  applicationUrl = new URL(applicationValue ?? '');
  testDatabase = decodeURIComponent(testUrl.pathname);
  applicationDatabase = decodeURIComponent(applicationUrl.pathname);
} catch {
  throw new Error('Configure os bancos local e de teste antes da verificação.');
}
const localHosts = ['127.0.0.1', 'localhost', '[::1]'];
const sameHost =
  testUrl.hostname === applicationUrl.hostname ||
  (localHosts.includes(testUrl.hostname) &&
    localHosts.includes(applicationUrl.hostname));
if (
  !['postgres:', 'postgresql:'].includes(testUrl.protocol) ||
  !localHosts.includes(testUrl.hostname) ||
  testUrl.port !== '55433' ||
  !testDatabase.endsWith('_test') ||
  (sameHost &&
    testUrl.port === applicationUrl.port &&
    testDatabase === applicationDatabase)
) {
  throw new Error(
    'A verificação exige o banco de teste local separado na porta 55433.',
  );
}

const suffix = randomUUID().replaceAll('-', '').slice(0, 16);
const sourceName = `codeclass_backup_src_${suffix}_test`;
const restoredName = `codeclass_backup_dst_${suffix}_test`;
const urlFor = (name) => {
  const value = new URL(testUrl);
  value.pathname = `/${name}`;
  return value.toString();
};
const admin = new pg.Client({ connectionString: urlFor('postgres') });
const created = [];
let temporaryDirectory;
let source;
let restored;
let adminConnected = false;
let cleanupFailed = false;
let executionError;

function command(label, executable, args, options = {}) {
  const result = spawnSync(executable, args, { ...options, encoding: 'utf8' });
  if (result.error || result.status !== 0) throw new Error(`${label} falhou.`);
}

function identifier(name) {
  if (!/^codeclass_backup_(src|dst)_[a-f0-9]{16}_test$/.test(name))
    throw new Error('Nome de banco temporário inválido.');
  return `"${name}"`;
}

const snapshotQuery = `
  SELECT jsonb_build_object(
    'migrations', (SELECT jsonb_agg(to_jsonb(m) ORDER BY m.id) FROM "_prisma_migrations" m),
    'tracks', (SELECT jsonb_agg(to_jsonb(t) ORDER BY t.id) FROM "LearningTrack" t),
    'activities', (SELECT jsonb_agg(to_jsonb(a) ORDER BY a.id) FROM "Activity" a),
    'cases', (SELECT jsonb_agg(to_jsonb(tc) ORDER BY tc.id) FROM "ActivityTestCase" tc),
    'users', (SELECT jsonb_agg(to_jsonb(u) ORDER BY u.id) FROM "User" u),
    'completions', (SELECT jsonb_agg(to_jsonb(c) ORDER BY c.id) FROM "ActivityCompletion" c)
  ) AS snapshot
`;

try {
  await admin.connect();
  adminConnected = true;
  for (const name of [sourceName, restoredName]) {
    await admin.query(`CREATE DATABASE ${identifier(name)}`);
    created.push(name);
  }
  const env = {
    ...process.env,
    DATABASE_URL: urlFor(sourceName),
    NODE_ENV: 'test',
  };
  for (const script of ['db:migrate', 'db:seed']) {
    command(
      'Preparação do banco temporário',
      'npm',
      ['run', script, '-w', '@codeclass/api'],
      { env },
    );
  }
  source = new pg.Client({ connectionString: urlFor(sourceName) });
  restored = new pg.Client({ connectionString: urlFor(restoredName) });
  await source.connect();
  const userId = randomUUID();
  await source.query(
    'INSERT INTO "User" (id, name, email, "passwordHash", "updatedAt") VALUES ($1, $2, $3, $4, CURRENT_TIMESTAMP)',
    [userId, 'Aluno fictício', `${userId}@example.test`, 'fixture'],
  );
  const fixture = await source.query(
    `INSERT INTO "ActivityCompletion" (id, "userId", "activityId", "activityTitle", "trackTitle", xp, points)
     SELECT $1, $2, a.id, a.title, t.title, 10, 10 FROM "Activity" a
     JOIN "LearningTrack" t ON t.id = a."trackId"
     WHERE a.slug = 'primeiro-programa' AND t.slug = 'introducao-a-c'`,
    [randomUUID(), userId],
  );
  if (fixture.rowCount !== 1)
    throw new Error('Atividade fictícia não encontrada.');
  const expected = (await source.query(snapshotQuery)).rows[0].snapshot;
  if (
    !expected.migrations?.length ||
    !expected.tracks?.length ||
    !expected.activities?.length ||
    !expected.cases?.length ||
    !expected.completions?.length
  )
    throw new Error('O banco temporário não possui todos os dados esperados.');

  temporaryDirectory = mkdtempSync(join(tmpdir(), 'codeclass-backup-'));
  const backupPath = join(temporaryDirectory, 'backup.dump');
  const compose = [
    'compose',
    '-f',
    'infra/compose.yaml',
    '--profile',
    'test',
    'exec',
    '-T',
    'postgres-test',
  ];
  const dbUser = decodeURIComponent(testUrl.username);
  let descriptor = openSync(backupPath, 'wx', 0o600);
  try {
    command(
      'Cópia do banco temporário',
      'docker',
      [
        ...compose,
        'pg_dump',
        '-U',
        dbUser,
        '-Fc',
        '--no-owner',
        '--no-privileges',
        sourceName,
      ],
      { stdio: ['ignore', descriptor, 'pipe'] },
    );
  } finally {
    closeSync(descriptor);
  }
  descriptor = openSync(backupPath, 'r');
  try {
    command(
      'Restauração do banco temporário',
      'docker',
      [
        ...compose,
        'pg_restore',
        '-U',
        dbUser,
        '--exit-on-error',
        '--no-owner',
        '--no-privileges',
        '-d',
        restoredName,
      ],
      { stdio: [descriptor, 'pipe', 'pipe'] },
    );
  } finally {
    closeSync(descriptor);
  }
  await restored.connect();
  if (
    !isDeepStrictEqual(
      (await restored.query(snapshotQuery)).rows[0].snapshot,
      expected,
    )
  )
    throw new Error('Dados restaurados divergentes.');
} catch (error) {
  executionError = error;
} finally {
  for (const client of [source, restored]) {
    if (client) {
      try {
        await client.end();
      } catch {
        cleanupFailed = true;
      }
    }
  }
  if (temporaryDirectory) {
    try {
      rmSync(temporaryDirectory, { recursive: true, force: true });
    } catch {
      cleanupFailed = true;
    }
  }
  try {
    if (adminConnected) {
      for (const name of created.reverse()) {
        try {
          await admin.query(`DROP DATABASE ${identifier(name)}`);
        } catch {
          cleanupFailed = true;
        }
      }
    }
  } finally {
    if (adminConnected) {
      try {
        await admin.end();
      } catch {
        cleanupFailed = true;
      }
    }
  }
}
if (cleanupFailed)
  throw new Error('Não foi possível remover todos os recursos temporários.');
if (executionError) throw executionError;
console.log(
  'Cópia e restauração verificadas com dados fictícios em bancos temporários.',
);
