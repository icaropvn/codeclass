import { useEffect, useState } from 'react';
import type { components } from '../../shared/api/schema';
import { Icon } from '../../shared/ui/Icon';
import { CompletionBadge } from '../progress/CompletionBadge';
import { PlanAccessLock } from '../plans/PlanAccessLock';
import { useChallengeJourney } from './useChallengeJourney';

type Journey = components['schemas']['ChallengeJourneyDto'];
type Goal = components['schemas']['ChallengeGoalDto'];

function quantity(target: number, singular: string, plural: string) {
  return `${target} ${target === 1 ? singular : plural}`;
}

function acrossTracks(target: number) {
  return target === 1
    ? 'em 1 trilha'
    : `em cada uma de ${target} trilhas diferentes`;
}

const goalDescriptions: Record<string, (target: number) => string> = {
  activities: (target) =>
    `Realize ${quantity(target, 'atividade', 'atividades')}`,
  theory: (target) =>
    `Conclua ${quantity(target, 'atividade teórica', 'atividades teóricas')}`,
  choices: (target) =>
    `Acerte ${quantity(target, 'questão', 'questões')} de múltipla escolha`,
  coding: (target) =>
    `Resolva ${quantity(target, 'exercício', 'exercícios')} de código em C`,
  codingTracks: (target) =>
    `Resolva pelo menos 1 exercício de código ${acrossTracks(target)}`,
  maxTrackCoding: (target) =>
    `Resolva ${quantity(target, 'exercício', 'exercícios')} de código na mesma trilha`,
  tracksWithThreeCoding: (target) =>
    `Resolva pelo menos 3 exercícios de código ${acrossTracks(target)}`,
  visitedTracks: (target) =>
    `Conclua pelo menos 1 atividade ${acrossTracks(target)}`,
  visitedInitialTracks: (target) =>
    target === 1
      ? 'Conclua pelo menos 1 atividade em 1 trilha inicial'
      : `Conclua pelo menos 1 atividade em cada uma de ${target} trilhas iniciais`,
  finishedTracks: (target) =>
    `Conclua ${quantity(target, 'trilha inteira', 'trilhas inteiras')}`,
  finishedInitialTracks: (target) =>
    `Conclua por inteiro ${quantity(target, 'trilha inicial', 'trilhas iniciais')}`,
};

const missionIcons: Record<string, 'bolt' | 'book' | 'choices' | 'code'> = {
  activities: 'bolt',
  theory: 'book',
  choices: 'choices',
  coding: 'code',
};

function GoalProgress({ goal }: { goal: Goal }) {
  const description =
    goalDescriptions[goal.metric]?.(goal.target) ??
    `Cumpra ${quantity(goal.target, 'objetivo', 'objetivos')}`;
  return (
    <div className="challenge-goal">
      <span>
        {description} ({goal.current}/{goal.target})
      </span>
      <progress
        value={goal.current}
        max={goal.target}
        aria-label={description}
      />
    </div>
  );
}

export function DailyMissionCards({
  missions,
}: {
  missions: Journey['daily'];
}) {
  return missions.length === 0 ? (
    <p className="empty-state-message">
      Nenhuma missão disponível para as atividades que você pode acessar hoje.
    </p>
  ) : (
    <div className="cards-grid challenge-grid">
      {[...missions]
        .sort(
          (first, second) => Number(first.completed) - Number(second.completed),
        )
        .map((mission) => (
          <article
            className={
              mission.completed ? 'info-card challenge-complete' : 'info-card'
            }
            key={mission.key}
          >
            <div className="daily-mission-icons">
              {mission.goals.map(({ metric, target }) => (
                <span key={metric} title={goalDescriptions[metric]?.(target)}>
                  <Icon name={missionIcons[metric] ?? 'check'} />
                </span>
              ))}
            </div>
            <h3>{mission.title}</h3>
            <span className="challenge-xp">+{mission.xp} XP</span>
            {mission.goals.map((goal) => (
              <GoalProgress key={goal.metric} goal={goal} />
            ))}
            {mission.completed ? (
              <CompletionBadge label="Desafio Concluído" />
            ) : (
              <span className="challenge-pending">Missão pendente</span>
            )}
          </article>
        ))}
    </div>
  );
}

