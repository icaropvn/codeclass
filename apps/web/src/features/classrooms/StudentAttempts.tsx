import { useState } from 'react';
import { api, isAccessFailure } from '../../shared/api/client';
import { useVisibleLoad } from '../../shared/ui/useVisibleLoad';
import type { components } from '../../shared/api/schema';
import { submissionMessages } from '../learning/submission-status';

type Page = components['schemas']['ClassroomAttemptPageDto'];
export function StudentAttempts({
  classroomId,
  revision = 0,
  studentId,
  assignmentId,
}: {
  classroomId: string;
  revision?: number;
  studentId: string;
  assignmentId: string;
}) {
  const [page, setPage] = useState<Page | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  async function load(cursor?: string) {
    setBusy(true);
    setError(false);
    try {
      const { data, response } = await api.GET(
        '/api/classrooms/{classroomId}/members/{studentId}/assignments/{assignmentId}/attempts',
        {
          params: {
            path: { classroomId, studentId, assignmentId },
            query: cursor ? { cursor } : {},
          },
        },
      );
      if (!response.ok || !data) {
        if (isAccessFailure(response)) setPage(null);
        throw new Error();
      }
      setPage((current) =>
        cursor && current
          ? {
              items: [...current.items, ...data.items],
              nextCursor: data.nextCursor,
            }
          : data,
      );
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }
  const { ref, refresh } = useVisibleLoad<HTMLDivElement>(
    () => load(),
    true,
    revision,
  );
  return (
    <div ref={ref} aria-busy={busy}>
      <button disabled={busy} onClick={() => void refresh()}>
        Consultar tentativas
      </button>
      {!page && !error && <p>Carregando tentativas...</p>}
      {page?.items.length === 0 && (
        <p>Nenhuma tentativa registrada após a entrada e atribuição.</p>
      )}
      {page && page.items.length > 0 && (
        <ol>
          {page.items.map((item) => (
            <li key={item.id}>
              {new Date(item.createdAt).toLocaleString('pt-BR')} —{' '}
              {submissionMessages[item.status]}
            </li>
          ))}
        </ol>
      )}
      {page?.nextCursor && (
        <button disabled={busy} onClick={() => void load(page.nextCursor!)}>
          Carregar mais tentativas
        </button>
      )}
      {error && (
        <p role="alert">
          Não foi possível consultar as tentativas. Tente novamente.
        </p>
      )}
    </div>
  );
}
