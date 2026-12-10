import { expect, test } from '@playwright/test';

test('as capas do catálogo respeitam o limite de 150 kB', async ({ page }) => {
  const maxCoverBytes = 150_000;
  await page.goto('/trilhas');
  const cards = page.locator('.track-card');
  await expect(cards.first()).toBeVisible();
  const covers = cards.locator('img.track-cover');
  await expect(covers).toHaveCount(await cards.count());

  for (const cover of await covers.all()) await cover.scrollIntoViewIfNeeded();
  const sizes = await covers.evaluateAll(async (elements) => {
    const images = elements as HTMLImageElement[];
    await Promise.all(images.map((image) => image.decode()));
    const urls = new Set(images.map((image) => image.currentSrc));
    return Promise.all(
      [...urls].map(async (url) => {
        const response = await fetch(url);
        if (!response.ok)
          throw new Error(`Falha ao carregar a capa (${response.status}).`);
        return (await response.arrayBuffer()).byteLength;
      }),
    );
  });

  const totalBytes = sizes.reduce((total, size) => total + size, 0);
  expect(totalBytes).toBeGreaterThan(0);
  expect(
    totalBytes,
    `Tamanho total de ${sizes.length} capas distintas`,
  ).toBeLessThanOrEqual(maxCoverBytes);
});

test('consulta trilha e enunciado atraves da interface simples', async ({
  page,
}) => {
  await page.goto('/trilhas');
  await page.getByRole('button', { name: 'Introdução à linguagem C' }).click();
  await page.getByRole('button', { name: 'Olá, mundo!' }).click();
  await expect(page.getByRole('article')).toContainText('Use a função printf');
  await expect(page.locator('pre')).toContainText('#include <stdio.h>');
});

test('permite tentar novamente depois de falha na consulta', async ({
  page,
}) => {
  const failCatalog = (route: import('@playwright/test').Route) =>
    route.abort();
  await page.route('**/api/tracks', failCatalog);
  await page.goto('/trilhas');
  await expect(page.getByRole('alert')).toContainText('Tente novamente');
  await page.unroute('**/api/tracks', failCatalog);
  await page.getByRole('button', { name: 'Carregar trilhas' }).click();
  await expect(
    page.getByRole('button', { name: 'Introdução à linguagem C' }),
  ).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('preserva quebras e indentação de exemplos no conteúdo', async ({
  page,
}) => {
  await page.route('**/api/tracks/*/activities/*', async (route) => {
    const response = await route.fetch();
    const body = (await response.json()) as Record<string, unknown>;
    await route.fulfill({
      response,
      json: {
        ...body,
        content: 'Exemplo:\nint main(void) {\n    return 0;\n}',
      },
    });
  });
  await page.goto('/trilhas');
  await page.getByRole('button', { name: 'Introdução à linguagem C' }).click();
  await page.getByRole('button', { name: 'Estrutura de um programa' }).click();
  const content = page.getByRole('article').locator('p').first();
  await expect(content).toBeVisible();
  expect(await content.innerText()).toContain(
    'int main(void) {\n    return 0;\n}',
  );
});
