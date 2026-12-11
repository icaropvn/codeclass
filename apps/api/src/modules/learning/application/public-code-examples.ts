type Example = { stdin: string; expectedOutput: string };

const introduction: Record<string, readonly [string, string]> = {
  'ola-mundo': ['', 'Olá, mundo!\n'],
  'dobro-de-um-inteiro': ['12\n', '24\n'],
  'soma-de-dois-inteiros': ['6 -2\n', '4\n'],
  'par-ou-impar': ['15\n', 'IMPAR\n'],
  'soma-de-1-ate-n': ['5\n', '15\n'],
  'quadrado-com-funcao': ['-3\n', '9\n'],
  'soma-de-vetor': ['3 2 -1 4\n', '5\n'],
  'diagonal-principal': ['1 2 3\n4 5 6\n7 8 9\n', '15\n'],
  'maior-valor-vetor': ['3 -5 -2 -7\n', '-2\n'],
  'busca-linear-vetor': ['4 8 3 8 1 8\n', '0\n'],
  'soma-colunas-matriz': ['1 2 3\n4 5 6\n7 8 9\n', '12 15 18\n'],
  'tamanho-da-palavra': ['casa\n', '4\n'],
  'contar-vogais': ['banana\n', '3\n'],
  'palavra-invertida': ['casa\n', 'asac\n'],
  'troca-de-dois-inteiros': ['3 7\n', '7 3\n'],
  'soma-e-produto-por-parametros': ['7 3\n', '10 21\n'],
  'soma-das-coordenadas': ['2 3\n', '5\n'],
  'pessoa-mais-jovem': ['ana 18 bia 15\n', 'bia\n'],
  'inteiro-em-arquivo-temporario': ['42\n', '42\n'],
  'soma-em-arquivo-temporario': ['3 2 -1 4\n', '5\n'],
  'soma-ate-sentinela': ['4 0 3 -1\n', '7\n'],
  'ano-bissexto': ['2000\n', 'SIM\n'],
  'verificar-idade': ['18\n', 'VALIDA\n'],
  'fatorial-de-um-inteiro': ['4\n', '24\n'],
  'ordenar-valores': ['4 3 -1 3 0\n', '-1 0 3 3\n'],
  'buscar-em-vetor-ordenado': ['5 2 5 8 11 14 11\n', '3\n'],
};

// Examples intentionally published for browser practice. Never source these
// values from ActivityTestCase or snapshots used by the official correction.
const examples = new Map<
  string,
  Readonly<Record<string, readonly [string, string]>>
>([
  ['introducao-a-c', introduction],
  [
    'memoria-dinamica-em-c',
    {
      'valores-em-ordem-inversa': ['4 2 -1 5 8\n', '8 5 -1 2\n'],
      'contar-valores-por-limite': ['4 2 8 8 -1 8\n', '2\n'],
    },
  ],
  [
    'pilhas-e-filas-em-c',
    {
      'operacoes-em-pilha': ['4\nI 10\nI 20\nR\nR\n', '20\n10\n'],
      'operacoes-em-fila': ['4\nI 10\nI 20\nR\nR\n', '10\n20\n'],
    },
  ],
]);

export function publicCodeExample(
  trackSlug: string,
  activitySlug: string,
): Example | null {
  const activities = examples.get(trackSlug);
  if (!activities || !Object.hasOwn(activities, activitySlug)) return null;
  const [stdin, expectedOutput] = activities[activitySlug];
  return { stdin, expectedOutput };
}
