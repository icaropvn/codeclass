import { useEffect, useRef } from 'react';
import { api } from '../../shared/api/client';

// The server timestamps each acknowledged transition. The client never sends
// code or an elapsed duration, and a broken recording is not reported as exact.
export function useActiveTime(
  trackId: string,
  activityId: string,
  blocked: boolean,
) {
  const tracker = useRef<{
    mark: () => void;
    stop: () => Promise<boolean>;
    setBlocked: (blocked: boolean) => void;
  } | null>(null);

  useEffect(() => {
    const sessionId = crypto.randomUUID();
    let sequence = 0;
    let recording = false;
    let closed = false;
    let unavailable = false;
    let disabled = false;
    let lastInteraction = Date.now();
    let pending = Promise.resolve();

    function send(active: boolean) {
      const current = sequence++;
      pending = pending.then(async () => {
        try {
          const result = await api.POST(
            '/api/tracks/{trackId}/activities/{activityId}/active-time',
            {
              params: { path: { trackId, activityId } },
              body: { sessionId, sequence: current, active },
            },
          );
          if (!result.response.ok) unavailable = true;
        } catch {
          unavailable = true;
        }
      });
      return pending;
    }
    function start() {
      if (
        closed ||
        disabled ||
        recording ||
        document.visibilityState !== 'visible'
      )
        return;
      recording = true;
      void send(true);
    }
    function pause() {
      if (!recording) return pending;
      recording = false;
      return send(false);
    }
    function mark() {
      lastInteraction = Date.now();
      start();
    }
    function setBlocked(value: boolean) {
      disabled = value;
      if (value) void pause();
      else if (Date.now() - lastInteraction < 120_000) start();
    }
    async function stop() {
      disabled = true;
      await pause();
      return !unavailable;
    }
    function onVisibility() {
      if (document.visibilityState !== 'visible') void pause();
      else if (Date.now() - lastInteraction < 120_000) start();
    }
    tracker.current = { mark, stop, setBlocked };
    start();
    document.addEventListener('visibilitychange', onVisibility);
    const timer = window.setInterval(() => {
      if (!recording) return;
      if (Date.now() - lastInteraction >= 120_000) void pause();
      else void send(true);
    }, 10_000);
    return () => {
      closed = true;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
      void pause();
      tracker.current = null;
    };
  }, [trackId, activityId]);

  useEffect(() => {
    tracker.current?.setBlocked(blocked);
  }, [blocked, trackId, activityId]);

  return {
    markActivity: () => tracker.current?.mark(),
    stopForSubmission: async () => (await tracker.current?.stop()) ?? false,
    resume: () => tracker.current?.setBlocked(false),
  };
}
