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
    <section className="progress-panel" aria-labelledby="progress-title">
      <h2 id="progress-title">Seu progresso</h2>
      {summary && (
        <dl className="progress-metrics">
          <div>
            <dt>Nível</dt>
            <dd>{summary.level}</dd>
          </div>
          <div>
            <dt>Experiência</dt>
            <dd>{summary.xp} XP</dd>
          </div>
          <div>
            <dt>Pontuação</dt>
            <dd>{summary.points} pontos</dd>
          </div>
          <div>
            <dt>Atividades concluídas</dt>
            <dd>{summary.completedActivityCount}</dd>
          </div>
        </dl>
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
      <div className="progress-breakdown">
        <TrackAccuracy revision={revision} />
        <TrackCompletion revision={revision} />
      </div>
      <StudyStreak revision={revision} />
      <ProgressHistory
        revision={revision}
        disabled={disabled}
        onOpenActivity={onOpenActivity}
      />
    </section>
  );
}
