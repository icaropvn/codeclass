import { useState } from 'react';
import { api, isAccessFailure } from '../../shared/api/client';
import { useVisibleLoad } from '../../shared/ui/useVisibleLoad';
import type { components } from '../../shared/api/schema';

type Results = components['schemas']['ClassroomActivityResultsDto'][];
type Weekly = components['schemas']['ClassroomWeeklyProgressDto'];
type Xp = components['schemas']['ClassroomAssignedXpDto'];

export function ClassroomInsights({
  classroomId,
  revision = 0,
}: {
  classroomId: string;
  revision?: number;
}) {
  const [results, setResults] = useState<Results | null>(null);
  const [weekly, setWeekly] = useState<Weekly | null>(null);
  const [xp, setXp] = useState<Xp | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  async function load() {
    setBusy(true);
    setError(false);
    try {
      const path = { classroomId };
      const [a, b, c] = await Promise.all([
        api.GET('/api/classrooms/{classroomId}/activity-results', {
          params: { path },
        }),
        api.GET('/api/classrooms/{classroomId}/weekly-progress', {
          params: {
            path,
            query: {
              timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
            },
          },
        }),
        api.GET('/api/classrooms/{classroomId}/assigned-activity-xp', {
          params: { path },
        }),
      ]);
      if ([a.response, b.response, c.response].some(isAccessFailure)) {
        setResults(null);
        setWeekly(null);
        setXp(null);
      }
      if (
        !a.response.ok ||
        !a.data ||
        !b.response.ok ||
        !b.data ||
        !c.response.ok ||
        !c.data
      )
        throw new Error();
      setResults(a.data);
      setWeekly(b.data);
      setXp(c.data);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }
  const { ref, refresh } = useVisibleLoad<HTMLDivElement>(
    () => load(),
    true,
    revision,
  );
  return (
    <div ref={ref} aria-busy={busy} className="room-insights">
      <button
        className="room-refresh"
        disabled={busy}
        onClick={() => void refresh()}
      >
        Consultar indicadores da turma
      </button>
      {!results && !error && <p>Carregando indicadores da turma...</p>}
      {error && (
        <p role="alert">
          Não foi possível carregar os indicadores. Tente novamente.
        </p>
      )}
      {xp && (
        <p>
          XP das atividades atribuídas:{' '}
          {xp.assignedActivityXp === null
            ? 'indisponível para este arquivamento'
            : xp.assignedActivityXp.toLocaleString('pt-BR')}{' '}
          · {xp.studentCount} alunos considerados.
        </p>
      )}
      {weekly && (
        <>
          <h4>Conclusões semanais</h4>
          <p>
            {weekly.studentCount} alunos considerados · {weekly.baselineCount}{' '}
            conclusões anteriores à atribuição.
          </p>
          {weekly.weeks.length === 0 ? (
            <p>Nenhuma conclusão posterior à atribuição.</p>
          ) : (
            <ul>
              {weekly.weeks.map((week) => (
                <li key={week.weekStart}>
                  Semana de {week.weekStart.split('-').reverse().join('/')}:{' '}
                  {week.completionCount} conclusões
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      {results && (
        <>
          <h4>Resultados por atividade</h4>
          {results.length === 0 ? (
            <p>Nenhuma atividade atribuída.</p>
          ) : (
            <ul>
              {results.map((item) => (
                <li key={item.assignmentId}>
                  <strong>{item.activityTitle}</strong> — {item.trackTitle}:{' '}
                  {item.errorRatePercent === null
                    ? 'taxa de erro indisponível'
                    : `${item.errorRatePercent.toLocaleString('pt-BR')}% de erro`}{' '}
                  · {item.studentCount} alunos · {item.attemptCount} tentativas
                  {item.insufficientSample && ' · amostra insuficiente'}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
