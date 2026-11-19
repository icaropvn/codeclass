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

async function mockApi(page: Page) {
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
    };
    const body = values[path];
    await route.fulfill({
      status: body === undefined ? 404 : 200,
      json: body ?? {},
    });
  });
}

test('resposta de múltipla escolha mantém a chave ao tentar novamente', async ({
  page,
}) => {
  await mockApi(page);
  const requests: {
    requestKey: string;
    option: number;
    contentVersion: string;
  }[] = [];
  await page.route(
    `**/api/tracks/${trackId}/activities/${activityId}/answers`,
    async (route) => {
      requests.push(route.request().postDataJSON());
      await route.fulfill(
        requests.length === 1
          ? { status: 503, json: {} }
          : { status: 201, json: { id: runId, status: 'ACCEPTED' } },
      );
    },
  );
  await page.goto('/trilhas');
  await page.getByRole('button', { name: 'Carregar trilhas' }).click();
  await page.getByRole('button', { name: 'Fundamentos C' }).click();
  await page.getByRole('button', { name: 'Uma questão' }).click();
  await page.getByLabel('Segunda').check();
  await page.getByRole('button', { name: 'Enviar resposta' }).click();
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

test('prova preserva alterações locais e impede encerramento até salvar', async ({
  page,
}) => {
  await mockApi(page);
  let answer: string | undefined;
  await page.route(`**/api/assessments/${assessmentId}/runs`, (route) =>
    route.fulfill({ status: 201, json: run }),
  );
  await page.route(
    `**/api/assessment-runs/${runId}/items/${itemId}`,
    async (route) => {
      answer = route.request().postDataJSON().answer;
      await route.fulfill({ status: 200, json: { saved: true } });
    },
  );
  await page.route(`**/api/assessment-runs/${runId}/finish`, (route) =>
    route.fulfill({
      status: 201,
      json: {
        ...run,
        status: 'FINISHED',
        finishedAt: '2029-01-01T12:00:00.000Z',
        scorePercent: 100,
      },
    }),
  );
  await page.goto('/provas');
  page.once('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: 'Iniciar ou retomar' }).click();
  await page.getByLabel('B', { exact: true }).check();
  await expect(page.getByText('Alterações não salvas')).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Encerrar prova' }),
  ).toBeDisabled();
  page.once('dialog', (dialog) => dialog.dismiss());
  await page.getByRole('link', { name: 'Conta', exact: true }).click();
  await expect(page.getByLabel('B', { exact: true })).toBeChecked();
  await page.getByRole('button', { name: 'Salvar resposta' }).click();
  expect(answer).toBe('1');
  page.once('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: 'Encerrar prova' }).click();
  await expect(page.getByText('Resultado: 100%')).toBeVisible();
});

test('gestão editorial preserva o formulário em conflito e envia a revisão conhecida', async ({
  page,
}) => {
  await mockApi(page);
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
  await page.getByRole('button', { name: 'Iniciar ou retomar' }).click();
  await page.getByText('Código inicial', { exact: true }).click();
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
  await page.getByRole('link', { name: 'Trilhas', exact: true }).click();
  await expect(page).toHaveURL(/\/trilhas$/);
  await expect(
    page.getByRole('heading', { name: 'Entrar', exact: true }),
  ).toHaveCount(0);
  await page.getByRole('button', { name: 'Carregar trilhas' }).click();
  await page.getByRole('button', { name: 'Fundamentos C' }).click();
  await expect(page).toHaveURL(new RegExp(`/trilhas/${trackId}$`));
  await page.getByRole('button', { name: 'Uma questão' }).click();
  await expect(page).toHaveURL(
    new RegExp(`/trilhas/${trackId}/atividades/${activityId}$`),
  );
  await expect(page.getByRole('article')).toContainText('Escolha a resposta.');
  await page.reload();
  await expect(page.getByRole('article')).toContainText('Escolha a resposta.');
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
  await page.getByRole('link', { name: 'Provas', exact: true }).click();
  page.once('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: 'Iniciar ou retomar' }).click();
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
    page.getByRole('region', { name: 'Minhas turmas' }),
  ).toBeVisible();
});
