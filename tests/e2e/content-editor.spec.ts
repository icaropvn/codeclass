import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { Client } from 'pg';
import { expect, test } from '@playwright/test';

test('administrador edita, recupera conflito e restaura versões de rascunho', async ({
  page,
}) => {
  const database = new URL(process.env.DATABASE_URL ?? '');
  if (!database.pathname.endsWith('_test'))
    throw new Error('O teste exige banco isolado.');
  const client = new Client({ connectionString: database.toString() });
  const trackId = randomUUID();
  const activityId = randomUUID();
  const email = `${randomUUID()}@example.test`;
  const userId = randomUUID();
  const token = randomBytes(32).toString('base64url');
  const editorialEndpoints = [
    '/api/content/activities',
    '/api/content/tracks',
    '/api/content/assessments',
    '/api/content/challenge-catalog',
    '/api/operations/status',
  ];
  await client.connect();
  try {
    await page.goto('/administracao');
    await expect(
      page.getByRole('heading', { name: 'Página não encontrada' }),
    ).toBeVisible();
    await expect(page.locator('a[href="/administracao"]')).toHaveCount(0);
    for (const endpoint of editorialEndpoints) {
      expect((await page.request.get(endpoint)).status()).toBe(401);
    }
    await client.query(
      'INSERT INTO "LearningTrack" (id, slug, title, description, position, published, "updatedAt") VALUES ($1, $2, $3, $4, 989, false, now())',
      [trackId, trackId, 'Trilha editorial de teste', 'Teste'],
    );
    await client.query(
      'INSERT INTO "Activity" (id, "trackId", slug, title, content, kind, position, published, "updatedAt") VALUES ($1, $2, $3, $4, $5, $6, 1, false, now())',
      [
        activityId,
        trackId,
        activityId,
        'Rascunho editorial',
        'Texto original',
        'THEORY',
      ],
    );
    await client.query(
      'INSERT INTO "User" (id, name, email, "passwordHash", "emailVerifiedAt", "contentAdmin", "updatedAt") VALUES ($1, $2, $3, $4, now(), true, now())',
      [userId, 'Editora de teste', email, 'fixture'],
    );
    await client.query(
      'INSERT INTO "AuthSession" (id, "userId", "tokenHash", "authVersion", "expiresAt") VALUES ($1, $2, $3, 0, now() + interval \'1 hour\')',
      [randomUUID(), userId, createHash('sha256').update(token).digest('hex')],
    );
    await page.context().addCookies([
      {
        name: 'codeclass_session',
        value: token,
        url: 'http://127.0.0.1:5174',
        httpOnly: true,
      },
    ]);
    await page.goto('/administracao');
    await expect(
      page.getByRole('link', { name: 'Administração' }),
    ).toBeVisible();
    for (const endpoint of editorialEndpoints) {
      expect((await page.request.get(endpoint)).status()).toBe(200);
    }
    await page
      .getByRole('button', { name: 'Carregar atividades administrativas' })
      .click();
    await page.getByRole('button', { name: '1. Rascunho editorial' }).click();
    await expect(page.getByText(`Identificador: ${activityId}`)).toBeVisible();
    await page.getByLabel('Enunciado da atividade').fill('Texto revisado');
    await page.getByRole('button', { name: 'Salvar nova versão' }).click();
    await expect(page.getByRole('status')).toContainText('Versão 2 salva.');
    const current = await (
      await page.request.get(`/api/content/activities/${activityId}`)
    ).json();
    const competing = await page.request.put(
      `/api/content/activities/${activityId}`,
      {
        headers: { origin: 'http://127.0.0.1:5174' },
        data: {
          title: 'Edição concorrente',
          content: current.content,
          starterCode: null,
          change: 'EDITORIAL',
          expectedVersion: current.contentVersion,
        },
      },
    );
    expect(competing.ok()).toBeTruthy();
    await page.getByLabel('Enunciado da atividade').fill('Texto preservado');
    await page.getByRole('button', { name: 'Salvar nova versão' }).click();
    await expect(page.getByRole('alert')).toContainText(
      'Seus campos foram preservados',
    );
    await expect(page.getByLabel('Enunciado da atividade')).toHaveValue(
      'Texto preservado',
    );
    page.once('dialog', (dialog) => dialog.accept());
    await page.getByRole('button', { name: 'Recarregar atividade' }).click();
    await expect(page.getByLabel('Título da atividade')).toHaveValue(
      'Edição concorrente',
    );
    page.once('dialog', (dialog) => dialog.accept());
    await page.getByRole('button', { name: 'Restaurar versão 1' }).click();
    await expect(page.getByRole('status')).toContainText(
      'restaurada como versão 4',
    );
    await expect(page.getByLabel('Enunciado da atividade')).toHaveValue(
      'Texto original',
    );
    page.once('dialog', (dialog) => dialog.accept());
    await page.getByRole('button', { name: 'Publicar', exact: true }).click();
    await expect(page.getByRole('status')).toContainText(
      'Atividade publicada.',
    );
    await page.getByRole('button', { name: 'Criar atividade' }).click();
    await page
      .getByRole('combobox', { name: 'Trilha', exact: true })
      .selectOption(trackId);
    await page.getByLabel('Identificador').fill('novo-exercicio');
    await page.getByLabel('Posição').fill('2');
    await page.getByLabel('Tipo').selectOption('CODING');
    await page.getByLabel('Título', { exact: true }).fill('Novo exercício');
    await page.getByLabel('Enunciado', { exact: true }).fill('Enunciado novo');
    await page.getByRole('button', { name: 'Criar rascunho' }).click();
    await expect(page.getByRole('status')).toContainText('Rascunho criado.');
    page.once('dialog', (dialog) => dialog.accept());
    await page.getByRole('button', { name: 'Publicar', exact: true }).click();
    await expect(page.getByRole('alert')).toContainText(
      'operação não é permitida',
    );
    await page.getByRole('button', { name: 'Criar atividade' }).click();
    await page
      .getByRole('combobox', { name: 'Trilha', exact: true })
      .selectOption(trackId);
    await page.getByLabel('Identificador').fill('questao-objetiva');
    await page.getByLabel('Posição').fill('3');
    await page.getByLabel('Tipo').selectOption('MULTIPLE_CHOICE');
    await page.getByLabel('Título', { exact: true }).fill('Questão objetiva');
    await page
      .getByLabel('Enunciado', { exact: true })
      .fill('Escolha uma opção.');
    await page.getByLabel('Alternativa 1').fill('Primeira');
    await page.getByLabel('Alternativa 2').fill('Segunda');
    await page.getByLabel('Correta').nth(1).check();
    await page.getByRole('button', { name: 'Criar rascunho' }).click();
    await expect(page.getByRole('status')).toContainText('Rascunho criado.');
    const created = await client.query(
      'SELECT id FROM "Activity" WHERE "trackId" = $1 AND slug = $2',
      [trackId, 'questao-objetiva'],
    );
    const publicEditorResponse = await (
      await page.request.get(`/api/content/activities/${created.rows[0].id}`)
    ).json();
    expect(publicEditorResponse).not.toHaveProperty('correctOption');

    await client.query(
      'UPDATE "User" SET "contentAdmin" = false WHERE id = $1',
      [userId],
    );
    for (const endpoint of editorialEndpoints) {
      expect((await page.request.get(endpoint)).status()).toBe(403);
    }
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await expect(
      page.getByRole('heading', { name: 'Página não encontrada' }),
    ).toBeVisible();
    await expect(page.locator('a[href="/administracao"]')).toHaveCount(0);
    await expect(
      page.getByRole('button', { name: 'Carregar atividades administrativas' }),
    ).toHaveCount(0);
  } finally {
    await client.query('DELETE FROM "User" WHERE email = $1', [email]);
    await client.query(
      'DELETE FROM "ActivityVersion" WHERE "activityId" IN (SELECT id FROM "Activity" WHERE "trackId" = $1)',
      [trackId],
    );
    await client.query('DELETE FROM "Activity" WHERE "trackId" = $1', [
      trackId,
    ]);
    await client.query('DELETE FROM "LearningTrack" WHERE id = $1', [trackId]);
    await client.end();
  }
});
