import { useState } from 'react';
import { api, isAccessFailure } from '../../shared/api/client';
import { useVisibleLoad } from '../../shared/ui/useVisibleLoad';
import type { components } from '../../shared/api/schema';
type Results = components['schemas']['ClassroomStudentActivityResultsDto'][];
type Xp = components['schemas']['ClassroomStudentAssignedXpDto'];
export function StudentInsights({
  classroomId,
  revision = 0,
  studentId,
}: {
  classroomId: string;
  revision?: number;
  studentId: string;
}) {
  const [results, setResults] = useState<Results | null>(null);
  const [xp, setXp] = useState<Xp | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  async function load() {
    setBusy(true);
    setError(false);
    try {
      const path = { classroomId, studentId };
      const [a, b] = await Promise.all([
        api.GET(
          '/api/classrooms/{classroomId}/members/{studentId}/activity-results',
          { params: { path } },
        ),
        api.GET(
          '/api/classrooms/{classroomId}/members/{studentId}/assigned-activity-xp',
          { params: { path } },
        ),
      ]);
      if ([a.response, b.response].some(isAccessFailure)) {
        setResults(null);
        setXp(null);
      }
      if (!a.response.ok || !a.data || !b.response.ok || !b.data)
        throw new Error();
      setResults(a.data);
      setXp(b.data);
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
    <div ref={ref} aria-busy={busy} className="insights">
      <button disabled={busy} onClick={() => void refresh()}>
        Consultar indicadores do aluno
      </button>
      {!results && !error && <p>Carregando indicadores do aluno...</p>}
      {error && (
        <p role="alert">
          Não foi possível consultar os indicadores. Tente novamente.
        </p>
      )}
      {xp && (
        <p>
          XP nas atividades atribuídas:{' '}
          {xp.assignedActivityXp === null
            ? 'indisponível para este arquivamento'
            : xp.assignedActivityXp.toLocaleString('pt-BR')}
          .
        </p>
      )}
      {results &&
        (results.length === 0 ? (
          <p>Nenhuma atividade atribuída.</p>
        ) : (
          <ul>
            {results.map((item) => (
              <li key={item.assignmentId}>
                {item.activityTitle} — {item.trackTitle}:{' '}
                {item.errorRatePercent === null
                  ? 'taxa de erro indisponível'
                  : `${item.errorRatePercent.toLocaleString('pt-BR')}% de erro`}{' '}
                · {item.attemptCount} tentativas
                {item.insufficientSample && ' · amostra insuficiente'}
              </li>
            ))}
          </ul>
        ))}
    </div>
  );
}
