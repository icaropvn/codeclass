import { randomUUID } from 'node:crypto';
import { Client } from 'pg';
import { expect, test } from '@playwright/test';

test('painel diferencia ausência de dados de falhas e permite recuperar cada indicador', async ({
  page,
}) => {
  const database = new URL(process.env.DATABASE_URL ?? '');
  if (!database.pathname.endsWith('_test'))
    throw new Error('O teste exige banco isolado.');
  const client = new Client({ connectionString: database.toString() });
  await client.connect();
  const totalActivities = (
    await client.query(
      `SELECT count(*)::int AS total FROM "Activity" a JOIN "LearningTrack" t ON t.id = a."trackId" WHERE t.slug = 'introducao-a-c' AND t.published = true AND a.published = true`,
    )
  ).rows[0].total as number;
  const email = `${randomUUID()}@example.test`;
  const password = 'Senha de teste longa e segura';
  try {
    await page.goto('/conta');
    await page.getByRole('button', { name: 'Criar conta' }).click();
    await page.getByLabel('Nome').fill('Aluno sem atividades');
    await page.getByLabel('E-mail').fill(email);
    await page.getByLabel('Senha', { exact: true }).fill(password);
    await page.getByRole('button', { name: 'Cadastrar' }).click();
    await expect(page.getByRole('status')).toContainText('Conta criada');
    await client.query(
      'UPDATE "User" SET "emailVerifiedAt" = now() WHERE email = $1',
      [email],
    );
    const paths = {
      summary: /\/api\/progress$/,
      accuracy: /\/api\/progress\/tracks$/,
      completion: /\/api\/progress\/tracks\/completion$/,
      streak: /\/api\/progress\/streak\?.*$/,
      history: /\/api\/progress\/history$/,
    };
    for (const path of Object.values(paths))
      await page.route(path, (route) => route.abort());

    await page.getByLabel('E-mail').fill(email);
    await page.getByLabel('Senha', { exact: true }).fill(password);
    await page.getByRole('button', { name: 'Entrar', exact: true }).click();
    await page.getByRole('link', { name: 'Desempenho' }).click();
    const panel = page.getByRole('region', { name: 'Seu progresso' });
    const summaryError = panel.getByText(
      'Não foi possível carregar o progresso.',
      {
        exact: false,
      },
    );
    await expect(summaryError).toBeVisible();
    const retrySummary = summaryError.getByRole('button', {
      name: 'Tentar novamente',
    });
    await page.unroute(paths.summary);
    await retrySummary.focus();
    await retrySummary.press('Enter');
    await expect(panel).toContainText('0 XP');
    await expect(summaryError).toHaveCount(0);

    const sections = [
      {
        name: 'Taxa de acerto por trilha',
        path: paths.accuracy,
        error: 'Não foi possível carregar as taxas.',
        empty: 'Sem resultados para calcular a taxa.',
      },
      {
        name: 'Progresso por trilha',
        path: paths.completion,
        error: 'Não foi possível carregar o progresso das trilhas.',
        empty: `0 de ${totalActivities} atividades`,
      },
      {
        name: 'Sequência de estudos',
        path: paths.streak,
        error: 'Não foi possível carregar a sequência.',
        empty: '0 dias consecutivos com tentativas',
      },
      {
        name: 'Histórico de atividades',
        path: paths.history,
        error: 'Não foi possível carregar o histórico.',
        empty: 'Nenhuma atividade registrada.',
      },
    ];
    for (const item of sections) {
      const section = page.getByRole('region', { name: item.name });
      await expect(section).toContainText(item.error);
      await page.unroute(item.path);
      await section.getByRole('button', { name: 'Tentar novamente' }).click();
      await expect(section).toContainText(item.empty);
      await expect(section).not.toContainText(item.error);
    }
    await expect(
      page.getByRole('meter', {
        name: 'Taxa de acerto na trilha Introdução à linguagem C',
      }),
    ).toHaveCount(0);
  } finally {
    await client.query('DELETE FROM "User" WHERE email = $1', [email]);
    await client.end();
  }
});
