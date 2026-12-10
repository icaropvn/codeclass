import { useEffect, useState } from 'react';
import { api, isAccessFailure } from '../../shared/api/client';
import type { components } from '../../shared/api/schema';

type Classroom = components['schemas']['ClassroomDto'];
type Enrollments = {
  userId: string;
  items: Classroom[] | null;
  error: boolean;
};

export function useEnrolledClassrooms(
  userId: string | undefined,
  classroomsVisible: boolean,
) {
  const [enrollments, setEnrollments] = useState<Enrollments>();
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    if (!userId) return;
    const owner = userId;
    let request: AbortController | undefined;
    function refresh() {
      request?.abort();
      request = new AbortController();
      const { signal } = request;
      void api
        .GET('/api/classrooms/enrolled', { signal })
        .then(({ data, response }) => {
          if (signal.aborted) return;
          if (response.ok && data)
            setEnrollments({ userId: owner, items: data, error: false });
          else if (isAccessFailure(response)) {
            setEnrollments({ userId: owner, items: null, error: true });
          } else throw new Error();
        })
        .catch(() => {
          if (signal.aborted) return;
          setEnrollments((previous) => ({
            userId: owner,
            items: previous?.userId === owner ? previous.items : null,
            error: true,
          }));
        });
    }
    refresh();
    window.addEventListener('focus', refresh);
    return () => {
      request?.abort();
      window.removeEventListener('focus', refresh);
    };
  }, [userId, classroomsVisible, revision]);

  const current = enrollments?.userId === userId ? enrollments : undefined;
  return {
    items: current?.items ?? null,
    error: current?.error ?? false,
    reload: () => setRevision((value) => value + 1),
  };
}
