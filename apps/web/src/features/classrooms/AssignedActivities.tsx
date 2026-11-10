import { useState } from 'react';
import { api } from '../../shared/api/client';
import type { components } from '../../shared/api/schema';

type Assignment = components['schemas']['ClassroomAssignmentDto'];
export function AssignedActivities({
  classroomId,
  student,
  onOpenActivity,
}: {
  classroomId: string;
  student: boolean;
  onOpenActivity?: (trackId: string, activityId: string) => void;
}) {
  const [items, setItems] = useState<Assignment[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  async function load() {
    setBusy(true);
    setError(false);
    try {
      const { data, response } = await api.GET(
        '/api/classrooms/{classroomId}/assignments',
        { params: { path: { classroomId } } },
      );
      if (!response.ok || !data) throw new Error();
      setItems(data);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }
  async function open(id: string) {
    setBusy(true);
    setError(false);
    try {
      const { data, response } = await api.GET(
        '/api/classrooms/{classroomId}/assignments',
        { params: { path: { classroomId } } },
      );
      if (!response.ok || !data) {
        if (response.status === 403 || response.status === 404) setItems(null);
        throw new Error();
      }
      setItems(data);
      const current = data.find((item) => item.id === id);
      if (current?.trackId && current.activityId && onOpenActivity)
        onOpenActivity(current.trackId, current.activityId);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div>
      <button disabled={busy} onClick={() => void load()}>
        Consultar atividades da turma
      </button>
      {items?.length === 0 && <p>Nenhuma atividade atribuída.</p>}
      {items && items.length > 0 && (
        <ul>
          {items.map((item) => (
            <li key={item.id}>
              {item.activityTitle} — {item.trackTitle}{' '}
              {item.dueAt && (
                <>
                  · Prazo: {new Date(item.dueAt).toLocaleString('pt-BR')}{' '}
                  (horário local){' '}
                </>
              )}
              {student && (
                <>
                  ·{' '}
                  {item.completedAt
                    ? item.late
                      ? 'Concluída após o prazo'
                      : 'Concluída'
                    : 'Pendente'}{' '}
                </>
              )}
              {item.trackId && item.activityId && onOpenActivity ? (
                <button disabled={busy} onClick={() => void open(item.id)}>
                  Abrir atividade
                </button>
              ) : (
                !item.activityId && <span>Atividade indisponível.</span>
              )}
            </li>
          ))}
        </ul>
      )}
      {error && (
        <p role="alert">
          Não foi possível consultar as atividades. Tente novamente.
        </p>
      )}
    </div>
  );
}
