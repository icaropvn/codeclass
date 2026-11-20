import { randomUUID } from 'node:crypto';
import { Client } from 'pg';
import { expect, test, type BrowserContext } from '@playwright/test';
import { SMTPServer } from 'smtp-server';

test('aluno cria conta, entra, sai e recupera senha', async ({
  page,
  browser,
}) => {
  const email = `${randomUUID()}@example.test`;
  const studentEmail = `${randomUUID()}@example.test`;
  const password = 'Senha de teste longa e segura';
  const newPassword = 'Nova senha longa e segura';
  const messages: string[] = [];
  let studentContext: BrowserContext | undefined;
  function linkFromMail(
    recipient: string,
    fragment: 'confirmar-email' | 'redefinir-senha' | 'convite-turma',
  ) {
    const message =
      [...messages]
        .reverse()
        .find(
          (value) => value.includes(recipient) && value.includes(fragment),
        ) ?? '';
    const decoded = message
      .replace(/=\r?\n/g, '')
      .replace(/=([A-F0-9]{2})/g, (_, hex: string) =>
        String.fromCharCode(parseInt(hex, 16)),
      );
    return new RegExp(
      `http://127\\.0\\.0\\.1:5174/#${fragment}=[A-Za-z0-9_-]{43}`,
    ).exec(decoded)?.[0];
  }
  const smtp = new SMTPServer({
    disabledCommands: ['AUTH', 'STARTTLS'],
    onData(stream, _session, callback) {
      let data = '';
      stream.on('data', (chunk: Buffer) => {
        data += chunk.toString('utf8');
      });
      stream.on('end', () => {
        messages.push(data);
        callback();
      });
      stream.on('error', callback);
    },
  });
  await new Promise<void>((resolve, reject) => {
    smtp.once('error', reject);
    smtp.listen(11025, '127.0.0.1', resolve);
  });
  const database = new URL(process.env.DATABASE_URL ?? '');
  if (!database.pathname.endsWith('_test'))
    throw new Error('O teste exige banco isolado.');
  const client = new Client({ connectionString: database.toString() });
  await client.connect();
  try {
    await page.goto('/conta');
    await page.getByRole('button', { name: 'Criar conta' }).click();
    await page.getByLabel('Nome').fill('Aluno de teste');
    await page.getByLabel('E-mail').fill(email);
    await page.getByLabel('Senha', { exact: true }).fill(password);
    await page.getByRole('button', { name: 'Cadastrar' }).click();
    await expect(page.getByRole('status')).toContainText('Conta criada');
    const verificationLink = linkFromMail(email, 'confirmar-email');
    expect(verificationLink).toBeTruthy();
    await page.goto(verificationLink!);
    await page.getByRole('button', { name: 'Confirmar e-mail' }).click();
    await expect(page.getByRole('status')).toContainText('E-mail confirmado');
    await page.getByLabel('E-mail').fill(email);
    await page.getByLabel('Senha', { exact: true }).fill(password);
    await page.getByRole('button', { name: 'Entrar', exact: true }).click();
    await expect(page.locator('.sidebar-user')).toContainText('Aluno de teste');
    await page.reload();
    await expect(page.locator('.sidebar-user')).toContainText('Aluno de teste');
    await page.getByRole('link', { name: 'Conta', exact: true }).click();
    await page.getByRole('button', { name: 'Sair' }).click();
    await expect(page.getByRole('heading', { name: 'Entrar' })).toBeVisible();
    await page.getByRole('button', { name: 'Esqueci minha senha' }).click();
    await page.getByLabel('E-mail').fill(email);
    await page.getByRole('button', { name: 'Enviar instruções' }).click();
    await expect(page.getByRole('status')).toContainText('Se houver uma conta');
    const link = linkFromMail(email, 'redefinir-senha');
    expect(link).toBeTruthy();
    await page.goto(link!);
    await expect(
      page.getByRole('heading', { name: 'Definir nova senha' }),
    ).toBeVisible();
    await page.getByLabel('Senha', { exact: true }).fill(newPassword);
    await page.getByRole('button', { name: 'Alterar senha' }).click();
    await expect(page.getByRole('status')).toContainText('Senha alterada');
    await page.getByLabel('E-mail').fill(email);
    await page.getByLabel('Senha', { exact: true }).fill(newPassword);
    await page.getByRole('button', { name: 'Entrar', exact: true }).click();
    await expect(page.locator('.sidebar-user')).toContainText('Aluno de teste');

    await page.getByRole('link', { name: 'Planos', exact: true }).click();
    await page.getByRole('button', { name: 'Ativar plano de teste' }).click();
    await page.getByRole('link', { name: 'Turmas', exact: true }).click();
    const mentorClasses = page.getByRole('region', { name: 'Minhas turmas' });
    await mentorClasses.getByLabel('Nome da turma').fill('Turma convite');
    await mentorClasses.getByRole('button', { name: 'Criar turma' }).click();
    const classroom = mentorClasses
      .getByRole('listitem')
      .filter({ hasText: 'Turma convite' });
    await classroom.getByRole('button', { name: 'Atribuir atividade' }).click();
    await classroom
      .getByLabel('Trilha')
      .selectOption({ label: 'Introdução à linguagem C' });
    await classroom
      .getByRole('combobox', { name: 'Atividade', exact: true })
      .selectOption({ label: 'Estrutura de um programa' });
    await classroom
      .getByRole('button', { name: 'Confirmar atribuição' })
      .click();
    await expect(
      classroom.getByText('Atividade atribuída.', { exact: true }),
    ).toBeVisible();
    const assignments = classroom.getByRole('region', {
      name: 'Atividades atribuídas',
    });
    await assignments.scrollIntoViewIfNeeded();
    await expect(assignments).toContainText('Estrutura de um programa');
    await classroom.getByLabel('E-mail do aluno').fill(studentEmail);
    await classroom.getByRole('button', { name: 'Convidar aluno' }).click();
    await expect(classroom.getByText('Convite enviado.')).toBeVisible();
    const invitationLink = linkFromMail(studentEmail, 'convite-turma');
    expect(invitationLink).toBeTruthy();
    await page.getByRole('link', { name: 'Conta', exact: true }).click();
    await page.getByRole('button', { name: 'Sair' }).click();
    await page.goto(invitationLink!);
    await expect(
      page.getByText(/Entre ou crie uma conta com o e-mail convidado/),
    ).toBeVisible();
    await page.getByRole('link', { name: 'Entrar', exact: true }).click();
    await page.getByRole('button', { name: 'Criar conta' }).click();
    await page.getByLabel('Nome').fill('Aluno convidado');
    await page.getByLabel('E-mail').fill(studentEmail);
    await page.getByLabel('Senha', { exact: true }).fill(password);
    await page.getByRole('button', { name: 'Cadastrar' }).click();
    await expect(page.getByRole('status')).toContainText('Conta criada');
    const studentVerificationLink = linkFromMail(
      studentEmail,
      'confirmar-email',
    );
    expect(studentVerificationLink).toBeTruthy();
    await page.goto(studentVerificationLink!);
    await page.getByRole('button', { name: 'Confirmar e-mail' }).click();
    await expect(page.getByRole('status')).toContainText('E-mail confirmado');
    await page.goto(invitationLink!);
    await page.getByRole('link', { name: 'Entrar', exact: true }).click();
    await page.getByLabel('E-mail').fill(studentEmail);
    await page.getByLabel('Senha', { exact: true }).fill(password);
    await page.getByRole('button', { name: 'Entrar', exact: true }).click();
    await page.getByRole('button', { name: 'Aceitar convite' }).click();
    await expect(
      page.getByRole('region', { name: 'Turmas como aluno' }),
    ).toContainText('Turma convite');
    const studentClasses = page.getByRole('region', {
      name: 'Turmas como aluno',
    });
    await expect(studentClasses).toContainText('Pendente');
    await studentClasses
      .getByRole('button', { name: 'Abrir atividade' })
      .click();
    await page.getByRole('button', { name: 'Marcar como concluída' }).click();
    await expect(
      page.getByRole('region', { name: 'Conclusão da atividade' }),
    ).toContainText('Atividade concluída.');
    await page.getByRole('link', { name: 'Turmas', exact: true }).click();
    await expect(studentClasses).toContainText('Concluída');
    await page.reload();
    await expect(
      page.getByRole('region', { name: 'Turmas como aluno' }),
    ).toContainText('Turma convite');
    await page.getByRole('link', { name: 'Conta', exact: true }).click();
    await page.getByRole('button', { name: 'Sair' }).click();
    await page.getByLabel('E-mail').fill(email);
    await page.getByLabel('Senha', { exact: true }).fill(newPassword);
    await page.getByRole('button', { name: 'Entrar', exact: true }).click();
    await page.getByRole('link', { name: 'Turmas', exact: true }).click();
    await classroom.getByRole('button', { name: 'Consultar alunos' }).click();
    await expect(classroom).toContainText(studentEmail);
    const student = classroom
      .getByRole('listitem')
      .filter({ hasText: studentEmail });
    await student.getByRole('button', { name: 'Consultar desempenho' }).click();
    await expect(student).toContainText('Estrutura de um programa');
    await expect(student).toContainText('Concluída');
    await student
      .getByRole('button', { name: 'Consultar acertos por trilha' })
      .click();
    await expect(student).toContainText(
      'Nenhuma tentativa avaliada após a entrada e a atribuição na turma.',
    );
    await page.route(
      '**/api/classrooms/*/members/*/track-accuracy',
      (route) => route.fulfill({ status: 503 }),
      { times: 1 },
    );
    await student
      .getByRole('button', { name: 'Consultar acertos por trilha' })
      .click();
    await expect(student.getByRole('alert')).toContainText(
      'Não foi possível consultar os acertos por trilha. Tente novamente.',
    );
    await expect(
      student.getByText(
        'Nenhuma tentativa avaliada após a entrada e a atribuição na turma.',
      ),
    ).toHaveCount(0);
    await student
      .getByRole('button', { name: 'Consultar acertos por trilha' })
      .click();
    await expect(student.getByRole('alert')).toHaveCount(0);
    await expect(student).toContainText(
      'Nenhuma tentativa avaliada após a entrada e a atribuição na turma.',
    );
    await classroom
      .getByRole('button', { name: 'Consultar resumo da turma' })
      .click();
    await expect(classroom).toContainText(
      '1 de 1 aluno concluiu. 100% de conclusão.',
    );
    await expect(
      classroom.getByRole('meter', {
        name: 'Conclusão de Estrutura de um programa na trilha Introdução à linguagem C',
      }),
    ).toHaveAttribute('value', '1');
    await student.getByRole('button', { name: 'Consultar tentativas' }).click();
    await expect(student).toContainText(
      'Nenhuma tentativa registrada após a entrada e atribuição.',
    );
    studentContext = await browser.newContext({
      baseURL: 'http://127.0.0.1:5174',
    });
    const studentPage = await studentContext.newPage();
    await studentPage.goto('/conta');
    await studentPage.getByLabel('E-mail').fill(studentEmail);
    await studentPage.getByLabel('Senha', { exact: true }).fill(password);
    await studentPage
      .getByRole('button', { name: 'Entrar', exact: true })
      .click();
    await studentPage
      .getByRole('link', { name: 'Turmas', exact: true })
      .click();
    const studentClassroom = studentPage.getByRole('region', {
      name: 'Turmas como aluno',
    });
    await expect(studentClassroom).toContainText('Turma convite');
    await studentClassroom
      .getByRole('button', { name: 'Consultar atividades da turma' })
      .click();
    await expect(
      studentClassroom.getByRole('button', { name: 'Abrir atividade' }),
    ).toBeVisible();
    page.once('dialog', (dialog) => dialog.accept());
    await classroom.getByRole('button', { name: 'Arquivar turma' }).click();
    await expect(classroom).toContainText('Arquivada');
    await studentClassroom
      .getByRole('button', { name: 'Abrir atividade' })
      .click();
    await expect(studentClassroom).toContainText('Atividade indisponível.');
    await expect(
      studentClassroom.getByRole('button', { name: 'Abrir atividade' }),
    ).toHaveCount(0);
    await classroom.getByRole('button', { name: 'Reativar turma' }).click();
    await expect(
      classroom.getByRole('button', { name: 'Arquivar turma' }),
    ).toBeVisible();
    await studentPage.reload();
    await studentClassroom
      .getByRole('button', { name: 'Consultar atividades da turma' })
      .click();
    await expect(
      studentClassroom.getByRole('button', { name: 'Abrir atividade' }),
    ).toBeVisible();
    await classroom.getByRole('button', { name: 'Consultar alunos' }).click();
    page.once('dialog', (dialog) => dialog.accept());
    await student.getByRole('button', { name: 'Remover aluno' }).click();
    await expect(classroom).toContainText('Nenhum aluno vinculado.');
    await studentClassroom
      .getByRole('button', { name: 'Abrir atividade' })
      .click();
    await expect(
      studentClassroom.getByRole('button', { name: 'Abrir atividade' }),
    ).toHaveCount(0);
    await expect(studentClassroom.getByRole('alert')).toContainText(
      'Não foi possível consultar',
    );
    await studentContext.close();
    studentContext = undefined;
    page.once('dialog', (dialog) => dialog.accept());
    await classroom.getByRole('button', { name: 'Excluir turma' }).click();
    await expect(mentorClasses).toContainText('Nenhuma turma criada.');
    const progress = await client.query(
      'SELECT count(*)::int AS count FROM "ActivityCompletion" c JOIN "User" u ON u.id = c."userId" WHERE u.email = $1',
      [studentEmail],
    );
    expect(progress.rows[0].count).toBe(1);
  } finally {
    if (studentContext) await studentContext.close();
    await client.query(
      'DELETE FROM "Classroom" WHERE "mentorId" IN (SELECT id FROM "User" WHERE email = $1)',
      [email],
    );
    await client.query('DELETE FROM "User" WHERE email = $1', [studentEmail]);
    await client.query('DELETE FROM "User" WHERE email = $1', [email]);
    await client.end();
    await new Promise<void>((resolve, reject) =>
      smtp.close((error?: Error) => (error ? reject(error) : resolve())),
    );
  }
});
