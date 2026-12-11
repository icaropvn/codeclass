import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { Client } from 'pg';
import { expect, test } from '@playwright/test';

test('troca planos de teste e atualiza a prévia de atividades', async ({
  page,
}) => {
  const database = new URL(process.env.DATABASE_URL ?? '');
  if (!database.pathname.endsWith('_test'))
    throw new Error('O teste exige banco isolado.');
  const client = new Client({ connectionString: database.toString() });
  const userId = randomUUID();
  const token = randomBytes(32).toString('base64url');
  await client.connect();
  try {
    await client.query(
      'INSERT INTO "User" (id, name, email, "passwordHash", "emailVerifiedAt", "updatedAt") VALUES ($1, $2, $3, $4, now(), now())',
      [userId, 'Aluno de teste', `${userId}@example.test`, 'fixture'],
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
    await page.goto('/planos');
    const plan = page.getByRole('region', { name: 'Plano Acadêmico de teste' });
    await expect(plan).toContainText('Plano de aprendizagem atual: Entusiasta');
    const adminLink = page.locator('a[href="/administracao"]');
    const classroomManagement = page.getByRole('button', {
      name: 'Criar turma',
      includeHidden: true,
    });
    await expect(adminLink).toHaveCount(0);
    await page.getByRole('link', { name: 'Turmas', exact: true }).click();
    await expect(
      page.getByText(/Você não tem acesso à criação de turmas/),
    ).toBeVisible();
    await expect(classroomManagement).toHaveCount(0);
    expect((await page.request.get('/api/classrooms')).status()).toBe(403);
    await page.getByRole('link', { name: 'Trilhas', exact: true }).click();
    await page
      .getByRole('button', { name: 'Introdução à linguagem C' })
      .click();
    await expect(
      page.getByRole('button', { name: 'Entrada e saída de inteiros' }),
    ).toHaveCount(0);
    await page.getByRole('link', { name: 'Desafios', exact: true }).click();
    await expect(page.locator('.challenge-grid article')).toHaveCount(3);
    await expect(
      page.getByText(/Você não tem acesso à lista de desafios gerais/),
    ).toBeVisible();
    await page
      .getByRole('link', { name: 'Provas de Fogo', exact: true })
      .click();
    await expect(
      page.getByText(/Você não tem acesso às Provas de Fogo/),
    ).toBeVisible();
    await page.getByRole('link', { name: 'Meu perfil', exact: true }).click();
    await page
      .getByRole('region', { name: 'Medalhas conquistadas' })
      .getByRole('button', { name: 'Ver planos' })
      .click();
    await plan
      .getByRole('combobox', { name: 'Plano de aprendizagem de teste' })
      .selectOption('ESTUDANTE');
    await plan
      .getByRole('button', { name: 'Selecionar plano de teste' })
      .click();
    await expect(plan).toContainText('Plano de aprendizagem atual: Estudante');
    await page.getByRole('link', { name: 'Meu perfil', exact: true }).click();
    await expect(page.locator('.profile-medal')).toHaveCount(10);
    await page.getByRole('link', { name: 'Desafios', exact: true }).click();
    await expect(page.locator('.challenge-list')).toHaveCount(3);
    const adminRequests: string[] = [];
    page.on('request', (request) => {
      if (new URL(request.url()).pathname.startsWith('/api/content/'))
        adminRequests.push(request.url());
    });
    await page.goto('/administracao');
    await expect(
      page.getByRole('link', { name: 'Meu perfil', exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole('heading', { name: 'Página não encontrada' }),
    ).toBeVisible();
    await expect(adminLink).toHaveCount(0);
    expect(adminRequests).toEqual([]);
    expect((await page.request.get('/api/content/activities')).status()).toBe(
      403,
    );
    await page.getByRole('link', { name: 'Trilhas', exact: true }).click();
    await page
      .getByRole('button', { name: 'Introdução à linguagem C' })
      .click();
    await page
      .getByRole('button', { name: 'Entrada e saída de inteiros' })
      .click();
    await page.getByRole('button', { name: 'Marcar como concluída' }).click();
    await page.getByRole('link', { name: 'Desempenho', exact: true }).click();
    const history = page.getByRole('region', {
      name: 'Histórico de atividades',
    });
    const historicalItem = history
      .getByRole('listitem')
      .filter({ hasText: 'Entrada e saída de inteiros' });
    await expect(
      historicalItem.getByRole('button', { name: 'Abrir atividade' }),
    ).toBeVisible();
    await page.goBack();
    await page.getByRole('link', { name: 'Voltar para a trilha' }).click();
    await page.getByRole('button', { name: 'Dobro de um inteiro' }).click();
    await expect(page.getByRole('article')).toContainText(
      'Leia um número inteiro',
    );
    await page.getByRole('link', { name: 'Planos', exact: true }).click();
    await plan
      .getByRole('combobox', { name: 'Plano de aprendizagem de teste' })
      .selectOption('ENTUSIASTA');
    await plan
      .getByRole('button', { name: 'Selecionar plano de teste' })
      .click();
    await expect(plan).toContainText('Plano de aprendizagem atual: Entusiasta');
    await page.getByRole('link', { name: 'Desempenho', exact: true }).click();
    await expect(historicalItem).toContainText('Atividade indisponível.');
    await expect(page.getByRole('article')).toHaveCount(0);
    await page.getByRole('link', { name: 'Trilhas', exact: true }).click();
    await page
      .getByRole('button', { name: 'Introdução à linguagem C' })
      .click();
    await expect(
      page.getByRole('button', { name: 'Entrada e saída de inteiros' }),
    ).toHaveCount(0);
    await page.getByRole('link', { name: 'Planos', exact: true }).click();
    await plan.getByRole('button', { name: 'Ativar plano de teste' }).click();
    await expect(plan).toContainText('Plano de aprendizagem atual: Acadêmico');
    await page.getByRole('link', { name: 'Turmas', exact: true }).click();
    await expect(classroomManagement).toBeEnabled();
    await expect(adminLink).toHaveCount(0);
    expect((await page.request.get('/api/content/tracks')).status()).toBe(403);
    await page.goto('/administracao');
    await expect(
      page.getByRole('link', { name: 'Meu perfil', exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole('heading', { name: 'Página não encontrada' }),
    ).toBeVisible();
    await page.getByRole('link', { name: 'Turmas', exact: true }).click();
    await expect(classroomManagement).toBeEnabled();
    const downgrade = await page.request.put('/api/plans/academic-test', {
      headers: { origin: 'http://127.0.0.1:5174' },
      data: { active: false },
    });
    expect(downgrade.ok()).toBe(true);
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await expect(classroomManagement).toHaveCount(0);
    expect((await page.request.get('/api/classrooms')).status()).toBe(403);
  } finally {
    await client.query('DELETE FROM "User" WHERE id = $1', [userId]);
    await client.end();
  }
});
