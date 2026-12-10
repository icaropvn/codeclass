import { useEffect, useState } from 'react';
import { api } from '../../shared/api/client';

export function TheoryCompletion({
  trackId,
  activityId,
  disabled,
  onProgressChanged,
}: {
  trackId: string;
  activityId: string;
  disabled: boolean;
  onProgressChanged: () => void;
}) {
  const [completed, setCompleted] = useState<boolean | null>(null);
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
          setCompleted(data.completed);
          setError('');
        }
      })
      .catch(() => {
        if (active)
          setError('Não foi possível carregar a conclusão da atividade.');
      });
    return () => {
      active = false;
    };
  }, [trackId, activityId, attempt]);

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
      onProgressChanged();
    } catch {
      setError('Não foi possível concluir a atividade. Tente novamente.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-label="Conclusão da atividade">
      {completed === true && <p role="status">Atividade concluída.</p>}
      {completed === false && (
        <button disabled={busy || disabled} onClick={() => void complete()}>
          Marcar como concluída
        </button>
      )}
      {busy && <p role="status">Registrando conclusão...</p>}
      {completed === null && !error && (
        <p role="status">Carregando conclusão...</p>
      )}
      {error && (
        <p role="alert">
          {error}{' '}
          {completed === null && (
            <button onClick={() => setAttempt((value) => value + 1)}>
              Tentar novamente
            </button>
          )}
        </p>
      )}
    </section>
  );
}
