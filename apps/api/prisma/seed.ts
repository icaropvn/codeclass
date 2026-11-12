import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client';
import { readEnvironment } from '../src/platform/config/environment';

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: readEnvironment().databaseUrl }),
});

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
    await prisma.activity.upsert({
      where: { trackId_slug: { trackId: track.id, slug: activity.slug } },
      create: { ...activity, trackId: track.id, published: true },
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

  // Unpublished until the statements, examples and test cases receive review.
  const draftActivities = [
    {
      slug: 'funcoes-em-c',
      title: 'Funções em C',
      kind: 'THEORY' as const,
      position: 11,
      content:
        'Uma função reúne instruções sob um nome e pode receber parâmetros e devolver um resultado. Por exemplo, int dobro(int n) { return 2 * n; } recebe um inteiro e devolve seu dobro. A função main pode chamar dobro(4) e usar o valor retornado.',
      starterCode: null,
      cases: [],
    },
    {
      slug: 'quadrado-com-funcao',
      title: 'Quadrado de um inteiro',
      kind: 'CODING' as const,
      position: 12,
      content:
        'Leia um inteiro n entre -1000 e 1000. Escreva uma função que receba esse inteiro e devolva seu quadrado; em main, use o resultado para imprimir o quadrado seguido de uma quebra de linha. Não imprima mensagens adicionais. Exemplo: entrada -3, saída 9.',
      starterCode,
      cases: [
        { stdin: '-3\n', expectedOutput: '9\n' },
        { stdin: '0\n', expectedOutput: '0\n' },
        { stdin: '7\n', expectedOutput: '49\n' },
        { stdin: '-1000\n', expectedOutput: '1000000\n' },
      ],
    },
    {
      slug: 'vetores-em-c',
      title: 'Vetores em C',
      kind: 'THEORY' as const,
      position: 13,
      content:
        'Um vetor guarda vários valores do mesmo tipo em posições numeradas a partir de zero. A declaração int valores[5]; reserva cinco inteiros, acessíveis de valores[0] até valores[4]. Um laço pode percorrer essas posições para ler valores ou acumulá-los.',
      starterCode: null,
      cases: [],
    },
    {
      slug: 'soma-de-vetor',
      title: 'Soma dos valores de um vetor',
      kind: 'CODING' as const,
      position: 14,
      content:
        'Leia um inteiro n entre 1 e 5 e, em seguida, n inteiros entre -1000 e 1000. Guarde os valores em um vetor e imprima a soma deles, seguida de uma quebra de linha. Não imprima mensagens adicionais. Exemplo: entrada 3 2 -1 4, saída 5.',
      starterCode,
      cases: [
        { stdin: '3\n2 -1 4\n', expectedOutput: '5\n' },
        { stdin: '1\n-8\n', expectedOutput: '-8\n' },
        { stdin: '5\n1 2 3 4 5\n', expectedOutput: '15\n' },
        { stdin: '4\n-2 2 0 0\n', expectedOutput: '0\n' },
      ],
    },
    {
      slug: 'matrizes-em-c',
      title: 'Matrizes em C',
      kind: 'THEORY' as const,
      position: 15,
      content:
        'Uma matriz organiza valores em linhas e colunas. Em C, int matriz[3][3]; declara uma matriz de três linhas e três colunas, com índices de 0 a 2. Na diagonal principal, os índices de linha e coluna são iguais: matriz[0][0], matriz[1][1] e matriz[2][2].',
      starterCode: null,
      cases: [],
    },
    {
      slug: 'diagonal-principal',
      title: 'Soma da diagonal principal',
      kind: 'CODING' as const,
      position: 16,
      content:
        'Leia nove inteiros entre -1000 e 1000, em ordem de linhas, formando uma matriz 3 por 3. Imprima a soma dos três valores da diagonal principal, seguida de uma quebra de linha. Não imprima mensagens adicionais. Exemplo: para as linhas 1 2 3, 4 5 6 e 7 8 9, a saída é 15.',
      starterCode,
      cases: [
        { stdin: '1 2 3\n4 5 6\n7 8 9\n', expectedOutput: '15\n' },
        { stdin: '-1 9 8\n7 0 6\n5 4 -3\n', expectedOutput: '-4\n' },
        { stdin: '0 1 0\n1 0 1\n0 1 0\n', expectedOutput: '0\n' },
        { stdin: '1000 0 0\n0 1000 0\n0 0 1000\n', expectedOutput: '3000\n' },
      ],
    },
    {
      slug: 'maior-valor-vetor',
      title: 'Maior valor de um vetor',
      kind: 'CODING' as const,
      position: 17,
      content:
        'Leia um inteiro n entre 1 e 5 e, em seguida, n inteiros entre -1000 e 1000. Guarde-os em um vetor e imprima o maior valor, seguido de uma quebra de linha. Não imprima mensagens adicionais. Exemplo: entrada 3 -5 -2 -7, saída -2.',
      starterCode,
      cases: [
        { stdin: '3\n-5 -2 -7\n', expectedOutput: '-2\n' },
        { stdin: '1\n-1000\n', expectedOutput: '-1000\n' },
        { stdin: '5\n0 1000 4 1000 -1\n', expectedOutput: '1000\n' },
        { stdin: '4\n5 5 5 5\n', expectedOutput: '5\n' },
      ],
    },
    {
      slug: 'busca-linear-vetor',
      title: 'Busca em um vetor',
      kind: 'CODING' as const,
      position: 18,
      content:
        'Leia um inteiro n entre 1 e 5, depois n inteiros entre -1000 e 1000 e, por último, um inteiro x no mesmo intervalo. Procure x no vetor e imprima o índice da primeira ocorrência, começando em zero. Se x não estiver no vetor, imprima -1. Termine com uma quebra de linha e não imprima mensagens adicionais. Exemplo: entrada 4 8 3 8 1 8, saída 0.',
      starterCode,
      cases: [
        { stdin: '4\n8 3 8 1\n8\n', expectedOutput: '0\n' },
        { stdin: '3\n4 6 9\n9\n', expectedOutput: '2\n' },
        { stdin: '1\n-1000\n1000\n', expectedOutput: '-1\n' },
        { stdin: '5\n0 -2 7 -2 4\n-2\n', expectedOutput: '1\n' },
      ],
    },
    {
      slug: 'soma-colunas-matriz',
      title: 'Soma das colunas de uma matriz',
      kind: 'CODING' as const,
      position: 19,
      content:
        'Leia nove inteiros entre -1000 e 1000, em ordem de linhas, formando uma matriz 3 por 3. Calcule a soma de cada coluna e imprima as três somas na ordem das colunas, separadas por um espaço e seguidas de uma quebra de linha. Não imprima mensagens adicionais. Exemplo: para as linhas 1 2 3, 4 5 6 e 7 8 9, a saída é 12 15 18.',
      starterCode,
      cases: [
        { stdin: '1 2 3\n4 5 6\n7 8 9\n', expectedOutput: '12 15 18\n' },
        { stdin: '-1 2 0\n3 -4 5\n0 6 -7\n', expectedOutput: '2 4 -2\n' },
        { stdin: '0 0 0\n0 0 0\n0 0 0\n', expectedOutput: '0 0 0\n' },
        {
          stdin: '1000 -1000 0\n1000 -1000 0\n1000 -1000 0\n',
          expectedOutput: '3000 -3000 0\n',
        },
      ],
    },
  ];
  for (const { cases, ...activity } of draftActivities) {
    await prisma.activity.upsert({
      where: { trackId_slug: { trackId: track.id, slug: activity.slug } },
      create: {
        ...activity,
        trackId: track.id,
        published: false,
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
