import { useEffect, useState } from 'react';
import { api } from '../../shared/api/client';

export function StudyStreak({ revision }: { revision: number }) {
  const [days, setDays] = useState<number | null>(null);
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    void api
      .GET('/api/progress/streak', { params: { query: { timeZone } } })
      .then(({ data, response }) => {
        if (!response.ok || !data) throw new Error();
        if (active) {
          setDays(data.days);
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
    <section aria-labelledby="streak-title">
      <h3 id="streak-title">Sequência de estudos</h3>
      {days !== null && (
        <p>
          {days} {days === 1 ? 'dia consecutivo' : 'dias consecutivos'} com
          tentativas, no seu horário local.
        </p>
      )}
      {days === null && !error && <p>Carregando sequência...</p>}
      {error && (
        <p>
          Não foi possível carregar a sequência.{' '}
          <button onClick={() => setRetry((value) => value + 1)}>
            Tentar novamente
          </button>
        </p>
      )}
    </section>
  );
}
