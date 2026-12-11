import { expect, test, type Page } from '@playwright/test';

const trackId = '00000000-0000-4000-8000-000000000001';
const activityId = '00000000-0000-4000-8000-000000000002';
const assessmentId = '00000000-0000-4000-8000-000000000003';
const runId = '00000000-0000-4000-8000-000000000004';
const itemId = '00000000-0000-4000-8000-000000000005';
const version = 'a'.repeat(64);
const track = {
  id: trackId,
  title: 'Fundamentos C',
  description: 'Introdução',
  topic: 'C',
  difficulty: 'BEGINNER',
  activityCount: 1,
};
const activity = {
  id: activityId,
  trackId,
  title: 'Uma questão',
  position: 1,
  kind: 'MULTIPLE_CHOICE',
  content: 'Escolha a resposta.',
  contentVersion: version,
  choiceOptions: ['Primeira', 'Segunda'],
  starterCode: null,
};
const run = {
  id: runId,
  title: 'Prova teste',
  expiresAt: '2030-01-01T12:00:00.000Z',
  finishedAt: null,
  status: 'ACTIVE',
  scorePercent: null,
  items: [
    {
      id: itemId,
      activityId,
      title: 'Questão da prova',
      content: 'Escolha uma opção',
      kind: 'MULTIPLE_CHOICE',
      starterCode: null,
      choiceOptions: ['A', 'B'],
      answer: null,
    },
  ],
};

async function mockApi(page: Page, canManageContent = false) {
  await page.route('**/api/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (!path.startsWith('/api/')) {
      await route.continue();
      return;
    }
    const values: Record<string, unknown> = {
      '/api/auth/me': {
        id: trackId,
        name: 'Aluna Exemplo',
        email: 'aluna@example.test',
        canManageContent,
      },
      '/api/classrooms/enrolled': [],
      '/api/plans/academic-test': { available: true, active: false },
      '/api/plans/learning-test': { available: true, plan: 'ENTUSIASTA' },
      '/api/progress': {
        xp: 0,
        points: 0,
        level: 1,
        completedActivityCount: 0,
        averageActiveTimeMs: null,
        timedActivityCount: 0,
      },
      '/api/progress/tracks/accuracy': [],
      '/api/progress/tracks/completion': [],
      '/api/progress/streak': { days: 0 },
      '/api/progress/history': { items: [], nextCursor: null },
      '/api/challenges': [],
      '/api/achievements': [],
      '/api/assessment-runs': [],
      '/api/assessments': [
        {
          id: assessmentId,
          title: 'Prova teste',
          revision: 1,
          durationSeconds: 1800,
        },
      ],
      '/api/tracks': [track],
      [`/api/tracks/${trackId}`]: { ...track, activities: [activity] },
      [`/api/tracks/${trackId}/activities/${activityId}`]: activity,
      [`/api/tracks/${trackId}/activities/${activityId}/completion`]: {
        completed: false,
      },
    };
    const body = values[path];
    await route.fulfill({
      status: body === undefined ? 404 : 200,
      json: body ?? {},
    });
  });
}

test('imagens dos temas aparecem no catálogo, na trilha e no início', async ({
  page,
}) => {
  const subjects = [
    ['Arquivos em C', 'capa-trilha-arquivos-c.webp'],
    ['Busca e ordenação em C', 'capa-trilha-busca-ordenacao-c.webp'],
    ['Funções e modularização em C', 'capa-trilha-funcoes-c.webp'],
    ['Ponteiros em C', 'capa-trilha-ponteiros-c.webp'],
    ['Strings em C', 'capa-trilha-strings-c.webp'],
    ['Structs e registros em C', 'capa-trilha-struct-registros-c.webp'],
    ['Vetores e matrizes em C', 'capa-trilha-vetores-matrizes-c.webp'],
  ];
  await mockApi(page);
  await page.route('**/api/tracks', (route) =>
    route.fulfill({
      json: subjects.map(([topic], index) => ({
        ...track,
        id: `track-${index}`,
        title: topic,
        topic,
      })),
    }),
  );
  await page.route('**/api/tracks/track-0', (route) =>
    route.fulfill({
      json: { ...track, id: 'track-0', topic: subjects[0][0], activities: [] },
    }),
  );
  await page.goto('/trilhas');
  for (const [topic, filename] of subjects) {
    const image = page
      .locator('.track-card')
      .filter({ hasText: topic })
      .locator('img');
    await expect(image).toHaveAttribute(
      'src',
      new RegExp(filename.replace('.', '\\.')),
    );
    await expect
      .poll(() =>
        image.evaluate((element: HTMLImageElement) => [
          element.naturalWidth,
          element.naturalHeight,
        ]),
      )
      .toEqual([792, 264]);
  }
  await page.getByRole('button', { name: 'Ver trilha Arquivos em C' }).click();
  await expect(page.locator('.track-detail-header img')).toHaveAttribute(
    'src',
    /capa-trilha-arquivos-c\.webp/,
  );
  const plans = page.getByRole('link', { name: 'Ver planos' });
  await expect(plans).toHaveCSS('background-color', 'rgb(36, 65, 191)');
  await plans.click();
  await expect(page).toHaveURL(/\/planos$/);
  await page.goBack();
  const back = page.getByRole('link', { name: 'Voltar para trilhas' });
  await expect(back).toHaveCSS('border-top-style', 'solid');
  await back.click();
  await expect(page).toHaveURL(/\/trilhas$/);
  await page.goto('/');
  await expect(page.locator('.home-track img').first()).toHaveAttribute(
    'src',
    /trilha-arquivos-c\.webp/,
  );
});

test('trilha diferencia leitura, código e múltipla escolha', async ({
  page,
}) => {
  await mockApi(page);
  await page.route(`**/api/tracks/${trackId}`, (route) =>
    route.fulfill({
      json: {
        ...track,
        activities: [
          {
            ...activity,
            id: 'teoria',
            title: 'Leitura',
            kind: 'THEORY',
            completed: true,
          },
          { ...activity, id: 'codigo', title: 'Código', kind: 'CODING' },
          activity,
        ],
      },
    }),
  );
  await page.goto(`/trilhas/${trackId}`);
  const items = page.locator('.track-activities > li');
  await expect(items).toHaveCount(3);
  await expect(items.nth(0)).toContainText('Teoria');
  await expect(items.nth(1)).toContainText('Exercício de código');
  await expect(items.nth(2)).toContainText('Múltipla escolha');
  await expect(
    items.nth(0).getByText('Concluída', { exact: true }),
  ).toBeVisible();
  await expect(page.getByText('Concluída', { exact: true })).toHaveCount(1);
  const icons = await items
    .locator('.activity-symbol svg')
    .evaluateAll((elements) => elements.map((element) => element.innerHTML));
  expect(new Set(icons).size).toBe(3);
});

