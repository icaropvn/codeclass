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
}

void seed()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
