import { Icon } from '../../shared/ui/Icon';

export function PlanAccessLock({
  access,
  onOpenPlans,
  plan = 'Estudante',
}: {
  access: string;
  onOpenPlans: () => void;
  plan?: 'Estudante' | 'Acadêmico';
}) {
  return (
    <div className="plan-access-lock">
      <Icon name="lock" />
      <p>
        Você não tem acesso {access}. Para visualizar, considere alterar seu
        plano para “{plan}”.
      </p>
      <button
        type="button"
        className="action action-primary"
        onClick={onOpenPlans}
      >
        Ver planos
      </button>
    </div>
  );
}
