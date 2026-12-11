import { useEffect, useRef, useState } from 'react';
import { api } from '../../shared/api/client';
import type { components } from '../../shared/api/schema';
import { submissionMessages } from '../learning/submission-status';
import {
  isGrading,
  type PendingSubmission,
  type SubmissionUpdates,
} from '../learning/useSubmissionTracking';

type Page = components['schemas']['HistoryPageDto'];

export function ProgressHistory({
  revision,
  visible,
  watchSubmission,
  submissionUpdates,
  disabled,
  onOpenActivity,
}: {
  revision: number;
  visible: boolean;
  watchSubmission: (submission: PendingSubmission) => void;
  submissionUpdates?: SubmissionUpdates;
  disabled: boolean;
  onOpenActivity: (trackId: string, activityId: string) => void;
}) {
  const [page, setPage] = useState<Page | null>(null);
  const [error, setError] = useState(false);
  const [loadMoreError, setLoadMoreError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const extended = useRef(false);
  const [loadingMore, setLoadingMore] = useState(false);

  useEffect(() => {
    if (!visible) return;
    const controller = new AbortController();
    void api
      .GET('/api/progress/history', { signal: controller.signal })
      .then(({ data, response }) => {
        if (!response.ok || !data) throw new Error('Histórico indisponível');
        if (!controller.signal.aborted) {
          setPage((current) => {
            if (!extended.current || !current) return data;
            const fresh = new Set(
              data.items.map((item) => `${item.kind}:${item.id}`),
            );
            return {
              items: [
                ...data.items,
                ...current.items.filter(
                  (item) => !fresh.has(`${item.kind}:${item.id}`),
                ),
              ],
              nextCursor: current.nextCursor,
            };
          });
          setError(false);
          setLoadMoreError(false);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(true);
      });
    return () => {
      controller.abort();
    };
  }, [revision, attempt, visible]);

  useEffect(() => {
    if (!visible) return;
    for (const item of page?.items ?? []) {
      if (
        item.kind === 'SUBMISSION' &&
        item.status &&
        isGrading(item.status) &&
        item.trackId &&
        item.activityId
      ) {
        watchSubmission({
          id: item.id,
          trackId: item.trackId,
          activityId: item.activityId,
        });
      }
    }
  }, [visible, page, watchSubmission]);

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
      extended.current = true;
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
      {!page && !error && <p role="status">Carregando histórico...</p>}
      {page?.items.length === 0 && <p>Nenhuma atividade registrada.</p>}
      {page && page.items.length > 0 && (
        <ol>
          {page.items.map((item) => {
            const status =
              item.status && isGrading(item.status)
                ? (submissionUpdates?.[item.id]?.submission?.status ??
                  item.status)
                : item.status;
            return (
              <li key={`${item.kind}:${item.id}`}>
                <strong>{item.activityTitle}</strong> — {item.trackTitle} —{' '}
                {new Date(item.occurredAt).toLocaleString('pt-BR')} —{' '}
                {item.kind === 'COMPLETION'
                  ? `Concluída: ${item.xp} XP e ${item.points} pontos.`
                  : status === 'RECORDED' && item.browserValidated
                    ? 'Validação no navegador salva.'
                    : status
                      ? submissionMessages[status]
                      : 'Tentativa registrada.'}{' '}
                {item.activityId && item.trackId ? (
                  <button
                    className="action"
                    disabled={disabled}
                    onClick={() =>
                      onOpenActivity(item.trackId!, item.activityId!)
                    }
                  >
                    {status === 'WRONG_ANSWER' ||
                    status === 'COMPILATION_ERROR' ||
                    status === 'RUNTIME_ERROR' ||
                    status === 'TIME_LIMIT'
                      ? 'Revisar atividade'
                      : 'Abrir atividade'}
                  </button>
                ) : (
                  <span>Atividade indisponível.</span>
                )}
              </li>
            );
          })}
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
