export function fundamentalsCActivities(starterCode: string) {
  const outputOnlyNotice =
    ' A correção automática verifica a saída e não confirma a estrutura do código.';
  return [
    {
      slug: 'repeticao-com-while',
      title: 'Repetição com while',
      kind: 'THEORY' as const,
      position: 33,
      content:
        'while repete um bloco enquanto sua condição for verdadeira. A condição é verificada antes de cada repetição; portanto, o bloco pode não ser executado. É importante alterar algum valor usado na condição para que o laço termine.\n\nExemplo completo:\n' +
        String.raw`#include <stdio.h>

int main(void) {
    int numero = 1;
    while (numero <= 3) {
        printf("%d\n", numero);
        numero++;
    }
    return 0;
}` +
        '\n\nO programa imprime 1, 2 e 3, cada número em uma linha.',
      starterCode: null,
      cases: [],
      published: true,
    },
    {
      slug: 'soma-ate-sentinela',
      title: 'Soma até o sentinela',
      kind: 'CODING' as const,
      position: 34,
      content:
        'Leia de zero a dez inteiros entre 0 e 1000, seguidos pelo valor -1. Imprima a soma dos valores anteriores a -1, seguida de quebra de linha. O sentinela não entra na soma. Não imprima mensagens adicionais. Exemplo: entrada 4 0 3 -1, saída 7. Use um laço while para processar os valores.' +
        outputOnlyNotice,
      starterCode,
      cases: [
        { stdin: '4 0 3 -1\n', expectedOutput: '7\n' },
        { stdin: '-1\n', expectedOutput: '0\n' },
        { stdin: '0 -1\n', expectedOutput: '0\n' },
        {
          stdin: '1000 1000 1000 1000 1000 1000 1000 1000 1000 1000 -1\n',
          expectedOutput: '10000\n',
        },
      ],
      published: true,
    },
    {
      slug: 'operadores-logicos',
      title: 'Operadores lógicos',
      kind: 'THEORY' as const,
      position: 35,
      content:
        'Em C, && significa “e”: o resultado é verdadeiro quando as duas condições são verdadeiras. || significa “ou”: basta uma condição verdadeira. ! inverte uma condição. Por exemplo, idade >= 0 && idade <= 120 verifica se uma idade está no intervalo de 0 a 120, incluindo as duas extremidades.\n\nPara identificar ano bissexto no calendário gregoriano, o ano deve ser divisível por 400 ou ser divisível por 4 e não ser divisível por 100. Em C, ano % 4 == 0 verifica se a divisão por 4 tem resto zero. Parênteses ajudam a explicitar como combinar as condições.',
      starterCode: null,
      cases: [],
      published: true,
    },
    {
      slug: 'ano-bissexto',
      title: 'Ano bissexto',
      kind: 'CODING' as const,
      position: 36,
      content:
        'Leia um inteiro entre 1 e 9999, representando um ano do calendário gregoriano. Imprima SIM se o ano for bissexto ou NAO caso contrário, seguido de quebra de linha. Não imprima mensagens adicionais. Exemplo: entrada 2000, saída SIM. Use operadores lógicos para combinar as condições.' +
        outputOnlyNotice,
      starterCode,
      cases: [
        { stdin: '2000\n', expectedOutput: 'SIM\n' },
        { stdin: '1900\n', expectedOutput: 'NAO\n' },
        { stdin: '2024\n', expectedOutput: 'SIM\n' },
        { stdin: '2023\n', expectedOutput: 'NAO\n' },
        { stdin: '1\n', expectedOutput: 'NAO\n' },
      ],
      published: true,
    },
    {
      slug: 'verificar-leitura',
      title: 'Verificar a leitura',
      kind: 'THEORY' as const,
      position: 37,
      content:
        'scanf devolve a quantidade de valores que conseguiu ler e atribuir. Ao usar scanf("%d", &numero), o resultado 1 indica que um inteiro foi lido. Se a leitura falhar, não use numero como se tivesse recebido um valor. Depois de verificar a leitura, também é possível conferir se o valor está no intervalo esperado. Neste exemplo, o programa faz apenas uma tentativa de leitura.\n\nExemplo completo:\n' +
        String.raw`#include <stdio.h>

int main(void) {
    int numero;
    if (scanf("%d", &numero) == 1) {
        printf("%d\n", numero);
    } else {
        printf("ERRO\n");
    }
    return 0;
}`,
      starterCode: null,
      cases: [],
      published: true,
    },
    {
      slug: 'verificar-idade',
      title: 'Verificar idade',
      kind: 'CODING' as const,
      position: 38,
      content:
        'A entrada contém um único valor: um inteiro entre -1000 e 1000 ou a palavra erro. Tente ler um inteiro. Se a leitura tiver sucesso e o número estiver entre 0 e 120, inclusive, imprima VALIDA; caso contrário, imprima INVALIDA. Em ambos os casos, termine com quebra de linha e não imprima mensagens adicionais. Exemplo: entrada 18, saída VALIDA. Não é necessário pedir uma nova entrada. Use o retorno de scanf antes de verificar o intervalo.' +
        outputOnlyNotice,
      starterCode,
      cases: [
        { stdin: '18\n', expectedOutput: 'VALIDA\n' },
        { stdin: '0\n', expectedOutput: 'VALIDA\n' },
        { stdin: '120\n', expectedOutput: 'VALIDA\n' },
        { stdin: '-1\n', expectedOutput: 'INVALIDA\n' },
        { stdin: '121\n', expectedOutput: 'INVALIDA\n' },
        { stdin: 'erro\n', expectedOutput: 'INVALIDA\n' },
      ],
      published: true,
    },
  ];
}
