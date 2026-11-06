import { expect, test } from '@playwright/test';

test('consulta trilha e enunciado atraves da interface simples', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Carregar trilhas' }).click();
  await page.getByRole('button', { name: 'Introdução à linguagem C' }).click();
  await page.getByRole('button', { name: 'Olá, mundo!' }).click();
  await expect(page.getByRole('article')).toContainText('Use a função printf');
  await expect(page.locator('pre')).toContainText('#include <stdio.h>');
});

test('permite tentar novamente depois de falha na consulta', async ({
  page,
}) => {
  await page.route('**/api/tracks', (route) => route.abort(), { times: 1 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Carregar trilhas' }).click();
  await expect(page.getByRole('alert')).toContainText('Tente novamente');
  await page.getByRole('button', { name: 'Carregar trilhas' }).click();
  await expect(
    page.getByRole('button', { name: 'Introdução à linguagem C' }),
  ).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
});
