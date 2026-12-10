import { useEffect, useState } from 'react';
import { api } from '../../shared/api/client';
import type { components } from '../../shared/api/schema';

type Track = components['schemas']['TrackCompletionDto'];
export function TrackCompletion({ revision }: { revision: number }) {
  const [tracks, setTracks] = useState<Track[] | null>(null);
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    void api
      .GET('/api/progress/tracks/completion')
      .then(({ data, response }) => {
        if (!response.ok || !data) throw new Error();
        if (active) {
          setTracks(data);
          setError(false);
        }
      })
      .catch(() => {
        if (active) setError(true);
      });
    return () => {
      active = false;
    };
  }, [revision, retry]);
  return (
    <section aria-labelledby="track-completion-title">
      <h3 id="track-completion-title">Progresso por trilha</h3>
      {!tracks && !error && <p>Carregando progresso das trilhas...</p>}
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
