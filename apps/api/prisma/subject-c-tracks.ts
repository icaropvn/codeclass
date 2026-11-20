export const subjectCTracks = [
  {
    slug: 'memoria-dinamica-em-c',
    title: 'Memória dinâmica em C',
    description:
      'Aprenda a reservar, usar e liberar memória para vetores em C.',
    topic: 'Memória dinâmica em C',
    difficulty: 'INTERMEDIATE',
    activities: [
      {
        slug: 'reservar-e-liberar-memoria',
        title: 'Reservar e liberar memória',
        kind: 'THEORY',
        position: 1,
        content:
          'malloc, declarada em stdlib.h, reserva uma quantidade de bytes e devolve um\nponteiro para a região ou NULL em caso de falha. sizeof *valores informa o\ntamanho de cada elemento; free(valores) libera a região quando ela não é mais\nnecessária. Depois de liberar, não acesse a região pelo ponteiro.\n\n#include <stdio.h>\n#include <stdlib.h>\n\nint main(void) {\n    int *valores = malloc(3 * sizeof *valores);\n    if (valores == NULL) return 1;\n    valores[0] = 4;\n    valores[1] = 7;\n    valores[2] = 9;\n    printf("%d\\n", valores[1]);\n    free(valores);\n    return 0;\n}\n\n\nA saída é 7 seguida de uma quebra de linha. A memória recém-reservada não é\ninicializada: atribua valores antes de lê-los.',
        starterCode: null,
        cases: [],
      },
      {
        slug: 'valores-em-ordem-inversa',
        title: 'Valores em ordem inversa',
        kind: 'CODING',
        position: 2,
        content:
          'Leia um inteiro n entre 1 e 100, inclusive, e em seguida n inteiros entre\n-1000 e 1000. Imprima os valores na ordem inversa à leitura, separados por um\núnico espaço, sem espaço depois do último e com quebra de linha ao final. Não\nimprima mensagens adicionais. Como prática, reserve o vetor dinamicamente,\nverifique a alocação e libere a memória. Se a alocação falhar, encerre o\nprograma com código diferente de zero. Exemplo: entrada 4 2 -1 5 8, saída\n8 5 -1 2.\n\nA correção verifica a saída e não exige a técnica sugerida.',
        starterCode:
          '#include <stdio.h>\n#include <stdlib.h>\n\nint main(void) {\n    \n    return 0;\n}\n',
        cases: [
          {
            stdin: '4\n2 -1 5 8\n',
            expectedOutput: '8 5 -1 2\n',
          },
          {
            stdin: '1\n-1000\n',
            expectedOutput: '-1000\n',
          },
          {
            stdin: '5\n7 7 0 7 7\n',
            expectedOutput: '7 7 0 7 7\n',
          },
          {
            stdin: '3\n-1000 0 1000\n',
            expectedOutput: '1000 0 -1000\n',
          },
        ],
      },
      {
        slug: 'percorrer-memoria-alocada',
        title: 'Percorrer uma região alocada',
        kind: 'THEORY',
        position: 3,
        content:
          'Um ponteiro para n elementos alocados pode ser usado com índices de 0 a\nn - 1. O acesso fora desse intervalo tem comportamento indefinido. Leia cada\nelemento antes de utilizá-lo e libere a região uma vez, após o último uso.\n\nint *notas = malloc(3 * sizeof *notas);\nif (notas == NULL) return 1;\nfor (int i = 0; i < 3; i++) notas[i] = i + 1;\nfor (int i = 0; i < 3; i++) printf("%d\\n", notas[i]);\nfree(notas);\n\n\nO trecho pressupõe as inclusões de stdio.h e stdlib.h e executa dentro de\numa função que retorna int. Ele imprime 1, 2 e 3, cada um em uma linha.',
        starterCode: null,
        cases: [],
      },
      {
        slug: 'contar-valores-por-limite',
        title: 'Contar valores a partir de um limite',
        kind: 'CODING',
        position: 4,
        content:
          'Leia n entre 1 e 100, n inteiros entre -1000 e 1000 e, por fim, um inteiro\nlimite no mesmo intervalo. Imprima quantos valores são maiores ou iguais ao\nlimite, seguidos de quebra de linha. Não imprima mensagens adicionais. Como\nprática, reserve o vetor dinamicamente, verifique a alocação e libere a memória.\nSe a alocação falhar, encerre com código diferente de zero. Exemplo: entrada\n4 2 8 8 -1 8, saída 2.\n\nA correção verifica a saída e não exige a técnica sugerida.',
        starterCode:
          '#include <stdio.h>\n#include <stdlib.h>\n\nint main(void) {\n    \n    return 0;\n}\n',
        cases: [
          {
            stdin: '4\n2 8 8 -1\n8\n',
            expectedOutput: '2\n',
          },
          {
            stdin: '1\n0\n0\n',
            expectedOutput: '1\n',
          },
          {
            stdin: '3\n-3 -2 -1\n0\n',
            expectedOutput: '0\n',
          },
          {
            stdin: '4\n-1000 0 1000 1000\n-1000\n',
            expectedOutput: '4\n',
          },
        ],
      },
    ],
  },
  {
    slug: 'pilhas-e-filas-em-c',
    title: 'Pilhas e filas em C',
    description:
      'Pratique a ordem de inserção e remoção em pilhas e filas com vetores em C.',
    topic: 'Pilhas e filas em C',
    difficulty: 'INTERMEDIATE',
    activities: [
      {
        slug: 'pilha-em-c',
        title: 'Pilha',
        kind: 'THEORY',
        position: 1,
        content:
          'Uma pilha segue a ordem LIFO: o último valor inserido é o primeiro a sair. Um\nvetor e uma variável tamanho podem representá-la: inserir guarda no índice\ntamanho e o incrementa; remover decrementa tamanho e consulta o valor nessa\nposição. Antes de remover, verifique se a pilha está vazia; antes de inserir,\nverifique se há espaço. Inserindo 10 e depois 20, a primeira remoção devolve 20.',
        starterCode: null,
        cases: [],
      },
      {
        slug: 'operacoes-em-pilha',
        title: 'Operações em uma pilha',
        kind: 'CODING',
        position: 2,
        content:
          'Leia n, entre 1 e 100, e depois n operações, uma por linha: I x insere o\ninteiro x (entre -1000 e 1000) e R remove e imprime o valor do topo. Para\ncada R em pilha vazia, imprima VAZIA. Cada resultado ocupa uma linha. Não\nimprima mensagens adicionais. Há capacidade para todas as inserções; como\nprática, use um vetor como pilha. Exemplo: operações I 10, I 20, R, R\nproduzem 20 e 10 em linhas separadas.\n\nA correção verifica a saída e não exige a técnica sugerida.',
        starterCode:
          '#include <stdio.h>\n#include <stdlib.h>\n\nint main(void) {\n    \n    return 0;\n}\n',
        cases: [
          {
            stdin: '4\nI 10\nI 20\nR\nR\n',
            expectedOutput: '20\n10\n',
          },
          {
            stdin: '2\nR\nR\n',
            expectedOutput: 'VAZIA\nVAZIA\n',
          },
          {
            stdin: '6\nI -1\nR\nR\nI 0\nI 9\nR\n',
            expectedOutput: '-1\nVAZIA\n9\n',
          },
          {
            stdin: '2\nI 1\nI 2\n',
            expectedOutput: '',
          },
        ],
      },
      {
        slug: 'fila-em-c',
        title: 'Fila',
        kind: 'THEORY',
        position: 3,
        content:
          'Uma fila segue a ordem FIFO: o primeiro valor inserido é o primeiro a sair.\nUma implementação simples para uma quantidade limitada de operações pode manter\num vetor, um índice de início e outro de fim: inserir escreve no fim e o avança;\nremover lê no início e o avança. A fila está vazia quando os índices são iguais.\nInserindo 10 e depois 20, a primeira remoção devolve 10. Como nesta atividade o\nnúmero total de inserções é limitado, o vetor comporta todas elas sem reutilizar\nposições; uma fila circular seria necessária para reutilização contínua.',
        starterCode: null,
        cases: [],
      },
      {
        slug: 'operacoes-em-fila',
        title: 'Operações em uma fila',
        kind: 'CODING',
        position: 4,
        content:
          'Leia n, entre 1 e 100, e depois n operações, uma por linha: I x insere o\ninteiro x (entre -1000 e 1000) e R remove e imprime o valor mais antigo.\nPara cada R em fila vazia, imprima VAZIA. Cada resultado ocupa uma linha.\nNão imprima mensagens adicionais. Há capacidade para todas as inserções; como\nprática, use um vetor como fila. Exemplo: operações I 10, I 20, R, R\nproduzem 10 e 20 em linhas separadas.\n\nA correção verifica a saída e não exige a técnica sugerida.',
        starterCode:
          '#include <stdio.h>\n#include <stdlib.h>\n\nint main(void) {\n    \n    return 0;\n}\n',
        cases: [
          {
            stdin: '4\nI 10\nI 20\nR\nR\n',
            expectedOutput: '10\n20\n',
          },
          {
            stdin: '2\nR\nR\n',
            expectedOutput: 'VAZIA\nVAZIA\n',
          },
          {
            stdin: '6\nI -1\nR\nR\nI 0\nI 9\nR\n',
            expectedOutput: '-1\nVAZIA\n0\n',
          },
          {
            stdin: '2\nI 1\nI 2\n',
            expectedOutput: '',
          },
        ],
      },
    ],
  },
] as const;
