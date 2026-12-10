import { useEffect, useState } from 'react';
import { api } from '../../shared/api/client';
import type { components } from '../../shared/api/schema';
import { submissionMessages } from '../learning/submission-status';

type Page = components['schemas']['HistoryPageDto'];

export function ProgressHistory({
  revision,
  disabled,
  onOpenActivity,
}: {
  revision: number;
  disabled: boolean;
  onOpenActivity: (trackId: string, activityId: string) => void;
}) {
  const [page, setPage] = useState<Page | null>(null);
  const [error, setError] = useState(false);
  const [loadMoreError, setLoadMoreError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);

  useEffect(() => {
    let active = true;
    void api
      .GET('/api/progress/history')
      .then(({ data, response }) => {
        if (!response.ok || !data) throw new Error('Histórico indisponível');
        if (active) {
          setPage(data);
          setError(false);
          setLoadMoreError(false);
        }
      })
      .catch(() => {
        if (active) setError(true);
      });
    return () => {
      active = false;
    };
  }, [revision, attempt]);

  async function loadMore() {
    const cursor = page?.nextCursor;
    if (!cursor || loadingMore) return;
    setLoadingMore(true);
    setLoadMoreError(false);
    try {
      const { data, response } = await api.GET('/api/progress/history', {
        params: { query: { cursor } },
      });
      if (!response.ok || !data) throw new Error('Histórico indisponível');
      setPage((current) => {
        if (!current || current.nextCursor !== cursor) return current;
        const seen = new Set(
          current.items.map((item) => `${item.kind}:${item.id}`),
        );
        return {
          items: [
            ...current.items,
            ...data.items.filter(
              (item) => !seen.has(`${item.kind}:${item.id}`),
            ),
          ],
          nextCursor: data.nextCursor,
        };
      });
    } catch {
      setLoadMoreError(true);
    } finally {
      setLoadingMore(false);
    }
  }

  return (
    <section aria-labelledby="history-title">
      <h3 id="history-title">Histórico de atividades</h3>
      {!page && !error && <p>Carregando histórico...</p>}
      {page?.items.length === 0 && <p>Nenhuma atividade registrada.</p>}
      {page && page.items.length > 0 && (
        <ol>
          {page.items.map((item) => (
            <li key={`${item.kind}:${item.id}`}>
              <strong>{item.activityTitle}</strong> — {item.trackTitle} —{' '}
              {new Date(item.occurredAt).toLocaleString('pt-BR')} —{' '}
              {item.kind === 'COMPLETION'
                ? `Concluída: ${item.xp} XP e ${item.points} pontos.`
                : item.status
                  ? submissionMessages[item.status]
                  : 'Tentativa registrada.'}{' '}
              {item.activityId && item.trackId ? (
                <button
                  disabled={disabled}
                  onClick={() =>
                    onOpenActivity(item.trackId!, item.activityId!)
                  }
                >
                  {item.status === 'WRONG_ANSWER' ||
                  item.status === 'COMPILATION_ERROR' ||
                  item.status === 'RUNTIME_ERROR' ||
                  item.status === 'TIME_LIMIT'
                    ? 'Revisar atividade'
                    : 'Abrir atividade'}
                </button>
              ) : (
                <span>Atividade indisponível.</span>
              )}
            </li>
          ))}
        </ol>
      )}
      {page?.nextCursor && (
        <button disabled={loadingMore} onClick={() => void loadMore()}>
          {loadingMore ? 'Carregando...' : 'Carregar mais'}
        </button>
      )}
      {loadMoreError && (
        <p>
          Não foi possível carregar mais atividades.{' '}
          <button disabled={loadingMore} onClick={() => void loadMore()}>
            Tentar novamente
          </button>
        </p>
      )}
      {error && (
        <p>
          Não foi possível carregar o histórico.{' '}
          <button onClick={() => setAttempt((value) => value + 1)}>
            Tentar novamente
          </button>
        </p>
      )}
    </section>
  );
}
