import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client';
import { readEnvironment } from '../src/platform/config/environment';
import { reviewedCActivities } from './reviewed-c-activities';
import { furtherReviewedCActivities } from './further-reviewed-c-activities';
import { fundamentalsCActivities } from './fundamentals-c-activities';
import { algorithmCActivities } from './algorithm-c-activities';
import { subjectCTracks } from './subject-c-tracks';
import { curriculumDrafts, draftActivities } from './curriculum-drafts';

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: readEnvironment().databaseUrl }),
});

function initialVersion(
  activity: { title: string; content: string; starterCode: string | null },
  cases: { stdin: string; expectedOutput: string }[],
) {
  return {
    create: {
      number: 1,
      change: 'BASELINE' as const,
      title: activity.title,
      content: activity.content,
      starterCode: activity.starterCode,
      gradingRevision: cases.length ? 1 : null,
      testCases: cases.map((item, index) => ({ ...item, position: index + 1 })),
    },
  };
}

async function seed() {
  const track = await prisma.learningTrack.upsert({
    where: { slug: 'introducao-a-c' },
    create: {
      slug: 'introducao-a-c',
      title: 'Introdução à linguagem C',
      description:
        'Primeiros passos: estrutura de um programa e saída de texto.',
      position: 1,
      published: true,
    },
    update: {},
  });
  const activities = [
    {
      slug: 'primeiro-programa',
      title: 'Estrutura de um programa',
      kind: 'THEORY' as const,
      position: 1,
      content:
        'Um programa em C começa sua execução pela função main. A diretiva #include <stdio.h> disponibiliza funções de entrada e saída, como printf. O comando return 0 indica que o programa terminou com sucesso.',
      starterCode: null,
    },
    {
      slug: 'ola-mundo',
      title: 'Olá, mundo!',
      kind: 'CODING' as const,
      position: 2,
      content:
        'Escreva um programa em C que imprima Olá, mundo! seguido de uma quebra de linha. Use a função printf da biblioteca stdio.h.',
      starterCode:
        '#include <stdio.h>\n\nint main(void) {\n    \n    return 0;\n}\n',
    },
  ];
  for (const activity of activities) {
    const cases =
      activity.slug === 'ola-mundo'
        ? [{ stdin: '', expectedOutput: 'Olá, mundo!\n' }]
        : [];
    await prisma.activity.upsert({
      where: { trackId_slug: { trackId: track.id, slug: activity.slug } },
      create: {
        ...activity,
        trackId: track.id,
        published: true,
        versions: initialVersion(activity, cases),
        ...(cases.length
          ? {
              gradingRevision: 1,
              testCases: {
                create: cases.map((item, index) => ({
                  ...item,
                  revision: 1,
                  position: index + 1,
                })),
              },
            }
          : {}),
      },
      update: {},
    });
  }

  const starterCode =
    '#include <stdio.h>\n\nint main(void) {\n    \n    return 0;\n}\n';
  const additionalActivities = [
    {
      slug: 'variaveis-inteiras',
      title: 'Variáveis inteiras',
      kind: 'THEORY' as const,
      position: 3,
      content:
        'Uma variável guarda um valor que pode ser usado durante a execução. Em C, int representa números inteiros; por exemplo, int quantidade = 3; declara e inicializa uma variável. Para mostrar um inteiro com printf, use o formato %d.',
      starterCode: null,
      cases: [],
    },
    {
      slug: 'dobro-de-um-inteiro',
      title: 'Dobro de um inteiro',
      kind: 'CODING' as const,
      position: 4,
      content:
        'Leia um número inteiro n entre -1000 e 1000 e imprima o dobro desse número, seguido de uma quebra de linha. A entrada contém apenas n. Não imprima mensagens adicionais.',
      starterCode,
      cases: [
        { stdin: '7\n', expectedOutput: '14\n' },
        { stdin: '-4\n', expectedOutput: '-8\n' },
        { stdin: '0\n', expectedOutput: '0\n' },
      ],
    },
    {
      slug: 'entrada-e-saida',
      title: 'Entrada e saída de inteiros',
      kind: 'THEORY' as const,
      position: 5,
      content:
        'A função scanf lê valores da entrada. Para ler um inteiro em uma variável n, use scanf("%d", &n); o & informa onde guardar o valor. printf("%d\\n", n); apresenta o inteiro e avança para a próxima linha.',
      starterCode: null,
      cases: [],
    },
    {
      slug: 'soma-de-dois-inteiros',
      title: 'Soma de dois inteiros',
      kind: 'CODING' as const,
      position: 6,
      content:
        'Leia dois números inteiros a e b, cada um entre -1000 e 1000, separados por espaço. Imprima a soma dos dois, seguida de uma quebra de linha. Não imprima mensagens adicionais.',
      starterCode,
      cases: [
        { stdin: '4 7\n', expectedOutput: '11\n' },
        { stdin: '-5 2\n', expectedOutput: '-3\n' },
        { stdin: '0 0\n', expectedOutput: '0\n' },
      ],
    },
    {
      slug: 'condicoes-if-else',
      title: 'Decisões com if e else',
      kind: 'THEORY' as const,
      position: 7,
      content:
        'A estrutura if executa um bloco quando uma condição é verdadeira; else pode executar outro bloco quando ela é falsa. O operador % calcula o resto da divisão inteira. Se n % 2 for igual a zero, n é par.',
      starterCode: null,
      cases: [],
    },
    {
      slug: 'par-ou-impar',
      title: 'Par ou ímpar',
      kind: 'CODING' as const,
      position: 8,
      content:
        'Leia um número inteiro n entre -1000 e 1000. Se ele for par, imprima PAR; caso contrário, imprima IMPAR. Use letras maiúsculas, sem acento, e termine a saída com uma quebra de linha. Não imprima mensagens adicionais.',
      starterCode,
      cases: [
        { stdin: '0\n', expectedOutput: 'PAR\n' },
        { stdin: '18\n', expectedOutput: 'PAR\n' },
        { stdin: '7\n', expectedOutput: 'IMPAR\n' },
        { stdin: '-3\n', expectedOutput: 'IMPAR\n' },
      ],
    },
    {
      slug: 'repeticao-com-for',
      title: 'Repetição com for',
      kind: 'THEORY' as const,
      position: 9,
      content:
        'Um laço for repete um bloco enquanto uma condição for verdadeira. Por exemplo, for (int i = 1; i <= n; i++) percorre os inteiros de 1 até n. Uma variável acumuladora pode guardar a soma dos valores visitados.',
      starterCode: null,
      cases: [],
    },
    {
      slug: 'soma-de-1-ate-n',
      title: 'Soma de 1 até n',
      kind: 'CODING' as const,
      position: 10,
      content:
        'Leia um número inteiro n entre 1 e 20. Imprima a soma dos inteiros de 1 até n, incluindo n, seguida de uma quebra de linha. Não imprima mensagens adicionais.',
      starterCode,
      cases: [
        { stdin: '1\n', expectedOutput: '1\n' },
        { stdin: '5\n', expectedOutput: '15\n' },
        { stdin: '10\n', expectedOutput: '55\n' },
        { stdin: '20\n', expectedOutput: '210\n' },
      ],
    },
  ];
  for (const { cases, ...activity } of additionalActivities) {
    await prisma.activity.upsert({
      where: { trackId_slug: { trackId: track.id, slug: activity.slug } },
      create: {
        ...activity,
        trackId: track.id,
        published: true,
        versions: initialVersion(activity, cases),
        ...(activity.kind === 'CODING'
          ? {
              gradingRevision: 1,
              testCases: {
                create: cases.map((item, index) => ({
                  ...item,
                  revision: 1,
                  position: index + 1,
                })),
              },
            }
          : {}),
      },
      update: {},
    });
  }

  for (const { cases, ...activity } of [
    ...reviewedCActivities(starterCode).map((item) => ({
      ...item,
      published: true,
    })),
    ...furtherReviewedCActivities(starterCode),
    ...fundamentalsCActivities(starterCode),
    ...algorithmCActivities(starterCode),
  ]) {
    await prisma.activity.upsert({
      where: { trackId_slug: { trackId: track.id, slug: activity.slug } },
      create: {
        ...activity,
        trackId: track.id,
        versions: initialVersion(activity, cases),
        ...(activity.kind === 'CODING'
          ? {
              gradingRevision: 1,
              testCases: {
                create: cases.map((item, index) => ({
                  ...item,
                  revision: 1,
                  position: index + 1,
                })),
              },
            }
          : {}),
      },
      update: {},
    });
  }

  // Add new subject tracks without changing existing editorial content or positions.
  for (const { activities: subjectActivities, ...subject } of subjectCTracks) {
    await prisma.$transaction(async (tx) => {
      const existing = await tx.learningTrack.findUnique({
        where: { slug: subject.slug },
        select: { id: true },
      });
      const subjectTrack =
        existing ??
        (await tx.learningTrack.create({
          data: {
            ...subject,
            position:
              ((await tx.learningTrack.aggregate({ _max: { position: true } }))
                ._max.position ?? 0) + 1,
            published: true,
          },
          select: { id: true },
        }));
      for (const { cases: readonlyCases, ...activity } of subjectActivities) {
        const cases = [...readonlyCases];
        await tx.activity.upsert({
          where: {
            trackId_slug: { trackId: subjectTrack.id, slug: activity.slug },
          },
          create: {
            ...activity,
            trackId: subjectTrack.id,
            published: true,
            versions: initialVersion(activity, cases),
            ...(activity.kind === 'CODING'
              ? {
                  gradingRevision: 1,
                  testCases: {
                    create: cases.map((item, index) => ({
                      ...item,
                      revision: 1,
                      position: index + 1,
                    })),
                  },
                }
              : {}),
          },
          update: {},
        });
      }
    });
  }

  // Approved content is created without overwriting existing editorial changes.
  for (const draft of curriculumDrafts) {
    await prisma.$transaction(
      async (tx) => {
        const existing = await tx.learningTrack.findUnique({
          where: { slug: draft.slug },
          select: { id: true },
        });
        const target =
          existing ??
          (await tx.learningTrack.create({
            data: {
              slug: draft.slug,
              title: draft.title,
              description: draft.description,
              topic: draft.title,
              difficulty: draft.difficulty,
              position:
                ((
                  await tx.learningTrack.aggregate({ _max: { position: true } })
                )._max.position ?? 0) + 1,
              published: true,
            },
            select: { id: true },
          }));
        let position =
          (
            await tx.activity.aggregate({
              where: { trackId: target.id },
              _max: { position: true },
            })
          )._max.position ?? 0;
        for (const activity of draftActivities(draft)) {
          const found = await tx.activity.findUnique({
            where: {
              trackId_slug: { trackId: target.id, slug: activity.slug },
            },
            select: { id: true },
          });
          if (found) continue;
          await tx.activity.create({
            data: {
              ...activity,
              trackId: target.id,
              position: ++position,
              published: true,
              versions: {
                create: {
                  number: 1,
                  change: 'BASELINE',
                  title: activity.title,
                  content: activity.content,
                  starterCode: null,
                  gradingRevision: null,
                  choiceOptions: activity.choiceOptions,
                  correctOption: activity.correctOption,
                  testCases: [],
                },
              },
            },
          });
        }
      },
      { timeout: 30_000 },
    );
  }

  // Only attach the pilot case to the unchanged seeded exercise. Existing
  // editorial changes or an existing evaluation revision are left intact.
  const pilot = activities.find((activity) => activity.slug === 'ola-mundo')!;
  await prisma.$transaction(async (tx) => {
    const activity = await tx.activity.findUnique({
      where: { trackId_slug: { trackId: track.id, slug: pilot.slug } },
      select: { id: true, content: true, kind: true, gradingRevision: true },
    });
    if (
      !activity ||
      activity.content !== pilot.content ||
      activity.kind !== 'CODING' ||
      activity.gradingRevision !== null
    )
      return;

    if (await tx.activityVersion.count({ where: { activityId: activity.id } }))
      return;

    const testCase = await tx.activityTestCase.upsert({
      where: {
        activityId_revision_position: {
          activityId: activity.id,
          revision: 1,
          position: 1,
        },
      },
      create: {
        activityId: activity.id,
        revision: 1,
        position: 1,
        stdin: '',
        expectedOutput: 'Olá, mundo!\n',
      },
      update: {},
    });
    const count = await tx.activityTestCase.count({
      where: { activityId: activity.id, revision: 1 },
    });
    if (
      count !== 1 ||
      testCase.stdin !== '' ||
      testCase.expectedOutput !== 'Olá, mundo!\n'
    )
      return;
    await tx.activity.updateMany({
      where: {
        id: activity.id,
        kind: 'CODING',
        content: pilot.content,
        gradingRevision: null,
      },
      data: { gradingRevision: 1 },
    });
  });
}

void seed()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
