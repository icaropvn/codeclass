import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { Client } from 'pg';
import { expect, test } from '@playwright/test';

test('aluno conclui teoria, envia código e recebe resultado e progresso', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const duplicateKeyWarnings: string[] = [];
  page.on('console', (message) => {
    if (message.text().includes('Encountered two children with the same key'))
      duplicateKeyWarnings.push(message.text());
  });
  const email = `${randomUUID()}@example.test`;
  const password = 'Senha de teste longa e segura';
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
  const realExecutor = process.env.E2E_REAL_JUDGE0 === '1';
  const workerArgs = realExecutor
    ? [
        '--env-file-if-exists=.local/codeclass/judge0/client.env',
        'apps/api/dist/grading-worker.js',
      ]
    : ['tests/e2e/helpers/fake-worker.mjs'];
  const workerStartedAt = Date.now();
  const worker = spawn(process.execPath, workerArgs, {
    env: process.env,
    stdio: 'ignore',
  });
  try {
    await page.goto('/conta');
    await page.getByRole('button', { name: 'Criar conta' }).click();
    await page.getByLabel('Nome').fill('Aluno progresso');
    await page.getByLabel('E-mail').fill(email);
    await page.getByLabel('Senha', { exact: true }).fill(password);
    await page.getByRole('button', { name: 'Cadastrar' }).click();
    await expect(page.getByRole('status')).toContainText('Conta criada');
    await client.query(
      'UPDATE "User" SET "emailVerifiedAt" = now() WHERE email = $1',
      [email],
    );
    await page.getByLabel('E-mail').fill(email);
    await page.getByLabel('Senha', { exact: true }).fill(password);
    await page.getByRole('button', { name: 'Entrar', exact: true }).click();
    await page.getByRole('link', { name: 'Planos', exact: true }).click();
    const plan = page.getByRole('region', { name: 'Plano Acadêmico de teste' });
    await expect(plan).toContainText('Inativo');
    await plan.getByRole('button', { name: 'Ativar plano de teste' }).click();
    await expect(plan).toContainText('Ativo');
    await page.getByRole('link', { name: 'Turmas', exact: true }).click();
    const classrooms = page.getByRole('region', {
      name: 'Turmas que gerencio',
    });
    await classrooms.getByLabel('Nome da turma').fill('Turma de teste');
    await classrooms.getByRole('button', { name: 'Criar turma' }).click();
    await expect(classrooms).toContainText('Turma de teste');
    await classrooms.getByRole('button', { name: 'Renomear turma' }).click();
    await classrooms.getByLabel('Novo nome da turma').fill('Turma renomeada');
    await classrooms.getByRole('button', { name: 'Salvar nome' }).click();
    await expect(classrooms).toContainText('Turma renomeada');
    await page.reload();
    await page.getByRole('link', { name: 'Planos', exact: true }).click();
    await expect(plan).toContainText('Ativo');
    await page.getByRole('link', { name: 'Turmas', exact: true }).click();
    await expect(classrooms).toContainText('Turma renomeada');
    await client.query(
      'INSERT INTO "ClassroomAssignment" (id, "classroomId", "activityId") SELECT $1, c.id, a.id FROM "Classroom" c JOIN "User" u ON u.id = c."mentorId" JOIN "Activity" a ON a.slug = $3 JOIN "LearningTrack" t ON t.id = a."trackId" AND t.slug = $4 WHERE u.email = $2',
      [randomUUID(), email, 'ola-mundo', 'introducao-a-c'],
    );
    await classrooms
      .getByRole('button', { name: 'Consultar resumo da turma' })
      .click();
    await expect(classrooms).toContainText(
      '0 de 0 alunos concluíram. Percentual indisponível: turma sem alunos.',
    );
    const classroomCompletion = classrooms.getByRole('meter', {
      name: 'Conclusão de Olá, mundo! na trilha Introdução à linguagem C',
    });
    await expect(classroomCompletion).toHaveCount(0);
    await client.query(
      'INSERT INTO "ClassroomMember" (id, "classroomId", "userId") SELECT $1, c.id, u.id FROM "Classroom" c JOIN "User" u ON u.id = c."mentorId" WHERE u.email = $2',
      [randomUUID(), email],
    );
    await classrooms
      .getByRole('button', { name: 'Consultar resumo da turma' })
      .click();
    await expect(classrooms).toContainText(
      'Ainda não há tentativas avaliadas para calcular a média de acertos.',
    );
    await expect(classrooms).toContainText(
      '0 de 1 aluno concluiu. 0% de conclusão.',
    );
    await expect(classroomCompletion).toHaveAttribute('value', '0');
    await expect(classroomCompletion).toHaveAttribute('max', '1');
    await page.getByRole('link', { name: 'Planos', exact: true }).click();
    await plan
      .getByRole('button', { name: 'Desativar plano de teste' })
      .click();
    await expect(plan).toContainText('Inativo');
    await page.getByRole('link', { name: 'Turmas', exact: true }).click();
    await expect(classrooms).toHaveCount(0);
    await page.getByRole('link', { name: 'Desempenho', exact: true }).click();
    const progress = page.getByRole('region', { name: 'Seu progresso' });
    await expect(progress).toContainText('0 XP');
    const completionMeter = page.getByRole('meter', {
      name: 'Progresso na trilha Introdução à linguagem C',
    });
    await expect(completionMeter).toHaveAttribute('value', '0');
    const accuracyMeter = page.getByRole('meter', {
      name: 'Taxa de acerto na trilha Introdução à linguagem C',
    });
    await expect(accuracyMeter).toHaveCount(0);
    await page.getByRole('link', { name: 'Trilhas', exact: true }).click();
    await page
      .getByRole('button', { name: 'Introdução à linguagem C' })
      .click();
    await page
      .getByRole('button', { name: 'Estrutura de um programa' })
      .click();
    await page.getByRole('button', { name: 'Marcar como concluída' }).click();
    await expect(page.getByText('Atividade concluída.')).toBeVisible();
    await page.getByRole('link', { name: 'Desempenho', exact: true }).click();
    const theorySummary = await (
      await page.request.get('/api/progress')
    ).json();
    expect(theorySummary.xp).toBeGreaterThan(10);
    await expect(progress).toContainText(`${theorySummary.xp} XP`);
    await expect(
      page.getByRole('region', { name: 'Progresso por trilha' }),
    ).toContainText(`1 de ${totalActivities} atividades`);
    await expect(completionMeter).toHaveAttribute('value', '1');
    await expect(completionMeter).toHaveAttribute(
      'max',
      String(totalActivities),
    );
    const accuracy = page.getByRole('region', {
      name: 'Taxa de acerto por trilha',
    });
    await page.goBack();
    await page.getByRole('link', { name: 'Voltar para a trilha' }).click();
    await expect(
      page
        .locator('.track-activities li')
        .filter({ hasText: 'Estrutura de um programa' })
        .getByText('Concluída', { exact: true }),
    ).toBeVisible();
    await page
      .getByRole('button', { name: 'Estrutura de um programa' })
      .click();
    await expect(page.getByText('Atividade concluída.')).toBeVisible();
    await page.getByRole('link', { name: 'Desempenho', exact: true }).click();
    await expect(progress).toContainText('10 pontos');
    const history = page.getByRole('region', {
      name: 'Histórico de atividades',
    });
    await expect(history).toContainText('Estrutura de um programa');

    await page.goBack();
    await page.getByRole('link', { name: 'Voltar para a trilha' }).click();
    await page.getByRole('button', { name: 'Olá, mundo!' }).click();
    const editor = page.locator('.monaco-editor');
    await expect(editor).toBeVisible({ timeout: 20_000 });
    await editor.click({ position: { x: 80, y: 12 } });
    await page.keyboard.press('ControlOrMeta+A');
    await page.keyboard.insertText(
      '#include <stdio.h>\nint main(void) { printf("Olá, Mundo!\\n"); return 0; } // E2E_INCORRETO',
    );
    await expect
      .poll(
        async () => {
          const result = await client.query(
            `SELECT EXISTS (SELECT 1 FROM "ActivityTimeSession" ts JOIN "User" u ON u.id = ts."userId" WHERE u.email = $1 AND ts."lastSeenAt" < now() - interval '2 seconds') AS ready`,
            [email],
          );
          return Boolean(result.rows[0].ready);
        },
        { timeout: 15_000 },
      )
      .toBe(true);
    await page.getByRole('button', { name: 'Enviar para correção' }).click();
    await expect(
      page
        .getByRole('region', { name: 'Rascunho de código' })
        .getByText('A saída não corresponde ao resultado esperado.'),
    ).toBeVisible({ timeout: 60_000 });
    await expect(page.locator('.activity-panel .completion-badge')).toHaveCount(
      0,
    );
    const comparison = page.getByRole('region', {
      name: 'Comparação da saída',
    });
    await expect(comparison.getByLabel('Sua saída')).toHaveText(
      'Olá,·Mundo!↵\n',
    );
    await expect(comparison.getByLabel('Saída esperada')).toHaveText(
      'Olá,·mundo!↵\n',
    );
    page.once('dialog', (dialog) => dialog.dismiss());
    await page.getByRole('link', { name: 'Desempenho', exact: true }).click();
    await expect(editor).toBeVisible();
    await expect(page.getByText('Alterações não salvas.')).toBeVisible();
    await editor.click({ position: { x: 80, y: 12 } });
    await page.keyboard.press('ControlOrMeta+A');
    await page.keyboard.insertText(
      '#include <stdio.h>\nint main(void) { printf("Olá, mundo!\\n"); return 0; } // E2E_CORRETO',
    );
    await page.getByRole('button', { name: 'Salvar rascunho' }).click();
    await expect(page.getByText('Rascunho salvo.')).toBeVisible();
    await page.route(
      '**/submissions/*/queue',
      (route) => route.fulfill({ status: 503, json: {} }),
      { times: 1 },
    );
    await page.getByRole('button', { name: 'Enviar para correção' }).click();
    await expect(
      page.getByRole('alert').filter({
        hasText: 'Não foi possível confirmar o envio para correção.',
      }),
    ).toBeVisible();
    const recorded = await client.query(
      'SELECT s.id FROM "Submission" s JOIN "User" u ON u.id = s."userId" WHERE u.email = $1 AND s.status = $2',
      [email, 'RECORDED'],
    );
    expect(recorded.rowCount).toBe(1);
    const resumedId = recorded.rows[0].id as string;
    await page.reload();
    const resumed = page.waitForResponse(
      (response) =>
        response.url().endsWith(`/${resumedId}/queue`) &&
        response.request().method() === 'POST',
    );
    await page.getByRole('button', { name: 'Retomar envio' }).click();
    expect((await resumed).status()).toBe(201);
    await expect(
      page
        .getByRole('region', { name: 'Rascunho de código' })
        .getByText('Resposta correta. Atividade concluída!'),
    ).toBeVisible({ timeout: 60_000 });
    await expect(page.locator('.activity-panel .completion-badge')).toHaveText(
      'Atividade concluída.',
    );
    const completed = await client.query(
      'SELECT s.id, s.status FROM "Submission" s JOIN "User" u ON u.id=s."userId" WHERE u.email=$1 AND s."sourceCode" LIKE $2',
      [email, '%E2E_CORRETO'],
    );
    expect(completed.rows).toEqual([{ id: resumedId, status: 'ACCEPTED' }]);
    await page.getByRole('link', { name: 'Desempenho', exact: true }).click();
    const gradedSummary = await (
      await page.request.get('/api/progress')
    ).json();
    expect(gradedSummary.xp).toBeGreaterThan(theorySummary.xp + 10);
    await expect(progress).toContainText(`${gradedSummary.xp} XP`);
    await expect(progress).toContainText('20 pontos');
    await expect(
      progress
        .locator('dl > div')
        .filter({ hasText: 'Atividades concluídas' })
        .getByRole('definition'),
    ).toHaveText('2');
    await expect(progress).toContainText(
      /Tempo ativo médio estimado: \d+ s \(1 atividade\)/,
    );
    await expect(
      page.getByRole('region', { name: 'Progresso por trilha' }),
    ).toContainText(`2 de ${totalActivities} atividades`);
    await expect(accuracy).toContainText('1 de 2 tentativas');
    await expect(accuracyMeter).toHaveAttribute('value', '1');
    await expect(accuracyMeter).toHaveAttribute('max', '2');

    await page.goBack();
    const queueResponse = page.waitForResponse(
      (response) =>
        response.url().endsWith('/queue') &&
        response.request().method() === 'POST',
    );
    await page.getByRole('button', { name: 'Enviar para correção' }).click();
    assert.equal((await queueResponse).status(), 201);
    await expect
      .poll(
        async () => {
          const result = await client.query(
            'SELECT count(*)::int AS count FROM "Submission" s JOIN "User" u ON u.id=s."userId" WHERE u.email=$1 AND s.status=$2',
            [email, 'ACCEPTED'],
          );
          return Number(result.rows[0].count);
        },
        { timeout: 60_000 },
      )
      .toBe(2);
    await page.getByRole('link', { name: 'Desempenho', exact: true }).click();
    await expect(progress).toContainText(`${gradedSummary.xp} XP`);
    const result = await client.query(
      'SELECT count(*)::int AS count FROM "ActivityCompletion" c JOIN "User" u ON u.id=c."userId" WHERE u.email=$1',
      [email],
    );
    expect(Number(result.rows[0].count)).toBe(2);
    await page.getByRole('link', { name: 'Planos', exact: true }).click();
    await plan.getByRole('button', { name: 'Ativar plano de teste' }).click();
    await page.getByRole('link', { name: 'Turmas', exact: true }).click();
    await expect(classrooms).toContainText('Turma renomeada');
    await classrooms
      .getByRole('button', { name: 'Consultar resumo da turma' })
      .click();
    await expect(classrooms).toContainText(
      'Média de acertos: 66,7% (média das taxas de 1 aluno com tentativas avaliadas).',
    );
    await expect(classrooms).toContainText(
      '1 de 1 aluno concluiu. 100% de conclusão.',
    );
    await expect(classroomCompletion).toHaveAttribute('value', '1');
    await classrooms
      .getByRole('button', { name: 'Consultar indicadores da turma' })
      .click();
    await expect(classrooms).toContainText('XP das atividades atribuídas: 10');
    await expect(classrooms).toContainText(/Semana de .+: 1 conclusões/);
    await expect(classrooms).toContainText(
      '33,3% de erro · 1 alunos · 3 tentativas · amostra insuficiente',
    );
    await classrooms.getByRole('button', { name: 'Consultar alunos' }).click();
    const classroom = classrooms
      .getByRole('listitem')
      .filter({ hasText: 'Turma renomeada' });
    const student = classroom.getByRole('listitem').filter({ hasText: email });
    await student
      .getByRole('button', { name: 'Consultar acertos por trilha' })
      .click();
    await expect(student).toContainText(
      'Introdução à linguagem C: 66,7% (2 de 3 tentativas avaliadas).',
    );
    expect(duplicateKeyWarnings).toEqual([]);
    if (realExecutor) {
      expect((await page.request.get('/api/operations/status')).status()).toBe(
        403,
      );
      await client.query(
        'UPDATE "User" SET "contentAdmin" = true WHERE email = $1',
        [email],
      );
      const operations = await page.request.get('/api/operations/status');
      expect(operations.ok()).toBe(true);
      const health = await operations.json();
      expect(health).toMatchObject({
        workerHealthy: true,
        executorCheckRecent: true,
        executorVerifiedAt: expect.any(String),
      });
      expect(Date.parse(health.executorVerifiedAt)).toBeGreaterThanOrEqual(
        workerStartedAt,
      );
    }
  } finally {
    if (worker.exitCode === null && worker.signalCode === null) {
      worker.kill('SIGTERM');
      await once(worker, 'exit');
    }
    await client.query(
      'DELETE FROM "Classroom" WHERE "mentorId" IN (SELECT id FROM "User" WHERE email = $1)',
      [email],
    );
    await client.query('DELETE FROM "User" WHERE email = $1', [email]);
    await client.end();
  }
});
