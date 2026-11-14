export function furtherReviewedCActivities(starterCode: string) {
  return [
    {
      slug: 'ponteiros-em-c',
      title: 'Ponteiros em C',
      kind: 'THEORY' as const,
      position: 24,
      published: true,
      content:
        'Uma variável tem um valor e um endereço na memória. Um ponteiro guarda um endereço de um valor de um tipo compatível. Em int *p = &numero;, &numero obtém o endereço de numero e p aponta para ele. A expressão *p acessa o inteiro nesse endereço. Atribuir a *p altera o valor apontado. Um ponteiro só deve ser usado quando aponta para um objeto válido do tipo correto.\n\nExemplo completo:\n' +
        String.raw`#include <stdio.h>

int main(void) {
    int numero = 4;
    int *p = &numero;
    *p = *p + 1;
    printf("%d\n", numero);
    return 0;
}` +
        '\n\nO programa imprime 5. É possível passar endereços para uma função que precisa alterar variáveis da função chamadora.',
      starterCode: null,
      cases: [],
    },
    {
      slug: 'troca-de-dois-inteiros',
      title: 'Troca de dois inteiros',
      kind: 'CODING' as const,
      position: 25,
      published: true,
      content:
        'Leia dois inteiros a e b, cada um entre -1000 e 1000. Escreva uma função que receba os endereços das duas variáveis e troque seus valores. Em main, imprima os valores após a troca, separados por um espaço e seguidos de uma quebra de linha. Não imprima mensagens adicionais. Exemplo: entrada 3 7, saída 7 3. A correção verifica a saída e não confirma o uso de ponteiros.',
      starterCode,
      cases: [
        { stdin: '3 7\n', expectedOutput: '7 3\n' },
        { stdin: '-1000 1000\n', expectedOutput: '1000 -1000\n' },
        { stdin: '4 4\n', expectedOutput: '4 4\n' },
        { stdin: '0 -9\n', expectedOutput: '-9 0\n' },
      ],
    },
    {
      slug: 'soma-e-produto-por-parametros',
      title: 'Soma e produto por parâmetros',
      kind: 'CODING' as const,
      position: 26,
      published: true,
      content:
        'Leia dois inteiros a e b, cada um entre -100 e 100. Escreva uma função que receba os dois valores e os endereços de duas variáveis para guardar a soma e o produto. Em main, imprima a soma e o produto nessa ordem, separados por um espaço e seguidos de uma quebra de linha. Não imprima mensagens adicionais. Exemplo: entrada 7 3, saída 10 21. A correção verifica a saída e não confirma o uso de ponteiros.',
      starterCode,
      cases: [
        { stdin: '7 3\n', expectedOutput: '10 21\n' },
        { stdin: '-100 100\n', expectedOutput: '0 -10000\n' },
        { stdin: '0 -5\n', expectedOutput: '-5 0\n' },
        { stdin: '-2 -4\n', expectedOutput: '-6 8\n' },
      ],
    },
    {
      slug: 'structs-em-c',
      title: 'Structs em C',
      kind: 'THEORY' as const,
      position: 27,
      published: true,
      content:
        'Uma struct reúne campos que podem ter tipos diferentes. A declaração struct Ponto { int x; int y; }; define um tipo que possui dois campos inteiros. Uma variável desse tipo pode acessar seus campos com o operador ponto, como em p.x e p.y.\n\nExemplo completo:\n' +
        String.raw`#include <stdio.h>

struct Ponto {
    int x;
    int y;
};

int main(void) {
    struct Ponto p = {2, 3};
    printf("%d\n", p.x + p.y);
    return 0;
}` +
        '\n\nO programa imprime 5, a soma dos campos de p.',
      starterCode: null,
      cases: [],
    },
    {
      slug: 'soma-das-coordenadas',
      title: 'Soma das coordenadas',
      kind: 'CODING' as const,
      position: 28,
      published: true,
      content:
        'Leia dois inteiros x e y, cada um entre -1000 e 1000. Armazene os dois valores nos campos de uma struct que represente um ponto. Imprima a soma das coordenadas seguida de uma quebra de linha. Não imprima mensagens adicionais. Exemplo: entrada 2 3, saída 5. A correção verifica a saída e não confirma o uso de struct.',
      starterCode,
      cases: [
        { stdin: '2 3\n', expectedOutput: '5\n' },
        { stdin: '-1000 1000\n', expectedOutput: '0\n' },
        { stdin: '-2 -8\n', expectedOutput: '-10\n' },
        { stdin: '1000 1000\n', expectedOutput: '2000\n' },
      ],
    },
    {
      slug: 'pessoa-mais-jovem',
      title: 'Pessoa mais jovem',
      kind: 'CODING' as const,
      position: 29,
      published: true,
      content:
        'Leia os dados de duas pessoas. Para cada uma, a entrada contém um nome de 1 a 20 letras minúsculas sem acentos e uma idade inteira entre 0 e 130, nessa ordem. Guarde os dados em structs e imprima o nome da pessoa com menor idade, seguido de uma quebra de linha. Em caso de empate, imprima o nome da primeira pessoa. Não imprima mensagens adicionais. Exemplo: entrada ana 18 bia 15, saída bia. A correção verifica a saída e não confirma o uso de struct.',
      starterCode,
      cases: [
        { stdin: 'ana 18 bia 15\n', expectedOutput: 'bia\n' },
        { stdin: 'rui 0 lia 130\n', expectedOutput: 'rui\n' },
        { stdin: 'ana 20 bia 20\n', expectedOutput: 'ana\n' },
        { stdin: 'primeiro 130 segundo 0\n', expectedOutput: 'segundo\n' },
      ],
    },
    {
      slug: 'arquivos-temporarios-em-c',
      title: 'Arquivos temporários em C',
      kind: 'THEORY' as const,
      position: 30,
      published: true,
      content:
        'Um arquivo permite escrever e ler dados por um fluxo representado por FILE *. tmpfile() tenta criar um arquivo temporário de leitura e escrita e retorna NULL se não conseguir. A função fputs escreve texto; rewind retorna ao começo do arquivo; fgets lê uma linha respeitando o tamanho do vetor; fclose fecha o fluxo. Um programa deve verificar se a criação e as operações necessárias deram certo.\n\nExemplo completo:\n' +
        String.raw`#include <stdio.h>

int main(void) {
    FILE *arquivo = tmpfile();
    char linha[16];
    if (arquivo == NULL) return 1;
    if (fputs("42\n", arquivo) == EOF) {
        fclose(arquivo);
        return 1;
    }
    rewind(arquivo);
    if (fgets(linha, sizeof linha, arquivo) == NULL) {
        fclose(arquivo);
        return 1;
    }
    printf("%s", linha);
    fclose(arquivo);
    return 0;
}` +
        '\n\nO programa escreve uma linha, volta ao começo, lê a linha e imprime 42 com uma quebra de linha. O arquivo temporário é removido ao ser fechado.',
      starterCode: null,
      cases: [],
    },
    {
      slug: 'inteiro-em-arquivo-temporario',
      title: 'Inteiro em arquivo temporário',
      kind: 'CODING' as const,
      position: 31,
      published: false,
      content:
        'Leia um inteiro entre -1000 e 1000. Grave esse valor em texto em um arquivo temporário, volte ao começo, leia o valor do arquivo e imprima-o seguido de uma quebra de linha. Verifique a criação do arquivo e as operações de escrita e leitura. Não imprima mensagens adicionais na saída padrão. Exemplo: entrada 42, saída 42. A correção verifica a saída e não confirma o uso do arquivo.',
      starterCode,
      cases: [
        { stdin: '42\n', expectedOutput: '42\n' },
        { stdin: '-1000\n', expectedOutput: '-1000\n' },
        { stdin: '0\n', expectedOutput: '0\n' },
        { stdin: '1000\n', expectedOutput: '1000\n' },
      ],
    },
    {
      slug: 'soma-em-arquivo-temporario',
      title: 'Soma de valores em arquivo temporário',
      kind: 'CODING' as const,
      position: 32,
      published: false,
      content:
        'Leia um inteiro n entre 1 e 5 e, em seguida, n inteiros entre -1000 e 1000. Grave os valores em texto em um arquivo temporário, volte ao começo e leia-os para calcular sua soma. Imprima a soma seguida de uma quebra de linha. Verifique a criação do arquivo e as operações de escrita e leitura. Não imprima mensagens adicionais na saída padrão. Exemplo: entrada 3 2 -1 4, saída 5. A correção verifica a saída e não confirma o uso do arquivo.',
      starterCode,
      cases: [
        { stdin: '3\n2 -1 4\n', expectedOutput: '5\n' },
        { stdin: '1\n-8\n', expectedOutput: '-8\n' },
        { stdin: '5\n1 2 3 4 5\n', expectedOutput: '15\n' },
        {
          stdin: '5\n-1000 -1000 -1000 -1000 -1000\n',
          expectedOutput: '-5000\n',
        },
      ],
    },
  ];
}
