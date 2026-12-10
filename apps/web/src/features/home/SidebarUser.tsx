import type { components } from '../../shared/api/schema';
import avatar from '../../assets/avatar-padrao.webp';
import { xpPerLevel } from '../progress/level-progress';
import { planNames, type LearningPlan } from '../plans/plan-names';

type Summary = components['schemas']['ProgressSummaryDto'];
export function SidebarUser({
  name,
  photo,
  plan,
  summary,
  onOpen,
}: {
  name: string;
  photo?: string | null;
  plan: LearningPlan | null;
  summary: Summary | null;
  onOpen: () => void;
}) {
  return (
    <div className="sidebar-user">
      <button
        className="sidebar-account"
        onClick={onOpen}
        aria-label="Abrir meu perfil"
      >
        <img src={photo || avatar} alt="" />
        <span>
          <strong>{name}</strong>
          {plan && <small>Plano {planNames[plan]}</small>}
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