function DailyCountdown({ deadline }: { deadline: number }) {
  const [seconds, setSeconds] = useState(() =>
    Math.max(0, Math.ceil((deadline - Date.now()) / 1000)),
  );
  useEffect(() => {
    function update() {
      const remaining = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      setSeconds(remaining);
      if (!remaining) {
        window.clearInterval(interval);
      }
    }
    const interval = window.setInterval(update, 1000);
    update();
    return () => window.clearInterval(interval);
  }, [deadline]);
  const formatted = [
    Math.floor(seconds / 3600),
    Math.floor(seconds / 60) % 60,
    seconds % 60,
  ]
    .map((part) => String(part).padStart(2, '0'))
    .join(':');
  return (
    <p className="challenge-countdown" role="timer">
      Novas missões em <strong>{formatted}</strong>
    </p>
  );
}

export function ChallengeJourney({
  revision,
  onProgressChanged,
  onOpenPlans,
}: {
  revision: number;
  onProgressChanged: () => void;
  onOpenPlans: () => void;
}) {
  const { loaded, error, retry } = useChallengeJourney(
    revision,
    onProgressChanged,
  );

  return (
    <>
      {error && (
        <p role="alert">
          Não foi possível atualizar os desafios.{' '}
          <button type="button" onClick={retry}>
            Tentar novamente
          </button>
        </p>
      )}
      {!loaded && !error && (
        <p role="status">Carregando missões e desafios...</p>
      )}
      {loaded && (
        <section
          className="challenge-section"
          aria-labelledby="daily-missions-heading"
        >
          <header className="challenge-section-heading">
            <h2 id="daily-missions-heading">Missões diárias</h2>
            <DailyCountdown
              key={loaded.journey.resetsAt}
              deadline={loaded.deadline}
            />
          </header>
          <p>As missões são renovadas à meia-noite, no horário de Brasília.</p>
          <DailyMissionCards missions={loaded.journey.daily} />
        </section>
      )}
      <section
        className="challenge-section"
        aria-labelledby="general-challenges-heading"
      >
        <h2 id="general-challenges-heading">Desafios gerais</h2>
        {loaded?.journey.general === null ? (
          <PlanAccessLock
            access="à lista de desafios gerais"
            onOpenPlans={onOpenPlans}
          />
        ) : (
          loaded && (
            <>
              <p>
                As listas acompanham todo o seu progresso. Complete os desafios
                de uma lista para conquistar sua medalha.
              </p>
              {loaded.journey.general.map((list) => (
                <details className="info-card challenge-list" key={list.key}>
                  <summary>
                    <div>
                      <strong>{list.title}</strong>
                      <small className="challenge-xp">
                        +{list.bonusXp} XP ao completar a lista
                      </small>
                    </div>
                    <span className="challenge-list-tag">
                      {
                        list.challenges.filter(
                          (challenge) => challenge.completed,
                        ).length
                      }{' '}
                      de {list.challenges.length} concluídos
                    </span>
                  </summary>
                  <p>{list.description}</p>
                  <ol className="challenge-list-goals">
                    {list.challenges.map((goal) => (
                      <li
                        className={
                          goal.completed ? 'challenge-complete' : undefined
                        }
                        key={goal.key}
                      >
                        <strong>{goal.title}</strong>
                        <span className="challenge-xp"> +{goal.xp} XP</span>
                        <GoalProgress goal={goal} />
                        {goal.completed && (
                          <CompletionBadge label="Desafio concluído" />
                        )}
                        {goal.availability === 'plan' && (
                          <small>
                            Requer atividades fora do seu acesso atual.
                          </small>
                        )}
                        {goal.availability === 'catalog' && (
                          <small>Aguarda novas atividades no catálogo.</small>
                        )}
                      </li>
                    ))}
                  </ol>
                </details>
              ))}
            </>
          )
        )}
      </section>
    </>
  );
}
