import type { ReactNode } from 'react';
import type { components } from '../../shared/api/schema';
import { xpPerLevel } from '../progress/level-progress';
import { planNames, type LearningPlan } from '../plans/plan-names';

type Summary = components['schemas']['ProgressSummaryDto'];
export function SidebarUser({
  name,
  avatar,
  plan,
  canManageContent,
  hasClassroom,
  summary,
  onOpen,
}: {
  name: string;
  avatar: ReactNode;
  plan: LearningPlan | null;
  canManageContent: boolean;
  hasClassroom: boolean;
  summary: Summary | null;
  onOpen: () => void;
}) {
  const accessLabel = [
    canManageContent && 'Administração editorial',
    plan && `Plano ${planNames[plan]}`,
    hasClassroom && 'Vínculo com turma',
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <div className="sidebar-user">
      <button
        className="sidebar-account"
        onClick={onOpen}
        aria-label="Abrir meu perfil"
        aria-describedby="sidebar-profile-access"
        title={accessLabel || undefined}
      >
        {avatar}
        <span>
          <strong>{name}</strong>
          <span id="sidebar-profile-access">
            {canManageContent && <small>Administração editorial</small>}
            {plan && <small>Plano {planNames[plan]}</small>}
            {hasClassroom && (
              <small className="sidebar-classroom-label">
                Vínculo com turma
              </small>
            )}
          </span>
          {summary && <small>Nível {summary.level}</small>}
        </span>
      </button>
      {summary && (
        <>
          <progress
            value={summary.xp % xpPerLevel}
            max={xpPerLevel}
            aria-label="Progresso até o próximo nível"
          />
          <small>
            {xpPerLevel - (summary.xp % xpPerLevel)} XP para o próximo nível
          </small>
        </>
      )}
    </div>
  );
}
