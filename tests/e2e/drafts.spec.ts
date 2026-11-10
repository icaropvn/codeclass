import { randomUUID } from 'node:crypto';
import { Client } from 'pg';
import { expect, test } from '@playwright/test';

test('aluno edita, salva e recupera o rascunho sem perder alterações por engano', async ({
  page,
}) => {
  const email = `${randomUUID()}@example.test`;
  const password = 'Senha de teste longa e segura';
  const database = new URL(process.env.DATABASE_URL ?? '');
  if (!database.pathname.endsWith('_test'))
    throw new Error('O teste exige banco isolado.');
  const client = new Client({ connectionString: database.toString() });
  await client.connect();
  const externalRequests: string[] = [];
  page.on('request', (request) => {
    const url = request.url();
    if (/^https?:/.test(url) && !url.startsWith('http://127.0.0.1:5174/'))
      externalRequests.push(url);
  });
  try {
    await page.goto('/');
    await page.getByRole('button', { name: 'Criar conta' }).click();
    await page.getByLabel('Nome').fill('Aluno rascunho');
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
    await expect(page.getByText(/Conectado como Aluno rascunho/)).toBeVisible();
    await page.getByRole('button', { name: 'Carregar trilhas' }).click();
    await page
      .getByRole('button', { name: 'Introdução à linguagem C' })
      .click();
    await page.getByRole('button', { name: 'Olá, mundo!' }).click();
    const editor = page.locator('.monaco-editor');
    await expect(editor).toBeVisible({ timeout: 20_000 });
    await expect(
      page.getByRole('textbox', { name: 'Editor de código em C' }),
    ).toBeAttached();
    await editor.click({ position: { x: 80, y: 12 } });
    await page.keyboard.press('ControlOrMeta+A');
    await page.keyboard.insertText(
      'int main(void) { return 42; } // E2E_DRAFT',
    );
    await expect(page.getByText('Alterações não salvas.')).toBeVisible();
    await page.getByRole('button', { name: 'Salvar rascunho' }).click();
    await expect(page.getByRole('status')).toContainText('Rascunho salvo.');
    await page.reload();
    await expect(page.getByText(/Conectado como Aluno rascunho/)).toBeVisible();
    await page.getByRole('button', { name: 'Carregar trilhas' }).click();
    await page
      .getByRole('button', { name: 'Introdução à linguagem C' })
      .click();
    await page.getByRole('button', { name: 'Olá, mundo!' }).click();
    await expect(page.locator('.monaco-editor')).toContainText('E2E_DRAFT', {
      timeout: 20_000,
    });
    const otherTab = await page.context().newPage();
    await otherTab.goto('/');
    await expect(
      otherTab.getByText(/Conectado como Aluno rascunho/),
    ).toBeVisible();
    await otherTab.getByRole('button', { name: 'Carregar trilhas' }).click();
    await otherTab
      .getByRole('button', { name: 'Introdução à linguagem C' })
      .click();
    await otherTab.getByRole('button', { name: 'Olá, mundo!' }).click();
    const otherEditor = otherTab.locator('.monaco-editor');
    await expect(otherEditor).toContainText('E2E_DRAFT', { timeout: 20_000 });
    await otherEditor.click({ position: { x: 80, y: 12 } });
    await otherTab.keyboard.press('ControlOrMeta+A');
    await otherTab.keyboard.insertText(
      'int main(void) { return 7; } // OUTRA_ABA',
    );
    await otherTab.getByRole('button', { name: 'Salvar rascunho' }).click();
    await expect(otherTab.getByRole('status')).toContainText('Rascunho salvo.');
    await editor.click({ position: { x: 80, y: 12 } });
    await page.keyboard.press('End');
    await page.keyboard.insertText(' // alteração');
    await expect(page.getByText('Alterações não salvas.')).toBeVisible();
    await page.getByRole('button', { name: 'Salvar rascunho' }).click();
    await expect(
      page.getByText(/O rascunho foi alterado em outra sessão/),
    ).toBeVisible();
    await expect(editor).toContainText('alteração');
    page.once('dialog', (dialog) => dialog.accept());
    await page.getByRole('button', { name: 'Olá, mundo!' }).click();
    await expect(
      page.getByText(/O rascunho foi alterado em outra sessão/),
    ).toBeVisible();
    await expect(editor).toContainText('alteração');
    page.once('dialog', (dialog) => dialog.accept());
    await page
      .getByRole('button', { name: 'Descartar alterações locais' })
      .click();
    await expect(editor).toContainText('OUTRA_ABA', { timeout: 20_000 });
    await expect(page.getByText('Alterações não salvas.')).toHaveCount(0);
    await otherTab.close();
    await editor.click({ position: { x: 80, y: 12 } });
    await page.keyboard.press('End');
    await page.keyboard.insertText(' // outra alteração');
    await expect(page.getByText('Alterações não salvas.')).toBeVisible();
    page.once('dialog', (dialog) => dialog.dismiss());
    await page
      .getByRole('button', { name: 'Estrutura de um programa' })
      .click();
    await expect(
      page.getByRole('heading', { name: 'Olá, mundo!' }),
    ).toBeVisible();
    page.once('dialog', (dialog) => dialog.accept());
    await page
      .getByRole('button', { name: 'Estrutura de um programa' })
      .click();
    await expect(
      page.getByRole('heading', { name: 'Estrutura de um programa' }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Olá, mundo!' }).click();
    await expect(editor).toContainText('outra alteração', { timeout: 20_000 });
    expect(externalRequests).toEqual([]);
  } finally {
    await client.query('DELETE FROM "User" WHERE email = $1', [email]);
    await client.end();
  }
});
