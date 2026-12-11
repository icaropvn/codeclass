import type { DailyMission, GeneralMetric } from './challenge-catalog';

const weights: Record<GeneralMetric, number> = {
  activities: 2,
  theory: 2,
  choices: 3,
  coding: 4,
  codingTracks: 5,
  maxTrackCoding: 4,
  tracksWithThreeCoding: 7,
  visitedTracks: 3,
  visitedInitialTracks: 3,
  finishedTracks: 7,
  finishedInitialTracks: 7,
};

export function dailyMissionXp(mission: DailyMission) {
  return Math.min(
    10,
    mission.goals.reduce(
      (total, [metric, target]) => total + weights[metric] * target,
      0,
    ),
  );
}

export function generalChallengeXp(metric: GeneralMetric, target: number) {
  return Math.max(
    3,
    Math.min(15, Math.ceil(weights[metric] * Math.sqrt(target))),
  );
}

const initialListBonuses: Record<string, number> = {
  basics: 50,
  'coding-lab': 75,
  'track-explorer': 100,
};

export function listCompletionXp(key: string, challengeXp: number) {
  return initialListBonuses[key] ?? Math.max(30, Math.min(100, challengeXp));
}
