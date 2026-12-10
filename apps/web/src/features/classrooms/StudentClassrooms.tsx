import { useEffect, useState, type MouseEvent } from 'react';
import { api } from '../../shared/api/client';
import type { components } from '../../shared/api/schema';
import { Icon } from '../../shared/ui/Icon';
import { AssignedActivities } from './AssignedActivities';

type Classroom = components['schemas']['ClassroomDto'];
const enrollmentError = 'Não foi possível carregar suas turmas.';
function currentToken() {
  return new URLSearchParams(window.location.hash.slice(1)).get(
    'convite-turma',
  );
}

export function StudentClassrooms({
  signedIn,
  items,
  enrollmentFailed,
  reloadEnrollments,
  progressRevision,
  onOpenActivity,
  onInviteLink,
  onOpenAccount,
}: {
  signedIn: boolean;
  items: Classroom[] | null;
  enrollmentFailed: boolean;
  reloadEnrollments: () => void;
  progressRevision: number;
  onOpenActivity: (trackId: string, activityId: string) => void;
  onInviteLink: () => void;
  onOpenAccount: (event: MouseEvent<HTMLAnchorElement>) => void;
}) {
  const [token, setToken] = useState(currentToken);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const feedback = error || (enrollmentFailed ? enrollmentError : '');

  useEffect(() => {
    const changed = () => {
      const next = currentToken();
      setToken(next);
      if (next) onInviteLink();
    };
    window.addEventListener('hashchange', changed);
    if (currentToken() && window.location.pathname === '/') onInviteLink();
    return () => window.removeEventListener('hashchange', changed);
  }, [onInviteLink]);

  async function accept() {
    if (!token) return;
    setBusy(true);
    setError('');
    try {
      const { response } = await api.POST(
        '/api/classrooms/invitations/accept',
        { body: { token } },
      );
      if (response.status === 403) {
        setError('O convite aguarda a reativação do plano do mentor.');
        return;
      }
      if (response.status === 409) {
        setError('A turma está arquivada e não aceita novos alunos.');
        return;
      }
      if (!response.ok) {
        setError(
          'Convite inválido ou expirado, ou conta com e-mail diferente.',
        );
        return;
      }
      window.history.replaceState(
        window.history.state,
        '',
        window.location.pathname + window.location.search,
      );
      setToken(null);
      reloadEnrollments();
    } catch {
      setError('Não foi possível aceitar o convite. Tente novamente.');
    } finally {
      setBusy(false);
    }
  }

  if (!signedIn && !token) return null;
  return (
    <section
      className="classroom-student-section"
      aria-labelledby="student-classrooms-title"
    >
      <div className="classroom-section-heading">
        <h2 id="student-classrooms-title">Turmas como aluno</h2>
        {items && items.length > 0 && (
          <span className="room-count">
            {items.length} {items.length === 1 ? 'turma' : 'turmas'}
          </span>
        )}
      </div>
      {token && (
        <div className="classroom-callout">
          <strong>Convite para turma</strong>
          {busy && <p role="status">Aceitando convite...</p>}
          {signedIn ? (
            <button disabled={busy} onClick={() => void accept()}>
              Aceitar convite
            </button>
          ) : (
            <>
              <p>
                Entre ou crie uma conta com o e-mail convidado para aceitar o
                convite.
              </p>
              <a
                className="action action-primary"
                href={`/conta#${new URLSearchParams({ 'convite-turma': token })}`}
                onClick={onOpenAccount}
              >
                Entrar para aceitar o convite
              </a>
            </>
          )}
        </div>
      )}
      {signedIn && !items && !feedback && (
        <p role="status">Carregando suas turmas...</p>
      )}
      {signedIn && items?.length === 0 && (
        <div className="classroom-empty">
          <span className="panel-icon">
            <Icon name="group" />
          </span>
          <div>
            <strong>Você ainda não participa de turmas.</strong>
            <p>Quando receber um convite, abra o link enviado ao seu e-mail.</p>
          </div>
        </div>
      )}
      {signedIn && items && items.length > 0 && (
        <ul className="classroom-list student-rooms">
          {items.map((item) => (
            <li key={item.id}>
              <div className="classroom-card-header">
                <h3 className="classroom-name">
                  <Icon name="group" />
                  <span>{item.name}</span>
                </h3>
                {item.archivedAt && (
                  <span className="room-status">Arquivada</span>
                )}
              </div>
              <AssignedActivities
                classroomId={item.id}
                revision={progressRevision}
                student
                onOpenActivity={onOpenActivity}
              />
            </li>
          ))}
        </ul>
      )}
      {feedback && (
        <p role="alert">
          {feedback}{' '}
          {feedback === enrollmentError && !token && (
            <button onClick={reloadEnrollments}>Tentar novamente</button>
          )}
        </p>
      )}
    </section>
  );
}
