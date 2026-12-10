import { useState, type FormEvent } from 'react';
import { api } from '../../shared/api/client';
import type { components } from '../../shared/api/schema';

type Classroom = components['schemas']['ClassroomDto'];
export function RenameClassroom({
  classroom,
  onRenamed,
}: {
  classroom: Classroom;
  onRenamed: (classroom: Classroom) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(classroom.name);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  async function rename(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    setError(false);
    try {
      const { data, response } = await api.PATCH(
        '/api/classrooms/{classroomId}',
        { params: { path: { classroomId: classroom.id } }, body: { name } },
      );
      if (!response.ok || !data) throw new Error();
      onRenamed(data);
      setEditing(false);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }
  if (!editing)
    return (
      <button
        onClick={() => {
          setName(classroom.name);
          setEditing(true);
        }}
      >
        Renomear turma
      </button>
    );
  return (
    <form className="room-form" onSubmit={(event) => void rename(event)}>
      <label>
        Novo nome da turma{' '}
        <input
          value={name}
          onChange={(event) => setName(event.target.value)}
          required
          maxLength={100}
        />
      </label>{' '}
      <button type="submit" disabled={busy}>
        Salvar nome
      </button>{' '}
      <button type="button" disabled={busy} onClick={() => setEditing(false)}>
        Cancelar
      </button>
      {error && (
        <p role="alert">Não foi possível renomear a turma. Tente novamente.</p>
      )}
    </form>
  );
}
