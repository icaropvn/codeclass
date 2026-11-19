import { randomUUID } from 'node:crypto';
import { Client } from 'pg';
import { expect, test } from '@playwright/test';

test('avisa sobre enunciado alterado e preserva o código ao reabrir a atividade', async ({
  page,
}) => {
  const database = new URL(process.env.DATABASE_URL ?? '');
  if (!database.pathname.endsWith('_test'))
    throw new Error('O teste exige banco isolado.');
  const client = new Client({ connectionString: database.toString() });
  await client.connect();
  const trackId = randomUUID();
  const activityId = randomUUID();
  const email = `${randomUUID()}@example.test`;
  const password = 'Senha de teste longa e segura';
  try {
    await client.query(
      'INSERT INTO "LearningTrack" (id, slug, title, description, position, published, "updatedAt") VALUES ($1, $2, $3, $4, 990, true, now())',
      [trackId, trackId, 'Trilha de versão', 'Conteúdo de teste'],
    );
    await client.query(
      'INSERT INTO "Activity" (id, "trackId", slug, title, content, kind, position, published, "gradingRevision", "updatedAt") VALUES ($1, $2, $3, $4, $5, $6, 1, true, 1, now())',
      [
        activityId,
        trackId,
        activityId,
        'Atividade de versão',
        'Enunciado original',
        'CODING',
      ],
    );
    await client.query(
      'INSERT INTO "ActivityTestCase" (id, "activityId", revision, position, stdin, "expectedOutput") VALUES ($1, $2, 1, 1, $3, $4)',
      [randomUUID(), activityId, '', 'OK\n'],
    );
    await page.goto('/conta');
    await page.getByRole('button', { name: 'Criar conta' }).click();
    await page.getByLabel('Nome').fill('Aluno de teste');
    await page.getByLabel('E-mail').fill(email);
    await page.getByLabel('Senha', { exact: true }).fill(password);
    await page.getByRole('button', { name: 'Cadastrar' }).click();
    await expect(page.getByRole('status')).toContainText('Conta criada');
    await client.query(
      'UPDATE "User" SET "emailVerifiedAt" = now(), "studentTestActive" = true WHERE email = $1',
      [email],
    );
    await page.getByLabel('E-mail').fill(email);
    await page.getByLabel('Senha', { exact: true }).fill(password);
    await page.getByRole('button', { name: 'Entrar', exact: true }).click();
    await expect(page.locator('.sidebar-user')).toContainText('Aluno de teste');
    await page.getByRole('link', { name: 'Trilhas', exact: true }).click();
    await page.getByRole('button', { name: 'Carregar trilhas' }).click();
    await page.getByRole('button', { name: 'Trilha de versão' }).click();
    await page.getByRole('button', { name: 'Atividade de versão' }).click();
    await expect(page.getByRole('article')).toContainText('Enunciado original');
    const editor = page.locator('.monaco-editor');
    await expect(editor).toBeVisible({ timeout: 20_000 });
    await editor.click({ position: { x: 80, y: 12 } });
    await page.keyboard.insertText(
      'int main(void) { return 0; } // CODIGO_PRESERVADO',
    );
    await client.query('UPDATE "Activity" SET content = $2 WHERE id = $1', [
      activityId,
      'Enunciado atualizado',
    ]);
    await page.getByRole('button', { name: 'Enviar para correção' }).click();
    await expect(
      page.getByText('A atividade pode ter sido alterada.', { exact: false }),
    ).toBeVisible();
    await expect(editor).toContainText('CODIGO_PRESERVADO');
    const staleCount = await client.query(
      'SELECT count(*)::int AS count FROM "Submission" WHERE "activityId" = $1',
      [activityId],
    );
    expect(staleCount.rows[0].count).toBe(0);
    await page.getByRole('button', { name: 'Salvar rascunho' }).click();
    await expect(
      page.getByText('Rascunho salvo.', { exact: true }),
    ).toBeVisible();
    await page.getByRole('link', { name: 'Voltar para a trilha' }).click();
    await page.getByRole('button', { name: 'Atividade de versão' }).click();
    await expect(page.getByRole('article')).toContainText(
      'Enunciado atualizado',
    );
    await expect(editor).toContainText('CODIGO_PRESERVADO', {
      timeout: 20_000,
    });
    await expect(
      page.getByText(
        'A atividade pode ter mudado desde que este rascunho foi salvo.',
        {
          exact: false,
        },
      ),
    ).toBeVisible();
    await client.query(
      'INSERT INTO "ActivityTestCase" (id, "activityId", revision, position, stdin, "expectedOutput") VALUES ($1, $2, 2, 1, $3, $4)',
      [randomUUID(), activityId, '', 'NOVO\n'],
    );
    await client.query(
      'UPDATE "Activity" SET "gradingRevision" = 2 WHERE id = $1',
      [activityId],
    );
    await page.getByRole('button', { name: 'Enviar para correção' }).click();
    await expect(
      page.getByText('A atividade pode ter sido alterada.', { exact: false }),
    ).toBeVisible();
    await expect(editor).toContainText('CODIGO_PRESERVADO');
    await page.getByRole('link', { name: 'Voltar para a trilha' }).click();
    await page.getByRole('button', { name: 'Atividade de versão' }).click();
    await expect(editor).toContainText('CODIGO_PRESERVADO', {
      timeout: 20_000,
    });
    const recorded = page.waitForResponse(
      (response) =>
        response.url().endsWith('/submissions') &&
        response.request().method() === 'POST',
    );
    const queued = page.waitForResponse(
      (response) =>
        response.url().endsWith('/queue') &&
        response.request().method() === 'POST',
    );
    await page.getByRole('button', { name: 'Enviar para correção' }).click();
    expect((await recorded).status()).toBe(201);
    expect((await queued).status()).toBe(201);
    await expect(
      page
        .getByRole('region', { name: 'Rascunho de código' })
        .getByText(/Tentativa na fila|Tentativa em correção|Resposta correta/),
    ).toBeVisible();
    const stored = await client.query(
      'SELECT "activityContentSnapshot" FROM "Submission" WHERE "activityId" = $1',
      [activityId],
    );
    expect(stored.rows[0].activityContentSnapshot).toBe('Enunciado atualizado');
    await client.query(
      'UPDATE "ActivityDraft" SET "contentVersion" = NULL WHERE "activityId" = $1',
      [activityId],
    );
    await page.getByRole('link', { name: 'Voltar para a trilha' }).click();
    await page.getByRole('button', { name: 'Atividade de versão' }).click();
    await expect(editor).toContainText('CODIGO_PRESERVADO', {
      timeout: 20_000,
    });
    await expect(
      page.getByText('Não foi possível identificar a versão da atividade', {
        exact: false,
      }),
    ).toBeVisible();
    const current = await page.request.get(
      `/api/tracks/${trackId}/activities/${activityId}`,
    );
    const { contentVersion } = (await current.json()) as {
      contentVersion: string;
    };
    await client.query(
      'UPDATE "ActivityDraft" SET "contentVersion" = $2 WHERE "activityId" = $1',
      [activityId, contentVersion],
    );
    await client.query('UPDATE "Activity" SET title = $2 WHERE id = $1', [
      activityId,
      'Título alterado',
    ]);
    await page.getByRole('link', { name: 'Voltar para a trilha' }).click();
    await page.getByRole('button', { name: 'Título alterado' }).click();
    await expect(editor).toContainText('CODIGO_PRESERVADO', {
      timeout: 20_000,
    });
    await expect(
      page.getByText(
        'A atividade pode ter mudado desde que este rascunho foi salvo.',
        { exact: false },
      ),
    ).toBeVisible();
  } finally {
    await client.query('DELETE FROM "User" WHERE email = $1', [email]);
    await client.query('DELETE FROM "Activity" WHERE id = $1', [activityId]);
    await client.query('DELETE FROM "LearningTrack" WHERE id = $1', [trackId]);
    await client.end();
  }
});
