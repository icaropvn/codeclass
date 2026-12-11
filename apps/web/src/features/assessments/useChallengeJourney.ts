import { useEffect, useState } from 'react';
import { api } from '../../shared/api/client';
import type { components } from '../../shared/api/schema';

type Journey = components['schemas']['ChallengeJourneyDto'];

export function useChallengeJourney(
  revision: number,
  onProgressChanged: () => void,
) {
  const [loaded, setLoaded] = useState<{
    journey: Journey;
    deadline: number;
  } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    void api
      .GET('/api/challenges/journey', { signal: controller.signal })
      .then(({ data, response }) => {
        if (!response.ok || !data) throw new Error();
        if (controller.signal.aborted) return;
        const deadline =
          Date.now() + Date.parse(data.resetsAt) - Date.parse(data.serverTime);
        setLoaded({ journey: data, deadline });
        setError(false);
        if (data.xpChanged) onProgressChanged();
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(true);
      });
    return () => controller.abort();
  }, [revision, attempt, onProgressChanged]);

  const deadline = loaded?.deadline;
  useEffect(() => {
    if (deadline === undefined) return;
    const timer = window.setTimeout(
      () => {
        setLoaded(null);
        setAttempt((value) => value + 1);
      },
      Math.max(0, deadline - Date.now()),
    );
    return () => window.clearTimeout(timer);
  }, [deadline]);

  return { loaded, error, retry: () => setAttempt((value) => value + 1) };
}
