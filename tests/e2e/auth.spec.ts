import { randomUUID } from 'node:crypto';
import { Client } from 'pg';
import { expect, test } from '@playwright/test';
import { SMTPServer } from 'smtp-server';

test('aluno cria conta, entra, sai e recupera senha', async ({ page }) => {
  const email = `${randomUUID()}@example.test`;
  const password = 'Senha de teste longa e segura';
  const newPassword = 'Nova senha longa e segura';
  const messages: string[] = [];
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
    await page.goto('/');
    await page.getByRole('button', { name: 'Criar conta' }).click();
    await page.getByLabel('Nome').fill('Aluno de teste');
    await page.getByLabel('E-mail').fill(email);
    await page.getByLabel('Senha', { exact: true }).fill(password);
    await page.getByRole('button', { name: 'Cadastrar' }).click();
    await expect(page.getByRole('status')).toContainText('Conta criada');
    await page.getByLabel('E-mail').fill(email);
    await page.getByLabel('Senha', { exact: true }).fill(password);
    await page.getByRole('button', { name: 'Entrar', exact: true }).click();
    await expect(page.getByText(/Conectado como Aluno de teste/)).toBeVisible();
    await page.reload();
    await expect(page.getByText(/Conectado como Aluno de teste/)).toBeVisible();
    await page.getByRole('button', { name: 'Sair' }).click();
    await expect(page.getByRole('heading', { name: 'Entrar' })).toBeVisible();
    await page.getByRole('button', { name: 'Esqueci minha senha' }).click();
    await page.getByLabel('E-mail').fill(email);
    await page.getByRole('button', { name: 'Enviar instruções' }).click();
    await expect(page.getByRole('status')).toContainText('Se houver uma conta');
    const mail = (messages.at(-1) ?? '')
      .replace(/=\r?\n/g, '')
      .replace(/=([A-F0-9]{2})/g, (_, hex: string) =>
        String.fromCharCode(parseInt(hex, 16)),
      );
    const link =
      /http:\/\/127\.0\.0\.1:5174\/#redefinir-senha=[A-Za-z0-9_-]{43}/.exec(
        mail,
      )?.[0];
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
    await expect(page.getByText(/Conectado como Aluno de teste/)).toBeVisible();
  } finally {
    await client.query('DELETE FROM "User" WHERE email = $1', [email]);
    await client.end();
    await new Promise<void>((resolve, reject) =>
      smtp.close((error?: Error) => (error ? reject(error) : resolve())),
    );
  }
});
