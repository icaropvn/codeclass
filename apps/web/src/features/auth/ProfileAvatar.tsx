import { Icon } from '../../shared/ui/Icon';
import type { LearningPlan } from '../plans/plan-names';

export type AvatarProfile = LearningPlan | 'administrator' | 'visitor';

const profileIcons = {
  ENTUSIASTA: 'star',
  ESTUDANTE: 'book',
  ACADEMICO: 'graduation-cap',
  administrator: 'shield-check',
  visitor: 'code',
} as const;

export function ProfileAvatar({
  photo,
  profile,
}: {
  photo?: string | null;
  profile: AvatarProfile;
}) {
  return photo ? (
    <img className="profile-avatar" src={photo} alt="" width={72} height={72} />
  ) : (
    <span
      className="profile-avatar profile-avatar-icon"
      data-profile-icon={profile}
      aria-hidden="true"
    >
      <Icon name={profileIcons[profile]} />
    </span>
  );
}
