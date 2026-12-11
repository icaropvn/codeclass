import { useEffect, useState } from 'react';
import { api } from '../../shared/api/client';
import type { components } from '../../shared/api/schema';
import { artForTrack } from '../learning/track-art';
import { DailyMissionCards } from '../assessments/ChallengeJourney';
import { useChallengeJourney } from '../assessments/useChallengeJourney';

type Track = components['schemas']['TrackSummaryDto'];
type TrackProgress = components['schemas']['TrackCompletionDto'];

function HomeDailyMissions({
  revision,
  onProgressChanged,
}: {
  revision: number;
  onProgressChanged: () => void;
}) {
  const { loaded, error, retry } = useChallengeJourney(
    revision,
    onProgressChanged,
  );
  return (
    <>
      {error && (
        <p role="alert">
          Não foi possível carregar as missões diárias.{' '}
          <button type="button" onClick={retry}>
            Tentar novamente
          </button>
        </p>
      )}
      {!loaded && !error && <p role="status">Carregando missões diárias...</p>}
      {loaded && <DailyMissionCards missions={loaded.journey.daily} />}
    </>
  );
}

export function HomeDashboard({
  signedIn,
  revision,
  progress,
  onOpenTrack,
  onOpenActivity,
  onOpenChallenges,
  onProgressChanged,
  onOpenTracks,
}: {
  signedIn: boolean;
  revision: number;
  progress: TrackProgress[] | null;
  onOpenTrack: (id: string) => void;
  onOpenActivity: (trackId: string, activityId: string) => void;
  onOpenChallenges: () => void;
  onProgressChanged: () => void;
  onOpenTracks: () => void;
}) {
  const [tracks, setTracks] = useState<Track[] | null>(null);
  const [tracksError, setTracksError] = useState(false);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let active = true;
    void api
      .GET('/api/tracks')
      .then(({ data, response }) => {
        if (!response.ok || !data) throw new Error();
        if (active) {
          setTracks(data);
          setTracksError(false);
        }
      })
      .catch(() => {
        if (active) setTracksError(true);
      });
    return () => {
      active = false;
    };
  }, [revision, retry]);

  const inProgress = new Set(
    progress
      ?.filter(({ completed, total }) => completed > 0 && completed < total)
      .map(({ trackId }) => trackId),
  );
  const accessibleTracks = tracks?.filter(
    ({ activityCount }) => activityCount > 0,
  );
  const featured =
    accessibleTracks &&
    [
      ...accessibleTracks.filter(
        ({ id, nextActivity }) => nextActivity && inProgress.has(id),
      ),
      ...accessibleTracks.filter(
        ({ id, nextActivity }) => nextActivity && !inProgress.has(id),
      ),
      ...accessibleTracks.filter(({ nextActivity }) => !nextActivity),
    ].slice(0, 2);

  return (
    <div className="home-dashboard">
      <section className="home-section" aria-labelledby="home-tracks-title">
        <div className="section-heading">
          <h2 id="home-tracks-title">Trilhas para estudar</h2>
          <button className="action" onClick={onOpenTracks}>
            Ver trilhas
          </button>
        </div>
        {tracksError ? (
          <p role="alert">
            Não foi possível carregar as trilhas.{' '}
            <button onClick={() => setRetry((n) => n + 1)}>
              Tentar novamente
            </button>
          </p>
        ) : !featured ? (
          <p role="status">Carregando trilhas...</p>
        ) : featured.length === 0 ? (
          <p>Nenhuma trilha disponível no momento.</p>
        ) : (
          <div className="home-track-grid">
            {featured.map((track, index) => {
              const completion = progress?.find(
                ({ trackId }) => trackId === track.id,
              );
              const nextActivity = track.nextActivity;
              return (
                <article
                  className={`home-track${index === 0 ? ' featured' : ''}`}
                  key={track.id}
                >
                  <div>
                    <h3>{track.title}</h3>
                    <p>{track.description}</p>
                    <small>
                      {track.activityCount}{' '}
                      {track.activityCount === 1
                        ? 'atividade disponível'
                        : 'atividades disponíveis'}
                    </small>
                    {completion && completion.total > 0 && (
                      <div className="home-track-progress">
                        <small>
                          {completion.completed} de {completion.total}{' '}
                          concluídas
                        </small>
                        <progress
                          value={completion.completed}
                          max={completion.total}
                          aria-label={`Progresso na trilha ${track.title}`}
                        />
                      </div>
                    )}
                    <div className="home-track-actions">
                      {nextActivity && (
                        <button
                          className="action action-primary"
                          onClick={() =>
                            onOpenActivity(track.id, nextActivity.id)
                          }
                        >
                          {inProgress.has(track.id) ? 'Retomar' : 'Começar'}:{' '}
                          {nextActivity.title}
                        </button>
                      )}
                      <button
                        className="action"
                        onClick={() => onOpenTrack(track.id)}
                      >
                        Ver trilha
                      </button>
                    </div>
                  </div>
                  <img src={artForTrack(track.topic)} alt="" />
                </article>
              );
            })}
          </div>
        )}
      </section>
      {signedIn && (
        <section
          className="home-section"
          aria-labelledby="home-challenges-title"
        >
          <div className="section-heading">
            <h2 id="home-challenges-title">Desafios</h2>
            <button className="action" onClick={onOpenChallenges}>
              Ver desafios
            </button>
          </div>
          <HomeDailyMissions
            revision={revision}
            onProgressChanged={onProgressChanged}
          />
        </section>
      )}
    </div>
  );
}
