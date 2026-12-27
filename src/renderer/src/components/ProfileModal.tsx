import React, { useState } from 'react';
import { Image as ImageIcon, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { UserProfile } from '../../../shared/types';
import { AVATAR_ICON_IDS, AVATAR_ICONS, ProfileAvatar } from './ProfileAvatar';
import { PagedColorPicker } from './ui/PagedColorPicker';

interface ProfileModalProps {
  profile: UserProfile;
  onClose: () => void;
  onSave: (partial: Partial<UserProfile>) => Promise<void>;
}

export const ProfileModal: React.FC<ProfileModalProps> = ({
  profile,
  onClose,
  onSave
}) => {
  const { t } = useTranslation();
  const [draft, setDraft] = useState<UserProfile>({ ...profile });

  const handlePickImage = async () => {
    const res = await window.api.pickAvatarImage();
    if (res.ok && res.data) {
      setDraft((prev) => ({
        ...prev,
        avatarType: 'image',
        avatarImageData: res.data
      }));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSave(draft);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-4 animate-modal-backdrop"
      onClick={onClose}
    >
      <div
        className="surface-card ui-modal w-full max-w-2xl max-h-[90vh] overflow-y-auto space-y-5 animate-modal-in"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between">
          <div>
            <h2 className="font-display font-bold text-lg">{t('profile.title')}</h2>
            <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
              {t('profile.subtitle')}
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-[var(--bg-elevated)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Live Preview */}
        <div className="p-4 rounded-2xl elevated-box flex items-center gap-4">
          <ProfileAvatar profile={draft} size="lg" />
          <div className="min-w-0">
            <div className="font-display font-bold text-base truncate">
              {draft.displayName || '—'}
            </div>
            <div className="text-xs" style={{ color: 'var(--text-secondary)' }}>
              {draft.handle || '@local'}
            </div>
            <div className="text-xs mt-1 truncate" style={{ color: 'var(--text-muted)' }}>
              {draft.bio}
            </div>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold block" style={{ color: 'var(--text-secondary)' }}>
                {t('profile.displayName')}
              </label>
              <input
                required
                value={draft.displayName}
                onChange={(e) =>
                  setDraft((p) => ({ ...p, displayName: e.target.value }))
                }
                className="w-full px-3 py-2 rounded-xl text-sm elevated-box focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold block" style={{ color: 'var(--text-secondary)' }}>
                {t('profile.handle')}
              </label>
              <input
                value={draft.handle}
                onChange={(e) => setDraft((p) => ({ ...p, handle: e.target.value }))}
                className="w-full px-3 py-2 rounded-xl text-sm elevated-box focus:outline-none"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold block" style={{ color: 'var(--text-secondary)' }}>
              {t('profile.bio')}
            </label>
            <input
              value={draft.bio}
              onChange={(e) => setDraft((p) => ({ ...p, bio: e.target.value }))}
              className="w-full px-3 py-2 rounded-xl text-sm elevated-box focus:outline-none"
            />
          </div>

          {/* Avatar Mode */}
          <div className="space-y-2">
            <label className="text-xs font-semibold block" style={{ color: 'var(--text-secondary)' }}>
              {t('profile.avatar')}
            </label>
            <div className="grid grid-cols-3 gap-2 text-xs font-semibold">
              {(['initials', 'icon', 'image'] as const).map((type) => (
                <button
                  key={type}
                  type="button"
                  onClick={() => setDraft((p) => ({ ...p, avatarType: type }))}
                  className={`py-2 rounded-xl border transition-colors ${
                    draft.avatarType === type
                      ? 'accent-soft-badge border-[var(--accent)]'
                      : 'elevated-box hover:bg-[var(--bg-hover)]'
                  }`}
                >
                  {type === 'initials'
                    ? t('profile.avatarInitials')
                    : type === 'icon'
                      ? t('profile.avatarIcon')
                      : t('profile.avatarImage')}
                </button>
              ))}
            </div>

            {draft.avatarType === 'icon' && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {AVATAR_ICON_IDS.map((iconId) => {
                  const IconComp = AVATAR_ICONS[iconId];
                  const selected = draft.avatarIcon === iconId;
                  return (
                    <button
                      key={iconId}
                      type="button"
                      onClick={() => setDraft((p) => ({ ...p, avatarIcon: iconId }))}
                      className={`w-9 h-9 rounded-xl flex items-center justify-center border transition-all hover:scale-105 ${
                        selected
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                          : 'elevated-box'
                      }`}
                    >
                      <IconComp className="w-4 h-4" />
                    </button>
                  );
                })}
              </div>
            )}

            {draft.avatarType === 'image' && (
              <button
                type="button"
                onClick={handlePickImage}
                className="w-full py-2.5 rounded-xl text-xs font-semibold elevated-box hover:bg-[var(--bg-hover)] flex items-center justify-center gap-2"
              >
                <ImageIcon className="w-4 h-4" />
                {t('profile.chooseImage')}
              </button>
            )}
          </div>

          {/* Accent color (Horizontal Paged Picker -> Zero CLS) */}
          <div className="space-y-2">
            <label className="text-xs font-semibold block" style={{ color: 'var(--text-secondary)' }}>
              {t('profile.accentColor')}
            </label>
            <PagedColorPicker
              value={draft.accentColor}
              onChange={(pid) => setDraft((p) => ({ ...p, accentColor: pid }))}
              variant="swatch"
              pageSize={9}
              showLabel={false}
            />
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs font-semibold elevated-box hover:bg-[var(--bg-hover)]"
            >
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl text-xs font-semibold accent-btn"
            >
              {t('common.save')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
