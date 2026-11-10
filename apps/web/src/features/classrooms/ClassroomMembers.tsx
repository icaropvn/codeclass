import { useState } from 'react';
import { api } from '../../shared/api/client';
import type { components } from '../../shared/api/schema';
import { StudentPerformance } from './StudentPerformance';

type Member = components['schemas']['ClassroomMemberDto'];

export function ClassroomMembers({
  classroomId,
  archived,
}: {
  classroomId: string;
  archived: boolean;
}) {
  const [members, setMembers] = useState<Member[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  async function load() {
    setBusy(true);
    setError(false);
    try {
      const { data, response } = await api.GET(
        '/api/classrooms/{classroomId}/members',
        { params: { path: { classroomId } } },
      );
      if (!response.ok || !data) throw new Error();
      setMembers(data);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }
  async function remove(member: Member) {
    if (
      !window.confirm(
        `Remover ${member.name} desta turma? O progresso individual será preservado.`,
      )
    )
      return;
    setBusy(true);
    setError(false);
    try {
      const { response } = await api.DELETE(
        '/api/classrooms/{classroomId}/members/{studentId}',
        { params: { path: { classroomId, studentId: member.id } } },
      );
      if (!response.ok) throw new Error();
      setMembers(
        (current) => current?.filter((item) => item.id !== member.id) ?? null,
      );
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div>
      <button disabled={busy} onClick={() => void load()}>
        Consultar alunos
      </button>
      {members?.length === 0 && <p>Nenhum aluno vinculado.</p>}
      {members && members.length > 0 && (
        <ul>
          {members.map((member) => (
            <li key={member.id}>
              {member.name} ({member.email})
              {!archived && (
                <button disabled={busy} onClick={() => void remove(member)}>
                  Remover aluno
                </button>
              )}
              <StudentPerformance
                classroomId={classroomId}
                studentId={member.id}
              />
            </li>
          ))}
        </ul>
      )}
      {error && (
        <p role="alert">
          Não foi possível consultar ou remover o aluno. Tente novamente.
        </p>
      )}
    </div>
  );
}
