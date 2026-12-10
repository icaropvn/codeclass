import { useState } from 'react';
import { api } from '../../shared/api/client';
import type { components } from '../../shared/api/schema';

type Classroom = components['schemas']['ClassroomDto'];
export function ClassroomActions({
  classroom,
  onChanged,
  onRemoved,
}: {
  classroom: Classroom;
  onChanged: (classroom: Classroom) => void;
  onRemoved: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function archive(archived: boolean) {
    if (
      archived &&
      !window.confirm('Arquivar esta turma e congelar seu histórico?')
    )
      return;
    setBusy(true);
    setError('');
    try {
      const { data, response } = await api.PUT(
        '/api/classrooms/{classroomId}/archive',
        { params: { path: { classroomId: classroom.id } }, body: { archived } },
      );
      if (!response.ok || !data) throw new Error();
      onChanged(data);
    } catch {
      setError('Não foi possível alterar o estado da turma.');
    } finally {
      setBusy(false);
    }
  }
  async function remove() {
    if (
      !window.confirm(
        'Excluir esta turma? O progresso individual dos alunos será preservado.',
      )
    )
      return;
    setBusy(true);
    setError('');
    try {
      const { response } = await api.DELETE('/api/classrooms/{classroomId}', {
        params: { path: { classroomId: classroom.id } },
      });
      if (!response.ok) throw new Error();
      onRemoved();
    } catch {
      setError('Não foi possível excluir a turma.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="room-lifecycle">
      <button
        disabled={busy}
        onClick={() => void archive(!classroom.archivedAt)}
      >
        {classroom.archivedAt ? 'Reativar turma' : 'Arquivar turma'}
      </button>{' '}
      <button
        className="room-danger"
        disabled={busy}
        onClick={() => void remove()}
      >
        Excluir turma
      </button>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
