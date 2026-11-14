export function reviewedCActivities(starterCode: string) {
  // Reviewed defaults; existing activities are never overwritten by the seed.
  const outputOnlyNotice =
    ' A correção automática verifica a saída e não confirma a estrutura do código.';
  const approvedActivities = [
    {
      slug: 'funcoes-em-c',
      title: 'Funções em C',
      kind: 'THEORY' as const,
      position: 11,
      content:
        'Uma função reúne instruções sob um nome e pode receber parâmetros e devolver um resultado. Por exemplo, int dobro(int n) { return 2 * n; } recebe um inteiro e devolve seu dobro. A função main pode chamar dobro(4) e usar o valor retornado.\n\nExemplo completo:\n' +
        String.raw`#include <stdio.h>

int dobro(int n) {
    return 2 * n;
}

int main(void) {
    printf("%d\n", dobro(4));
    return 0;
}` +
        '\n\nO parâmetro n recebe 4, e a função retorna 8 para ser impresso por main.',
      starterCode: null,
      cases: [],
    },
    {
      slug: 'quadrado-com-funcao',
      title: 'Quadrado de um inteiro',
      kind: 'CODING' as const,
      position: 12,
      content:
        'Leia um inteiro n entre -1000 e 1000. Escreva uma função que receba esse inteiro e devolva seu quadrado; em main, use o resultado para imprimir o quadrado seguido de uma quebra de linha. Não imprima mensagens adicionais. Exemplo: entrada -3, saída 9.' +
        outputOnlyNotice,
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
        'Um vetor guarda vários valores do mesmo tipo em posições numeradas a partir de zero. A declaração int valores[5]; reserva cinco inteiros, acessíveis de valores[0] até valores[4]. Um laço pode percorrer essas posições para ler valores ou acumulá-los.\n\nExemplo completo:\n' +
        String.raw`#include <stdio.h>

int main(void) {
    int valores[3];
    for (int i = 0; i < 3; i++) {
        scanf("%d", &valores[i]);
    }
    printf("%d\n", valores[0] + valores[1] + valores[2]);
    return 0;
}` +
        '\n\nO laço lê três inteiros; seus índices vão de 0 a 2. Para 1 2 3, imprime 6.',
      starterCode: null,
      cases: [],
    },
    {
      slug: 'soma-de-vetor',
      title: 'Soma dos valores de um vetor',
      kind: 'CODING' as const,
      position: 14,
      content:
        'Leia um inteiro n entre 1 e 5 e, em seguida, n inteiros entre -1000 e 1000. Guarde os valores em um vetor e imprima a soma deles, seguida de uma quebra de linha. Não imprima mensagens adicionais. Exemplo: entrada 3 2 -1 4, saída 5.' +
        outputOnlyNotice,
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
        'Uma matriz organiza valores em linhas e colunas. Em C, int matriz[3][3]; declara uma matriz de três linhas e três colunas, com índices de 0 a 2. Na diagonal principal, os índices de linha e coluna são iguais: matriz[0][0], matriz[1][1] e matriz[2][2].\n\nExemplo completo:\n' +
        String.raw`#include <stdio.h>

int main(void) {
    int matriz[3][3];
    for (int linha = 0; linha < 3; linha++) {
        for (int coluna = 0; coluna < 3; coluna++) {
            scanf("%d", &matriz[linha][coluna]);
        }
    }
    printf("%d\n", matriz[0][0] + matriz[1][1] + matriz[2][2]);
    return 0;
}` +
        '\n\nOs dois laços percorrem as linhas e colunas. Para as linhas 1 2 3, 4 5 6 e 7 8 9, o programa imprime 15.',
      starterCode: null,
      cases: [],
    },
    {
      slug: 'diagonal-principal',
      title: 'Soma da diagonal principal',
      kind: 'CODING' as const,
      position: 16,
      content:
        'Leia nove inteiros entre -1000 e 1000, em ordem de linhas, formando uma matriz 3 por 3. Imprima a soma dos três valores da diagonal principal, seguida de uma quebra de linha. Não imprima mensagens adicionais. Exemplo: para as linhas 1 2 3, 4 5 6 e 7 8 9, a saída é 15.' +
        outputOnlyNotice,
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
        'Leia um inteiro n entre 1 e 5 e, em seguida, n inteiros entre -1000 e 1000. Guarde-os em um vetor e imprima o maior valor, seguido de uma quebra de linha. Não imprima mensagens adicionais. Exemplo: entrada 3 -5 -2 -7, saída -2.' +
        outputOnlyNotice,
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
        'Leia um inteiro n entre 1 e 5, depois n inteiros entre -1000 e 1000 e, por último, um inteiro x no mesmo intervalo. Procure x no vetor e imprima o índice da primeira ocorrência, começando em zero. Se x não estiver no vetor, imprima -1. Termine com uma quebra de linha e não imprima mensagens adicionais. Exemplo: entrada 4 8 3 8 1 8, saída 0.' +
        outputOnlyNotice,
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
        'Leia nove inteiros entre -1000 e 1000, em ordem de linhas, formando uma matriz 3 por 3. Calcule a soma de cada coluna e imprima as três somas na ordem das colunas, separadas por um espaço e seguidas de uma quebra de linha. Não imprima mensagens adicionais. Exemplo: para as linhas 1 2 3, 4 5 6 e 7 8 9, a saída é 12 15 18.' +
        outputOnlyNotice,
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
    {
      slug: 'strings-em-c',
      title: 'Strings em C',
      kind: 'THEORY' as const,
      position: 20,
      content:
        'Uma string em C é uma sequência de caracteres em um vetor char, terminada pelo caractere especial \\0. O terminador também ocupa espaço: char palavra[101] pode guardar até 100 caracteres mais o terminador. Para ler uma palavra sem espaços, scanf("%100s", palavra) limita a leitura a 100 caracteres e acrescenta o terminador. Em um laço, é possível percorrer a string até encontrar \\0.\n\nExemplo completo:\n' +
        String.raw`#include <stdio.h>

int main(void) {
    char palavra[101];
    int tamanho = 0;
    scanf("%100s", palavra);
    while (palavra[tamanho] != '\0') {
        tamanho++;
    }
    printf("%d\n", tamanho);
    return 0;
}` +
        '\n\nPara a entrada casa, o programa imprime 4 seguido de uma quebra de linha. Nesta sequência, as entradas são palavras formadas somente por letras minúsculas sem acentos; a leitura de linhas com espaços pode ser tratada em outro conteúdo.',
      starterCode: null,
      cases: [],
    },
    {
      slug: 'tamanho-da-palavra',
      title: 'Tamanho da palavra',
      kind: 'CODING' as const,
      position: 21,
      content:
        'Leia uma palavra de 1 a 100 letras minúsculas sem acentos. Imprima quantas letras ela possui, seguidas de uma quebra de linha. Não imprima mensagens adicionais. Exemplo: entrada casa, saída 4.' +
        outputOnlyNotice,
      starterCode,
      cases: [
        { stdin: 'casa\n', expectedOutput: '4\n' },
        { stdin: 'a\n', expectedOutput: '1\n' },
        { stdin: 'programacao\n', expectedOutput: '11\n' },
        { stdin: `${'a'.repeat(100)}\n`, expectedOutput: '100\n' },
      ],
    },
    {
      slug: 'contar-vogais',
      title: 'Contar vogais',
      kind: 'CODING' as const,
      position: 22,
      content:
        'Leia uma palavra de 1 a 100 letras minúsculas sem acentos. Conte quantas letras são vogais (a, e, i, o ou u) e imprima o total seguido de uma quebra de linha. Não imprima mensagens adicionais. Exemplo: entrada banana, saída 3.' +
        outputOnlyNotice,
      starterCode,
      cases: [
        { stdin: 'banana\n', expectedOutput: '3\n' },
        { stdin: 'rhythm\n', expectedOutput: '0\n' },
        { stdin: 'aeiou\n', expectedOutput: '5\n' },
        { stdin: `${'a'.repeat(100)}\n`, expectedOutput: '100\n' },
      ],
    },
    {
      slug: 'palavra-invertida',
      title: 'Palavra invertida',
      kind: 'CODING' as const,
      position: 23,
      content:
        'Leia uma palavra de 1 a 100 letras minúsculas sem acentos. Imprima suas letras na ordem inversa, seguidas de uma quebra de linha. Não imprima mensagens adicionais. Exemplo: entrada casa, saída asac.' +
        outputOnlyNotice,
      starterCode,
      cases: [
        { stdin: 'casa\n', expectedOutput: 'asac\n' },
        { stdin: 'a\n', expectedOutput: 'a\n' },
        { stdin: 'arara\n', expectedOutput: 'arara\n' },
        {
          stdin: `${'a'.repeat(99)}b\n`,
          expectedOutput: `b${'a'.repeat(99)}\n`,
        },
      ],
    },
  ];
  return approvedActivities;
}
