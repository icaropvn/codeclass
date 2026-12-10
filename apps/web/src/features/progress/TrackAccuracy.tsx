import { useEffect, useState } from 'react';
import { api } from '../../shared/api/client';
import type { components } from '../../shared/api/schema';

type Accuracy = components['schemas']['TrackAccuracyDto'];
export function TrackAccuracy({ revision }: { revision: number }) {
  const [items, setItems] = useState<Accuracy[] | null>(null);
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    void api
      .GET('/api/progress/tracks')
      .then(({ data, response }) => {
        if (!response.ok || !data) throw new Error();
        if (active) {
          setItems(data);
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
    <section aria-labelledby="accuracy-title">
      <h3 id="accuracy-title">Taxa de acerto por trilha</h3>
      {!items && !error && <p>Carregando taxas...</p>}
      {items?.length === 0 && <p>Sem resultados para calcular a taxa.</p>}
      {items && items.length > 0 && (
        <ul className="track-metrics">
          {items.map((item) => (
            <li key={item.trackId}>
              {item.trackTitle}: {item.accuracyPercent.toLocaleString('pt-BR')}%
              ({item.correct} de {item.attempts} tentativas).
              <meter
                aria-label={`Taxa de acerto na trilha ${item.trackTitle}`}
                min={0}
                max={item.attempts}
                value={item.correct}
              />
            </li>
          ))}
        </ul>
      )}
      {error && (
        <p>
          Não foi possível carregar as taxas.{' '}
          <button onClick={() => setRetry((value) => value + 1)}>
            Tentar novamente
          </button>
        </p>
      )}
    </section>
  );
}
