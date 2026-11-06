import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { api } from '../../shared/api/client';
import type { components } from '../../shared/api/schema';
import { AuthScreen } from '../auth/AuthScreen';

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
  const [draftBusy, setDraftBusy] = useState(false);

  const onUserChange = useCallback((next: User | null) => {
    setDraftDirty(false);
    setUser(next);
  }, []);

  function canLeave() {
    if (draftBusy) return false;
    return (
      !draftDirty ||
      window.confirm('Há alterações não salvas. Deseja descartá-las?')
    );
  }

  useEffect(() => {
    if (!draftDirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [draftDirty]);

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

  function loadTracks() {
    if (!canLeave()) return;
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
    if (!canLeave()) return;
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

  function openActivity(id: string) {
    if (!track) return;
    if (!canLeave()) return;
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

  return (
    <main aria-busy={busy}>
      <h1>CodeClass</h1>
      <AuthScreen
        user={user}
        onUserChange={onUserChange}
        canLeave={canLeave}
        disableActions={busy || draftBusy}
      />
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
          <p>{activity.content}</p>
          {activity.kind === 'CODING' && user ? (
            <Suspense fallback={<p role="status">Carregando editor...</p>}>
              <DraftEditor
                key={`${activity.id}:${user.id}:${activityRevision}`}
                activity={activity}
                disabled={busy}
                onDirtyChange={setDraftDirty}
                onBusyChange={setDraftBusy}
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
        </article>
      )}
    </main>
  );
}
