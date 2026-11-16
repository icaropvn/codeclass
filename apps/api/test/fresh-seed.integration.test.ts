import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { test } from 'node:test';
import pg from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client';

test('instalação nova preserva versões iniciais do conteúdo publicado', async () => {
  const url = new URL(process.env.DATABASE_URL ?? '');
  assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname));
  assert.equal(url.port, '55433');
  assert.ok(url.pathname.endsWith('_test'));
  const name = `codeclass_seed_${randomUUID().replaceAll('-', '').slice(0, 16)}_test`;
  assert.match(name, /^codeclass_seed_[a-f0-9]{16}_test$/);
  const adminUrl = new URL(url);
  adminUrl.pathname = '/postgres';
  const databaseUrl = new URL(url);
  databaseUrl.pathname = `/${name}`;
  const admin = new pg.Client({ connectionString: adminUrl.toString() });
  let client: PrismaClient | undefined;
  let created = false;
  await admin.connect();
  try {
    await admin.query(`CREATE DATABASE "${name}"`);
    created = true;
    const env = {
      ...process.env,
      DATABASE_URL: databaseUrl.toString(),
      NODE_ENV: 'test',
    };
    const root = resolve(process.cwd(), '../..');
    for (const script of ['db:migrate', 'db:seed', 'db:seed']) {
      execFileSync('npm', ['run', script, '-w', '@codeclass/api'], {
        cwd: root,
        env,
        stdio: 'pipe',
      });
    }
    client = new PrismaClient({
      adapter: new PrismaPg({ connectionString: databaseUrl.toString() }),
    });
    await client.$connect();
    const activities = await client.activity.findMany({
      where: { track: { slug: 'introducao-a-c' } },
      include: { versions: true, testCases: { orderBy: { position: 'asc' } } },
      orderBy: { position: 'asc' },
    });
    assert.equal(activities.length, 44);
    for (const activity of activities) {
      assert.equal(activity.versions.length, 1, activity.slug);
      const version = activity.versions[0];
      assert.equal(version.change, 'BASELINE');
      assert.equal(version.number, 1);
      assert.equal(version.title, activity.title);
      assert.equal(version.content, activity.content);
      assert.equal(version.starterCode, activity.starterCode);
      assert.equal(version.gradingRevision, activity.gradingRevision);
      assert.deepEqual(
        version.testCases,
        activity.testCases.map(({ position, stdin, expectedOutput }) => ({
          position,
          stdin,
          expectedOutput,
        })),
      );
    }
    assert.deepEqual(
      activities.filter((item) => !item.published).map((item) => item.slug),
      [],
    );
    for (const [slug, count] of [
      ['soma-ate-sentinela', 4],
      ['ano-bissexto', 5],
      ['verificar-idade', 6],
      ['fatorial-de-um-inteiro', 5],
      ['ordenar-valores', 6],
      ['buscar-em-vetor-ordenado', 6],
    ] as const) {
      const activity = activities.find((item) => item.slug === slug);
      assert.ok(activity);
      assert.equal(activity.testCases.length, count);
      assert.equal(activity.gradingRevision, 1);
    }
    const answers: Record<string, (parts: string[]) => string> = {
      'troca-de-dois-inteiros': ([a, b]) => `${b} ${a}`,
      'soma-e-produto-por-parametros': ([a, b]) =>
        `${Number(a) + Number(b)} ${Number(a) * Number(b)}`,
      'soma-das-coordenadas': ([a, b]) => String(Number(a) + Number(b)),
      'pessoa-mais-jovem': ([a, x, b, y]) => (Number(x) <= Number(y) ? a : b),
      'inteiro-em-arquivo-temporario': ([a]) => a,
      'soma-em-arquivo-temporario': ([n, ...values]) =>
        String(
          values
            .slice(0, Number(n))
            .reduce((sum, value) => sum + Number(value), 0),
        ),
    };
    for (const [slug, calculate] of Object.entries(answers)) {
      const activity = activities.find((item) => item.slug === slug);
      assert.ok(activity);
      assert.equal(activity.testCases.length, 4);
      for (const item of activity.testCases)
        assert.equal(
          item.expectedOutput,
          `${calculate(item.stdin.trim().split(/\s+/))}\n`,
          slug,
        );
    }
    const pilot = activities.find((item) => item.slug === 'ola-mundo')!;
    await client.activity.update({
      where: { id: pilot.id },
      data: { gradingRevision: null },
    });
    execFileSync('npm', ['run', 'db:seed', '-w', '@codeclass/api'], {
      cwd: root,
      env,
      stdio: 'pipe',
    });
    assert.equal(
      (await client.activity.findUniqueOrThrow({ where: { id: pilot.id } }))
        .gradingRevision,
      null,
    );
  } finally {
    if (client) await client.$disconnect();
    if (created) await admin.query(`DROP DATABASE "${name}"`);
    await admin.end();
  }
});
