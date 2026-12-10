import { useState } from 'react';
import { api, isAccessFailure } from '../../shared/api/client';
import { useVisibleLoad } from '../../shared/ui/useVisibleLoad';
import type { components } from '../../shared/api/schema';
import { StudentPerformance } from './StudentPerformance';

type Member = components['schemas']['ClassroomMemberDto'];

export function ClassroomMembers({
  classroomId,
  revision = 0,
  archived,
  onMemberRemoved,
}: {
  classroomId: string;
  revision?: number;
  archived: boolean;
  onMemberRemoved?: () => void;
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
      if (!response.ok || !data) {
        if (isAccessFailure(response)) setMembers(null);
        throw new Error();
      }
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
      onMemberRemoved?.();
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
    <div className="room-members" ref={ref} aria-busy={busy}>
      <button
        className="room-refresh"
        disabled={busy}
        onClick={() => void refresh()}
      >
        Consultar alunos
      </button>
      {!members && !error && <p>Carregando alunos...</p>}
      {members?.length === 0 && <p>Nenhum aluno vinculado.</p>}
      {members && members.length > 0 && (
        <ul className="room-member-list">
          {members.map((member) => (
            <li key={member.id}>
              <div className="room-member-header">
                <span className="room-initial" aria-hidden="true">
                  {member.name.trim().charAt(0).toLocaleUpperCase('pt-BR')}
                </span>
                <div>
                  <strong>{member.name}</strong>
                  <span>{member.email}</span>
                </div>
                {!archived && (
                  <button
                    className="room-danger"
                    disabled={busy}
                    onClick={() => void remove(member)}
                  >
                    Remover aluno
                  </button>
                )}
              </div>
              <StudentPerformance
                classroomId={classroomId}
                studentId={member.id}
                revision={revision}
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
