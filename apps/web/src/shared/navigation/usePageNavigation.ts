import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';

type Guard = (from: string, to: string) => Promise<boolean>;
const indexKey = 'codeclassNavigationIndex';

function invitationFragment() {
  return new URLSearchParams(window.location.hash.slice(1)).has('convite-turma')
    ? window.location.hash
    : '';
}

export function usePageNavigation(guard: Guard) {
  const [path, setPath] = useState(window.location.pathname);
  const pathRef = useRef(path);
  const guardRef = useRef(guard);
  const indexRef = useRef<number>(
    typeof window.history.state?.[indexKey] === 'number'
      ? window.history.state[indexKey]
      : 0,
  );
  const reverting = useRef(false);
  const navigating = useRef(false);

  useLayoutEffect(() => {
    guardRef.current = guard;
  }, [guard]);

  const navigate = useCallback(
    async (to: string, replace = false, search = '') => {
      if (navigating.current) return false;
      if (to === pathRef.current) return true;
      navigating.current = true;
      try {
        if (!(await guardRef.current(pathRef.current, to))) return false;
        if (!replace) indexRef.current += 1;
        const state = { ...window.history.state, [indexKey]: indexRef.current };
        const url = `${to}${search}${invitationFragment()}`;
        if (replace) window.history.replaceState(state, '', url);
        else window.history.pushState(state, '', url);
        pathRef.current = to;
        setPath(to);
        return true;
      } finally {
        navigating.current = false;
      }
    },
    [],
  );

  useEffect(() => {
    window.history.replaceState(
      { ...window.history.state, [indexKey]: indexRef.current },
      '',
      window.location.href,
    );
    function onPop(event: PopStateEvent) {
      if (reverting.current) {
        reverting.current = false;
        return;
      }
      const target = window.location.pathname;
      const targetIndex =
        typeof event.state?.[indexKey] === 'number'
          ? (event.state[indexKey] as number)
          : indexRef.current - 1;
      const currentIndex = indexRef.current;
      if (navigating.current) {
        reverting.current = true;
        window.history.go(currentIndex - targetIndex || 1);
        return;
      }
      navigating.current = true;
      void (async () => {
        try {
          if (await guardRef.current(pathRef.current, target)) {
            pathRef.current = target;
            indexRef.current = targetIndex;
            setPath(target);
          } else {
            reverting.current = true;
            window.history.go(currentIndex - targetIndex || 1);
          }
        } finally {
          navigating.current = false;
        }
      })();
    }
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
  return { path, navigate };
}
