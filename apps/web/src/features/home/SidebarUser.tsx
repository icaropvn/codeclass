import { useEffect, useState } from 'react';
import { api } from '../../shared/api/client';
import type { components } from '../../shared/api/schema';
import avatar from '../../assets/avatar-padrao.webp';

type Summary = components['schemas']['ProgressSummaryDto'];
export function SidebarUser({
  name,
  revision,
  onOpen,
}: {
  name: string;
  revision: number;
  onOpen: () => void;
}) {
  const [summary, setSummary] = useState<Summary | null>(null);
  useEffect(() => {
    let active = true;
    void api
      .GET('/api/progress')
      .then(({ data, response }) => {
        if (active && response.ok && data) setSummary(data);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [revision]);
  return (
    <div className="sidebar-user">
      <button className="sidebar-account" onClick={onOpen}>
        <img src={avatar} alt="" />
        <span>
          <strong>{name}</strong>
          {summary && <small>Nível {summary.level}</small>}
        </span>
      </button>
      {summary && (
        <>
          <progress
            value={summary.xp % 100}
            max={100}
            aria-label="Progresso até o próximo nível"
          />
          <small>{100 - (summary.xp % 100)} XP para o próximo nível</small>
        </>
      )}
    </div>
  );
}
