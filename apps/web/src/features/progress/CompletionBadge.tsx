import { Icon } from '../../shared/ui/Icon';

export function CompletionBadge({ label = 'Concluída' }: { label?: string }) {
  return (
    <span className="completion-badge">
      <Icon name="check" />
      {label}
    </span>
  );
}
