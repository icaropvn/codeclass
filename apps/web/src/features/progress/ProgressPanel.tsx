import type { components } from '../../shared/api/schema';
import { ProgressHistory } from './ProgressHistory';
import { TrackAccuracy } from './TrackAccuracy';
import { StudyStreak } from './StudyStreak';
import { TrackCompletion } from './TrackCompletion';
import type {
  PendingSubmission,
  SubmissionUpdates,
} from '../learning/useSubmissionTracking';

type Summary = components['schemas']['ProgressSummaryDto'];

export function ProgressPanel({
  revision,
  visible,
  summary,
  summaryError,
  retrySummary,
  watchSubmission,
  submissionUpdates,
  disabled,
  onOpenActivity,
}: {
  revision: number;
  visible: boolean;
  summary: Summary | null;
  summaryError: boolean;
  retrySummary: () => void;
  watchSubmission: (submission: PendingSubmission) => void;
  submissionUpdates?: SubmissionUpdates;
  disabled: boolean;
  onOpenActivity: (trackId: string, activityId: string) => void;
}) {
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
      {summaryError && (
        <p role="alert">
          Não foi possível carregar o progresso.{' '}
          <button onClick={retrySummary}>Tentar novamente</button>
        </p>
      )}
      {!summary && !summaryError && (
        <p role="status">Carregando progresso...</p>
      )}
      <div className="progress-breakdown">
        <TrackAccuracy revision={revision} visible={visible} />
        <TrackCompletion revision={revision} visible={visible} />
      </div>
      <StudyStreak revision={revision} visible={visible} />
      <ProgressHistory
        visible={visible}
        watchSubmission={watchSubmission}
        submissionUpdates={submissionUpdates}
        revision={revision}
        disabled={disabled}
        onOpenActivity={onOpenActivity}
      />
    </section>
  );
}
