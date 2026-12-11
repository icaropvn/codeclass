export type DailyMetric = 'activities' | 'theory' | 'choices' | 'coding';
type DailyGoal = readonly [DailyMetric, number];
export type DailyMission = {
  key: string;
  title: string;
  goals: readonly DailyGoal[];
};

export const dailyMissions: readonly DailyMission[] = [
  { key: 'first-step', title: 'Primeiro passo', goals: [['activities', 1]] },
  { key: 'productive-day', title: 'Dia produtivo', goals: [['activities', 3]] },
  { key: 'study-pace', title: 'Ritmo de estudo', goals: [['activities', 5]] },
  { key: 'theory-time', title: 'Hora da teoria', goals: [['theory', 1]] },
  { key: 'daily-basics', title: 'Base do dia', goals: [['theory', 2]] },
  { key: 'guided-review', title: 'Revisão guiada', goals: [['theory', 3]] },
  { key: 'right-choice', title: 'Escolha certa', goals: [['choices', 1]] },
  { key: 'double-choice', title: 'Dose dupla', goals: [['choices', 2]] },
  { key: 'triple-choice', title: 'Trinca de acertos', goals: [['choices', 3]] },
  { key: 'hands-on', title: 'Mão no código', goals: [['coding', 1]] },
  { key: 'double-code', title: 'Código em dobro', goals: [['coding', 2]] },
  {
    key: 'read-and-answer',
    title: 'Ler e responder',
    goals: [
      ['theory', 1],
      ['choices', 1],
    ],
  },
  {
    key: 'theory-to-practice',
    title: 'Da teoria à prática',
    goals: [
      ['theory', 1],
      ['coding', 1],
    ],
  },
  {
    key: 'mixed-practice',
    title: 'Prática variada',
    goals: [
      ['choices', 1],
      ['coding', 1],
    ],
  },
  {
    key: 'complete-study',
    title: 'Estudo completo',
    goals: [
      ['theory', 1],
      ['choices', 1],
      ['coding', 1],
    ],
  },
];

export const dailyMedals = [
  { key: 'DAILY_FIRST_MISSION', title: 'Primeira Missão', target: 1 },
  { key: 'DAILY_STUDY_PACE', title: 'Ritmo Diário', target: 10 },
  { key: 'DAILY_STUDY_HABIT', title: 'Hábito de Estudo', target: 30 },
  { key: 'DAILY_C_DISCIPLINE', title: 'Disciplina em C', target: 60 },
  { key: 'DAILY_HUNDRED_MISSIONS', title: 'Cem Missões', target: 100 },
] as const;

export type GeneralMetric =
  | DailyMetric
  | 'codingTracks'
  | 'maxTrackCoding'
  | 'tracksWithThreeCoding'
  | 'visitedTracks'
  | 'visitedInitialTracks'
  | 'finishedTracks'
  | 'finishedInitialTracks';

export type GeneralGoal = readonly [
  key: string,
  title: string,
  metric: GeneralMetric,
  target: number,
];

export const generalLists: readonly {
  key: string;
  title: string;
  description: string;
  medal: { key: string; title: string };
  goals: readonly GeneralGoal[];
}[] = [
  {
    key: 'basics',
    title: 'Primeiros passos em C',
    description: 'Aprenda a teoria e ganhe ritmo de estudo.',
    medal: { key: 'CHALLENGE_C_FOUNDATION', title: 'Alicerce em C' },
    goals: [
      ['debut', 'Estreia', 'activities', 1],
      ['steady-start', 'Começo firme', 'activities', 5],
      ['getting-into-it', 'Pegando o ritmo', 'activities', 10],
      ['study-routine', 'Rotina de estudo', 'activities', 20],
      ['first-reading', 'Primeira leitura', 'theory', 1],
      ['building-basics', 'Construindo a base', 'theory', 5],
      ['strong-fundamentals', 'Fundamentos em dia', 'theory', 10],
      ['first-correct', 'Primeiro acerto', 'choices', 1],
      ['check-learning', 'Testando o aprendizado', 'choices', 5],
      ['master-concepts', 'Conceitos na ponta da língua', 'choices', 10],
    ],
  },
  {
    key: 'coding-lab',
    title: 'Laboratório de código',
    description: 'Resolva exercícios de C em diferentes trilhas.',
    medal: { key: 'CHALLENGE_C_LAB', title: 'Programador de Bancada' },
    goals: [
      ['first-program', 'Primeiro programa', 'coding', 1],
      ['second-program', 'Segundo programa', 'coding', 2],
      ['first-bench', 'Primeira bancada', 'coding', 5],
      ['steady-practice', 'Prática consistente', 'coding', 10],
      ['twenty-solutions', 'Vinte soluções', 'coding', 20],
      ['c-repertoire', 'Repertório em C', 'coding', 30],
      ['new-coding-topic', 'Mudança de assunto', 'codingTracks', 2],
      ['expand-practice', 'Ampliando a prática', 'codingTracks', 3],
      ['go-deeper', 'Indo mais fundo', 'maxTrackCoding', 5],
      [
        'two-practice-areas',
        'Duas áreas de prática',
        'tracksWithThreeCoding',
        2,
      ],
    ],
  },
  {
    key: 'track-explorer',
    title: 'Explorador de trilhas',
    description: 'Explore diferentes assuntos e conclua trilhas inteiras.',
    medal: { key: 'CHALLENGE_C_EXPLORER', title: 'Explorador de C' },
    goals: [
      ['new-topic', 'Novo assunto', 'visitedTracks', 2],
      ['beyond-basics', 'Além dos fundamentos', 'visitedTracks', 3],
      ['broader-territory', 'Território mais amplo', 'visitedTracks', 5],
      ['know-catalog', 'Conhecendo o catálogo', 'visitedTracks', 8],
      ['full-exploration', 'Exploração completa', 'visitedInitialTracks', 10],
      ['first-track', 'Primeira trilha concluída', 'finishedTracks', 1],
      ['two-tracks', 'Duas trilhas concluídas', 'finishedTracks', 2],
      ['three-tracks', 'Três trilhas concluídas', 'finishedTracks', 3],
      ['five-tracks', 'Cinco trilhas concluídas', 'finishedTracks', 5],
      ['catalog-master', 'Catálogo dominado', 'finishedInitialTracks', 10],
    ],
  },
];

export const initialTrackSlugs = new Set([
  'introducao-a-c',
  'memoria-dinamica-em-c',
  'pilhas-e-filas-em-c',
  'ponteiros-em-c',
  'strings-em-c',
  'structs-em-c',
  'arquivos-em-c',
  'vetores-e-matrizes-em-c',
  'funcoes-e-modularizacao-em-c',
  'busca-e-ordenacao-em-c',
]);
