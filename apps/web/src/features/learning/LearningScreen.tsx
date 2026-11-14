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
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [draftDirty, setDraftDirty] = useState(false);
  const [editorDirty, setEditorDirty] = useState(false);
  const [editorBusy, setEditorBusy] = useState(false);
  const [draftBusy, setDraftBusy] = useState(false);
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
    if (editorBusy) return false;
    if (
      editorDirty &&
      !window.confirm('Descartar alterações editoriais não salvas ao sair?')
    )
      return false;
    return canLeave();
  }

  useEffect(() => {
    if (!draftDirty && !editorDirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [draftDirty, editorDirty]);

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

  async function openTrack(id: string) {
    if (!(await canLeave())) return;
    void load(async () => {
      const { data, error } = await api.GET('/api/tracks/{trackId}', {
        params: { path: { trackId: id } },
      });
      if (error || !data) throw new Error('Falha na consulta');
      setTrack(data);
      setActivity(null);
      setDraftDirty(false);
    });
  }

  async function openActivity(id: string) {
    if (!track) return;
    if (!(await canLeave())) return;
    void load(async () => {
      const { data, error } = await api.GET(
        '/api/tracks/{trackId}/activities/{activityId}',
        { params: { path: { trackId: track.id, activityId: id } } },
      );
      if (error || !data) throw new Error('Falha na consulta');
      setActivity(data);
      setActivityRevision((value) => value + 1);
      setDraftDirty(false);
    });
  }

  async function openHistoryActivity(trackId: string, activityId: string) {
    if (!(await canLeave())) return;
    void load(async () => {
      const [trackResult, activityResult] = await Promise.all([
        api.GET('/api/tracks/{trackId}', { params: { path: { trackId } } }),
        api.GET('/api/tracks/{trackId}/activities/{activityId}', {
          params: { path: { trackId, activityId } },
        }),
      ]);
      if (!trackResult.data || !activityResult.data)
        throw new Error('Atividade indisponível');
      setTrack(trackResult.data);
      setActivity(activityResult.data);
      setActivityRevision((value) => value + 1);
      setDraftDirty(false);
    });
  }

  return (
    <main aria-busy={busy}>
      <h1>CodeClass</h1>
      <AuthScreen
        user={user}
        onUserChange={onUserChange}
        canLeave={canLeaveSession}
        disableActions={busy || draftBusy || editorBusy}
      />
      <StudentClassrooms
        key={user?.id ?? 'anonymous'}
        signedIn={user !== null}
        onOpenActivity={openHistoryActivity}
      />
      {user && (
        <AcademicTestPlan
          key={`plan:${user.id}`}
          beforePlanChange={canLeave}
          onPlanChanged={() => {
            setTracks(null);
            setTrack(null);
            setActivity(null);
            setDraftDirty(false);
            onProgressChanged();
          }}
        />
      )}
      {user && (
        <ContentEditor
          key={`content:${user.id}`}
          onDirtyChange={setEditorDirty}
          onBusyChange={setEditorBusy}
        />
      )}
      {user && (
        <ProgressPanel
          key={`progress:${user.id}`}
          revision={progressRevision}
          disabled={busy || draftBusy}
          onOpenActivity={openHistoryActivity}
        />
      )}
      <button onClick={loadTracks} disabled={busy || draftBusy}>
        Carregar trilhas
      </button>
      {busy && <p role="status">Carregando...</p>}
      {error && <p role="alert">{error}</p>}
      {tracks && (
        <section aria-labelledby="tracks-title">
          <h2 id="tracks-title">Trilhas</h2>
          {tracks.length === 0 ? (
            <p>Nenhuma trilha disponível.</p>
          ) : (
            <ul>
              {tracks.map((item) => (
                <li key={item.id}>
                  <button
                    disabled={busy || draftBusy}
                    onClick={() => openTrack(item.id)}
                  >
                    {item.title}
                  </button>{' '}
                  ({item.activityCount} atividades)
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
      {track && (
        <section aria-labelledby="track-title">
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
      {activity && (
        <article aria-labelledby="activity-title">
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
        </article>
      )}
    </main>
  );
}
