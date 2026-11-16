import { useEffect, useState } from 'react';
import { api } from '../../shared/api/client';
import type { components } from '../../shared/api/schema';
import { ProgressHistory } from './ProgressHistory';
import { TrackAccuracy } from './TrackAccuracy';
import { StudyStreak } from './StudyStreak';
import { TrackCompletion } from './TrackCompletion';

type Summary = components['schemas']['ProgressSummaryDto'];

export function ProgressPanel({
  revision,
  disabled,
  onOpenActivity,
}: {
  revision: number;
  disabled: boolean;
  onOpenActivity: (trackId: string, activityId: string) => void;
}) {
  const [summary, setSummary] = useState<Summary | null>(null);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    void api
      .GET('/api/progress')
      .then(({ data, response }) => {
        if (!response.ok || !data) throw new Error('Progresso indisponível');
        if (active) {
          setSummary(data);
          setError(false);
        }
      })
      .catch(() => {
        if (active) setError(true);
      });
    return () => {
      active = false;
    };
  }, [revision, attempt]);

  return (
    <section aria-labelledby="progress-title">
      <h2 id="progress-title">Seu progresso</h2>
      {summary && (
        <p>
          Nível {summary.level} · {summary.xp} XP · {summary.points} pontos ·{' '}
          {summary.completedActivityCount} atividades concluídas
        </p>
      )}
      {summary && (
        <p>
          Tempo ativo médio estimado:{' '}
          {summary.averageActiveTimeMs === null
            ? 'indisponível'
            : `${Math.round(summary.averageActiveTimeMs / 1000)} s (${summary.timedActivityCount} ${summary.timedActivityCount === 1 ? 'atividade' : 'atividades'})`}
          .
        </p>
      )}
      {error && (
        <p>
          Não foi possível carregar o progresso.{' '}
          <button onClick={() => setAttempt((value) => value + 1)}>
            Tentar novamente
          </button>
        </p>
      )}
      {!summary && !error && <p>Carregando progresso...</p>}
      <TrackAccuracy revision={revision} />
      <TrackCompletion revision={revision} />
      <StudyStreak revision={revision} />
      <ProgressHistory
        revision={revision}
        disabled={disabled}
        onOpenActivity={onOpenActivity}
      />
    </section>
  );
}
