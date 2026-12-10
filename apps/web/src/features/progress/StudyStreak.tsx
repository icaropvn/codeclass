import { useEffect, useState } from 'react';
import { api } from '../../shared/api/client';

export function StudyStreak({
  revision,
  visible,
}: {
  revision: number;
  visible: boolean;
}) {
  const [days, setDays] = useState<number | null>(null);
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (!visible) return;
    const controller = new AbortController();
    const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    void api
      .GET('/api/progress/streak', {
        params: { query: { timeZone } },
        signal: controller.signal,
      })
      .then(({ data, response }) => {
        if (!response.ok || !data) throw new Error();
        if (!controller.signal.aborted) {
          setDays(data.days);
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
    <section aria-labelledby="streak-title">
      <h3 id="streak-title">Sequência de estudos</h3>
      {days !== null && (
        <p>
          {days} {days === 1 ? 'dia consecutivo' : 'dias consecutivos'} com
          tentativas, no seu horário local.
        </p>
      )}
      {days === null && !error && <p role="status">Carregando sequência...</p>}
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
