import { useEffect, useState } from 'react';
import { api } from '../../shared/api/client';
import { Icon } from '../../shared/ui/Icon';
import type { components } from '../../shared/api/schema';
import { achievementNames } from './achievement-names';

type Challenge = components['schemas']['ChallengeResultDto'];
type Achievement = components['schemas']['AchievementDto'];

export function ChallengesPanel({
  revision,
  onOpenActivity,
  onOpenTracks,
}: {
  revision: number;
  onOpenActivity: (trackId: string, activityId: string) => void;
  onOpenTracks: () => void;
}) {
  const [challenges, setChallenges] = useState<Challenge[] | null>(null);
  const [achievements, setAchievements] = useState<Achievement[] | null>(null);
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    void Promise.all([api.GET('/api/challenges'), api.GET('/api/achievements')])
      .then(([challengeResult, achievementResult]) => {
        if (
          !challengeResult.response.ok ||
          !challengeResult.data ||
          !achievementResult.response.ok ||
          !achievementResult.data
        )
          throw new Error();
        if (active) {
          setChallenges(challengeResult.data);
          setAchievements(achievementResult.data);
          setError(false);
        }
      })
      .catch(() => {
        if (active) setError(true);
      });
    return () => {
      active = false;
    };
  }, [revision, retry]);
  return (
    <section className="challenges-panel" aria-labelledby="challenges-heading">
      <div className="panel-heading">
        <div>
          <p className="panel-kicker">Sua jornada</p>
          <h2 id="challenges-heading">Desafios e conquistas</h2>
          <p>Acompanhe suas metas e o que você já conquistou.</p>
        </div>
        <span className="panel-icon" aria-hidden="true">
          <Icon name="medal" />
        </span>
      </div>
      {error && (
        <p role="alert">
          Não foi possível carregar desafios e conquistas.{' '}
          <button onClick={() => setRetry((n) => n + 1)}>
            Tentar novamente
          </button>
        </p>
      )}
      {!challenges && !error && <p>Carregando desafios...</p>}
      {challenges && (
        <>
          <h3>Desafios</h3>
          {challenges.length === 0 ? (
            <>
              <p className="empty-state-message">
                Nenhum desafio disponível no momento.
              </p>
              <button className="action" onClick={onOpenTracks}>
                Explorar trilhas
              </button>
            </>
          ) : (
            <div className="cards-grid challenge-grid">
              {challenges.map((item) => {
                const next = item.activities?.find(
                  (activity) => !activity.completed,
                );
                return (
                  <article
                    className={
                      item.completed === item.activityIds.length
                        ? 'info-card challenge-complete'
                        : 'info-card'
                    }
                    key={item.id}
                  >
                    <small>
                      Até {new Date(item.endsAt).toLocaleString('pt-BR')}
                    </small>
                    <h4>{item.title}</h4>
                    <p>
                      {item.completed} de {item.activityIds.length} atividades
                      concluídas
                    </p>
                    <progress
                      max={item.activityIds.length || 1}
                      value={item.completed}
                      aria-label={`Progresso em ${item.title}`}
                    />
                    {item.activities && (
                      <ul>
                        {item.activities.map((activity) => (
                          <li key={activity.id}>
                            {activity.title} ·{' '}
                            {activity.completed ? 'Concluída' : 'Pendente'}
                          </li>
                        ))}
                      </ul>
                    )}
                    {next && (
                      <button
                        className="action action-primary"
                        onClick={() => onOpenActivity(next.trackId, next.id)}
                      >
                        {item.completed > 0
                          ? 'Continuar desafio'
                          : 'Começar desafio'}
                      </button>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </>
      )}
      {achievements && (
        <>
          <h3>Conquistas</h3>
          {achievements.length === 0 ? (
            <p className="empty-state-message">
              Suas conquistas aparecerão aqui quando você avançar nos estudos.
            </p>
          ) : (
            <div className="cards-grid">
              {achievements.map((item) => (
                <article className="info-card achievement-card" key={item.key}>
                  <Icon name="medal" />
                  <div>
                    <h4>{achievementNames[item.key] ?? item.key}</h4>
                    <p>
                      Conquistada em{' '}
                      {new Date(item.awardedAt).toLocaleDateString('pt-BR')}
                    </p>
                  </div>
                </article>
              ))}
            </div>
          )}
        </>
      )}
    </section>
  );
}
