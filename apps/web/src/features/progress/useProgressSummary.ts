import { useEffect, useState } from 'react';
import { api } from '../../shared/api/client';
import type { components } from '../../shared/api/schema';

type Summary = components['schemas']['ProgressSummaryDto'];

export function useProgressSummary(
  userId: string | undefined,
  revision: number,
) {
  const [result, setResult] = useState<{
    userId: string;
    summary: Summary | null;
    error: boolean;
  }>();
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!userId) return;
    const controller = new AbortController();
    void api
      .GET('/api/progress', { signal: controller.signal })
      .then(({ data, response }) => {
        if (!data || !response.ok) throw new Error();
        if (!controller.signal.aborted)
          setResult({ userId, summary: data, error: false });
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setResult((previous) => ({
            userId,
            summary: previous?.userId === userId ? previous.summary : null,
            error: true,
          }));
      });
    return () => controller.abort();
  }, [userId, revision, attempt]);

  const current = result?.userId === userId ? result : undefined;
  return {
    summary: current?.summary ?? null,
    summaryError: current?.error ?? false,
    retrySummary: () => setAttempt((value) => value + 1),
  };
}
