import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { Client } from 'pg';
import { expect, test } from '@playwright/test';

test('responde atividade e prova de múltipla escolha com resultados do servidor', async ({
  page,
}) => {
  const database = new URL(process.env.DATABASE_URL ?? '');
  if (!database.pathname.endsWith('_test'))
    throw new Error('O teste exige banco isolado.');
  const client = new Client({ connectionString: database.toString() });
  const trackId = randomUUID(),
    activityId = randomUUID(),
    assessmentId = randomUUID(),
    challengeId = randomUUID(),
    userId = randomUUID();
  const token = randomBytes(32).toString('base64url');
  await client.connect();
  try {
    await client.query(
      'INSERT INTO "LearningTrack" (id, slug, title, description, position, published, "updatedAt") VALUES ($1, $2, $3, $4, 1234567, true, now())',
      [trackId, `teste-${trackId}`, 'Trilha de múltipla escolha', 'Teste'],
    );
    await client.query(
      'INSERT INTO "Activity" (id, "trackId", slug, title, content, kind, position, published, "choiceOptions", "correctOption", "updatedAt") VALUES ($1, $2, $3, $4, $5, $6, 1, true, $7, 1, now())',
      [
        activityId,
        trackId,
        'questao-teste',
        'Questão integrada',
        'Qual alternativa?',
        'MULTIPLE_CHOICE',
        ['Opção incorreta', 'Opção correta'],
      ],
    );
    await client.query(
      'INSERT INTO "Assessment" (id, title, "durationSeconds", published) VALUES ($1, $2, 1800, true)',
      [assessmentId, 'Prova integrada'],
    );
    await client.query(
      'INSERT INTO "AssessmentItem" ("assessmentId", "activityId", position) VALUES ($1, $2, 1)',
      [assessmentId, activityId],
    );
    await client.query(
      'INSERT INTO "Challenge" (id, title, "startsAt", "endsAt", published) VALUES ($1, $2, now() - interval \'1 day\', now() + interval \'1 day\', true)',
      [challengeId, 'Desafio integrado'],
    );
    await client.query(
      'INSERT INTO "ChallengeActivity" ("challengeId", "activityId", position) VALUES ($1, $2, 1)',
      [challengeId, activityId],
    );
    await client.query(
      'INSERT INTO "User" (id, name, email, "passwordHash", "emailVerifiedAt", "studentTestActive", "updatedAt") VALUES ($1, $2, $3, $4, now(), true, now())',
      [userId, 'Aluna de avaliações', `${userId}@example.test`, 'fixture'],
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
    await page.goto('/trilhas');
    await expect(page.locator('.sidebar-user')).toContainText(
      'Aluna de avaliações',
    );
    await page
      .getByRole('button', { name: 'Trilha de múltipla escolha' })
      .click();
    await page.getByRole('button', { name: 'Questão integrada' }).click();
    await page.getByLabel('Opção correta').check();
    await page.getByRole('button', { name: 'Enviar resposta' }).click();
    await expect(
      page.getByText('Resposta correta. Atividade concluída!', { exact: true }),
    ).toBeVisible();
    await expect(page.locator('.activity-panel .completion-badge')).toHaveText(
      'Atividade concluída.',
    );
    await page.getByRole('link', { name: 'Desafios', exact: true }).click();
    await expect(page.getByText('1 de 1 atividades concluídas')).toBeVisible();
    await expect(page.getByText('Primeira atividade')).toBeVisible();
    await page
      .getByRole('link', { name: 'Provas de Fogo', exact: true })
      .click();
    await client.query(
      'UPDATE "Challenge" SET "endsAt" = now() - interval \'1 second\' WHERE id = $1',
      [challengeId],
    );
    await page.getByRole('link', { name: 'Desafios', exact: true }).click();
    await expect(
      page.getByText('Nenhum desafio disponível no momento.'),
    ).toBeVisible();
    await expect(page.getByText('Desafio integrado')).toHaveCount(0);
    await expect(page.getByText('Primeira atividade')).toBeVisible();
    await page
      .getByRole('link', { name: 'Provas de Fogo', exact: true })
      .click();
    const assessment = page.getByRole('region', { name: 'Provas de Fogo' });
    const card = assessment
      .locator('.info-card')
      .filter({ hasText: 'Prova integrada' });
    page.once('dialog', (dialog) => dialog.accept());
    await card.getByRole('button', { name: 'Iniciar prova' }).click();
    await assessment.getByLabel('Opção correta').check();
    await assessment.getByRole('button', { name: 'Salvar resposta' }).click();
    await expect(assessment.getByText('Resposta salva.')).toBeVisible();
    await assessment.getByRole('button', { name: 'Questão anterior' }).click();
    await assessment.getByLabel('Opção incorreta').check();
    await client.query(
      'UPDATE "AssessmentRun" SET "expiresAt" = now() - interval \'1 second\' WHERE "assessmentId" = $1 AND "userId" = $2',
      [assessmentId, userId],
    );
    await expect(assessment.getByText('Resultado: 100%')).toBeVisible({
      timeout: 15000,
    });
    await expect(assessment.getByText('Respostas não salvas')).toBeVisible();
    await expect(assessment.getByText('Opção incorreta')).toBeVisible();
    const gabarito = assessment.getByRole('region', {
      name: 'Gabarito da prova',
    });
    await expect(gabarito.getByText('Qual alternativa?')).toBeVisible();
    await expect(gabarito.locator('dd')).toHaveText([
      'Opção correta',
      'Correta',
      'Opção correta',
    ]);

    await client.query(
      'UPDATE "Assessment" SET published = false WHERE id = $1',
      [assessmentId],
    );
    page.once('dialog', (dialog) => dialog.accept());
    await page.reload();
    await assessment.getByRole('button', { name: 'Ver resultado' }).click();
    await expect(assessment.getByText('Resultado: 100%')).toBeVisible();

    const summary = await (await page.request.get('/api/progress')).json();
    expect(summary.xp).toBe(10);
    expect(summary.completedActivityCount).toBe(1);
  } finally {
    await client.query('DELETE FROM "User" WHERE id = $1', [userId]);
    await client.query('DELETE FROM "Assessment" WHERE id = $1', [
      assessmentId,
    ]);
    await client.query('DELETE FROM "Challenge" WHERE id = $1', [challengeId]);
    await client.query('DELETE FROM "Activity" WHERE id = $1', [activityId]);
    await client.query('DELETE FROM "LearningTrack" WHERE id = $1', [trackId]);
    await client.end();
  }
});
