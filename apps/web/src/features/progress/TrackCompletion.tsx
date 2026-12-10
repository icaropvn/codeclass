import { useEffect, useState } from 'react';
import { api } from '../../shared/api/client';
import type { components } from '../../shared/api/schema';

type Track = components['schemas']['TrackCompletionDto'];
export function TrackCompletion({
  revision,
  visible,
}: {
  revision: number;
  visible: boolean;
}) {
  const [tracks, setTracks] = useState<Track[] | null>(null);
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (!visible) return;
    const controller = new AbortController();
    void api
      .GET('/api/progress/tracks/completion', { signal: controller.signal })
      .then(({ data, response }) => {
        if (!response.ok || !data) throw new Error();
        if (!controller.signal.aborted) {
          setTracks(data);
          setError(false);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(true);
      });
    return () => {
      controller.abort();
    };
  }, [revision, retry, visible]);
  return (
    <section aria-labelledby="track-completion-title">
      <h3 id="track-completion-title">Progresso por trilha</h3>
      {!tracks && !error && (
        <p role="status">Carregando progresso das trilhas...</p>
      )}
      {tracks?.length === 0 && <p>Nenhuma trilha disponível.</p>}
      {tracks && tracks.length > 0 && (
        <ul className="track-metrics">
          {tracks.map((item) => (
            <li key={item.trackId}>
              {item.trackTitle}:{' '}
              {item.total
                ? `${item.completionPercent?.toLocaleString('pt-BR')}% (${item.completed} de ${item.total} atividades).`
                : 'Nenhuma atividade publicada.'}
              {item.total > 0 && (
                <meter
                  aria-label={`Progresso na trilha ${item.trackTitle}`}
                  min={0}
                  max={item.total}
                  value={item.completed}
                />
              )}
            </li>
          ))}
        </ul>
      )}
      {error && (
        <p>
          Não foi possível carregar o progresso das trilhas.{' '}
          <button onClick={() => setRetry((value) => value + 1)}>
            Tentar novamente
          </button>
        </p>
      )}
    </section>
  );
}