test('resposta de múltipla escolha mantém a chave ao tentar novamente', async ({
  page,
}) => {
  await mockApi(page);
  let releaseFirstResponse!: () => void;
  const firstResponse = new Promise<void>((resolve) => {
    releaseFirstResponse = resolve;
  });
  const requests: {
    requestKey: string;
    option: number;
    contentVersion: string;
  }[] = [];
  await page.route(
    `**/api/tracks/${trackId}/activities/${activityId}/answers`,
    async (route) => {
      requests.push(route.request().postDataJSON());
      if (requests.length === 1) await firstResponse;
      await route.fulfill(
        requests.length === 1
          ? { status: 503, json: {} }
          : { status: 201, json: { id: runId, status: 'ACCEPTED' } },
      );
    },
  );
  await page.goto('/trilhas');
  await page.getByRole('button', { name: 'Fundamentos C' }).click();
  await page.getByRole('button', { name: 'Uma questão' }).click();
  await page.getByLabel('Segunda').check();
  const send = page.getByRole('button', { name: 'Enviar resposta' });
  await send.click();
  await expect(
    page.getByRole('status').filter({ hasText: 'Enviando resposta...' }),
  ).toBeVisible();
  await expect(send).toBeDisabled();
  releaseFirstResponse();
  await expect(page.getByRole('alert')).toContainText(
    'Não foi possível enviar',
  );
  await page.getByRole('button', { name: 'Enviar resposta' }).click();
  await expect(
    page.getByText('Resposta correta. Atividade concluída!'),
  ).toBeVisible();
  expect(requests).toHaveLength(2);
  expect(requests[0]).toEqual(requests[1]);
  expect(requests[0]).toMatchObject({ option: 1, contentVersion: version });
});

test('prova avança após salvar, permite corrigir e mostra o gabarito registrado', async ({
  page,
}) => {
  await mockApi(page);
  const second = {
    ...run.items[0],
    id: trackId,
    title: 'Outra questão',
    choiceOptions: ['Terceira', 'Quarta'],
  };
  const activeRun = { ...run, items: [...run.items, second] };
  const answers: Record<string, string> = {};
  await page.route(`**/api/assessments/${assessmentId}/runs`, (route) =>
    route.fulfill({ status: 201, json: activeRun }),
  );
  await page.route(`**/api/assessment-runs/${runId}/items/*`, (route) => {
    answers[new URL(route.request().url()).pathname.split('/').at(-1)!] = route
      .request()
      .postDataJSON().answer;
    return route.fulfill({ json: { saved: true } });
  });
  await page.route(`**/api/assessment-runs/${runId}/finish`, (route) =>
    route.fulfill({
      status: 201,
      json: {
        ...activeRun,
        status: 'FINISHED',
        finishedAt: '2029-01-01T12:00:00.000Z',
        scorePercent: 50,
        items: activeRun.items.map((item, index) => ({
          ...item,
          answer: answers[item.id],
          correctOption: 1,
          result: index === 0 ? 'CORRECT' : 'INCORRECT',
        })),
      },
    }),
  );
  await page.goto('/provas');
  page.once('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: 'Iniciar prova' }).click();
  const firstHeading = page.getByRole('heading', { name: /Questão 1 de 2/ });
  const secondHeading = page.getByRole('heading', { name: /Questão 2 de 2/ });
  const save = page.getByRole('button', { name: 'Salvar resposta e avançar' });
  await expect(firstHeading).toBeFocused();
  await page.getByLabel('A', { exact: true }).check();
  page.once('dialog', (dialog) => dialog.dismiss());
  await page.getByRole('link', { name: 'Meu perfil', exact: true }).click();
  await expect(page.getByLabel('A', { exact: true })).toBeChecked();
  await save.click();
  await expect(secondHeading).toBeFocused();
  await expect(firstHeading).toHaveCount(0);
  expect(answers[itemId]).toBe('0');

  await page.getByRole('button', { name: 'Questão anterior' }).click();
  await expect(firstHeading).toBeFocused();
  await expect(page.getByLabel('A', { exact: true })).toBeChecked();
  await page.getByLabel('B', { exact: true }).check();
  await page.getByRole('button', { name: 'Revisar prova' }).click();
  await expect(
    page.getByRole('button', { name: 'Encerrar prova' }),
  ).toBeDisabled();
  await expect(page.getByText('Alterações não salvas')).toBeVisible();

  await page.getByRole('button', { name: 'Voltar à questão 1' }).click();
  await expect(page.getByLabel('B', { exact: true })).toBeChecked();
  await save.click();
  expect(answers[itemId]).toBe('1');
  await expect(secondHeading).toBeFocused();
  await page.getByLabel('Terceira').check();
  await save.click();
  await expect(
    page.getByRole('heading', { name: 'Revise suas respostas' }),
  ).toBeFocused();
  await expect(page.getByText('Gabarito da prova')).toHaveCount(0);
  page.once('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: 'Encerrar prova' }).click();
  await expect(page.getByText('Resultado: 50%')).toBeVisible();
  const gabarito = page.getByRole('region', { name: 'Gabarito da prova' });
  const secondResult = gabarito
    .getByRole('article')
    .filter({ hasText: 'Outra questão' });
  await expect(secondResult.getByText('Escolha uma opção')).toBeVisible();
  await expect(secondResult.locator('dd')).toHaveText([
    'Terceira',
    'Incorreta',
    'Quarta',
  ]);
});

test('prova expirada libera a consulta e preserva o código não salvo até a nota chegar', async ({
  page,
}) => {
  await mockApi(page);
  const acceptedCode = 'int main(void) { return 0; }';
  const localCode = 'int main(void) { return 1; }';
  const codingRun = {
    ...run,
    items: [
      {
        ...run.items[0],
        kind: 'CODING',
        choiceOptions: [],
        answer: acceptedCode,
      },
    ],
  };
  await page.route(`**/api/assessments/${assessmentId}/runs`, (route) =>
    route.fulfill({ status: 201, json: codingRun }),
  );

  const saveAttempts: string[] = [];
  await page.route(
    `**/api/assessment-runs/${runId}/items/${itemId}`,
    (route) => {
      saveAttempts.push(route.request().postDataJSON().answer);
      return saveAttempts.length === 1
        ? route.fulfill({ status: 503, json: {} })
        : route.fulfill({ status: 409, json: { message: 'Prazo encerrado.' } });
    },
  );
  let reads = 0;
  await page.route(`**/api/assessment-runs/${runId}`, (route) => {
    reads++;
    if (reads === 1) return route.fulfill({ status: 503, json: {} });
    return route.fulfill({
      json: {
        ...codingRun,
        finishedAt: codingRun.expiresAt,
        status: reads === 2 ? 'GRADING' : 'FINISHED',
        scorePercent: reads === 2 ? null : 75,
      },
    });
  });

  let academicActive = false;
  let planUpdates = 0;
  await page.route('**/api/plans/academic-test', (route) => {
    if (route.request().method() === 'PUT') {
      academicActive = route.request().postDataJSON().active;
      planUpdates++;
    }
    return route.fulfill({ json: { available: true, active: academicActive } });
  });

  await page.goto('/provas');
  page.once('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: 'Iniciar prova' }).click();
  const input = page.getByRole('textbox', { name: 'Sua resposta em C' });
  const update = page.getByRole('button', { name: 'Atualizar prova' });
  const save = page.getByRole('button', { name: 'Salvar resposta' });
  await page.getByRole('button', { name: 'Questão anterior' }).click();
  await expect(input).toHaveValue(acceptedCode);
  await input.fill(localCode);
  await expect(update).toBeEnabled();
  await save.click();
  await expect(page.getByRole('alert')).toContainText(
    'Não foi possível salvar',
  );
  await expect(update).toBeEnabled();
  await expect(input).toHaveValue(localCode);

  await save.click();
  await expect(
    page.getByRole('status', { name: 'Situação da prova' }),
  ).toContainText('Prova encerrada');
  await expect(save).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: 'Encerrar prova' }),
  ).toHaveCount(0);
  const preserved = page.getByRole('textbox', {
    name: 'Código não salvo de Questão da prova',
  });
  await expect(preserved).toHaveValue(localCode);
  await expect(preserved).not.toBeEditable();

  await update.click();
  await expect(page.getByRole('alert')).toContainText(
    'Não foi possível atualizar',
  );
  await expect(preserved).toHaveValue(localCode);
  await update.click();
  await expect(
    page.getByRole('status', { name: 'Situação da prova' }),
  ).toHaveText('Correção em andamento');
  await expect(preserved).toHaveValue(localCode);
  await expect(
    page.getByRole('status', { name: 'Situação da prova' }),
  ).toHaveText('Resultado: 75%', {
    timeout: 10000,
  });
  await expect(preserved).toHaveValue(localCode);
  expect(saveAttempts).toEqual([localCode, localCode]);
  expect(reads).toBe(3);

  await page.getByRole('link', { name: 'Planos', exact: true }).click();
  await page.getByRole('button', { name: 'Ativar plano de teste' }).click();
  await expect(
    page.getByRole('button', { name: 'Desativar plano de teste' }),
  ).toBeVisible();
  expect(planUpdates).toBe(1);
  await page.getByRole('link', { name: 'Provas de Fogo', exact: true }).click();
  await expect(preserved).toHaveValue(localCode);
  await expect(page.getByText('Resultado: 75%')).toBeVisible();
});

