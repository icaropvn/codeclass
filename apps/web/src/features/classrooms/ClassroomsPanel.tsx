import { useEffect, useState, type FormEvent } from 'react';
import { api } from '../../shared/api/client';
import type { components } from '../../shared/api/schema';
import { Icon } from '../../shared/ui/Icon';
import { InviteStudent } from './InviteStudent';
import { ClassroomMembers } from './ClassroomMembers';
import { AssignActivity } from './AssignActivity';
import { AssignedActivities } from './AssignedActivities';
import { ClassroomSummary } from './ClassroomSummary';
import { RenameClassroom } from './RenameClassroom';
import { ClassroomActions } from './ClassroomActions';

type Classroom = components['schemas']['ClassroomDto'];

export function ClassroomsPanel() {
  const [items, setItems] = useState<Classroom[] | null>(null);
  const [error, setError] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState(0);
  const [revisions, setRevisions] = useState<Record<string, number>>({});
  function changed(classroomId: string) {
    setRevisions((current) => ({
      ...current,
      [classroomId]: (current[classroomId] ?? 0) + 1,
    }));
  }

  useEffect(() => {
    let active = true;
    void api
      .GET('/api/classrooms')
      .then(({ data, response }) => {
        if (!response.ok || !data) throw new Error();
        if (active) {
          setItems(data);
          setError('');
        }
      })
      .catch(() => {
        if (active) setError('Não foi possível carregar as turmas.');
      });
    return () => {
      active = false;
    };
  }, [retry]);

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    setError('');
    try {
      const { data, response } = await api.POST('/api/classrooms', {
        body: { name },
      });
      if (!response.ok || !data) throw new Error();
      setItems((current) => [data, ...(current ?? [])]);
      setName('');
    } catch {
      setError(
        'Não foi possível criar a turma. Verifique seu plano e tente novamente.',
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="classrooms-title">
      <div className="classroom-section-heading">
        <h2 id="classrooms-title">Turmas que gerencio</h2>
        {items && items.length > 0 && (
          <span className="room-count">
            {items.length} {items.length === 1 ? 'turma' : 'turmas'}
          </span>
        )}
      </div>
      <form
        className="classroom-create"
        onSubmit={(event) => void create(event)}
      >
        <label>
          Nome da turma
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={100}
            required
          />
        </label>
        <button
          className="classroom-primary"
          disabled={busy || items === null}
          type="submit"
        >
          Criar turma
        </button>
      </form>
      {items === null && !error && <p>Carregando turmas...</p>}
      {items?.length === 0 && (
        <p className="classroom-empty">Nenhuma turma criada.</p>
      )}
      {items && items.length > 0 && (
        <ul className="classroom-list managed-rooms">
          {items.map((item) => (
            <li key={item.id}>
              <div className="classroom-card-header">
                <h3 className="classroom-name">
                  <Icon name="group" />
                  <span>{item.name}</span>
                </h3>
                <span
                  className={
                    item.archivedAt ? 'room-status' : 'room-status active'
                  }
                >
                  {item.archivedAt ? 'Arquivada' : 'Ativa'}
                </span>
              </div>
              <div className="classroom-settings">
                {!item.archivedAt && (
                  <RenameClassroom
                    classroom={item}
                    onRenamed={(updated) =>
                      setItems(
                        (current) =>
                          current?.map((classroom) =>
                            classroom.id === updated.id ? updated : classroom,
                          ) ?? null,
                      )
                    }
                  />
                )}
                <ClassroomActions
                  classroom={item}
                  onChanged={(updated) => {
                    setItems(
                      (current) =>
                        current?.map((classroom) =>
                          classroom.id === updated.id ? updated : classroom,
                        ) ?? null,
                    );
                    changed(item.id);
                  }}
                  onRemoved={() =>
                    setItems(
                      (current) =>
                        current?.filter(
                          (classroom) => classroom.id !== item.id,
                        ) ?? null,
                    )
                  }
                />
              </div>
              <div className="classroom-workspace">
                <section
                  className="classroom-work-area"
                  aria-labelledby={`members-${item.id}`}
                >
                  <h4 id={`members-${item.id}`}>Alunos</h4>
                  {!item.archivedAt && <InviteStudent classroomId={item.id} />}
                  <ClassroomMembers
                    classroomId={item.id}
                    archived={Boolean(item.archivedAt)}
                    revision={revisions[item.id] ?? 0}
                    onMemberRemoved={() => changed(item.id)}
                  />
                </section>
                <AssignedActivities
                  classroomId={item.id}
                  student={false}
                  revision={revisions[item.id] ?? 0}
                  assignmentAction={
                    !item.archivedAt && (
                      <AssignActivity
                        classroomId={item.id}
                        onAssigned={() => changed(item.id)}
                      />
                    )
                  }
                />
                <section
                  className="classroom-work-area classroom-report"
                  aria-labelledby={`report-${item.id}`}
                >
                  <h4 id={`report-${item.id}`}>Desempenho da turma</h4>
                  <ClassroomSummary
                    classroomId={item.id}
                    revision={revisions[item.id] ?? 0}
                  />
                </section>
              </div>
            </li>
          ))}
        </ul>
      )}
      {error && (
        <p role="alert">
          {error}{' '}
          <button onClick={() => setRetry((value) => value + 1)}>
            Tentar novamente
          </button>
        </p>
      )}
    </section>
  );
}
