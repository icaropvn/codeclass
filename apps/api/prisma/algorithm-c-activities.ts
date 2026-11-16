export function algorithmCActivities(starterCode: string) {
  return [
    {
      slug: 'recursao-em-c',
      title: 'Recursão',
      kind: 'THEORY' as const,
      position: 39,
      content:
        'Uma função recursiva chama a si mesma para resolver uma parte menor de um\nproblema. Ela precisa de um caso-base, que termina as chamadas, e de um\npasso que aproxime o problema desse caso. Para n inteiro não negativo, o\nfatorial é o produto dos inteiros de 1 até n; por definição, 0! é 1.\n\n#include <stdio.h>\n\nint fatorial(int n) {\n    if (n == 0) {\n        return 1;\n    }\n    return n * fatorial(n - 1);\n}\n\nint main(void) {\n    printf("%d\\n", fatorial(4));\n    return 0;\n}\n\nO programa imprime 24 e uma quebra de linha. O exemplo usa apenas valores\npequenos; para entradas grandes, o resultado pode ultrapassar o limite de int\ne muitas chamadas podem esgotar a pilha.\n',
      starterCode: null,
      cases: [],
      published: true,
    },
    {
      slug: 'fatorial-de-um-inteiro',
      title: 'Fatorial de um inteiro',
      kind: 'CODING' as const,
      position: 40,
      content:
        'Leia um inteiro n entre 0 e 10, inclusive. Calcule seu fatorial e imprima o\nresultado seguido de uma quebra de linha. Não imprima mensagens adicionais.\nComo prática, tente resolver usando uma função recursiva. Exemplo: entrada 4,\nsaída 24. A correção verifica a saída e não exige o algoritmo sugerido.',
      starterCode: starterCode,
      cases: [
        {
          stdin: '4\n',
          expectedOutput: '24\n',
        },
        {
          stdin: '0\n',
          expectedOutput: '1\n',
        },
        {
          stdin: '1\n',
          expectedOutput: '1\n',
        },
        {
          stdin: '5\n',
          expectedOutput: '120\n',
        },
        {
          stdin: '10\n',
          expectedOutput: '3628800\n',
        },
      ],
      published: true,
    },
    {
      slug: 'ordenacao-por-selecao',
      title: 'Ordenação por seleção',
      kind: 'THEORY' as const,
      position: 41,
      content:
        'Ordenar em ordem crescente é organizar os valores do menor para o maior.\nNa ordenação por seleção, para cada posição do vetor, procuramos o menor valor\ndo trecho ainda não ordenado e o trocamos com o valor daquela posição. Se houver\nvalores iguais, eles continuam no vetor. Por exemplo, a sequência 4 2 3\npassa a 2 4 3 após a primeira troca e a 2 3 4 após a segunda.\n\n#include <stdio.h>\n\nint main(void) {\n    int valores[] = {4, 2, 3};\n    for (int i = 0; i < 3; i++) {\n        int menor = i;\n        for (int j = i + 1; j < 3; j++) {\n            if (valores[j] < valores[menor]) {\n                menor = j;\n            }\n        }\n        int temporario = valores[i];\n        valores[i] = valores[menor];\n        valores[menor] = temporario;\n    }\n    printf("%d %d %d\\n", valores[0], valores[1], valores[2]);\n    return 0;\n}\n\nO programa imprime 2 3 4 e uma quebra de linha. Neste algoritmo, as\ncomparações crescem aproximadamente com o quadrado da quantidade de valores;\nele é útil para estudar, mas pode ser lento em vetores grandes.\n',
      starterCode: null,
      cases: [],
      published: true,
    },
    {
      slug: 'ordenar-valores',
      title: 'Ordenar valores',
      kind: 'CODING' as const,
      position: 42,
      content:
        'Leia um inteiro n entre 1 e 10, inclusive, e depois n inteiros entre -1000\ne 1000, inclusive. Imprima os valores em ordem crescente, preservando as\nrepetições, separados por um único espaço e seguidos de uma quebra de linha.\nNão imprima espaço após o último valor nem mensagens adicionais. Como prática,\ntente usar ordenação por seleção. Exemplo: entrada 4 3 -1 3 0, saída\n-1 0 3 3. A correção verifica a saída e não exige o algoritmo sugerido.',
      starterCode: starterCode,
      cases: [
        {
          stdin: '4\n3 -1 3 0\n',
          expectedOutput: '-1 0 3 3\n',
        },
        {
          stdin: '1\n-1000\n',
          expectedOutput: '-1000\n',
        },
        {
          stdin: '5\n5 4 3 2 1\n',
          expectedOutput: '1 2 3 4 5\n',
        },
        {
          stdin: '4\n7 7 7 7\n',
          expectedOutput: '7 7 7 7\n',
        },
        {
          stdin: '5\n-1000 0 1000 -1000 1000\n',
          expectedOutput: '-1000 -1000 0 1000 1000\n',
        },
        {
          stdin: '10\n9 8 7 6 5 4 3 2 1 0\n',
          expectedOutput: '0 1 2 3 4 5 6 7 8 9\n',
        },
      ],
      published: true,
    },
    {
      slug: 'busca-binaria',
      title: 'Busca binária',
      kind: 'THEORY' as const,
      position: 43,
      content:
        'A busca binária procura um valor em um vetor já ordenado. Compare o alvo\ncom o valor do meio: se forem iguais, ele foi encontrado; se o alvo for menor,\ncontinue na metade à esquerda; se for maior, continue na metade à direita.\nQuando o intervalo de busca fica vazio, o alvo não existe no vetor. Cada\ncomparação reduz aproximadamente pela metade a quantidade de posições restantes.\n\nNo vetor 2 5 8 11 14, procurar 11 começa pelo valor 8. Como 11 é maior,\no próximo intervalo contém 11 14; uma próxima comparação pode encontrar 11.\nOs índices começam em zero, portanto seu índice é 3. Para simplificar o\nexercício, os valores do vetor não se repetem.\n',
      starterCode: null,
      cases: [],
      published: true,
    },
    {
      slug: 'buscar-em-vetor-ordenado',
      title: 'Buscar em vetor ordenado',
      kind: 'CODING' as const,
      position: 44,
      content:
        'Leia um inteiro n entre 1 e 10, inclusive, depois n inteiros distintos em\nordem crescente e, por último, um inteiro x. Todos os valores do vetor e\nx estão entre -1000 e 1000, inclusive. Imprima o índice de x, começando em\nzero, ou -1 se ele não estiver no vetor. Termine com uma quebra de linha e\nnão imprima mensagens adicionais. Como prática, tente usar busca binária.\nExemplo: entrada 5 2 5 8 11 14 11, saída 3. A correção verifica a saída e não exige o algoritmo sugerido.',
      starterCode: starterCode,
      cases: [
        {
          stdin: '5\n2 5 8 11 14\n11\n',
          expectedOutput: '3\n',
        },
        {
          stdin: '1\n-1000\n-1000\n',
          expectedOutput: '0\n',
        },
        {
          stdin: '1\n-1000\n1000\n',
          expectedOutput: '-1\n',
        },
        {
          stdin: '4\n-5 0 4 9\n-5\n',
          expectedOutput: '0\n',
        },
        {
          stdin: '4\n-5 0 4 9\n9\n',
          expectedOutput: '3\n',
        },
        {
          stdin: '4\n-5 0 4 9\n3\n',
          expectedOutput: '-1\n',
        },
      ],
      published: true,
    },
  ];
}
