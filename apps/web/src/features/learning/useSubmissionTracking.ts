import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { api, isAccessFailure } from '../../shared/api/client';
import type { components } from '../../shared/api/schema';

type Submission = components['schemas']['SubmissionDto'];
export type PendingSubmission = {
  id: string;
  trackId: string;
  activityId: string;
};

export type SubmissionUpdates = Partial<
  Record<string, { submission?: Submission; error: string }>
>;

export function isGrading(status: Submission['status']) {
  return status === 'QUEUED' || status === 'RUNNING';
}

export function useSubmissionTracking(
  userId: string | undefined,
  onResult: () => void,
) {
  const tasks = useRef(new Map<string, AbortController | null>());
  const [updates, setUpdates] = useState<{
    userId: string;
    results: SubmissionUpdates;
  }>();
  useLayoutEffect(() => {
    const current = tasks.current;
    return () => {
      for (const controller of current.values()) controller?.abort();
      current.clear();
    };
  }, [userId]);

  const watch = useCallback(
    ({ id, trackId, activityId }: PendingSubmission) => {
      if (!userId || tasks.current.has(id)) return;
      const owner = userId;
      const controller = new AbortController();
      tasks.current.set(id, controller);
      const { signal } = controller;
      const startedAt = Date.now();
      let timer: ReturnType<typeof setTimeout>;
      signal.addEventListener('abort', () => clearTimeout(timer), {
        once: true,
      });
      function update(error: string, submission?: Submission) {
        setUpdates((current) => {
          const results = current?.userId === owner ? current.results : {};
          const previous = results[id];
          const next = submission ?? previous?.submission;
          if (
            previous?.submission?.status === next?.status &&
            previous?.error === error
          )
            return current;
          return {
            userId: owner,
            results: { ...results, [id]: { submission: next, error } },
          };
        });
      }
      function schedule() {
        const elapsed = Date.now() - startedAt;
        const delay = elapsed < 10_000 ? 1000 : elapsed < 30_000 ? 2000 : 5000;
        timer = setTimeout(() => void poll(), delay);
      }
      async function poll() {
        try {
          const { data, response } = await api.GET(
            '/api/tracks/{trackId}/activities/{activityId}/submissions/{submissionId}',
            {
              params: { path: { trackId, activityId, submissionId: id } },
              signal,
            },
          );
          if (signal.aborted) return;
          if (isAccessFailure(response)) {
            tasks.current.set(id, null);
            update(
              'Não é possível consultar esta tentativa com o acesso atual.',
            );
            return;
          }
          if (!response.ok || !data) throw new Error();
          update('', data);
          if (!isGrading(data.status)) {
            tasks.current.set(id, null);
            onResult();
            return;
          }
        } catch {
          if (signal.aborted) return;
          update(
            'Não foi possível consultar a tentativa; nova consulta será feita.',
          );
        }
        if (!signal.aborted) schedule();
      }
      schedule();
    },
    [userId, onResult],
  );

  return {
    watch,
    updates: updates && updates.userId === userId ? updates.results : undefined,
  };
}
