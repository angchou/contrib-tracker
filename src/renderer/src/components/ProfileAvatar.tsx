import React from 'react';
import {
  BookOpen,
  Brain,
  Code2,
  Compass,
  Flame,
  Palette,
  Rocket,
  Sprout,
  Star,
  Target,
  Trophy,
  Zap
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { PALETTES } from '../../../shared/palettes';
import type { UserProfile } from '../../../shared/types';

export const AVATAR_ICONS: Record<string, LucideIcon> = {
  rocket: Rocket,
  flame: Flame,
  zap: Zap,
  sprout: Sprout,
  target: Target,
  code: Code2,
  book: BookOpen,
  brain: Brain,
  palette: Palette,
  trophy: Trophy,
  star: Star,
  compass: Compass
};

export const AVATAR_ICON_IDS = Object.keys(AVATAR_ICONS);

interface ProfileAvatarProps {
  profile: UserProfile;
  size?: 'sm' | 'md' | 'lg';
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'U';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export const ProfileAvatar: React.FC<ProfileAvatarProps> = ({
  profile,
  size = 'md'
}) => {
  const sizeClass =
    size === 'sm'
      ? 'w-9 h-9 text-sm rounded-xl'
      : size === 'lg'
        ? 'w-16 h-16 text-2xl rounded-2xl'
        : 'w-11 h-11 text-base rounded-xl';

  const iconSizeClass =
    size === 'sm' ? 'w-4 h-4' : size === 'lg' ? 'w-7 h-7' : 'w-5 h-5';

  const palette = PALETTES[profile.accentColor] ?? PALETTES.sage;

  if (profile.avatarType === 'image' && profile.avatarImageData) {
    return (
      <img
        src={profile.avatarImageData}
        alt={profile.displayName}
        className={`${sizeClass} object-cover shrink-0 border`}
        style={{ borderColor: 'var(--border-subtle)' }}
      />
    );
  }

  const IconComp = AVATAR_ICONS[profile.avatarIcon] ?? Rocket;

  return (
    <div
      className={`${sizeClass} shrink-0 flex items-center justify-center font-display font-bold select-none text-white shadow-sm`}
      style={{
        background: `linear-gradient(135deg, ${palette.accentLight}, ${palette.accentDark})`
      }}
    >
      {profile.avatarType === 'icon' ? (
        <IconComp className={iconSizeClass} />
      ) : (
        getInitials(profile.displayName)
      )}
    </div>
  );
};
