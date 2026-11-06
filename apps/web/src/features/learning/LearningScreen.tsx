import { useState } from 'react';
import { api } from '../../shared/api/client';
import type { components } from '../../shared/api/schema';
import { AuthScreen } from '../auth/AuthScreen';

type TrackSummary = components['schemas']['TrackSummaryDto'];
type TrackDetail = components['schemas']['TrackDetailDto'];
type ActivityDetail = components['schemas']['ActivityDetailDto'];

export function LearningScreen() {
  const [tracks, setTracks] = useState<TrackSummary[] | null>(null);
  const [track, setTrack] = useState<TrackDetail | null>(null);
  const [activity, setActivity] = useState<ActivityDetail | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
    void load(async () => {
      const { data, error } = await api.GET('/api/tracks');
      if (error || !data) throw new Error('Falha na consulta');
      setTracks(data);
      setTrack(null);
      setActivity(null);
    });
  }

  function openTrack(id: string) {
    void load(async () => {
      const { data, error } = await api.GET('/api/tracks/{trackId}', {
        params: { path: { trackId: id } },
      });
      if (error || !data) throw new Error('Falha na consulta');
      setTrack(data);
      setActivity(null);
    });
  }

  function openActivity(id: string) {
    if (!track) return;
    void load(async () => {
      const { data, error } = await api.GET(
        '/api/tracks/{trackId}/activities/{activityId}',
        { params: { path: { trackId: track.id, activityId: id } } },
      );
      if (error || !data) throw new Error('Falha na consulta');
      setActivity(data);
    });
  }

  return (
    <main aria-busy={busy}>
      <h1>CodeClass</h1>
      <AuthScreen />
      <button onClick={loadTracks} disabled={busy}>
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
                  <button disabled={busy} onClick={() => openTrack(item.id)}>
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
                  <button disabled={busy} onClick={() => openActivity(item.id)}>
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
          {activity.starterCode && (
            <pre>
              <code>{activity.starterCode}</code>
            </pre>
          )}
        </article>
      )}
    </main>
  );
}