test('gestão editorial preserva o formulário em conflito e envia a revisão conhecida', async ({
  page,
}) => {
  await mockApi(page, true);
  const managed = {
    ...track,
    slug: 'fundamentos-c',
    position: 1,
    published: true,
    revision: 3,
  };
  await page.route('**/api/content/tracks', (route) =>
    route.fulfill({ json: [managed] }),
  );
  await page.route('**/api/content/activities', (route) =>
    route.fulfill({
      json: [
        {
          id: trackId,
          title: track.title,
          published: true,
          activities: [{ ...activity, published: true }],
        },
      ],
    }),
  );
  await page.route('**/api/content/assessments', (route) =>
    route.fulfill({ json: [] }),
  );
  await page.route('**/api/content/challenges', (route) =>
    route.fulfill({ json: [] }),
  );
  const requests: { expectedRevision: number; title: string }[] = [];
  await page.route(`**/api/content/tracks/${trackId}`, async (route) => {
    requests.push(route.request().postDataJSON());
    await route.fulfill(
      requests.length === 1
        ? { status: 409, json: {} }
        : {
            status: 200,
            json: { ...managed, title: 'Fundamentos revisados', revision: 4 },
          },
    );
  });
  await page.goto('/administracao');
  const activities = page.getByRole('region', {
    name: 'Administração de conteúdo',
  });
  const activityButton = activities.getByRole('button', {
    name: '1. Uma questão',
  });
  await expect(activityButton).toBeVisible();
  await activities
    .getByRole('combobox', { name: 'Publicação' })
    .selectOption('unpublished');
  await expect(
    activities.getByText('Nenhuma atividade corresponde aos filtros.'),
  ).toBeVisible();
  await activities
    .getByRole('combobox', { name: 'Publicação' })
    .selectOption('published');
  await expect(activityButton).toBeVisible();
  await activities
    .getByRole('searchbox', { name: 'Buscar atividade' })
    .fill('sem resultado');
  await expect(activityButton).toHaveCount(0);
  const panel = page.getByRole('region', { name: 'Gestão editorial' });
  await panel
    .getByRole('button', { name: 'Carregar gestão editorial' })
    .click();
  await panel.getByRole('button', { name: 'Fundamentos C' }).click();
  await panel
    .getByLabel('Título', { exact: true })
    .fill('Fundamentos revisados');
  await panel.getByRole('button', { name: 'Salvar', exact: true }).click();
  await expect(panel.getByRole('alert')).toContainText(
    'suas alterações foram preservadas',
  );
  await expect(panel.getByLabel('Título', { exact: true })).toHaveValue(
    'Fundamentos revisados',
  );
  await panel.getByRole('button', { name: 'Salvar', exact: true }).click();
  await expect(panel.getByText('Alterações salvas.')).toBeVisible();
  expect(requests).toHaveLength(2);
  expect(requests[0]).toMatchObject({
    title: 'Fundamentos revisados',
    expectedRevision: 3,
  });
});

test('assinatura apresenta o cancelamento somente após confirmação', async ({
  page,
}) => {
  await mockApi(page);
  let canceled = false;
  await page.route('**/api/billing/subscription', (route) =>
    route.fulfill({
      json: {
        plan: 'ESTUDANTE',
        status: 'active',
        validUntil: '2030-01-01T00:00:00.000Z',
        cancelAtPeriodEnd: canceled,
      },
    }),
  );
  await page.route('**/api/billing/subscription/cancel', (route) => {
    canceled = true;
    return route.fulfill({ json: {} });
  });
  await page.goto('/planos');
  const panel = page.getByRole('region', { name: 'Assinatura' });
  await panel.getByRole('button', { name: 'Consultar assinatura' }).click();
  page.once('dialog', (dialog) => dialog.dismiss());
  await panel.getByRole('button', { name: 'Cancelar renovação' }).click();
  expect(canceled).toBe(false);
  page.once('dialog', (dialog) => dialog.accept());
  await panel.getByRole('button', { name: 'Cancelar renovação' }).click();
  await expect(panel.getByText(/cancelamento ao fim do período/)).toBeVisible();
  expect(canceled).toBe(true);
});

