import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import { api } from '../../shared/api/client';
import type { components } from '../../shared/api/schema';
import { AuthScreen } from '../auth/AuthScreen';
import { ProgressPanel } from '../progress/ProgressPanel';
import { TheoryCompletion } from '../progress/TheoryCompletion';
import { AcademicTestPlan } from '../plans/AcademicTestPlan';
import { StudentClassrooms } from '../classrooms/StudentClassrooms';
import { ContentEditor } from './ContentEditor';
import { ChoiceActivity } from './ChoiceActivity';
import { ChallengesPanel } from '../assessments/ChallengesPanel';
import { AssessmentsPanel } from '../assessments/AssessmentsPanel';
import { SubscriptionPanel } from '../plans/SubscriptionPanel';
import { ContentManagement } from '../content/ContentManagement';
import { usePageNavigation } from '../../shared/navigation/usePageNavigation';
import type { MouseEvent } from 'react';

type TrackSummary = components['schemas']['TrackSummaryDto'];
type TrackDetail = components['schemas']['TrackDetailDto'];
type ActivityDetail = components['schemas']['ActivityDetailDto'];
type User = components['schemas']['UserDto'];
const DraftEditor = lazy(() => import('./DraftEditor'));

export function LearningScreen() {
  const [tracks, setTracks] = useState<TrackSummary[] | null>(null);
  const [track, setTrack] = useState<TrackDetail | null>(null);
  const [activity, setActivity] = useState<ActivityDetail | null>(null);
  const [activityRevision, setActivityRevision] = useState(0);
  const [routeRetry, setRouteRetry] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [draftDirty, setDraftDirty] = useState(false);
  const [editorDirty, setEditorDirty] = useState(false);
  const [editorBusy, setEditorBusy] = useState(false);
  const [draftBusy, setDraftBusy] = useState(false);
  const [assessmentDirty, setAssessmentDirty] = useState(false);
  const [assessmentBusy, setAssessmentBusy] = useState(false);
  const [managementDirty, setManagementDirty] = useState(false);
  const [managementBusy, setManagementBusy] = useState(false);
  const [progressRevision, setProgressRevision] = useState(0);
  const saveDraft = useRef<(() => Promise<boolean>) | null>(null);
  const currentUserId = useRef<string | null>(null);

  const onProgressChanged = useCallback(() => {
    setProgressRevision((value) => value + 1);
  }, []);

  const onUserChange = useCallback((next: User | null) => {
    if (currentUserId.current !== (next?.id ?? null)) {
      setDraftDirty(false);
      setTracks(null);
      setTrack(null);
      setActivity(null);
      currentUserId.current = next?.id ?? null;
    }
    setUser(next);
  }, []);

  async function canLeave() {
    if (draftBusy) return false;
    if (!draftDirty) return true;
    if (!window.confirm('Há alterações não salvas. Deseja salvá-las e sair?'))
      return false;
    return (await saveDraft.current?.()) ?? false;
  }

  async function canLeaveSession() {
    if (editorBusy || assessmentBusy || managementBusy) return false;
    if (
      editorDirty &&
      !window.confirm('Descartar alterações editoriais não salvas ao sair?')
    )
      return false;
    if (
      managementDirty &&
      !window.confirm('Descartar alterações administrativas não salvas?')
    )
      return false;
    if (
      assessmentDirty &&
      !window.confirm(
        'Descartar respostas da prova que ainda não foram salvas?',
      )
    )
      return false;
    return canLeave();
  }

  const { path, navigate } = usePageNavigation(async (from, to) => {
    if (from === to) return true;
    if (from.startsWith('/trilhas/') && !(await canLeave())) return false;
    if (from === '/provas') {
      if (assessmentBusy) return false;
      if (
        assessmentDirty &&
        !window.confirm(
          'Há respostas não salvas. Sair desta página? Elas continuarão nesta aba.',
        )
      )
        return false;
    }
    if (from === '/administracao') {
      if (editorBusy || managementBusy) return false;
      if (
        (editorDirty || managementDirty) &&
        !window.confirm(
          'Há alterações editoriais não salvas. Sair desta página? Elas continuarão nesta aba.',
        )
      )
        return false;
    }
    return true;
  });

  const onAuthLink = useCallback(() => {
    void navigate('/conta', true);
  }, [navigate]);
  const onInviteLink = useCallback(() => {
    void navigate('/turmas', true);
  }, [navigate]);
  const onSignedIn = useCallback(() => {
    const hasInvite = new URLSearchParams(window.location.hash.slice(1)).has(
      'convite-turma',
    );
    void navigate(hasInvite ? '/turmas' : '/');
  }, [navigate]);

  function follow(event: MouseEvent<HTMLAnchorElement>, target: string) {
    if (
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.altKey ||
      event.shiftKey
    )
      return;
    event.preventDefault();
    void navigate(target);
  }

  useEffect(() => {
    if (!draftDirty && !editorDirty && !assessmentDirty && !managementDirty)
      return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [draftDirty, editorDirty, assessmentDirty, managementDirty]);

  async function load(action: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch {
      setError('Não foi possível carregar os dados. Tente novamente.');
    } finally {
      setBusy(false);
    }
  }

  async function loadTracks() {
    if (!(await canLeave())) return;
    void load(async () => {
      const { data, error } = await api.GET('/api/tracks');
      if (error || !data) throw new Error('Falha na consulta');
      setTracks(data);
      setTrack(null);
      setActivity(null);
      setDraftDirty(false);
    });
  }

  function openTrack(id: string) {
    void navigate(`/trilhas/${id}`);
  }

  function openActivity(id: string) {
    if (!track) return;
    void navigate(`/trilhas/${track.id}/atividades/${id}`);
  }

  function openHistoryActivity(trackId: string, activityId: string) {
    void navigate(`/trilhas/${trackId}/atividades/${activityId}`);
  }

  const route = /^\/trilhas\/([^/]+)(?:\/atividades\/([^/]+))?$/.exec(path);
  const routeTrackId = route?.[1];
  const routeActivityId = route?.[2];
  useEffect(() => {
    if (!routeTrackId) return;
    let active = true;
    queueMicrotask(() => {
      if (active) {
        setBusy(true);
        setError(null);
      }
    });
    void (async () => {
      try {
        const [trackResult, activityResult] = await Promise.all([
          api.GET('/api/tracks/{trackId}', {
            params: { path: { trackId: routeTrackId } },
          }),
          routeActivityId
            ? api.GET('/api/tracks/{trackId}/activities/{activityId}', {
                params: {
                  path: { trackId: routeTrackId, activityId: routeActivityId },
                },
              })
            : Promise.resolve(null),
        ]);
        if (!trackResult.data || (routeActivityId && !activityResult?.data))
          throw new Error();
        if (active) {
          setTrack(trackResult.data);
          if (activityResult?.data) {
            setActivity(activityResult.data);
            setActivityRevision((value) => value + 1);
          }
        }
      } catch {
        if (active)
          setError('Não foi possível carregar os dados. Tente novamente.');
      } finally {
        if (active) setBusy(false);
      }
    })();
    return () => {
      active = false;
      setBusy(false);
      setError(null);
    };
  }, [routeTrackId, routeActivityId, user?.id, routeRetry]);

  useEffect(() => {
    document.getElementById('conteudo')?.focus();
  }, [path]);

  return (
    <div className="app-shell">
      <a
        className="skip-link"
        href="#conteudo"
        onClick={(event) => {
          event.preventDefault();
          document.getElementById('conteudo')?.focus();
        }}
      >
        Ir para o conteúdo
      </a>
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">
            &lt;/&gt;
          </span>
          <span>
            Code<span>Class</span>
          </span>
        </div>
        <nav aria-label="Menu principal" className="navigation">
          <a
            href="/"
            aria-current={path === '/' ? 'page' : undefined}
            onClick={(event) => follow(event, '/')}
          >
            Início
          </a>
          <a
            href="/trilhas"
            aria-current={
              path === '/trilhas' || Boolean(route) ? 'page' : undefined
            }
            onClick={(event) => follow(event, '/trilhas')}
          >
            Trilhas
          </a>
          {user && (
            <a
              href="/turmas"
              aria-current={path === '/turmas' ? 'page' : undefined}
              onClick={(event) => follow(event, '/turmas')}
            >
              Turmas
            </a>
          )}
          {user && (
            <a
              href="/desafios"
              aria-current={path === '/desafios' ? 'page' : undefined}
              onClick={(event) => follow(event, '/desafios')}
            >
              Desafios
            </a>
          )}
          {user && (
            <a
              href="/provas"
              aria-current={path === '/provas' ? 'page' : undefined}
              onClick={(event) => follow(event, '/provas')}
            >
              Provas
            </a>
          )}
          {user && (
            <a
              href="/progresso"
              aria-current={path === '/progresso' ? 'page' : undefined}
              onClick={(event) => follow(event, '/progresso')}
            >
              Desempenho
            </a>
          )}
          {user && (
            <a
              href="/planos"
              aria-current={path === '/planos' ? 'page' : undefined}
              onClick={(event) => follow(event, '/planos')}
            >
              Planos
            </a>
          )}
          {user && (
            <a
              href="/administracao"
              aria-current={path === '/administracao' ? 'page' : undefined}
              onClick={(event) => follow(event, '/administracao')}
            >
              Administração
            </a>
          )}
          <a
            href="/conta"
            aria-current={path === '/conta' ? 'page' : undefined}
            onClick={(event) => follow(event, '/conta')}
          >
            {user ? 'Conta' : 'Entrar'}
          </a>
        </nav>
        {user && (
          <p className="sidebar-user">
            Sua conta <strong>{user.name}</strong>
          </p>
        )}
      </aside>
      <main
        id="conteudo"
        className="main-content"
        aria-busy={busy}
        tabIndex={-1}
      >
        <header className="welcome" hidden={path !== '/'}>
          <p className="eyebrow">Seu espaço de aprendizagem</p>
          <h1>CodeClass</h1>
          <p>
            {user
              ? `Olá, ${user.name}! Continue aprendendo no seu ritmo.`
              : 'Aprenda programação em C e acompanhe sua evolução.'}
          </p>
          <div className="button-row">
            <a
              href="/trilhas"
              className="page-link"
              onClick={(event) => follow(event, '/trilhas')}
            >
              Explorar trilhas
            </a>
            {!user && (
              <a
                href="/conta"
                className="page-link"
                onClick={(event) => follow(event, '/conta')}
              >
                Entrar ou criar conta
              </a>
            )}
          </div>
        </header>
        <div
          id="conta"
          className="panel account-panel"
          tabIndex={-1}
          hidden={path !== '/conta'}
        >
          <AuthScreen
            user={user}
            onUserChange={onUserChange}
            canLeave={canLeaveSession}
            onAuthLink={onAuthLink}
            onSignedIn={onSignedIn}
            disableActions={
              busy ||
              draftBusy ||
              editorBusy ||
              assessmentBusy ||
              managementBusy
            }
          />
        </div>
        <div
          id="catalogo"
          className="catalog-section"
          tabIndex={-1}
          hidden={path !== '/trilhas'}
        >
          <div className="section-heading">
            <div>
              <h2>Explore as trilhas</h2>
              <p>Escolha uma trilha para conhecer as atividades disponíveis.</p>
            </div>
            <button onClick={loadTracks} disabled={busy || draftBusy}>
              Carregar trilhas
            </button>
          </div>
          {busy && <p role="status">Carregando...</p>}
          {error && <p role="alert">{error}</p>}
          {tracks && (
            <section aria-labelledby="tracks-title">
              <h2 id="tracks-title">Trilhas</h2>
              {tracks.length === 0 ? (
                <p>Nenhuma trilha disponível.</p>
              ) : (
                <ul className="track-grid">
                  {tracks.map((item) => (
                    <li key={item.id} className="track-card">
                      <span className="track-symbol" aria-hidden="true">
                        C
                      </span>
                      <div className="track-copy">
                        <button
                          disabled={busy || draftBusy}
                          onClick={() => openTrack(item.id)}
                        >
                          {item.title}
                        </button>
                        <p>{item.description}</p>
                        <small>
                          {item.activityCount}{' '}
                          {item.activityCount === 1
                            ? 'atividade'
                            : 'atividades'}
                        </small>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}
        </div>
        <div
          className="catalog-section"
          hidden={!routeTrackId || Boolean(routeActivityId)}
        >
          <a href="/trilhas" onClick={(event) => follow(event, '/trilhas')}>
            Voltar para trilhas
          </a>
          {busy && <p role="status">Carregando...</p>}
          {error && (
            <p role="alert">
              {error}{' '}
              <button onClick={() => setRouteRetry((value) => value + 1)}>
                Tentar novamente
              </button>
            </p>
          )}
          {track && track.id === routeTrackId && (
            <section
              className="panel track-detail"
              aria-labelledby="track-title"
            >
              <h2 id="track-title">{track.title}</h2>
              <p>{track.description}</p>
              {track.activities.length === 0 ? (
                <p>Nenhuma atividade disponível.</p>
              ) : (
                <ol>
                  {track.activities.map((item) => (
                    <li key={item.id}>
                      <button
                        disabled={busy || draftBusy}
                        onClick={() => openActivity(item.id)}
                      >
                        {item.title}
                      </button>
                    </li>
                  ))}
                </ol>
              )}
            </section>
          )}
        </div>
        <div className="catalog-section" hidden={!routeActivityId}>
          {routeTrackId && (
            <a
              href={`/trilhas/${routeTrackId}`}
              onClick={(event) => follow(event, `/trilhas/${routeTrackId}`)}
            >
              Voltar para a trilha
            </a>
          )}
          {busy && <p role="status">Carregando...</p>}
          {error && (
            <p role="alert">
              {error}{' '}
              <button onClick={() => setRouteRetry((value) => value + 1)}>
                Tentar novamente
              </button>
            </p>
          )}
          {activity && activity.id === routeActivityId && (
            <article
              className="panel activity-panel"
              aria-labelledby="activity-title"
            >
              <h2 id="activity-title">{activity.title}</h2>
              <p style={{ whiteSpace: 'pre-wrap' }}>{activity.content}</p>
              {activity.kind === 'CODING' && user ? (
                <Suspense fallback={<p role="status">Carregando editor...</p>}>
                  <DraftEditor
                    key={`${activity.id}:${user.id}:${activityRevision}`}
                    activity={activity}
                    disabled={busy}
                    onDirtyChange={setDraftDirty}
                    onBusyChange={setDraftBusy}
                    onProgressChanged={onProgressChanged}
                    saveRef={saveDraft}
                  />
                </Suspense>
              ) : (
                activity.starterCode && (
                  <pre>
                    <code>{activity.starterCode}</code>
                  </pre>
                )
              )}
              {activity.kind === 'CODING' && !user && (
                <p>Entre para editar e salvar seu código.</p>
              )}
              {activity.kind === 'THEORY' && user && (
                <TheoryCompletion
                  key={`${activity.id}:${user.id}:${activityRevision}`}
                  trackId={activity.trackId}
                  activityId={activity.id}
                  disabled={busy}
                  onProgressChanged={onProgressChanged}
                />
              )}
              {activity.kind === 'MULTIPLE_CHOICE' && user && (
                <ChoiceActivity
                  key={`${activity.id}:${activityRevision}`}
                  activity={activity}
                  onProgressChanged={onProgressChanged}
                />
              )}
              {activity.kind === 'MULTIPLE_CHOICE' && !user && (
                <p>Entre para responder à atividade.</p>
              )}
            </article>
          )}
        </div>
        <div
          id="progresso"
          className="feature-panels"
          tabIndex={-1}
          hidden={path !== '/progresso'}
        >
          {user && (
            <ProgressPanel
              key={`progress:${user.id}`}
              revision={progressRevision}
              disabled={busy || draftBusy}
              onOpenActivity={openHistoryActivity}
            />
          )}
        </div>
        {user && (
          <div
            id="desafios"
            className="feature-panels"
            tabIndex={-1}
            hidden={path !== '/desafios'}
          >
            <ChallengesPanel
              key={`challenges:${user.id}`}
              revision={progressRevision}
            />
          </div>
        )}
        {user && (
          <div
            id="provas"
            className="feature-panels"
            tabIndex={-1}
            hidden={path !== '/provas'}
          >
            <AssessmentsPanel
              key={`assessments:${user.id}`}
              onDirtyChange={setAssessmentDirty}
              onBusyChange={setAssessmentBusy}
            />
          </div>
        )}
        <div
          id="turmas"
          className="feature-panels"
          tabIndex={-1}
          hidden={path !== '/turmas'}
        >
          <StudentClassrooms
            key={user?.id ?? 'anonymous'}
            signedIn={user !== null}
            onOpenActivity={openHistoryActivity}
            onInviteLink={onInviteLink}
          />
        </div>
        <div
          className="feature-panels"
          hidden={path !== '/turmas' && path !== '/planos'}
        >
          {user && (
            <AcademicTestPlan
              key={`plan:${user.id}`}
              view={path === '/turmas' ? 'classrooms' : 'plans'}
              beforePlanChange={async () => {
                if (assessmentDirty || assessmentBusy) {
                  window.alert(
                    'Salve suas respostas da prova antes de trocar de plano.',
                  );
                  return false;
                }
                return canLeave();
              }}
              onPlanChanged={() => {
                setTracks(null);
                setTrack(null);
                setActivity(null);
                setDraftDirty(false);
                onProgressChanged();
              }}
            />
          )}
        </div>
        <div className="feature-panels" hidden={path !== '/planos'}>
          {user && (
            <SubscriptionPanel
              key={`subscription:${user.id}`}
              canLeave={canLeaveSession}
            />
          )}
        </div>
        <div className="feature-panels" hidden={path !== '/administracao'}>
          {user && (
            <ContentEditor
              key={`content:${user.id}`}
              onDirtyChange={setEditorDirty}
              onBusyChange={setEditorBusy}
            />
          )}
          {user && (
            <ContentManagement
              key={`management:${user.id}`}
              onDirtyChange={setManagementDirty}
              onBusyChange={setManagementBusy}
            />
          )}
        </div>
        {!user &&
          [
            '/progresso',
            '/desafios',
            '/provas',
            '/planos',
            '/administracao',
          ].includes(path) && (
            <section className="panel">
              <h1>Entre para continuar</h1>
              <p>Acesse sua conta para consultar esta página.</p>
              <a href="/conta" onClick={(event) => follow(event, '/conta')}>
                Entrar
              </a>
            </section>
          )}
        {!user &&
          path === '/turmas' &&
          !new URLSearchParams(window.location.hash.slice(1)).has(
            'convite-turma',
          ) && (
            <section className="panel">
              <h1>Turmas</h1>
              <p>Entre para consultar suas turmas.</p>
              <a href="/conta" onClick={(event) => follow(event, '/conta')}>
                Entrar
              </a>
            </section>
          )}
        {path !== '/' &&
          path !== '/conta' &&
          path !== '/trilhas' &&
          !route &&
          ![
            '/turmas',
            '/desafios',
            '/provas',
            '/progresso',
            '/planos',
            '/administracao',
          ].includes(path) && (
            <section className="panel">
              <h1>Página não encontrada</h1>
              <a href="/" onClick={(event) => follow(event, '/')}>
                Voltar ao início
              </a>
            </section>
          )}
      </main>
    </div>
  );
}
