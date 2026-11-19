import { randomUUID } from 'node:crypto';
import { Client } from 'pg';
import { expect, test } from '@playwright/test';

test('recupera uma página do histórico sem perder as atividades carregadas', async ({
  page,
}) => {
  const database = new URL(process.env.DATABASE_URL ?? '');
  if (!database.pathname.endsWith('_test'))
    throw new Error('O teste exige banco isolado.');
  const client = new Client({ connectionString: database.toString() });
  await client.connect();
  const email = `${randomUUID()}@example.test`;
  const password = 'Senha de teste longa e segura';
  try {
    await page.goto('/conta');
    await page.getByRole('button', { name: 'Criar conta' }).click();
    await page.getByLabel('Nome').fill('Aluno de histórico');
    await page.getByLabel('E-mail').fill(email);
    await page.getByLabel('Senha', { exact: true }).fill(password);
    await page.getByRole('button', { name: 'Cadastrar' }).click();
    await expect(page.getByRole('status')).toContainText('Conta criada');
    const user = await client.query<{ id: string }>(
      'UPDATE "User" SET "emailVerifiedAt" = now() WHERE email = $1 RETURNING id',
      [email],
    );
    const activity = await client.query<{ id: string }>(
      'SELECT a.id FROM "Activity" a JOIN "LearningTrack" t ON t.id = a."trackId" WHERE a.slug = $1 AND t.slug = $2',
      ['ola-mundo', 'introducao-a-c'],
    );
    for (let index = 1; index <= 25; index++)
      await client.query(
        'INSERT INTO "Submission" (id, "userId", "activityId", "requestKey", "sourceCode", "activityTitle", "trackTitle", "createdAt") VALUES ($1, $2, $3, $4, $5, $6, $7, $8)',
        [
          randomUUID(),
          user.rows[0].id,
          activity.rows[0].id,
          randomUUID(),
          'código fictício',
          `Evento ${String(index).padStart(2, '0')}`,
          'Trilha de teste',
          new Date(Date.UTC(2026, 0, 1, 0, 0, index)),
        ],
      );
    await page.getByLabel('E-mail').fill(email);
    await page.getByLabel('Senha', { exact: true }).fill(password);
    await page.getByRole('button', { name: 'Entrar', exact: true }).click();
    await page.getByRole('link', { name: 'Desempenho' }).click();
    const history = page.getByRole('region', {
      name: 'Histórico de atividades',
    });
    const entries = history.getByRole('listitem');
    await expect(entries).toHaveCount(20);
    await expect(entries.first()).toContainText('Evento 25');
    await expect(entries.last()).toContainText('Evento 06');
    const nextPage = /\/api\/progress\/history\?cursor=/;
    await page.route(nextPage, (route) => route.abort());
    await history.getByRole('button', { name: 'Carregar mais' }).click();
    const failure = history.getByText(
      'Não foi possível carregar mais atividades.',
      {
        exact: false,
      },
    );
    await expect(failure).toBeVisible();
    await expect(entries).toHaveCount(20);
    await page.unroute(nextPage);
    await failure.getByRole('button', { name: 'Tentar novamente' }).click();
    await expect(entries).toHaveCount(25);
    await expect(entries.first()).toContainText('Evento 25');
    await expect(entries.last()).toContainText('Evento 01');
    await expect(failure).toHaveCount(0);
    await expect(
      history.getByRole('button', { name: 'Carregar mais' }),
    ).toHaveCount(0);
  } finally {
    await client.query('DELETE FROM "User" WHERE email = $1', [email]);
    await client.end();
  }
});