test('prova permite usar o código inicial e salva o texto editado', async ({
  page,
}) => {
  await mockApi(page);
  const codingRun = {
    ...run,
    items: [
      {
        ...run.items[0],
        kind: 'CODING',
        starterCode: 'int main(void) { return 0; }',
        choiceOptions: [],
      },
    ],
  };
  let answer: string | undefined;
  await page.route(`**/api/assessments/${assessmentId}/runs`, (route) =>
    route.fulfill({ status: 201, json: codingRun }),
  );
  await page.route(
    `**/api/assessment-runs/${runId}/items/${itemId}`,
    (route) => {
      answer = route.request().postDataJSON().answer;
      return route.fulfill({ json: { saved: true } });
    },
  );
  await page.goto('/provas');
  page.once('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: 'Iniciar prova' }).click();
  await page.getByRole('button', { name: 'Usar código inicial' }).click();
  const input = page.getByLabel('Sua resposta em C');
  await expect(input).toHaveValue('int main(void) { return 0; }');
  await input.fill('int main(void) { return 1; }');
  await page.getByRole('button', { name: 'Salvar resposta' }).click();
  await expect(page.getByText('Resposta salva.')).toBeVisible();
  expect(answer).toBe('int main(void) { return 1; }');
});

test('visitante navega em páginas separadas e recarrega uma atividade', async ({
  page,
}) => {
  await mockApi(page);
  await page.route('**/api/auth/me', (route) =>
    route.fulfill({ status: 401, json: {} }),
  );
  await page.goto('/');
  await expect(
    page.getByRole('heading', { name: 'Entrar', exact: true }),
  ).toHaveCount(0);
  const allTracks = page.getByRole('button', {
    name: 'Ver trilhas',
    exact: true,
  });
  await expect(allTracks).toHaveCSS('border-top-style', 'solid');
  await page.getByRole('link', { name: 'Trilhas', exact: true }).click();
  await expect(page).toHaveURL(/\/trilhas$/);
  await expect(
    page.getByRole('heading', { name: 'Entrar', exact: true }),
  ).toHaveCount(0);
  await page.getByRole('button', { name: 'Fundamentos C' }).click();
  await expect(page).toHaveURL(new RegExp(`/trilhas/${trackId}$`));
  await page.getByRole('button', { name: 'Uma questão' }).click();
  await expect(page).toHaveURL(
    new RegExp(`/trilhas/${trackId}/atividades/${activityId}$`),
  );
  await expect(page.getByRole('article')).toContainText('Escolha a resposta.');
  await page.reload();
  await expect(page.getByRole('article')).toContainText('Escolha a resposta.');
  const trackBack = page.getByRole('link', { name: 'Voltar para a trilha' });
  await expect(trackBack).toHaveCSS('border-top-style', 'solid');
  await expect(trackBack).toHaveCSS('text-decoration-line', 'none');
  await page.goBack();
  await expect(
    page.getByRole('heading', { name: 'Fundamentos C' }),
  ).toBeVisible();
  await page.goForward();
  await expect(page.getByRole('article')).toContainText('Escolha a resposta.');
  await page.getByRole('link', { name: 'Entrar', exact: true }).click();
  await expect(page).toHaveURL(/\/conta$/);
  await expect(
    page.getByRole('heading', { name: 'Entrar', exact: true }),
  ).toBeVisible();
  await expect(page.getByRole('article')).toHaveCount(0);
});

test('voltar respeita respostas não salvas da prova', async ({ page }) => {
  await mockApi(page);
  await page.route(`**/api/assessments/${assessmentId}/runs`, (route) =>
    route.fulfill({ status: 201, json: run }),
  );
  await page.goto('/');
  await page.getByRole('link', { name: 'Provas de Fogo', exact: true }).click();
  page.once('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: 'Iniciar prova' }).click();
  await page.getByLabel('B', { exact: true }).check();
  page.once('dialog', (dialog) => dialog.dismiss());
  await page.goBack();
  await expect(page).toHaveURL(/\/provas$/);
  await expect(page.getByLabel('B', { exact: true })).toBeChecked();
  page.once('dialog', (dialog) => dialog.accept());
  await page.goBack();
  await expect(page).toHaveURL('http://127.0.0.1:5183/');
  await page.goForward();
  await expect(page.getByLabel('B', { exact: true })).toBeChecked();
});

test('assinatura ativa mantém gestão de turmas sem oferecer seleção de plano local', async ({
  page,
}) => {
  await mockApi(page);
  await page.route('**/api/plans/academic-test', (route) =>
    route.fulfill({ json: { available: true, active: true } }),
  );
  await page.route('**/api/plans/learning-test', (route) =>
    route.fulfill({ json: { available: false, plan: 'ACADEMICO' } }),
  );
  await page.route('**/api/classrooms', (route) => route.fulfill({ json: [] }));
  await page.goto('/planos');
  await expect(
    page.getByText('O plano é gerenciado pela assinatura.'),
  ).toBeVisible();
  await expect(
    page.getByRole('combobox', { name: 'Plano de aprendizagem de teste' }),
  ).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: 'Desativar plano de teste' }),
  ).toHaveCount(0);
  await page.getByRole('link', { name: 'Turmas', exact: true }).click();
  await expect(
    page.getByRole('region', { name: 'Turmas que gerencio' }),
  ).toBeVisible();
});

