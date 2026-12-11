import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import { api, isAccessFailure } from '../../shared/api/client';
import { useProgressSummary } from '../progress/useProgressSummary';
import { useSubmissionTracking } from './useSubmissionTracking';
import { Icon } from '../../shared/ui/Icon';
import { coverForTrack } from './track-art';
import { HomeDashboard } from '../home/HomeDashboard';
import { SidebarUser } from '../home/SidebarUser';
import accessArt from '../../assets/oficina-c.webp';
import type { components } from '../../shared/api/schema';
import { AuthScreen } from '../auth/AuthScreen';
import { ProfileScreen } from '../auth/ProfileScreen';
import { ProfileAvatar } from '../auth/ProfileAvatar';
import { ProgressPanel } from '../progress/ProgressPanel';
import { ActivityCompletion } from '../progress/ActivityCompletion';
import { CompletionBadge } from '../progress/CompletionBadge';
import { AcademicTestPlan } from '../plans/AcademicTestPlan';
import type { LearningPlan } from '../plans/plan-names';
import { StudentClassrooms } from '../classrooms/StudentClassrooms';
import { useEnrolledClassrooms } from '../classrooms/useEnrolledClassrooms';
import { ContentEditor } from './ContentEditor';
import { ChoiceActivity } from './ChoiceActivity';
import { ChallengesPanel } from '../assessments/ChallengesPanel';
import { AssessmentsPanel } from '../assessments/AssessmentsPanel';
import { PlanAccessLock } from '../plans/PlanAccessLock';
import { ContentManagement } from '../content/ContentManagement';
import { usePageNavigation } from '../../shared/navigation/usePageNavigation';
import { SettingsScreen } from '../settings/SettingsScreen';
import { useEditorPreferences } from '../settings/useEditorPreferences';
import type { MouseEvent } from 'react';

type TrackSummary = components['schemas']['TrackSummaryDto'];
type TrackDetail = components['schemas']['TrackDetailDto'];
type ActivityDetail = components['schemas']['ActivityDetailDto'];
type User = components['schemas']['SessionUserDto'];
type Profile = components['schemas']['ProfileDto'];
type TrackProgress = components['schemas']['TrackCompletionDto'];
type TrackFilter = 'all' | 'started' | 'not-started' | 'completed';
const DraftEditor = lazy(() => import('./DraftEditor'));

