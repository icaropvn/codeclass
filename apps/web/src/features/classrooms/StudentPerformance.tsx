import { useState } from 'react';
import { api } from '../../shared/api/client';
import type { components } from '../../shared/api/schema';
import { StudentAttempts } from './StudentAttempts';
import { StudentTrackAccuracy } from './StudentTrackAccuracy';

type Assignment = components['schemas']['ClassroomAssignmentDto'];

export function StudentPerformance({
  classroomId,
  studentId,
}: {
  classroomId: string;
  studentId: string;
}) {
  const [items, setItems] = useState<Assignment[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  async function load() {
    setBusy(true);
    setError(false);
    try {
      const { data, response } = await api.GET(
        '/api/classrooms/{classroomId}/members/{studentId}/performance',
        { params: { path: { classroomId, studentId } } },
      );
      if (!response.ok || !data) throw new Error();
      setItems(data);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div>
      <button disabled={busy} onClick={() => void load()}>
        Consultar desempenho
      </button>
      <StudentTrackAccuracy classroomId={classroomId} studentId={studentId} />
      {items?.length === 0 && <p>Nenhuma atividade atribuída.</p>}
      {items && items.length > 0 && (
        <ul>
          {items.map((item) => (
            <li key={item.id}>
              {item.activityTitle} — {item.trackTitle} ·{' '}
              {item.completedAt
                ? item.late
                  ? 'Concluída após o prazo'
                  : 'Concluída'
                : 'Pendente'}
              {item.dueAt && (
                <>
                  {' '}
                  · Prazo: {new Date(item.dueAt).toLocaleString('pt-BR')}{' '}
                  (horário local)
                </>
              )}
              <StudentAttempts
                classroomId={classroomId}
                studentId={studentId}
                assignmentId={item.id}
              />
            </li>
          ))}
        </ul>
      )}
      {error && (
        <p role="alert">
          Não foi possível consultar o desempenho. Tente novamente.
        </p>
      )}
    </div>
  );
}
