import type { components } from '../../shared/api/schema';

export type LearningPlan = components['schemas']['LearningPlanDto']['plan'];

export const planNames: Record<LearningPlan, string> = {
  ENTUSIASTA: 'Entusiasta',
  ESTUDANTE: 'Estudante',
  ACADEMICO: 'Acadêmico',
};
