import { useCallback, useEffect, useRef } from 'react';

// Limit background reads while several sections enter the viewport together.
const maxAutomaticLoads = 2;
let activeAutomaticLoads = 0;
const automaticQueue: Array<() => Promise<void>> = [];
function runAutomaticQueue() {
  while (activeAutomaticLoads < maxAutomaticLoads && automaticQueue.length) {
    const next = automaticQueue.shift()!;
    activeAutomaticLoads += 1;
    void next().finally(() => {
      activeAutomaticLoads -= 1;
      runAutomaticQueue();
    });
  }
}
function enqueueAutomaticLoad(load: () => Promise<void>) {
  automaticQueue.push(load);
  runAutomaticQueue();
}

export function useVisibleLoad<T extends HTMLElement>(
  load: () => void | Promise<void>,
  refreshOnReturn = false,
  revision = 0,
) {
  const ref = useRef<T>(null);
  const loadRef = useRef(load);
  const started = useRef(false);
  const inFlight = useRef(false);
  const pending = useRef(false);
  const queued = useRef(false);
  const mounted = useRef(false);
  const lastRevision = useRef(revision);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    loadRef.current = load;
  }, [load]);
  const refresh = useCallback(async () => {
    started.current = true;
    if (inFlight.current) {
      pending.current = true;
      return;
    }
    inFlight.current = true;
    try {
      do {
        pending.current = false;
        await loadRef.current();
      } while (pending.current && mounted.current);
    } finally {
      inFlight.current = false;
    }
  }, []);
  const schedule = useCallback(() => {
    if (queued.current) return;
    queued.current = true;
    enqueueAutomaticLoad(async () => {
      queued.current = false;
      const element = ref.current;
      if (
        !mounted.current ||
        !element ||
        element.closest('[hidden]') ||
        started.current
      )
        return;
      await refresh();
    });
  }, [refresh]);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const observer = new IntersectionObserver(
      (entries) => {
        const isVisible = entries.some((entry) => entry.isIntersecting);
        if (!isVisible && refreshOnReturn && element.closest('[hidden]')) {
          started.current = false;
        } else if (isVisible && !started.current) {
          schedule();
        }
      },
      { rootMargin: '100px' },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [schedule, refreshOnReturn]);
  useEffect(() => {
    if (lastRevision.current === revision) return;
    lastRevision.current = revision;
    const element = ref.current;
    started.current = false;
    if (!element || element.closest('[hidden]')) return;
    const bounds = element.getBoundingClientRect();
    if (
      bounds.width > 0 &&
      bounds.height > 0 &&
      bounds.bottom >= -100 &&
      bounds.top <= window.innerHeight + 100
    ) {
      schedule();
    }
  }, [revision, schedule]);
  return { ref, refresh };
}