test('busca e filtro usam os dados de progresso das trilhas', async ({
  page,
}) => {
  await mockApi(page);
  await page.route('**/api/progress/tracks/completion', (route) =>
    route.fulfill({
      status: 200,
      json: [
        {
          trackId,
          trackTitle: track.title,
          total: 1,
          completed: 1,
          completionPercent: 100,
        },
      ],
    }),
  );
  await page.goto('/trilhas');
  await expect(
    page.getByText('1 de 1 atividades publicadas concluídas'),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Concluídas' }).click();
  await expect(
    page.getByRole('button', { name: 'Ver trilha Fundamentos C' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Em andamento' }).click();
  await expect(page.getByText('Nenhuma trilha encontrada.')).toBeVisible();
  const search = page.getByRole('searchbox', {
    name: 'Buscar por trilha ou assunto',
  });
  await search.fill('inexistente');
  await expect(page.getByText('Nenhuma trilha encontrada.')).toBeVisible();
  await page.getByRole('button', { name: 'Limpar busca e filtros' }).click();
  await expect(search).toHaveValue('');
  await expect(search).toBeFocused();
  await expect(page.getByRole('button', { name: 'Todas' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(
    page.getByRole('button', { name: 'Ver trilha Fundamentos C' }),
  ).toBeVisible();
});

test('menu móvel permite navegar e fechar com Escape', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockApi(page);
  await page.goto('/trilhas');
  const menu = page.getByRole('button', { name: 'Abrir menu' });
  await menu.click();
  await expect(
    page.getByRole('button', { name: 'Fechar menu' }),
  ).toHaveAttribute('aria-expanded', 'true');
  await expect(
    page.getByRole('link', { name: 'Início', exact: true }),
  ).toBeFocused();
  await expect(page.locator('#conteudo')).toHaveAttribute('inert', '');
  await page.getByRole('link', { name: 'Desafios', exact: true }).focus();
  await page.keyboard.press('Escape');
  await expect(menu).toBeFocused();
  await expect(page.locator('#conteudo')).not.toHaveAttribute('inert', '');
  await menu.click();
  await page.getByRole('link', { name: 'Desafios', exact: true }).click();
  await expect(page).toHaveURL(/\/desafios$/);
  await expect(page.locator('#conteudo')).toBeFocused();
  await expect(
    page.getByRole('button', { name: 'Abrir menu' }),
  ).toHaveAttribute('aria-expanded', 'false');
});

test('respeita a preferência por movimento reduzido nas telas e no menu', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await mockApi(page);
  await page.goto('/');
  const welcome = page.locator('.home-welcome');
  await expect(welcome).not.toHaveCSS('animation-name', 'none');
  await page.getByRole('button', { name: 'Abrir menu' }).click();
  const menu = page.locator('#sidebar');
  await expect(menu).not.toHaveCSS('animation-name', 'none');

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(welcome).toHaveCSS('animation-name', 'none');
  await expect(menu).toHaveCSS('animation-name', 'none');
  await page.getByRole('link', { name: 'Trilhas', exact: true }).click();
  await expect(page).toHaveURL(/\/trilhas$/);
  await expect(page.locator('#catalogo header')).toHaveCSS(
    'animation-name',
    'none',
  );
});

test('assinatura é carregada ao entrar na tela e não em páginas ocultas', async ({
  page,
}) => {
  await mockApi(page);
  let requests = 0;
  await page.route('**/api/billing/subscription', (route) => {
    requests += 1;
    return route.fulfill({
      json: {
        plan: 'ESTUDANTE',
        status: 'active',
        validUntil: null,
        cancelAtPeriodEnd: false,
      },
    });
  });
  await page.goto('/');
  await expect(
    page.getByRole('heading', { name: /Olá, Aluna Exemplo/ }),
  ).toBeVisible();
  expect(requests).toBe(0);
  await page.getByRole('link', { name: 'Planos', exact: true }).click();
  await expect(
    page
      .getByRole('region', { name: 'Assinatura' })
      .getByText('Ativa', { exact: true }),
  ).toBeVisible();
  expect(requests).toBe(1);
});

test('Planos distingue falha temporária de assinaturas desativadas', async ({
  page,
}) => {
  await mockApi(page);
  let requests = 0;
  await page.route('**/api/billing/subscription', (route) =>
    route.fulfill({ status: ++requests === 1 ? 503 : 204 }),
  );
  await page.goto('/planos');
  await expect(
    page.getByText('Não foi possível consultar a assinatura. Tente novamente.'),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Consultar assinatura' }).click();
  await expect(
    page.getByText('As assinaturas estão desativadas neste ambiente.'),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: /Checkout|Consultar assinatura/ }),
  ).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Estudante' })).toBeVisible();
});

test('atividades atribuídas aparecem automaticamente e permitem recuperação de erro', async ({
  page,
}) => {
  await mockApi(page);
  let attempts = 0;
  await page.route('**/api/classrooms/enrolled', (route) =>
    route.fulfill({
      json: [
        {
          id: trackId,
          name: 'Turma de teste',
          createdAt: '2026-01-01T00:00:00Z',
          archivedAt: null,
        },
      ],
    }),
  );
  await page.route(`**/api/classrooms/${trackId}/assignments`, (route) => {
    attempts += 1;
    if (attempts === 3) return route.fulfill({ status: 403, json: {} });
    return attempts === 1
      ? route.fulfill({ status: 503, json: {} })
      : route.fulfill({
          json: [
            {
              id: runId,
              activityTitle: 'Atividade atribuída',
              trackTitle: 'Fundamentos C',
              activityId,
              trackId,
              dueAt: null,
              completedAt: null,
              late: false,
            },
          ],
        });
  });
  await page.goto('/');
  await expect(
    page.getByRole('heading', { name: /Olá, Aluna Exemplo/ }),
  ).toBeVisible();
  expect(attempts).toBe(0);
  await page.getByRole('link', { name: 'Turmas', exact: true }).click();
  const panel = page.getByRole('region', { name: 'Turmas como aluno' });
  await expect(panel.getByRole('alert')).toContainText(
    'Não foi possível consultar as atividades',
  );
  await panel
    .getByRole('button', { name: 'Consultar atividades da turma' })
    .click();
  await expect(
    panel.getByText('Atividade atribuída', { exact: false }),
  ).toBeVisible();
  await expect(
    panel.getByRole('button', { name: 'Abrir atividade' }),
  ).toBeVisible();
  expect(attempts).toBe(2);
  await page.getByRole('link', { name: 'Início', exact: true }).click();
  await page.getByRole('link', { name: 'Turmas', exact: true }).click();
  await expect(panel.getByRole('alert')).toBeVisible();
  await expect(
    panel.getByText('Atividade atribuída', { exact: false }),
  ).toHaveCount(0);
});

async function mockCodingExercise(page: Page) {
  await mockApi(page);
  const coding = {
    ...activity,
    kind: 'CODING',
    starterCode: 'int main(void) { return 0; }',
    choiceOptions: [],
  };
  await page.route(
    `**/api/tracks/${trackId}/activities/${activityId}`,
    (route) => route.fulfill({ json: coding }),
  );
  await page.route(
    `**/api/tracks/${trackId}/activities/${activityId}/draft`,
    (route) =>
      route.fulfill({
        json: { sourceCode: null, version: null, contentVersion: null },
      }),
  );
  await page.route(
    `**/api/tracks/${trackId}/activities/${activityId}/active-time`,
    (route) => route.fulfill({ json: {} }),
  );
}

test('mostra envio imediato, espera prolongada e resultado da correção', async ({
  page,
}) => {
  await mockCodingExercise(page);
  let releaseRecord!: () => void;
  let releaseResult!: () => void;
  const recordGate = new Promise<void>((resolve) => {
    releaseRecord = resolve;
  });
  const resultGate = new Promise<void>((resolve) => {
    releaseResult = resolve;
  });
  const submission = {
    id: runId,
    requestKey: itemId,
    sourceCode: 'int main(void) { return 0; }',
    status: 'RECORDED',
    createdAt: '2020-01-01T00:00:00Z',
  };
  await page.route(
    `**/api/tracks/${trackId}/activities/${activityId}/submissions`,
    async (route) => {
      if (route.request().method() === 'GET')
        return route.fulfill({ json: [] });
      await recordGate;
      await route.fulfill({ status: 201, json: submission });
    },
  );
  await page.route(
    `**/api/tracks/${trackId}/activities/${activityId}/submissions/${runId}/queue`,
    (route) =>
      route.fulfill({ status: 201, json: { ...submission, status: 'QUEUED' } }),
  );
  await page.route(
    `**/api/tracks/${trackId}/activities/${activityId}/submissions/${runId}`,
    async (route) => {
      await resultGate;
      await route.fulfill({ json: { ...submission, status: 'ACCEPTED' } });
    },
  );
  try {
    await page.goto(`/trilhas/${trackId}/atividades/${activityId}`);
    await expect(
      page.getByText('Pronto para enviar seu código para correção.'),
    ).toBeVisible();
    await page
      .getByRole('button', { name: 'Enviar para correção', exact: true })
      .click();
    await expect(
      page.getByText('Enviando sua tentativa para correção. Aguarde.'),
    ).toBeVisible();
    await expect(
      page.getByRole('progressbar', { name: 'Aguardando correção' }),
    ).toBeVisible();
    releaseRecord();
    await expect(
      page.getByText('Tentativa na fila, aguardando correção.'),
    ).toBeVisible();
    await expect(
      page.getByText(/A correção pode estar indisponível ou demorada/),
    ).toBeVisible();
    releaseResult();
    await expect(
      page.getByText('Resposta correta. Atividade concluída!'),
    ).toBeVisible({ timeout: 10000 });
    await expect(
      page.getByRole('progressbar', { name: 'Aguardando correção' }),
    ).toHaveCount(0);
  } finally {
    releaseRecord();
    releaseResult();
  }
});

test('compara a saída incorreta preservando espaços e quebras de linha visíveis', async ({
  page,
}) => {
  await mockCodingExercise(page);
  const encode = (text: string) => Buffer.from(text).toString('base64');
  const part = (text: string) => ({ base64: encode(text), truncated: false });
  await page.route(
    `**/api/tracks/${trackId}/activities/${activityId}/submissions`,
    (route) =>
      route.fulfill({
        json: [
          {
            id: runId,
            requestKey: itemId,
            sourceCode: 'int main(void) { return 0; }',
            status: 'WRONG_ANSWER',
            feedback: {
              input: part(''),
              actual: part('Olá, Mundo!\n'),
              expected: part('Olá, mundo!\n'),
            },
            createdAt: new Date().toISOString(),
          },
        ],
      }),
  );
  await page.goto(`/trilhas/${trackId}/atividades/${activityId}`);
  const comparison = page.getByRole('region', { name: 'Comparação da saída' });
  await expect(comparison).toBeVisible();
  await expect(comparison.getByLabel('Entrada')).toHaveText('(vazia)');
  await expect(comparison.getByLabel('Sua saída')).toHaveText('Olá,·Mundo!↵\n');
  await expect(comparison.getByLabel('Saída esperada')).toHaveText(
    'Olá,·mundo!↵\n',
  );
  await expect(comparison).toContainText(
    'A comparação diferencia maiúsculas e minúsculas',
  );
});

test('retoma pelo mesmo ID após falha de fila e recarga da atividade', async ({
  page,
}) => {
  await mockCodingExercise(page);
  let historyAvailable = false;
  let queueCalls = 0;
  let registered = false;
  const keys: string[] = [];
  const submission = {
    id: runId,
    requestKey: itemId,
    sourceCode: 'int main(void) { return 0; }',
    status: 'RECORDED',
    createdAt: new Date().toISOString(),
  };
  await page.route(
    `**/api/tracks/${trackId}/activities/${activityId}/submissions`,
    async (route) => {
      if (route.request().method() === 'GET') {
        return route.fulfill(
          historyAvailable
            ? { json: registered ? [submission] : [] }
            : { status: 503, json: {} },
        );
      }
      keys.push(route.request().postDataJSON().requestKey);
      registered = true;
      return route.fulfill({ status: 201, json: submission });
    },
  );
  await page.route(
    `**/api/tracks/${trackId}/activities/${activityId}/submissions/${runId}/queue`,
    (route) => {
      queueCalls += 1;
      if (queueCalls === 1) return route.fulfill({ status: 503, json: {} });
      if (queueCalls === 2)
        return route.fulfill({
          status: 503,
          json: { code: 'GRADING_QUEUE_FULL' },
        });
      return route.fulfill({
        status: 201,
        json: { ...submission, status: 'QUEUED' },
      });
    },
  );
  await page.goto(`/trilhas/${trackId}/atividades/${activityId}`);
  await expect(
    page.getByText('Não foi possível consultar suas tentativas.', {
      exact: false,
    }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Enviar para correção', exact: true }),
  ).toBeDisabled();
  historyAvailable = true;
  await page
    .getByRole('alert')
    .getByRole('button', { name: 'Tentar novamente' })
    .click();
  await expect(
    page.getByText('Pronto para enviar seu código para correção.'),
  ).toBeVisible();
  await page
    .getByRole('button', { name: 'Enviar para correção', exact: true })
    .click();
  await expect(
    page.getByText('Tentativa registrada, ainda não enviada para correção.'),
  ).toBeVisible();
  await expect(
    page.getByText('Não foi possível confirmar o envio para correção.', {
      exact: false,
    }),
  ).toBeVisible();
  const resume = page.getByRole('button', { name: 'Retomar envio' });
  await expect(
    page.getByRole('button', { name: 'Enviar nova tentativa' }),
  ).toHaveCount(0);
  await resume.click();
  await expect(
    page.getByText('A fila de correção está ocupada.', { exact: false }),
  ).toBeVisible();
  await page.reload();
  await expect(resume).toBeEnabled();
  await resume.click();
  await expect(
    page.getByText('Tentativa na fila, aguardando correção.'),
  ).toBeVisible();
  expect(keys).toHaveLength(1);
  expect(queueCalls).toBe(3);
});

test('distingue retomar o código registrado de enviar o rascunho alterado', async ({
  page,
}) => {
  await mockCodingExercise(page);
  const recordedCode = 'int main(void) { return 1; }';
  const changedCode = 'int main(void) { return 2; }';
  const newId = '00000000-0000-4000-8000-000000000006';
  const oldSubmission = {
    id: runId,
    requestKey: itemId,
    sourceCode: recordedCode,
    status: 'RECORDED',
    createdAt: new Date().toISOString(),
  };
  await page.route(
    `**/api/tracks/${trackId}/activities/${activityId}/draft`,
    (route) =>
      route.fulfill({
        json: { sourceCode: changedCode, version: 1, contentVersion: version },
      }),
  );
  const registrations: { requestKey: string; sourceCode: string }[] = [];
  await page.route(
    `**/api/tracks/${trackId}/activities/${activityId}/submissions`,
    (route) => {
      if (route.request().method() === 'GET')
        return route.fulfill({ json: [oldSubmission] });
      const body = route.request().postDataJSON();
      registrations.push(body);
      return route.fulfill({
        status: 201,
        json: {
          ...oldSubmission,
          id: newId,
          requestKey: body.requestKey,
          sourceCode: body.sourceCode,
        },
      });
    },
  );
  const enqueued: string[] = [];
  await page.route(
    `**/api/tracks/${trackId}/activities/${activityId}/submissions/*/queue`,
    (route) => {
      const id = new URL(route.request().url()).pathname.split('/').at(-2);
      if (id) enqueued.push(id);
      return route.fulfill({
        status: 201,
        json: {
          ...oldSubmission,
          id,
          sourceCode: changedCode,
          status: 'QUEUED',
        },
      });
    },
  );
  await page.goto(`/trilhas/${trackId}/atividades/${activityId}`);
  await expect(
    page.getByRole('button', { name: 'Retomar envio' }),
  ).toBeEnabled();
  await page
    .getByText('Código da tentativa registrada', { exact: true })
    .click();
  await expect(page.getByText(recordedCode, { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Enviar nova tentativa' }).click();
  await expect(
    page.getByText('Tentativa na fila, aguardando correção.'),
  ).toBeVisible();
  expect(registrations).toHaveLength(1);
  expect(registrations[0].sourceCode).toBe(changedCode);
  expect(registrations[0].requestKey).not.toBe(itemId);
  expect(enqueued).toEqual([newId]);
});

test('Planos vincula a escolha ao cartão e atualiza a assinatura após o retorno', async ({
  page,
}) => {
  await mockApi(page);
  let confirmAfterNextRead = false;
  let readsAfterReturn = 0;
  let selectedPlan = '';
  await page.route('**/api/billing/subscription', (route) => {
    const active = confirmAfterNextRead && ++readsAfterReturn > 1;
    return route.fulfill({
      json: {
        plan: active ? 'ACADEMICO' : 'ENTUSIASTA',
        status: active ? 'active' : 'inactive',
        validUntil: active ? '2035-01-01T00:00:00.000Z' : null,
        cancelAtPeriodEnd: false,
      },
    });
  });
  await page.route('**/api/billing/checkout', (route) => {
    selectedPlan = route.request().postDataJSON().plan;
    return route.fulfill({ status: 503 });
  });
  await page.goto('/planos');
  const academic = page.getByRole('article', { name: 'Acadêmico' });
  await expect(page.getByRole('article', { name: 'Entusiasta' })).toContainText(
    'Seu plano atual',
  );
  await academic.getByRole('button', { name: 'Escolher Acadêmico' }).click();
  await expect(page.getByRole('alert')).toContainText(
    'Não foi possível abrir o Checkout',
  );
  expect(selectedPlan).toBe('ACADEMICO');

  confirmAfterNextRead = true;
  await page.goto('/?assinatura=sucesso');
  await expect(page).toHaveURL(/\/planos\?assinatura=sucesso$/);
  await expect(
    page.getByText('Aguardando confirmação da assinatura.'),
  ).toBeVisible();
  await expect(academic).toContainText('Seu plano atual', { timeout: 10000 });
  await expect(
    page.getByText('Assinatura confirmada. Seu plano Acadêmico está ativo.'),
  ).toBeVisible();
  await expect(page).toHaveURL(/\/planos$/);
  await expect(
    page.getByRole('button', { name: 'Escolher Estudante' }),
  ).toHaveCount(0);
});

test('a navegação usa um azul progressivo por perfil no desktop e no celular', async ({
  page,
}) => {
  await mockApi(page);
  let user: { id: string; name: string; canManageContent: boolean } | null =
    null;
  let plan = 'ENTUSIASTA';
  let enrolled = false;
  await page.route('**/api/auth/me', (route) =>
    user
      ? route.fulfill({ json: user })
      : route.fulfill({ status: 401, json: {} }),
  );
  await page.route('**/api/plans/learning-test', (route) =>
    route.fulfill({ json: { available: true, plan } }),
  );
  await page.route('**/api/classrooms/enrolled', (route) =>
    route.fulfill({
      json: enrolled ? [{ id: trackId, name: 'Turma de C' }] : [],
    }),
  );
  const sidebar = page.locator('#sidebar');
  const mobileHeader = page.locator('.mobile-head');
  await page.goto('/');
  await expect(sidebar).toHaveCSS(
    'background-image',
    'linear-gradient(165deg, rgb(25, 54, 184), rgb(32, 52, 160) 66%)',
  );

  user = { id: trackId, name: 'Aluna Exemplo', canManageContent: false };
  for (const [profile, color] of [
    ['ENTUSIASTA', 'rgb(27, 50, 159), rgb(27, 45, 131)'],
    ['ESTUDANTE', 'rgb(32, 50, 132), rgb(25, 38, 95)'],
    ['ACADEMICO', 'rgb(34, 49, 111), rgb(21, 34, 71)'],
  ]) {
    plan = profile;
    await page.reload();
    await expect(sidebar).toHaveCSS(
      'background-image',
      `linear-gradient(165deg, ${color} 66%)`,
    );
    const accountIcon = sidebar.locator('.profile-avatar-icon');
    await expect(accountIcon).toHaveAttribute('data-profile-icon', profile);
    await expect(accountIcon.locator('svg')).toBeVisible();
  }

  await expect(sidebar).toHaveAttribute('data-classroom-member', 'false');
  enrolled = true;
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(sidebar).toHaveAttribute('data-classroom-member', 'true');
  await expect(sidebar.getByText('Vínculo com turma')).toBeVisible();
  expect(
    await sidebar.evaluate(
      (element) => getComputedStyle(element, '::before').backgroundImage,
    ),
  ).toContain('image/svg+xml');
  user = { ...user, canManageContent: true };
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  const administrator =
    'linear-gradient(165deg, rgb(30, 46, 96), rgb(17, 28, 56) 66%)';
  await expect(sidebar).toHaveCSS('background-image', administrator);
  await expect(sidebar.locator('.profile-avatar-icon')).toHaveAttribute(
    'data-profile-icon',
    'administrator',
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(mobileHeader).toHaveCSS(
    'background-image',
    'linear-gradient(95deg, rgb(30, 46, 96), rgb(17, 28, 56))',
  );
  await page.getByRole('button', { name: 'Abrir menu' }).click();
  await expect(sidebar).toBeVisible();
  await expect(sidebar).toHaveCSS('background-image', administrator);
  await expect(sidebar.getByText('Administração editorial')).toBeVisible();
  enrolled = false;
  user = { ...user, canManageContent: false };
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(mobileHeader).toHaveCSS(
    'background-image',
    'linear-gradient(95deg, rgb(34, 49, 111), rgb(21, 34, 71))',
  );
  await expect(sidebar).toHaveAttribute('data-classroom-member', 'false');
});

test('cartão seleciona o plano de teste e indica o plano atual', async ({
  page,
}) => {
  await mockApi(page);
  let selectedPlan = 'ENTUSIASTA';
  await page.route('**/api/billing/subscription', (route) =>
    route.fulfill({ status: 204 }),
  );
  await page.route('**/api/plans/learning-test', (route) => {
    if (route.request().method() === 'PUT')
      selectedPlan = route.request().postDataJSON().plan;
    return route.fulfill({ json: { available: true, plan: selectedPlan } });
  });
  await page.goto('/planos');
  const academic = page.getByRole('article', { name: 'Acadêmico' });
  await academic.getByRole('button', { name: 'Testar Acadêmico' }).click();
  await expect(academic).toContainText('Seu plano atual');
  await expect(page.locator('.app-shell')).toHaveAttribute(
    'data-navigation-theme',
    'ACADEMICO',
  );
  await expect(page.getByRole('article', { name: 'Entusiasta' })).toContainText(
    'Testar Entusiasta',
  );
  await expect(
    page.getByRole('table', { name: 'Compare os planos' }),
  ).toContainText('Criar turmas e convidar alunos');
  expect(selectedPlan).toBe('ACADEMICO');
});

test('Início e Desafios levam diretamente à próxima atividade', async ({
  page,
}) => {
  await mockApi(page);
  const nextActivity = { id: activityId, title: activity.title };
  await page.route('**/api/tracks', (route) =>
    route.fulfill({ json: [{ ...track, nextActivity }] }),
  );
  await page.route('**/api/challenges', (route) =>
    route.fulfill({
      json: [
        {
          id: assessmentId,
          title: 'Desafio de C',
          endsAt: '2035-01-01T00:00:00.000Z',
          completed: 0,
          activityIds: [activityId],
          activities: [{ ...nextActivity, trackId, completed: false }],
        },
      ],
    }),
  );
  const activityUrl = new RegExp(
    `/trilhas/${trackId}/atividades/${activityId}$`,
  );
  await page.goto('/');
  await page.getByRole('button', { name: 'Começar: Uma questão' }).click();
  await expect(page).toHaveURL(activityUrl);
  await page.getByRole('link', { name: 'Desafios', exact: true }).click();
  await expect(page.getByText('Uma questão · Pendente')).toBeVisible();
  await page.getByRole('button', { name: 'Começar desafio' }).click();
  await expect(page).toHaveURL(activityUrl);
});

test('entrar a partir de uma atividade preserva o destino', async ({
  page,
}) => {
  await mockApi(page);
  let signedIn = false;
  const student = {
    id: trackId,
    name: 'Aluna Exemplo',
    email: 'aluna@example.test',
    canManageContent: false,
  };
  await page.route('**/api/auth/me', (route) =>
    route.fulfill({
      status: signedIn ? 200 : 401,
      json: signedIn ? student : {},
    }),
  );
  await page.route('**/api/auth/login', (route) => {
    signedIn = true;
    return route.fulfill({ json: student });
  });
  const activityPath = `/trilhas/${trackId}/atividades/${activityId}`;
  await page.goto(activityPath);
  const signIn = page.getByRole('link', {
    name: 'Entre para responder à atividade.',
  });
  await expect(signIn).toHaveCSS('background-color', 'rgb(36, 65, 191)');
  await signIn.click();
  await page.getByLabel('E-mail').fill(student.email);
  await page.getByLabel('Senha', { exact: true }).fill('senha-ficticia');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`${activityPath}$`));
  await expect(
    page.getByRole('heading', { name: 'Escolha uma alternativa' }),
  ).toBeVisible();
});

test('salvamento em lote mantém como pendente somente a resposta que falhou', async ({
  page,
}) => {
  await mockApi(page);
  const secondId = trackId;
  const activeRun = {
    ...run,
    expiresAt: '2035-01-01T00:00:00.000Z',
    items: [
      ...run.items,
      { ...run.items[0], id: secondId, title: 'Outra questão' },
    ],
  };
  await page.route('**/api/assessments/*/runs', (route) =>
    route.fulfill({ status: 201, json: activeRun }),
  );
  await page.route('**/api/assessment-runs/*', (route) =>
    route.fulfill({ json: activeRun }),
  );
  let writes = 0;
  await page.route('**/api/assessment-runs/*/items/*', (route) =>
    route.fulfill({
      status: ++writes === 2 ? 503 : 200,
      json: { saved: true },
    }),
  );
  await page.goto('/provas');
  page.once('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: 'Iniciar prova' }).click();
  await page
    .locator('.assessment-item')
    .nth(0)
    .getByLabel('A', { exact: true })
    .check();
  await page.getByRole('button', { name: 'Avançar sem salvar' }).click();
  await page
    .locator('.assessment-item')
    .nth(0)
    .getByLabel('B', { exact: true })
    .check();
  await page.getByRole('button', { name: 'Revisar sem salvar' }).click();
  const saveAll = page.getByRole('button', {
    name: 'Salvar todas as alterações',
  });
  await saveAll.click();
  await expect(
    page.getByText('1 de 2 questões com resposta salva'),
  ).toBeVisible();
  await expect(
    page.getByText('Alterações não salvas', { exact: true }),
  ).toHaveCount(1);
  await saveAll.click();
  await expect(
    page.getByText('2 de 2 questões com resposta salva'),
  ).toBeVisible();
  expect(writes).toBe(3);
});

test('acompanha a correção ao sair do editor e preserva as páginas do histórico', async ({
  page,
}) => {
  await mockCodingExercise(page);
  let accepted = false;
  let queued = false;
  let polling = 0;
  const base = `/api/tracks/${trackId}/activities/${activityId}/submissions`;
  const submission = {
    id: runId,
    requestKey: itemId,
    sourceCode: 'int main(void) { return 0; }',
    createdAt: new Date().toISOString(),
  };
  const event = {
    id: runId,
    kind: 'SUBMISSION',
    occurredAt: submission.createdAt,
    activityTitle: 'Exercício em correção',
    trackTitle: track.title,
    trackId,
    activityId,
  };
  await page.route(`**${base}`, (route) =>
    route.fulfill({
      json:
        route.request().method() === 'GET'
          ? []
          : { ...submission, status: 'RECORDED' },
    }),
  );
  await page.route(`**${base}/${runId}/queue`, (route) => {
    queued = true;
    return route.fulfill({ json: { ...submission, status: 'QUEUED' } });
  });
  await page.route(`**${base}/${runId}`, (route) => {
    polling += 1;
    return route.fulfill({
      json: { ...submission, status: accepted ? 'ACCEPTED' : 'QUEUED' },
    });
  });
  await page.route('**/api/progress', (route) =>
    route.fulfill({
      json: {
        xp: accepted ? 10 : 0,
        points: accepted ? 10 : 0,
        level: 1,
        completedActivityCount: accepted ? 1 : 0,
        averageActiveTimeMs: null,
        timedActivityCount: 0,
      },
    }),
  );
  let historyReads = 0;
  await page.route(/\/api\/progress\/history(?:\?.*)?$/, (route) => {
    historyReads += 1;
    const cursor = new URL(route.request().url()).searchParams.get('cursor');
    return route.fulfill({
      json: cursor
        ? {
            items: [
              {
                ...event,
                id: itemId,
                activityTitle: 'Tentativa anterior',
                status: 'WRONG_ANSWER',
              },
            ],
            nextCursor: null,
          }
        : {
            items: queued
              ? [{ ...event, status: accepted ? 'ACCEPTED' : 'QUEUED' }]
              : [],
            nextCursor: 'previous',
          },
    });
  });

  await page.goto(`/trilhas/${trackId}/atividades/${activityId}`);
  const send = page.getByRole('button', {
    name: 'Enviar para correção',
    exact: true,
  });
  await expect(send).toBeEnabled();
  expect(historyReads).toBe(0);
  await send.click();
  await expect(
    page.getByText('Tentativa na fila, aguardando correção.', { exact: true }),
  ).toBeVisible();
  await page.getByRole('link', { name: 'Desempenho', exact: true }).click();

  const progress = page.getByRole('region', { name: 'Seu progresso' });
  const history = page.getByRole('region', { name: 'Histórico de atividades' });
  await expect(progress.getByText('0 XP', { exact: true })).toBeVisible();
  await history.getByRole('button', { name: 'Carregar mais' }).click();
  await expect(
    history.getByText('Tentativa anterior', { exact: true }),
  ).toBeVisible();
  await expect.poll(() => polling).toBeGreaterThan(0);
  accepted = true;

  await expect(progress.getByText('10 XP', { exact: true })).toBeVisible();
  await expect(progress.getByText('10 pontos', { exact: true })).toBeVisible();
  await expect(
    history.getByText('Resposta correta. Atividade concluída!', {
      exact: false,
    }),
  ).toBeVisible();
  await expect(
    history.getByText('Tentativa anterior', { exact: true }),
  ).toBeVisible();
  await expect(history.getByRole('listitem')).toHaveCount(2);

  // Um acesso direto também retoma uma tentativa conhecida pelo histórico.
  accepted = false;
  await page.reload();
  await expect(progress.getByText('0 XP', { exact: true })).toBeVisible();
  await expect(
    history.getByText('Tentativa na fila, aguardando correção.', {
      exact: false,
    }),
  ).toBeVisible();
  accepted = true;
  await expect(progress.getByText('10 XP', { exact: true })).toBeVisible();
});

test('aproveita a lista da trilha entre atividades e diferencia acesso indisponível', async ({
  page,
}) => {
  const second = {
    ...activity,
    id: itemId,
    title: 'Outra questão',
    position: 2,
  };
  await mockApi(page);
  let trackReads = 0;
  await page.route(`**/api/tracks/${trackId}`, (route) => {
    trackReads += 1;
    return route.fulfill({
      json: { ...track, activities: [activity, second] },
    });
  });
  await page.route(
    `**/api/tracks/${trackId}/activities/${second.id}`,
    (route) => route.fulfill({ status: 404, json: {} }),
  );
  await page.goto('/conta');
  await page.getByRole('link', { name: 'Meu perfil' }).waitFor();
  await page.getByRole('link', { name: 'Trilhas', exact: true }).click();
  await page.getByRole('button', { name: 'Ver trilha Fundamentos C' }).click();
  await page.getByRole('button', { name: activity.title }).click();
  await page.getByRole('link', { name: 'Próxima atividade' }).click();
  await expect(page.getByRole('alert')).toContainText(
    'indisponível para seu acesso atual',
  );
  expect(trackReads).toBe(1);
  await page.goBack();
  await expect(
    page.getByRole('heading', { name: activity.title }),
  ).toBeVisible();
  expect(trackReads).toBe(1);
});
