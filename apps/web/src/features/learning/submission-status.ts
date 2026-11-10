import type { components } from '../../shared/api/schema';

type Submission = components['schemas']['SubmissionDto'];

export const submissionMessages: Record<Submission['status'], string> = {
  RECORDED: 'Tentativa registrada, ainda não enviada para correção.',
  QUEUED: 'Tentativa na fila, aguardando correção.',
  RUNNING: 'Tentativa em correção ou aguardando o executor.',
  ACCEPTED: 'Resposta correta. Atividade concluída!',
  WRONG_ANSWER: 'A saída não corresponde ao resultado esperado.',
  TIME_LIMIT: 'A execução ultrapassou o limite de tempo.',
  COMPILATION_ERROR: 'Não foi possível compilar o código.',
  RUNTIME_ERROR: 'O programa apresentou erro durante a execução.',
  EXECUTOR_ERROR:
    'A correção ficou indisponível. Você pode enviar uma nova tentativa.',
  UNKNOWN:
    'Não foi possível confirmar o envio. Você pode enviar uma nova tentativa.',
};