export function LearningScreen() {
  const [tracks, setTracks] = useState<TrackSummary[] | null>(null);
  const [search, setSearch] = useState('');
  const [trackFilter, setTrackFilter] = useState<TrackFilter>('all');
  const [progress, setProgress] = useState<{
    userId: string;
    tracks: TrackProgress[];
  } | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [track, setTrack] = useState<TrackDetail | null>(null);
  const loadedTrack = useRef<{
    id: string;
    userId: string | undefined;
    planRevision: number;
    retry: number;
  } | null>(null);
  const [activity, setActivity] = useState<ActivityDetail | null>(null);
  const [activityRevision, setActivityRevision] = useState(0);
  const [routeRetry, setRouteRetry] = useState(0);
  const [catalogRetry, setCatalogRetry] = useState(0);
  const [catalogBusy, setCatalogBusy] = useState(false);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [trackBusy, setTrackBusy] = useState(false);
  const [activityBusy, setActivityBusy] = useState(false);
  const [trackError, setTrackError] = useState<'access' | 'retry' | null>(null);
  const [activityError, setActivityError] = useState<'access' | 'retry' | null>(
    null,
  );
  const [user, setUser] = useState<User | null>(null);
  const { preferences, savePreferences } = useEditorPreferences(user?.id);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [profileError, setProfileError] = useState(false);
  const [profileRetry, setProfileRetry] = useState(0);
  const [planRevision, setPlanRevision] = useState(0);
  const [effectivePlan, setEffectivePlan] = useState<LearningPlan | null>(null);
  const [draftDirty, setDraftDirty] = useState(false);
  const [editorDirty, setEditorDirty] = useState(false);
  const [editorBusy, setEditorBusy] = useState(false);
  const [draftBusy, setDraftBusy] = useState(false);
  const [assessmentDirty, setAssessmentDirty] = useState(false);
  const [assessmentCopyAvailable, setAssessmentCopyAvailable] = useState(false);
  const [assessmentBusy, setAssessmentBusy] = useState(false);
  const [managementDirty, setManagementDirty] = useState(false);
  const [managementBusy, setManagementBusy] = useState(false);
  const [progressRevision, setProgressRevision] = useState(0);
  const saveDraft = useRef<(() => Promise<boolean>) | null>(null);
  const currentUserId = useRef<string | null>(null);
  const authDestination = useRef<{ path: string; search: string } | null>(null);
  const menuToggle = useRef<HTMLButtonElement>(null);
  const navigation = useRef<HTMLElement>(null);
  const trailSearch = useRef<HTMLInputElement>(null);

  const onPlanConfirmed = useCallback((plan: LearningPlan) => {
    setEffectivePlan(plan);
    setPlanRevision((value) => value + 1);
  }, []);

  const onProgressChanged = useCallback(() => {
    setProgressRevision((value) => value + 1);
  }, []);

  const onUserChange = useCallback((next: User | null) => {
    if (currentUserId.current !== (next?.id ?? null)) {
      setDraftDirty(false);
      setTracks(null);
      setTrack(null);
      setActivity(null);
      setProfile(null);
      setProfileError(false);
      setEffectivePlan(null);
      currentUserId.current = next?.id ?? null;
    }
    if (!next?.canManageContent) {
      setEditorDirty(false);
      setEditorBusy(false);
      setManagementDirty(false);
      setManagementBusy(false);
    }
    setUser(next);
  }, []);

  const userId = user?.id;
  const { summary, summaryError, retrySummary } = useProgressSummary(
    userId,
    progressRevision,
  );
  const { watch: watchSubmission, updates: submissionUpdates } =
    useSubmissionTracking(userId, onProgressChanged);
  useEffect(() => {
    if (!userId) return;
    let active = true;
    void api
      .GET('/api/auth/profile')
      .then(({ data, response }) => {
        if (!response.ok || !data) throw new Error();
        if (active) {
          setProfile(data);
          setProfileError(false);
        }
      })
      .catch(() => {
        if (active) setProfileError(true);
      });
    return () => {
      active = false;
    };
  }, [userId, profileRetry]);

  function onProfileSaved(next: Profile) {
    if (currentUserId.current !== next.id) return;
    setProfile(next);
    setUser((current) =>
      current?.id === next.id ? { ...current, name: next.name } : current,
    );
  }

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
      (assessmentDirty || assessmentCopyAvailable) &&
      !window.confirm(
        assessmentDirty
          ? 'Descartar respostas da prova que ainda não foram salvas?'
          : 'Sair e descartar a cópia local das respostas da prova encerrada?',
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
    setMenuOpen(false);
    return true;
  });
  const enrollments = useEnrolledClassrooms(userId, path === '/turmas');
  const hasClassroom = Boolean(enrollments.items?.length);

  useEffect(() => {
    if (!userId) return;
    let active = true;
    let latestRequest = 0;
    const refreshSession = () => {
      const request = ++latestRequest;
      void api
        .GET('/api/auth/me')
        .then(({ data, response }) => {
          if (
            !active ||
            request !== latestRequest ||
            currentUserId.current !== userId
          )
            return;
          if (response.status === 401) onUserChange(null);
          else if (data) onUserChange(data);
        })
        .catch(() => {});
    };
    if (path === '/administracao') refreshSession();
    window.addEventListener('focus', refreshSession);
    return () => {
      active = false;
      window.removeEventListener('focus', refreshSession);
    };
  }, [userId, path, onUserChange]);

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
    const destination = authDestination.current;
    authDestination.current = null;
    if (hasInvite) void navigate('/turmas');
    else if (destination)
      void navigate(destination.path, true, destination.search);
    else void navigate('/');
  }, [navigate]);

  function closeMenu() {
    setMenuOpen(false);
    menuToggle.current?.focus();
  }

  useEffect(() => {
    if (!menuOpen) return;
    const desktop = window.matchMedia('(min-width: 761px)');
    function closeOnDesktop(event: MediaQueryListEvent) {
      if (event.matches) {
        setMenuOpen(false);
        navigation.current?.querySelector('a')?.focus();
      }
    }
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') closeMenu();
    }
    navigation.current?.querySelector('a')?.focus();
    desktop.addEventListener('change', closeOnDesktop);
    window.addEventListener('keydown', closeOnEscape);
    return () => {
      desktop.removeEventListener('change', closeOnDesktop);
      window.removeEventListener('keydown', closeOnEscape);
    };
  }, [menuOpen]);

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
    const signInDestination =
      !user && target === '/conta' && path !== '/conta' && path !== '/'
        ? { path, search: path === '/planos' ? window.location.search : '' }
        : null;
    void navigate(target).then((allowed) => {
      if (!allowed) return;
      if (target === '/conta' && path !== '/conta')
        authDestination.current = signInDestination;
      else if (path === '/conta' && target !== '/conta')
        authDestination.current = null;
      if (menuOpen && target === path) closeMenu();
    });
  }

  useEffect(() => {
    if (
      !draftDirty &&
      !editorDirty &&
      !assessmentDirty &&
      !assessmentCopyAvailable &&
      !managementDirty
    )
      return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [
    draftDirty,
    editorDirty,
    assessmentDirty,
    assessmentCopyAvailable,
    managementDirty,
  ]);

  useEffect(() => {
    if (path !== '/trilhas') return;
    const controller = new AbortController();
    queueMicrotask(() => {
      if (!controller.signal.aborted) {
        setCatalogBusy(true);
        setCatalogError(null);
      }
    });
    void api
      .GET('/api/tracks', { signal: controller.signal })
      .then(({ data, response }) => {
        if (!response.ok || !data) throw new Error();
        if (!controller.signal.aborted) setTracks(data);
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setCatalogError(
            'Não foi possível carregar os dados. Tente novamente.',
          );
      })
      .finally(() => {
        if (!controller.signal.aborted) setCatalogBusy(false);
      });
    return () => {
      controller.abort();
    };
  }, [path, catalogRetry, userId, planRevision]);

  const showsTrackProgress =
    path === '/' ||
    path === '/trilhas' ||
    (path.startsWith('/trilhas/') && !path.includes('/atividades/'));
  useEffect(() => {
    if (!userId || !showsTrackProgress) return;
    let active = true;
    void api
      .GET('/api/progress/tracks/completion')
      .then(({ data, response }) => {
        if (active && response.ok && data)
          setProgress({ userId, tracks: data });
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [showsTrackProgress, userId, progressRevision]);

  const trackProgress =
    user && progress?.userId === user.id ? progress.tracks : null;
  function progressFor(id: string) {
    return trackProgress?.find((item) => item.trackId === id);
  }
  function statusFor(id: string): TrackFilter | null {
    const current = progressFor(id);
    if (!current || !current.total) return null;
    if (current.completed >= current.total) return 'completed';
    return current.completed ? 'started' : 'not-started';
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
  const showsTrackOverview = Boolean(routeTrackId && !routeActivityId);
  const activityIndex =
    track?.id === routeTrackId
      ? (track?.activities.findIndex(({ id }) => id === routeActivityId) ?? -1)
      : -1;
  const previousActivity =
    activityIndex > 0 ? track?.activities[activityIndex - 1] : undefined;
  const nextActivity =
    activityIndex >= 0 ? track?.activities[activityIndex + 1] : undefined;
  useEffect(() => {
    if (!routeTrackId) {
      loadedTrack.current = null;
      return;
    }
    const cached = loadedTrack.current;
    if (
      !showsTrackOverview &&
      cached?.id === routeTrackId &&
      cached.userId === userId &&
      cached.planRevision === planRevision &&
      cached.retry === routeRetry
    )
      return;

    loadedTrack.current = null;
    const controller = new AbortController();
    const { signal } = controller;
    queueMicrotask(() => {
      if (!signal.aborted) {
        setTrackBusy(true);
        setTrackError(null);
      }
    });
    void api
      .GET('/api/tracks/{trackId}', {
        params: { path: { trackId: routeTrackId } },
        signal,
      })
      .then(({ data, response }) => {
        if (signal.aborted) return;
        if (!data || !response.ok) {
          if (!isAccessFailure(response)) throw new Error();
          setTrack(null);
          setTrackError('access');
          return;
        }
        loadedTrack.current = {
          id: routeTrackId,
          userId,
          planRevision,
          retry: routeRetry,
        };
        setTrack(data);
      })
      .catch(() => {
        if (!signal.aborted) setTrackError('retry');
      })
      .finally(() => {
        if (!signal.aborted) setTrackBusy(false);
      });
    return () => controller.abort();
  }, [routeTrackId, showsTrackOverview, userId, planRevision, routeRetry]);

  useEffect(() => {
    if (!routeTrackId || !routeActivityId) return;
    const controller = new AbortController();
    const { signal } = controller;
    queueMicrotask(() => {
      if (!signal.aborted) {
        setActivityBusy(true);
        setActivityError(null);
      }
    });
    void api
      .GET('/api/tracks/{trackId}/activities/{activityId}', {
        params: {
          path: { trackId: routeTrackId, activityId: routeActivityId },
        },
        signal,
      })
      .then(({ data, response }) => {
        if (signal.aborted) return;
        if (!response.ok || !data) {
          if (!isAccessFailure(response)) throw new Error();
          setActivity(null);
          setActivityError('access');
          return;
        }
        setActivity(data);
        setActivityRevision((value) => value + 1);
      })
      .catch(() => {
        if (!signal.aborted) setActivityError('retry');
      })
      .finally(() => {
        if (!signal.aborted) setActivityBusy(false);
      });
    return () => controller.abort();
  }, [routeTrackId, routeActivityId, userId, planRevision, routeRetry]);

  const busy =
    path === '/trilhas'
      ? catalogBusy
      : Boolean(
          routeTrackId && (trackBusy || (routeActivityId && activityBusy)),
        );
  const routeError = trackError ?? (routeActivityId ? activityError : null);
  const openPlans = () => void navigate('/planos');
  const isEnthusiast = effectivePlan === 'ENTUSIASTA';
  const routeFeedback = busy ? (
    <p role="status">
      {routeActivityId ? 'Carregando atividade...' : 'Carregando trilha...'}
    </p>
  ) : routeError === 'access' &&
    routeActivityId &&
    isEnthusiast &&
    track?.id === routeTrackId ? (
    <PlanAccessLock access="a esta atividade" onOpenPlans={openPlans} />
  ) : routeError === 'access' ? (
    <p role="alert">
      Esta trilha ou atividade está indisponível para seu acesso atual.{' '}
      <a
        className="action"
        href="/trilhas"
        onClick={(event) => follow(event, '/trilhas')}
      >
        Explorar trilhas
      </a>
    </p>
  ) : routeError === 'retry' ? (
    <p role="alert">
      Não foi possível carregar os dados. Tente novamente.{' '}
      <button onClick={() => setRouteRetry((value) => value + 1)}>
        Tentar novamente
      </button>
    </p>
  ) : null;

  useEffect(() => {
    document.getElementById('conteudo')?.focus();
  }, [path]);

  const navigationTheme = !user
    ? 'visitor'
    : user.canManageContent
      ? 'administrator'
      : (effectivePlan ?? 'ENTUSIASTA');
  const avatar = (
    <ProfileAvatar photo={profile?.avatar} profile={navigationTheme} />
  );

  return (
    <div
      className={`app-shell${path === '/conta' && !user ? ' account-layout' : ''}${routeActivityId ? ' is-studying' : ''}`}
      data-navigation-theme={navigationTheme}
      data-editor-theme={preferences.theme}
      style={
        { '--study-code-size': `${preferences.fontSize}px` } as CSSProperties
      }
    >
      <a
        className="skip-link"
        inert={menuOpen}
        href="#conteudo"
        onClick={(event) => {
          event.preventDefault();
          document.getElementById('conteudo')?.focus();
        }}
      >
        Ir para o conteúdo
      </a>
      <div className="mobile-head">
        <a
          href="/"
          className="mobile-brand"
          onClick={(event) => follow(event, '/')}
        >
          <span className="brand-mark" aria-hidden="true">
            <Icon name="code" />
          </span>
          CodeClass
        </a>
        <button
          ref={menuToggle}
          type="button"
          className="menu-toggle"
          aria-expanded={menuOpen}
          aria-controls="sidebar"
          onClick={() => setMenuOpen(!menuOpen)}
        >
          {menuOpen ? 'Fechar menu' : 'Abrir menu'}
        </button>
      </div>
      {menuOpen && (
        <button
          type="button"
          className="mobile-backdrop"
          aria-label="Fechar navegação"
          tabIndex={-1}
          onClick={closeMenu}
        />
      )}
      <aside
        id="sidebar"
        className={`sidebar${menuOpen ? ' is-open' : ''}`}
        data-classroom-member={hasClassroom}
      >
        <a
          href="/"
          className="brand"
          aria-label="CodeClass, início"
          onClick={(event) => follow(event, '/')}
        >
          <span className="brand-mark" aria-hidden="true">
            <Icon name="code" />
          </span>
          <span>
            Code<span>Class</span>
          </span>
        </a>
        <nav
          ref={navigation}
          aria-label="Menu principal"
          className="navigation"
        >
          <a
            href="/"
            aria-current={path === '/' ? 'page' : undefined}
            onClick={(event) => follow(event, '/')}
          >
            <Icon name="home" />
            Início
          </a>
          <a
            href="/trilhas"
            aria-current={
              path === '/trilhas' || Boolean(route) ? 'page' : undefined
            }
            onClick={(event) => follow(event, '/trilhas')}
          >
            <Icon name="book" />
            Trilhas
          </a>
          {user && (
            <a
              href="/turmas"
              aria-current={path === '/turmas' ? 'page' : undefined}
              onClick={(event) => follow(event, '/turmas')}
            >
              <Icon name="group" />
              Turmas
            </a>
          )}
          {user && (
            <a
              href="/desafios"
              aria-current={path === '/desafios' ? 'page' : undefined}
              onClick={(event) => follow(event, '/desafios')}
            >
              <Icon name="medal" />
              Desafios
            </a>
          )}
          {user && (
            <a
              href="/provas"
              aria-current={path === '/provas' ? 'page' : undefined}
              onClick={(event) => follow(event, '/provas')}
            >
              <Icon name="flame" />
              Provas de Fogo
            </a>
          )}
          {user && (
            <a
              href="/progresso"
              aria-current={path === '/progresso' ? 'page' : undefined}
              onClick={(event) => follow(event, '/progresso')}
            >
              <Icon name="chart" />
              Desempenho
            </a>
          )}
          {user && (
            <a
              href="/planos"
              aria-current={path === '/planos' ? 'page' : undefined}
              onClick={(event) => follow(event, '/planos')}
            >
              <Icon name="bolt" />
              Planos
            </a>
          )}
          {user?.canManageContent && (
            <a
              href="/administracao"
              aria-current={path === '/administracao' ? 'page' : undefined}
              onClick={(event) => follow(event, '/administracao')}
            >
              <Icon name="settings" />
              Administração
            </a>
          )}
          <a
            href="/conta"
            aria-current={path === '/conta' ? 'page' : undefined}
            onClick={(event) => follow(event, '/conta')}
          >
            <Icon name="user" />
            {user ? 'Meu perfil' : 'Entrar'}
          </a>
          {user && (
            <a
              href="/configuracoes"
              aria-current={path === '/configuracoes' ? 'page' : undefined}
              onClick={(event) => follow(event, '/configuracoes')}
            >
              <Icon name="settings" />
              Configurações
            </a>
          )}
        </nav>
        {user && (
          <SidebarUser
            key={user.id}
            name={user.name}
            avatar={avatar}
            plan={effectivePlan}
            canManageContent={user.canManageContent}
            hasClassroom={hasClassroom}
            summary={summary}
            onOpen={() => {
              void navigate('/conta').then((allowed) => {
                if (allowed && menuOpen && path === '/conta') closeMenu();
              });
            }}
          />
        )}
      </aside>
      <main
        id="conteudo"
        className="main-content"
        inert={menuOpen}
        tabIndex={-1}
      >
        <header className="welcome home-welcome" hidden={path !== '/'}>
          <h1>{user ? `Olá, ${user.name}!` : 'Bem-vindo ao CodeClass!'}</h1>
          <p>
            {user
              ? 'Continue aprendendo no seu ritmo.'
              : 'Aprenda programação em C e acompanhe sua evolução.'}
          </p>
          <time
            className="home-date"
            dateTime={new Date().toLocaleDateString('sv-SE')}
          >
            {new Date().toLocaleDateString('pt-BR', {
              weekday: 'long',
              day: 'numeric',
              month: 'long',
            })}
          </time>
          {!user && (
            <a
              href="/conta"
              className="action"
              onClick={(event) => follow(event, '/conta')}
            >
              Entrar ou criar conta
            </a>
          )}
        </header>
        {path === '/' && (
          <HomeDashboard
            key={user?.id ?? 'visitor'}
            signedIn={Boolean(user)}
            revision={progressRevision}
            progress={trackProgress}
            onOpenTrack={openTrack}
            onOpenActivity={openHistoryActivity}
            onOpenTracks={() => void navigate('/trilhas')}
            onOpenChallenges={() => void navigate('/desafios')}
            onProgressChanged={onProgressChanged}
          />
        )}
        {path === '/conta' && !user && (
          <header className="access-head">
            <a
              href="/"
              className="access-brand"
              onClick={(event) => follow(event, '/')}
            >
              <span className="brand-mark" aria-hidden="true">
                <Icon name="code" />
              </span>
              CodeClass
            </a>
            <a
              className="action"
              href="/trilhas"
              onClick={(event) => follow(event, '/trilhas')}
            >
              Explorar trilhas
            </a>
          </header>
        )}
        <div
          id="conta"
          className={
            user ? 'account-panel signed-in-account' : 'panel account-panel'
          }
          tabIndex={-1}
          hidden={path !== '/conta'}
        >
          {!user && path === '/conta' && (
            <aside className="access-art" aria-hidden="true">
              <div className="access-message">
                <h2>
                  Aprenda C<br />
                  <em>na prática.</em>
                </h2>
                <p>Explore trilhas, escreva código e acompanhe sua evolução.</p>
              </div>
              <img src={accessArt} alt="" />
            </aside>
          )}
          <AuthScreen
            user={user}
            onUserChange={onUserChange}
            canLeave={canLeaveSession}
            onAuthLink={onAuthLink}
            onSignedIn={onSignedIn}
            signedInView={
              path === '/conta' &&
              user && (
                <ProfileScreen
                  key={user.id}
                  user={user}
                  profile={profile}
                  avatarProfile={navigationTheme}
                  profileError={profileError}
                  plan={effectivePlan}
                  onOpenPlans={openPlans}
                  retryProfile={() => setProfileRetry((value) => value + 1)}
                  summary={summary}
                  summaryError={summaryError}
                  retrySummary={retrySummary}
                  progressRevision={progressRevision}
                  onSave={onProfileSaved}
                  follow={follow}
                />
              )
            }
            disableActions={
              busy ||
              draftBusy ||
              editorBusy ||
              assessmentBusy ||
              managementBusy
            }
          />
        </div>
        {path === '/configuracoes' &&
          (user ? (
            <SettingsScreen
              key={user.id}
              email={user.email}
              preferences={preferences}
              onSave={savePreferences}
              follow={follow}
            />
          ) : (
            <section className="panel">
              <h1>Configurações</h1>
              <p>Entre para acessar suas preferências de estudo.</p>
              <a
                className="action action-primary"
                href="/conta"
                onClick={(event) => follow(event, '/conta')}
              >
                Entrar
              </a>
            </section>
          ))}
        <div
          id="catalogo"
          className="catalog-section"
          tabIndex={-1}
          hidden={path !== '/trilhas'}
        >
          <header className="page-welcome">
            <h1>Trilhas</h1>
            <p>Encontre um assunto e acompanhe seu progresso em cada trilha.</p>
          </header>
          <div className="trail-controls">
            <label className="trail-search">
              <span className="visually-hidden">
                Buscar por trilha ou assunto
              </span>
              <Icon name="search" />
              <input
                ref={trailSearch}
                type="search"
                placeholder="Buscar por trilha ou assunto"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </label>
            {trackProgress && trackProgress.length > 0 && (
              <div
                className="trail-filters"
                role="group"
                aria-label="Filtrar por progresso"
              >
                {(
                  [
                    ['all', 'Todas'],
                    ['started', 'Em andamento'],
                    ['not-started', 'Não iniciadas'],
                    ['completed', 'Concluídas'],
                  ] as const
                ).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={trackFilter === value}
                    onClick={() => setTrackFilter(value)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
          </div>
          {catalogBusy && <p role="status">Carregando...</p>}
          {catalogError && (
            <p role="alert">
              {catalogError}{' '}
              <button
                onClick={() => setCatalogRetry((value) => value + 1)}
                disabled={busy || draftBusy}
              >
                Carregar trilhas
              </button>
            </p>
          )}
          {tracks &&
            (() => {
              const visible = tracks.filter(
                (item) =>
                  `${item.title} ${item.topic} ${item.description}`
                    .toLocaleLowerCase('pt-BR')
                    .includes(search.trim().toLocaleLowerCase('pt-BR')) &&
                  (!trackProgress ||
                    trackFilter === 'all' ||
                    statusFor(item.id) === trackFilter),
              );
              return (
                <section aria-label="Resultados de trilhas">
                  <p className="trail-count" role="status">
                    {visible.length}{' '}
                    {visible.length === 1
                      ? 'trilha encontrada'
                      : 'trilhas encontradas'}
                  </p>
                  {visible.length === 0 ? (
                    <div className="panel trail-empty">
                      <Icon name="search" />
                      <p>Nenhuma trilha encontrada.</p>
                      {(search.trim() || trackFilter !== 'all') && (
                        <button
                          type="button"
                          onClick={() => {
                            setSearch('');
                            setTrackFilter('all');
                            trailSearch.current?.focus();
                          }}
                        >
                          Limpar busca e filtros
                        </button>
                      )}
                    </div>
                  ) : (
                    <ul className="track-grid">
                      {visible.map((item) => (
                        <li key={item.id} className="track-card">
                          <img
                            className="track-cover"
                            src={coverForTrack(item.topic)}
                            alt=""
                            loading="lazy"
                            decoding="async"
                          />
                          <div className="track-copy">
                            {statusFor(item.id) && (
                              <span
                                className={`trail-badge ${statusFor(item.id)}`}
                              >
                                {statusFor(item.id) === 'completed'
                                  ? 'Concluída'
                                  : statusFor(item.id) === 'started'
                                    ? 'Em andamento'
                                    : 'Não iniciada'}
                              </span>
                            )}
                            <h2>{item.title}</h2>
                            <p>{item.description}</p>
                            <small>
                              {item.activityCount === 0
                                ? 'Sem atividades disponíveis para o seu acesso'
                                : `${!user ? 'Prévia gratuita · ' : ''}${item.activityCount} ${item.activityCount === 1 ? 'atividade disponível' : 'atividades disponíveis'}`}
                            </small>
                            {progressFor(item.id) &&
                              progressFor(item.id)!.total > 0 && (
                                <div className="track-progress">
                                  <small>
                                    {progressFor(item.id)!.completed} de{' '}
                                    {progressFor(item.id)!.total} atividades
                                    publicadas concluídas
                                  </small>
                                  <progress
                                    value={progressFor(item.id)!.completed}
                                    max={progressFor(item.id)!.total}
                                    aria-label={`Progresso na trilha ${item.title}`}
                                  />
                                </div>
                              )}
                            <button
                              className="action"
                              disabled={busy || draftBusy}
                              onClick={() => openTrack(item.id)}
                              aria-label={`Ver trilha ${item.title}`}
                            >
                              Ver trilha
                            </button>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              );
            })()}
        </div>
        <div
          className="catalog-section"
          hidden={!routeTrackId || Boolean(routeActivityId)}
        >
          <a
            className="action"
            href="/trilhas"
            onClick={(event) => follow(event, '/trilhas')}
          >
            Voltar para trilhas
          </a>
          {routeTrackId && !routeActivityId && routeFeedback}
          {!routeError && track && track.id === routeTrackId && (
            <section className="track-detail" aria-labelledby="track-title">
              <div className="track-detail-header">
                <div>
                  <h1 id="track-title">{track.title}</h1>
                  <p>{track.description}</p>
                </div>
                <img src={coverForTrack(track.topic)} alt="" />
              </div>
              {progressFor(track.id) && progressFor(track.id)!.total > 0 && (
                <div className="track-overview">
                  <h3>Seu progresso</h3>
                  <div>
                    <span>
                      {progressFor(track.id)!.completed} de{' '}
                      {progressFor(track.id)!.total} atividades publicadas
                      concluídas
                    </span>
                    <progress
                      value={progressFor(track.id)!.completed}
                      max={progressFor(track.id)!.total}
                      aria-label={`Progresso na trilha ${track.title}`}
                    />
                  </div>
                </div>
              )}
              <h2 className="track-activities-title">Atividades</h2>
              {track.activities.length === 0 ? (
                <>
                  <p>
                    O acesso às atividades pode ser liberado pelo plano ou por
                    uma atribuição de turma.
                  </p>
                  <a
                    className="action action-primary"
                    href={user ? '/planos' : '/conta'}
                    onClick={(event) =>
                      follow(event, user ? '/planos' : '/conta')
                    }
                  >
                    {user ? 'Ver planos' : 'Entrar para verificar meu acesso'}
                  </a>
                </>
              ) : (
                <ol className="track-activities">
                  {track.activities.map((item) => (
                    <li key={item.id}>
                      <span className="activity-symbol">
                        <Icon
                          name={
                            item.kind === 'THEORY'
                              ? 'book'
                              : item.kind === 'CODING'
                                ? 'code'
                                : 'choices'
                          }
                        />
                      </span>
                      <span className="activity-name">
                        {item.title}
                        <small>
                          {item.kind === 'THEORY'
                            ? 'Teoria'
                            : item.kind === 'CODING'
                              ? 'Exercício de código'
                              : 'Múltipla escolha'}
                        </small>
                        {item.completed && <CompletionBadge />}
                      </span>
                      <button
                        className="action"
                        disabled={busy || draftBusy}
                        onClick={() => openActivity(item.id)}
                        aria-label={item.title}
                      >
                        Abrir
                      </button>
                    </li>
                  ))}
                </ol>
              )}
              {isEnthusiast &&
                track.hasLockedActivities &&
                track.activities.length > 0 && (
                  <PlanAccessLock
                    access="às demais atividades desta trilha"
                    onOpenPlans={openPlans}
                  />
                )}
            </section>
          )}
        </div>
        <div
          className="catalog-section activity-page"
          hidden={!routeActivityId}
        >
          {routeTrackId && (
            <header className="study-top">
              {track?.id === routeTrackId && (
                <p>
                  <Icon name="book" /> {track.title}
                </p>
              )}
              <a
                className="action"
                href={`/trilhas/${routeTrackId}`}
                onClick={(event) => follow(event, `/trilhas/${routeTrackId}`)}
              >
                Voltar para a trilha
              </a>
            </header>
          )}
          {routeActivityId && routeFeedback}
          {!routeError && activity && activity.id === routeActivityId && (
            <div className="study-layout">
              <aside
                className="study-context"
                aria-label="Contexto da atividade"
              >
                <p>
                  {activity.kind === 'THEORY'
                    ? 'Teoria'
                    : activity.kind === 'CODING'
                      ? 'Exercício de código'
                      : 'Múltipla escolha'}
                </p>
                {activityIndex >= 0 && (
                  <p>
                    Atividade {activityIndex + 1} de {track?.activities.length}
                  </p>
                )}
              </aside>
              <article
                key={activity.id}
                className="panel activity-panel"
                aria-labelledby="activity-title"
              >
                <h1 id="activity-title">{activity.title}</h1>
                <p className="activity-reading">{activity.content}</p>
                {user && (
                  <ActivityCompletion
                    key={`${user.id}:${activity.id}:${activityRevision}`}
                    trackId={activity.trackId}
                    activityId={activity.id}
                    theory={activity.kind === 'THEORY'}
                    revision={progressRevision}
                    disabled={busy}
                    onProgressChanged={onProgressChanged}
                  />
                )}
                {activity.kind === 'CODING' && user ? (
                  <Suspense
                    fallback={<p role="status">Carregando editor...</p>}
                  >
                    <DraftEditor
                      key={`${activity.id}:${user.id}:${activityRevision}`}
                      activity={activity}
                      preferences={preferences}
                      disabled={busy}
                      onDirtyChange={setDraftDirty}
                      onBusyChange={setDraftBusy}
                      onProgressChanged={onProgressChanged}
                      saveRef={saveDraft}
                      watchSubmission={watchSubmission}
                      submissionUpdates={submissionUpdates}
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
                  <p>
                    <a
                      className="action action-primary"
                      href="/conta"
                      onClick={(event) => follow(event, '/conta')}
                    >
                      Entre para editar e salvar seu código.
                    </a>
                  </p>
                )}
                {activity.kind === 'MULTIPLE_CHOICE' && user && (
                  <ChoiceActivity
                    key={`${activity.id}:${activityRevision}`}
                    activity={activity}
                    onProgressChanged={onProgressChanged}
                  />
                )}
                {activity.kind === 'MULTIPLE_CHOICE' && !user && (
                  <p>
                    <a
                      className="action action-primary"
                      href="/conta"
                      onClick={(event) => follow(event, '/conta')}
                    >
                      Entre para responder à atividade.
                    </a>
                  </p>
                )}
                {routeTrackId && (previousActivity || nextActivity) && (
                  <nav
                    className="study-navigation"
                    aria-label="Atividades da trilha"
                  >
                    {previousActivity && (
                      <a
                        className="action"
                        href={`/trilhas/${routeTrackId}/atividades/${previousActivity.id}`}
                        onClick={(event) =>
                          follow(
                            event,
                            `/trilhas/${routeTrackId}/atividades/${previousActivity.id}`,
                          )
                        }
                      >
                        ← Atividade anterior
                      </a>
                    )}
                    {nextActivity && (
                      <a
                        className="action action-primary study-next"
                        href={`/trilhas/${routeTrackId}/atividades/${nextActivity.id}`}
                        onClick={(event) =>
                          follow(
                            event,
                            `/trilhas/${routeTrackId}/atividades/${nextActivity.id}`,
                          )
                        }
                      >
                        Próxima atividade →
                      </a>
                    )}
                  </nav>
                )}
              </article>
            </div>
          )}
        </div>
        <div
          id="progresso"
          className="feature-panels"
          tabIndex={-1}
          hidden={path !== '/progresso'}
        >
          {user && (
            <header className="page-welcome">
              <h1>Desempenho</h1>
            </header>
          )}
          {user && (
            <ProgressPanel
              key={`progress:${user.id}`}
              visible={path === '/progresso'}
              summary={summary}
              summaryError={summaryError}
              retrySummary={retrySummary}
              watchSubmission={watchSubmission}
              submissionUpdates={submissionUpdates}
              revision={progressRevision}
              disabled={busy || draftBusy}
              onOpenActivity={openHistoryActivity}
            />
          )}
        </div>
        {user && path === '/desafios' && (
          <div id="desafios" className="feature-panels" tabIndex={-1}>
            <header className="page-welcome">
              <h1 id="challenges-heading">Desafios</h1>
              <p>
                {isEnthusiast
                  ? 'Complete missões diárias e acompanhe seu progresso.'
                  : 'Complete missões diárias, avance nas listas e conquiste medalhas.'}
              </p>
            </header>
            <ChallengesPanel
              key={`challenges:${user.id}`}
              revision={progressRevision}
              onProgressChanged={onProgressChanged}
              onOpenTracks={() => void navigate('/trilhas')}
              onOpenPlans={openPlans}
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
            <header className="page-welcome">
              <h1 id="assessments-heading">Provas de Fogo</h1>
              <p>Consulte as provas disponíveis e acompanhe seus resultados.</p>
            </header>
            {isEnthusiast ? (
              <PlanAccessLock
                access="às Provas de Fogo"
                onOpenPlans={openPlans}
              />
            ) : effectivePlan ? (
              <AssessmentsPanel
                key={`assessments:${user.id}`}
                visible={path === '/provas'}
                onDirtyChange={setAssessmentDirty}
                onCopyAvailableChange={setAssessmentCopyAvailable}
                onBusyChange={setAssessmentBusy}
              />
            ) : (
              path === '/provas' && (
                <p role="status">Carregando acesso às provas...</p>
              )
            )}
          </div>
        )}
        <div
          id="turmas"
          className="feature-panels"
          tabIndex={-1}
          hidden={path !== '/turmas'}
        >
          {user && (
            <header className="page-welcome">
              <h1>Turmas</h1>
              <p>
                {isEnthusiast
                  ? 'Veja as turmas de que você participa e suas atividades atribuídas.'
                  : 'Veja suas atividades atribuídas e acompanhe as turmas que você gerencia.'}
              </p>
            </header>
          )}
          <StudentClassrooms
            key={user?.id ?? 'anonymous'}
            signedIn={user !== null}
            items={enrollments.items}
            enrollmentFailed={enrollments.error}
            reloadEnrollments={enrollments.reload}
            progressRevision={progressRevision}
            onOpenActivity={openHistoryActivity}
            onInviteLink={onInviteLink}
            onOpenAccount={(event) => follow(event, '/conta')}
          />
        </div>
        {user && path === '/planos' && (
          <header className="page-welcome">
            <h1>Planos</h1>
            <p>Escolha como estudar ou acompanhar sua turma.</p>
          </header>
        )}
        <div
          className="feature-panels"
          hidden={path !== '/turmas' && path !== '/planos'}
        >
          {user && (
            <AcademicTestPlan
              key={`plan:${user.id}`}
              view={path === '/turmas' ? 'classrooms' : 'plans'}
              plansVisible={path === '/planos'}
              onPlanConfirmed={onPlanConfirmed}
              canLeaveSession={canLeaveSession}
              onOpenPlans={() => void navigate('/planos')}
              revision={planRevision}
              onPlanLoaded={setEffectivePlan}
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
                setPlanRevision((value) => value + 1);
                onProgressChanged();
              }}
            />
          )}
        </div>
        {user?.canManageContent && (
          <div className="feature-panels" hidden={path !== '/administracao'}>
            <ContentEditor
              key={`content:${user.id}`}
              onDirtyChange={setEditorDirty}
              onBusyChange={setEditorBusy}
            />
            <ContentManagement
              key={`management:${user.id}`}
              onDirtyChange={setManagementDirty}
              onBusyChange={setManagementBusy}
            />
          </div>
        )}
        {!user &&
          ['/progresso', '/desafios', '/provas', '/planos'].includes(path) && (
            <section className="panel">
              <h1>Entre para continuar</h1>
              <p>Acesse sua conta para consultar esta página.</p>
              <a
                className="action action-primary"
                href="/conta"
                onClick={(event) => follow(event, '/conta')}
              >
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
              <a
                className="action action-primary"
                href="/conta"
                onClick={(event) => follow(event, '/conta')}
              >
                Entrar
              </a>
            </section>
          )}
        {path !== '/' &&
          path !== '/conta' &&
          path !== '/trilhas' &&
          !route &&
          !(path === '/administracao' && user?.canManageContent) &&
          ![
            '/turmas',
            '/desafios',
            '/provas',
            '/progresso',
            '/planos',
            '/configuracoes',
          ].includes(path) && (
            <section className="panel">
              <h1>Página não encontrada</h1>
              <a
                className="action"
                href="/"
                onClick={(event) => follow(event, '/')}
              >
                Voltar ao início
              </a>
            </section>
          )}
      </main>
    </div>
  );
}
