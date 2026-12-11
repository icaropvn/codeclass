import { useEffect, useState } from 'react';
import { api } from '../../shared/api/client';
import { CompletionBadge } from './CompletionBadge';

const readError = 'Não foi possível carregar a conclusão da atividade.';

export function ActivityCompletion({
  trackId,
  activityId,
  theory,
  revision,
  disabled,
  onProgressChanged,
}: {
  trackId: string;
  activityId: string;
  theory: boolean;
  revision: number;
  disabled: boolean;
  onProgressChanged: () => void;
}) {
  const [completed, setCompleted] = useState<boolean | null>(null);
  const [reviewedToday, setReviewedToday] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    void api
      .GET('/api/tracks/{trackId}/activities/{activityId}/completion', {
        params: { path: { trackId, activityId } },
      })
      .then(({ data, response }) => {
        if (!response.ok || !data) throw new Error('Estado indisponível');
        if (active) {
          setCompleted((previous) => previous === true || data.completed);
          setReviewedToday(data.reviewedToday ?? false);
          setError('');
        }
      })
      .catch(() => {
        if (active) setError(readError);
      });
    return () => {
      active = false;
    };
  }, [trackId, activityId, attempt, revision]);

  async function complete() {
    setBusy(true);
    setError('');
    try {
      const { data, response } = await api.POST(
        '/api/tracks/{trackId}/activities/{activityId}/completion',
        { params: { path: { trackId, activityId } } },
      );
      if (!response.ok || !data) throw new Error('Conclusão indisponível');
      setCompleted(data.completed);
      setReviewedToday(data.reviewedToday ?? false);
      onProgressChanged();
    } catch {
      setError('Não foi possível concluir a atividade. Tente novamente.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-label="Conclusão da atividade">
      {completed === true && (
        <p role="status">
          <CompletionBadge label="Atividade concluída." />
        </p>
      )}
      {theory && completed !== null && !reviewedToday && (
        <button
          className={completed ? 'action' : 'action action-primary'}
          disabled={busy || disabled}
          onClick={() => void complete()}
        >
          {completed ? 'Registrar revisão de hoje' : 'Marcar como concluída'}
        </button>
      )}
      {busy && <p role="status">Registrando conclusão...</p>}
      {completed === null && !error && (
        <p role="status">Carregando conclusão...</p>
      )}
      {error && (
        <p role="alert">
          {error}{' '}
          {error === readError && (
            <button onClick={() => setAttempt((value) => value + 1)}>
              Tentar novamente
            </button>
          )}
        </p>
      )}
    </section>
  );
}
