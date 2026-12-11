import firstActivity from '../../assets/medals/first-activity.webp';
import firstTrack from '../../assets/medals/first-track.webp';
import firstMission from '../../assets/medals/first-mission.webp';
import studyPace from '../../assets/medals/study-pace.webp';
import studyHabit from '../../assets/medals/study-habit.webp';
import cDiscipline from '../../assets/medals/c-discipline.webp';
import hundredMissions from '../../assets/medals/hundred-missions.webp';
import cFoundation from '../../assets/medals/c-foundation.webp';
import codingLab from '../../assets/medals/coding-lab.webp';
import cExplorer from '../../assets/medals/c-explorer.webp';
import editorialList from '../../assets/medals/editorial-list.webp';
import type { components } from '../../shared/api/schema';

const medalImages: Record<string, string> = {
  FIRST_ACTIVITY: firstActivity,
  FIRST_TRACK: firstTrack,
  DAILY_FIRST_MISSION: firstMission,
  DAILY_STUDY_PACE: studyPace,
  DAILY_STUDY_HABIT: studyHabit,
  DAILY_C_DISCIPLINE: cDiscipline,
  DAILY_HUNDRED_MISSIONS: hundredMissions,
  CHALLENGE_C_FOUNDATION: cFoundation,
  CHALLENGE_C_LAB: codingLab,
  CHALLENGE_C_EXPLORER: cExplorer,
};

export function ProfileMedals({
  medals,
}: {
  medals: components['schemas']['AchievementCatalogEntryDto'][];
}) {
  const sortedMedals = [...medals].sort(
    (first, second) => Number(second.earned) - Number(first.earned),
  );
  return (
    <ul className="profile-medals">
      {sortedMedals.map(({ key, title, description, earned }) => (
        <li className="info-card profile-medal" data-earned={earned} key={key}>
          <img
            src={medalImages[key] ?? editorialList}
            alt=""
            width={96}
            height={96}
            loading="lazy"
            decoding="async"
          />
          <h3>{title}</h3>
          <p>{description}</p>
          <small>{earned ? 'Conquistada' : 'A conquistar'}</small>
        </li>
      ))}
    </ul>
  );
}
