import { useState, type ReactNode } from 'react';
import { api, isAccessFailure } from '../../shared/api/client';
import { useVisibleLoad } from '../../shared/ui/useVisibleLoad';
import type { components } from '../../shared/api/schema';

type Assignment = components['schemas']['ClassroomAssignmentDto'];
export function AssignedActivities({
  classroomId,
  revision = 0,
  student,
  onOpenActivity,
  assignmentAction,
}: {
  classroomId: string;
  revision?: number;
  student: boolean;
  onOpenActivity?: (trackId: string, activityId: string) => void;
  assignmentAction?: ReactNode;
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
      if (!response.ok || !data) {
        if (isAccessFailure(response)) setItems(null);
        throw new Error();
      }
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
        if (isAccessFailure(response)) setItems(null);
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
  const { ref, refresh } = useVisibleLoad<HTMLElement>(
    () => load(),
    true,
    revision,
  );
  return (
    <section
      className="classroom-work-area room-assignments"
      ref={ref}
      aria-busy={busy}
      aria-label="Atividades atribuídas"
    >
      <div className="classroom-section-heading">
        <h4>Atividades atribuídas</h4>
        <button
          className="room-refresh"
          disabled={busy}
          onClick={() => void refresh()}
        >
          Consultar atividades da turma
        </button>
      </div>
      {assignmentAction}
      {!items && !error && (
        <p role="status">Carregando atividades da turma...</p>
      )}
      {items?.length === 0 && <p>Nenhuma atividade atribuída.</p>}
      {items && items.length > 0 && (
        <ul className="room-activity-list">
          {items.map((item) => (
            <li key={item.id}>
              <div className="room-activity-copy">
                <strong>{item.activityTitle}</strong>
                <span>{item.trackTitle}</span>
                {item.dueAt && (
                  <span>
                    Prazo:{' '}
                    <time dateTime={item.dueAt}>
                      {new Date(item.dueAt).toLocaleString('pt-BR')}
                    </time>{' '}
                    (horário local)
                  </span>
                )}
              </div>
              <div className="room-activity-actions">
                {student && (
                  <span
                    className={`room-status ${item.completedAt && !item.late ? 'active' : 'pending'}`}
                  >
                    {item.completedAt
                      ? item.late
                        ? 'Concluída após o prazo'
                        : 'Concluída'
                      : 'Pendente'}
                  </span>
                )}
                {item.trackId && item.activityId && onOpenActivity ? (
                  <button
                    className="room-open-activity"
                    disabled={busy}
                    onClick={() => void open(item.id)}
                  >
                    Abrir atividade
                  </button>
                ) : (
                  !item.activityId && <span>Atividade indisponível.</span>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {error && (
        <p role="alert">
          Não foi possível consultar as atividades. Tente novamente.
        </p>
      )}
    </section>
  );
}
