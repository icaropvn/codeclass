import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';

const app = 'postgresql://fixture:fixture@127.0.0.1:55432/codeclass';
const safeTest = 'postgresql://fixture:fixture@127.0.0.1:55433/codeclass_test';

for (const [name, database, testDatabase, expected] of [
  ['URL inválida', app, 'inválida', 'Configure os bancos local e de teste'],
  [
    'servidor remoto',
    app,
    'postgresql://fixture:fixture@example.test:55433/codeclass_test',
    'exige o banco de teste local',
  ],
  [
    'porta do banco da aplicação',
    app,
    'postgresql://fixture:fixture@127.0.0.1:55432/codeclass_test',
    'exige o banco de teste local',
  ],
  [
    'banco sem sufixo de teste',
    app,
    'postgresql://fixture:fixture@127.0.0.1:55433/codeclass',
    'exige o banco de teste local',
  ],
  [
    'mesmo banco da aplicação',
    safeTest,
    safeTest,
    'exige o banco de teste local',
  ],
  [
    'mesmo banco com outro endereço local',
    safeTest,
    'postgresql://outro:fixture@localhost:55433/codeclass_test',
    'exige o banco de teste local',
  ],
  [
    'mesmo banco com nome codificado',
    safeTest,
    'postgresql://outro:fixture@localhost:55433/%63odeclass_test',
    'exige o banco de teste local',
  ],
]) {
  test(`verificação de cópia recusa ${name}`, () => {
    const result = spawnSync(process.execPath, ['scripts/test-backup.mjs'], {
      env: {
        ...process.env,
        DATABASE_URL: database,
        TEST_DATABASE_URL: testDatabase,
        NODE_OPTIONS: '',
      },
      encoding: 'utf8',
      timeout: 3000,
    });
    assert.equal(result.error, undefined);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, new RegExp(expected));
    assert.ok(!result.stderr.includes('fixture:fixture'));
  });
}
