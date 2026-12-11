import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { Client } from 'pg';
import { expect, test, type BrowserContext } from '@playwright/test';
import { SMTPServer } from 'smtp-server';

test('aluno administra a conta e recebe convites por e-mail e código', async ({
  page,
  browser,
}, testInfo) => {
  test.setTimeout(90_000);
  const email = `${randomUUID()}@example.test`;
  const studentEmail = `${randomUUID()}@example.test`;
  const outsiderId = randomUUID();
  const password = 'Senha de teste longa e segura';
  const newPassword = 'Nova senha longa e segura';
  const messages: string[] = [];
  let studentContext: BrowserContext | undefined;
  let outsiderContext: BrowserContext | undefined;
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
    expect((await page.request.get('/api/auth/profile')).status()).toBe(401);
    await page.goto('/conta');
    await page.getByRole('button', { name: 'Criar conta' }).click();
    await page.getByLabel('Nome').fill('Aluno de teste');
    await page.getByLabel('E-mail').fill(email);
    await page.getByLabel('Senha', { exact: true }).fill(password);
    await page.getByRole('button', { name: 'Cadastrar' }).click();
    await expect(page.getByRole('status')).toContainText('Conta criada');
    const verificationLink = linkFromMail(email, 'confirmar-email');
    expect(verificationLink).toBeTruthy();
    await page.getByLabel('E-mail').fill(email);
    await page.getByLabel('Senha', { exact: true }).fill(password);
    await page.getByRole('button', { name: 'Entrar', exact: true }).click();
    await expect(page.getByRole('alert')).toContainText(
      'Confirme seu e-mail antes de entrar.',
    );
    await expect(
      page.getByRole('button', { name: 'Reenviar confirmação' }),
    ).toBeVisible();
    expect((await page.request.get('/api/auth/profile')).status()).toBe(401);
    await page.goto(verificationLink!);
    await page.getByRole('button', { name: 'Confirmar e-mail' }).click();
    await expect(page.getByRole('status')).toContainText('E-mail confirmado');
    await page.getByLabel('E-mail').fill(email);
    await page.getByLabel('Senha', { exact: true }).fill(password);
    await page.getByRole('button', { name: 'Entrar', exact: true }).click();
    await expect(page.locator('.sidebar-user')).toContainText('Aluno de teste');
    await page.reload();
    await expect(page.locator('.sidebar-user')).toContainText('Aluno de teste');
    await page.getByRole('link', { name: 'Meu perfil', exact: true }).click();
    await expect(
      page.getByRole('heading', { name: 'Meu perfil' }),
    ).toBeVisible();
    await expect(
      page.getByRole('link', { name: 'Plano Entusiasta' }),
    ).toBeVisible();
    const inviteCode = page.locator('.profile-code-row code');
    await expect(inviteCode).toHaveText(/^CC-[0-9A-F]{20}$/);
    const originalCode = await inviteCode.textContent();
    await page.getByRole('button', { name: 'Editar perfil' }).click();
    const profileEditor = page.getByRole('dialog', { name: 'Editar perfil' });
    await profileEditor.getByLabel('Nome de exibição').fill('Estudante de C');
    await profileEditor.getByLabel('Bio').fill('Praticando algoritmos em C.');
    await expect(profileEditor).not.toContainText(/5\s*MB/i);
    const originalPhotoSize = await profileEditor
      .getByLabel('Foto do perfil')
      .evaluate(async (input: HTMLInputElement) => {
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 1536;
        const context = canvas.getContext('2d');
        if (!context) throw new Error('Canvas indisponível.');
        const pixels = context.createImageData(canvas.width, canvas.height);
        for (let start = 0; start < pixels.data.length; start += 65_536) {
          crypto.getRandomValues(pixels.data.subarray(start, start + 65_536));
        }
        for (let alpha = 3; alpha < pixels.data.length; alpha += 4) {
          pixels.data[alpha] = 255;
        }
        context.putImageData(pixels, 0, 0);
        const photo = await new Promise<Blob | null>((resolve) => {
          canvas.toBlob(resolve, 'image/png');
        });
        if (!photo) throw new Error('Foto fictícia indisponível.');
        const selection = new DataTransfer();
        selection.items.add(
          new File([photo], 'foto.png', { type: photo.type }),
        );
        input.files = selection.files;
        input.dispatchEvent(new Event('change', { bubbles: true }));
        return photo.size;
      });
    expect(originalPhotoSize).toBeGreaterThan(5 * 1024 * 1024);
    await expect(
      profileEditor.locator('.profile-photo-preview img'),
    ).toHaveAttribute('src', /^data:image\/jpeg;base64,/);
    await profileEditor
      .getByRole('button', { name: 'Salvar alterações' })
      .click();
    await expect(profileEditor).toHaveCount(0);
    await expect(page.locator('.sidebar-user')).toContainText('Estudante de C');
    await page.reload();
    await expect(page.getByText('Praticando algoritmos em C.')).toBeVisible();
    const savedPhoto = page.locator('.profile-person img');
    const sidebarPhoto = page.locator('.sidebar-account img');
    await expect(savedPhoto).toHaveAttribute(
      'src',
      /^data:image\/jpeg;base64,/,
    );
    await expect(savedPhoto).toHaveJSProperty('naturalWidth', 256);
    await expect(sidebarPhoto).toHaveAttribute(
      'src',
      /^data:image\/jpeg;base64,/,
    );
    await expect(inviteCode).toHaveText(originalCode!);
    await expect(
      page.getByRole('region', { name: 'Estatísticas de estudo' }),
    ).toContainText('Dias de estudo');
    const medals = page.getByRole('region', { name: 'Medalhas conquistadas' });
    const firstMedal = medals
      .locator('.profile-medal')
      .filter({ hasText: 'Primeira atividade' });
    await expect(firstMedal).toHaveAttribute('data-earned', 'false');
    await expect(firstMedal.locator('img')).toHaveCSS('filter', 'grayscale(1)');
    await expect(firstMedal).toContainText('Conclua sua primeira atividade.');
    for (const name of ['Gerenciar plano', 'Ver desempenho', 'Ver desafios']) {
      const link = page.locator('.profile-screen').getByRole('link', { name });
      await expect(link).toHaveCSS('border-top-style', 'solid');
      await expect(link).toHaveCSS('text-decoration-line', 'none');
    }
    await page.screenshot({
      path: testInfo.outputPath('perfil-desktop.png'),
      fullPage: true,
    });
    const originalViewport = page.viewportSize();
    await page.setViewportSize({ width: 390, height: 844 });
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
      .toBe(390);
    await page.screenshot({
      path: testInfo.outputPath('perfil-celular.png'),
      fullPage: true,
    });
    if (originalViewport) await page.setViewportSize(originalViewport);
    await page.getByRole('button', { name: 'Copiar código' }).click();
    await expect(
      page
        .getByRole('region', { name: 'Meu código de convite' })
        .getByRole('status'),
    ).toHaveText(/Código copiado|Copie o código selecionado/);
    await page.getByRole('button', { name: 'Editar perfil' }).click();
    const preview = profileEditor.locator('.profile-photo-preview');
    await expect(preview.locator('img')).toHaveAttribute(
      'src',
      /^data:image\/jpeg;base64,/,
    );
    await profileEditor
      .getByRole('button', { name: 'Remover foto de perfil' })
      .click();
    await expect(preview.locator('.profile-avatar-icon')).toBeVisible();
    await profileEditor.getByRole('button', { name: 'Cancelar' }).click();
    await expect(savedPhoto).toBeVisible();
    await page.getByRole('button', { name: 'Editar perfil' }).click();
    await expect(preview.locator('img')).toBeVisible();
    await profileEditor
      .getByRole('button', { name: 'Remover foto de perfil' })
      .click();
    await profileEditor
      .getByRole('button', { name: 'Salvar alterações' })
      .click();
    await expect(profileEditor).toBeHidden();
    for (const area of ['.profile-person', '.sidebar-account']) {
      const icon = page.locator(`${area} .profile-avatar-icon`);
      await expect(icon).toHaveAttribute('data-profile-icon', 'ENTUSIASTA');
      await expect(icon.locator('svg')).toBeVisible();
    }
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
    await expect(page.locator('.sidebar-user')).toContainText('Estudante de C');

    await page.getByRole('link', { name: 'Planos', exact: true }).click();
    await page.getByRole('button', { name: 'Ativar plano de teste' }).click();
    await page.getByRole('link', { name: 'Turmas', exact: true }).click();
    const mentorClasses = page.getByRole('region', {
      name: 'Turmas que gerencio',
    });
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
    studentContext = await browser.newContext({
      baseURL: 'http://127.0.0.1:5174',
    });
    const studentPage = await studentContext.newPage();
    await studentPage.goto(invitationLink!);
    await expect(
      studentPage.getByText(/Entre ou crie uma conta com o e-mail convidado/),
    ).toBeVisible();
    await studentPage
      .getByRole('link', { name: 'Entrar para aceitar o convite' })
      .click();
    await studentPage.getByRole('button', { name: 'Criar conta' }).click();
    await studentPage.getByLabel('Nome').fill('Aluno convidado');
    await studentPage.getByLabel('E-mail').fill(studentEmail);
    await studentPage.getByLabel('Senha', { exact: true }).fill(password);
    await studentPage.getByRole('button', { name: 'Cadastrar' }).click();
    await expect(studentPage.getByRole('status')).toContainText('Conta criada');
    const studentVerificationLink = linkFromMail(
      studentEmail,
      'confirmar-email',
    );
    expect(studentVerificationLink).toBeTruthy();
    await studentPage.goto(studentVerificationLink!);
    await studentPage.getByRole('button', { name: 'Confirmar e-mail' }).click();
    await expect(studentPage.getByRole('status')).toContainText(
      'E-mail confirmado',
    );
    await studentPage.goto(invitationLink!);
    await studentPage
      .getByRole('link', { name: 'Entrar para aceitar o convite' })
      .click();
    await studentPage.getByLabel('E-mail').fill(studentEmail);
    await studentPage.getByLabel('Senha', { exact: true }).fill(password);
    await studentPage
      .getByRole('button', { name: 'Entrar', exact: true })
      .click();
    await studentPage
      .getByRole('button', { name: 'Aceitar convite' })
      .waitFor();
    const studentProfile = await studentPage.request.get('/api/auth/profile');
    expect(studentProfile.ok()).toBe(true);
    const { inviteCode: studentCode } = await studentProfile.json();
    expect(studentCode).toMatch(/^CC-[0-9A-F]{20}$/);
    expect(studentCode).not.toBe(originalCode);
    await classroom
      .getByRole('button', { name: 'Usar código de convite' })
      .click();
    await classroom.getByLabel('Código de convite do aluno').fill(studentCode);
    await classroom.getByRole('button', { name: 'Convidar aluno' }).click();
    await expect(classroom.getByText('Convite enviado.')).toBeVisible();
    const invitationByCode = linkFromMail(studentEmail, 'convite-turma');
    expect(invitationByCode).toBeTruthy();
    expect(invitationByCode).not.toBe(invitationLink);
    await studentPage.getByRole('button', { name: 'Aceitar convite' }).click();
    await expect(studentPage.getByRole('alert')).toContainText(
      'Convite inválido ou expirado',
    );

    const {
      rows: [createdClassroom],
    } = await client.query<{ id: string }>(
      'SELECT c.id FROM "Classroom" c JOIN "User" u ON c."mentorId" = u.id WHERE u.email = $1',
      [email],
    );
    const classroomId = createdClassroom.id;
    const outsiderToken = randomBytes(32).toString('base64url');
    await client.query(
      'INSERT INTO "User" (id, name, email, "passwordHash", "emailVerifiedAt", "academicTestActive", "updatedAt") VALUES ($1, $2, $3, $4, now(), true, now())',
      [outsiderId, 'Mentor externo', `${outsiderId}@example.test`, 'fixture'],
    );
    await client.query(
      'INSERT INTO "AuthSession" (id, "userId", "tokenHash", "authVersion", "expiresAt") VALUES ($1, $2, $3, 0, now() + interval \'1 hour\')',
      [
        randomUUID(),
        outsiderId,
        createHash('sha256').update(outsiderToken).digest('hex'),
      ],
    );
    outsiderContext = await browser.newContext({
      baseURL: 'http://127.0.0.1:5174',
    });
    await outsiderContext.addCookies([
      {
        url: 'http://127.0.0.1:5174',
        name: 'codeclass_session',
        value: outsiderToken,
        httpOnly: true,
      },
    ]);
    const outsider = await outsiderContext.newPage();
    await outsider.goto(invitationByCode!);
    await outsider.getByRole('button', { name: 'Aceitar convite' }).click();
    await expect(outsider.getByRole('alert')).toContainText(
      'conta com e-mail diferente',
    );
    await expect(
      outsider.getByRole('region', { name: 'Turmas que gerencio' }),
    ).toContainText('Nenhuma turma criada.');
    for (const section of ['assignments', 'members', 'summary']) {
      expect(
        (
          await outsider.request.get(
            `/api/classrooms/${classroomId}/${section}`,
          )
        ).status(),
      ).toBe(404);
    }

    await client.query(
      'UPDATE "ClassroomInvitation" SET "expiresAt" = now() - interval \'1 second\' WHERE "classroomId" = $1',
      [classroomId],
    );
    await studentPage.goto(invitationByCode!);
    await studentPage.getByRole('button', { name: 'Aceitar convite' }).click();
    await expect(studentPage.getByRole('alert')).toContainText(
      'Convite inválido ou expirado',
    );
    await classroom.getByLabel('Código de convite do aluno').fill(studentCode);
    await classroom.getByRole('button', { name: 'Convidar aluno' }).click();
    await expect
      .poll(() => linkFromMail(studentEmail, 'convite-turma'))
      .not.toBe(invitationByCode);
    const renewedInvitation = linkFromMail(studentEmail, 'convite-turma');
    expect(renewedInvitation).toBeTruthy();
    await page.getByRole('link', { name: 'Planos', exact: true }).click();
    await page
      .getByRole('button', { name: 'Desativar plano de teste' })
      .click();
    await expect(
      page.getByText('Plano de aprendizagem atual: Entusiasta.'),
    ).toBeVisible();
    await studentPage.goto(renewedInvitation!);
    await studentPage.getByRole('button', { name: 'Aceitar convite' }).click();
    await expect(studentPage.getByRole('alert')).toContainText(
      'aguarda a reativação do plano',
    );
    await page.getByRole('button', { name: 'Ativar plano de teste' }).click();
    await expect(
      page.getByText('Plano de aprendizagem atual: Acadêmico.'),
    ).toBeVisible();
    await page.getByRole('link', { name: 'Turmas', exact: true }).click();
    await expect(studentPage.locator('#sidebar')).toHaveAttribute(
      'data-classroom-member',
      'false',
    );
    await studentPage.getByRole('button', { name: 'Aceitar convite' }).click();
    await expect(
      studentPage.getByRole('region', { name: 'Turmas como aluno' }),
    ).toContainText('Turma convite');
    await expect(studentPage.locator('#sidebar')).toHaveAttribute(
      'data-classroom-member',
      'true',
    );
    const studentClasses = studentPage.getByRole('region', {
      name: 'Turmas como aluno',
    });
    const studentManagement = studentPage.getByRole('region', {
      name: 'Turmas que gerencio',
    });
    await studentPage
      .getByRole('link', { name: 'Planos', exact: true })
      .click();
    await studentPage
      .getByRole('button', { name: 'Ativar plano de teste' })
      .click();
    await expect(
      studentPage.getByText('Plano de aprendizagem atual: Acadêmico.'),
    ).toBeVisible();
    await studentPage
      .getByRole('link', { name: 'Turmas', exact: true })
      .click();
    await expect(studentManagement).toContainText('Nenhuma turma criada.');
    await expect(studentClasses).toContainText('Turma convite');
    await studentPage
      .getByRole('link', { name: 'Planos', exact: true })
      .click();
    await studentPage
      .getByRole('button', { name: 'Desativar plano de teste' })
      .click();
    await expect(
      studentPage.getByText('Plano de aprendizagem atual: Entusiasta.'),
    ).toBeVisible();
    await studentPage
      .getByRole('link', { name: 'Turmas', exact: true })
      .click();
    await expect(studentManagement).toHaveCount(0);
    await expect(studentClasses).toContainText('Turma convite');
    expect(
      (
        await studentPage.request.get(`/api/classrooms/${classroomId}/members`)
      ).status(),
    ).toBe(403);
    expect(
      (
        await studentPage.request.get(
          `/api/classrooms/${classroomId}/assignments`,
        )
      ).status(),
    ).toBe(200);
    await expect(studentClasses).toContainText('Pendente');
    await studentClasses
      .getByRole('button', { name: 'Abrir atividade' })
      .click();
    await studentPage
      .getByRole('button', { name: 'Marcar como concluída' })
      .click();
    await expect(
      studentPage.getByRole('region', { name: 'Conclusão da atividade' }),
    ).toContainText('Atividade concluída.');
    await studentPage
      .getByRole('link', { name: 'Turmas', exact: true })
      .click();
    await expect(studentClasses).toContainText('Concluída');
    await studentPage.reload();
    await expect(
      studentPage.getByRole('region', { name: 'Turmas como aluno' }),
    ).toContainText('Turma convite');
    await studentPage
      .getByRole('link', { name: 'Meu perfil', exact: true })
      .click();
    await expect(
      studentPage
        .getByRole('region', { name: 'Medalhas conquistadas' })
        .locator('.profile-medal')
        .filter({ hasText: 'Primeira atividade' }),
    ).toHaveAttribute('data-earned', 'true');
    await expect(
      studentPage
        .getByRole('region', { name: 'Estatísticas de estudo' })
        .locator('dl > div')
        .filter({ hasText: 'Lições concluídas' })
        .getByRole('definition'),
    ).toHaveText('1');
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
    await studentPage
      .getByRole('link', { name: 'Desempenho', exact: true })
      .click();
    await studentPage
      .getByRole('link', { name: 'Turmas', exact: true })
      .click();
    await expect(studentClassroom).toContainText(
      'Você ainda não participa de turmas.',
    );
    expect(
      (
        await studentPage.request.get(
          `/api/classrooms/${classroomId}/assignments`,
        )
      ).status(),
    ).toBe(404);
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
    if (outsiderContext) await outsiderContext.close();
    if (studentContext) await studentContext.close();
    await client.query(
      'DELETE FROM "Classroom" WHERE "mentorId" IN (SELECT id FROM "User" WHERE email = $1)',
      [email],
    );
    await client.query('DELETE FROM "User" WHERE email = $1', [studentEmail]);
    await client.query('DELETE FROM "User" WHERE email = $1', [email]);
    await client.query('DELETE FROM "User" WHERE id = $1', [outsiderId]);
    await client.end();
    await new Promise<void>((resolve, reject) =>
      smtp.close((error?: Error) => (error ? reject(error) : resolve())),
    );
  }
});
