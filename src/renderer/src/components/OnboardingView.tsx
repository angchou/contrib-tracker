import React, { useState } from 'react';
import {
  ArrowRight,
  Check,
  Moon,
  Sparkles,
  Sun
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { PALETTES, PASTEL_PALETTE_IDS } from '../../../shared/palettes';
import type {
  AppSettings,
  Language,
  PaletteId,
  ThemeMode,
  UserProfile
} from '../../../shared/types';
import { AVATAR_ICON_IDS, AVATAR_ICONS, ProfileAvatar } from './ProfileAvatar';

interface OnboardingViewProps {
  profile: UserProfile;
  settings: AppSettings;
  isDark: boolean;
  onUpdateSettings: (partial: Partial<AppSettings>) => Promise<void>;
  onComplete: (profilePatch: Partial<UserProfile>) => Promise<void>;
}

export const OnboardingView: React.FC<OnboardingViewProps> = ({
  profile,
  settings,
  isDark,
  onUpdateSettings,
  onComplete
}) => {
  const { t } = useTranslation();
  const [step, setStep] = useState<number>(0);
  const [displayName, setDisplayName] = useState(
    profile.displayName === 'Local Creator' ||
      profile.displayName === 'Người dùng Local'
      ? ''
      : profile.displayName
  );
  const [handle, setHandle] = useState(profile.handle || '@me');
  const [bio, setBio] = useState(profile.bio || '');
  const [avatarIcon, setAvatarIcon] = useState(profile.avatarIcon || 'rocket');
  const [accentColor, setAccentColor] = useState<PaletteId>(
    profile.accentColor || 'sage'
  );
  const [submitting, setSubmitting] = useState(false);

  const previewProfile: UserProfile = {
    ...profile,
    displayName: displayName.trim() || t('onboarding.namePlaceholder'),
    handle: handle.trim() || '@me',
    bio: bio.trim(),
    avatarType: 'icon',
    avatarIcon,
    accentColor
  };

  const handleFinish = async () => {
    if (submitting) return;
    setSubmitting(true);
    try {
      await onComplete({
        displayName:
          displayName.trim() ||
          (settings.language === 'vi' ? 'Bạn' : 'Creator'),
        handle: handle.trim().startsWith('@')
          ? handle.trim()
          : `@${handle.trim() || 'me'}`,
        bio: bio.trim(),
        avatarType: 'icon',
        avatarIcon,
        accentColor
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handlePickAccent = (pid: PaletteId) => {
    setAccentColor(pid);
    const palette = PALETTES[pid] ?? PALETTES.sage;
    const accent = isDark ? palette.accentDark : palette.accentLight;
    const accentSoft = isDark ? palette.accentSoftDark : palette.accentSoftLight;
    const root = document.documentElement;
    root.style.setProperty('--accent', accent);
    root.style.setProperty('--accent-soft', accentSoft);
    root.style.setProperty('--accent-border', `${accent}55`);
    root.style.setProperty('--accent-glow', `${accent}2b`);
  };

  return (
    <div className="h-full w-full app-canvas relative flex items-center justify-center p-6 overflow-hidden">
      {/* Soft ambient accent glow */}
      <div
        className="pointer-events-none absolute -top-24 -left-24 w-96 h-96 rounded-full blur-3xl opacity-35 transition-colors duration-700"
        style={{ backgroundColor: 'var(--accent)' }}
      />
      <div
        className="pointer-events-none absolute -bottom-24 -right-24 w-96 h-96 rounded-full blur-3xl opacity-25 transition-colors duration-700"
        style={{ backgroundColor: 'var(--accent)' }}
      />

      <div className="relative surface-card rounded-3xl w-full max-w-lg h-[540px] max-h-[90vh] flex flex-col overflow-hidden shadow-2xl border animate-modal-in" style={{ borderColor: 'var(--border-strong)' }}>
        {/* Top Progress Dots */}
        <div className="px-7 pt-6 pb-3 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            {[0, 1, 2].map((idx) => (
              <span
                key={idx}
                className="h-1.5 rounded-full transition-all duration-300"
                style={{
                  width: step === idx ? '24px' : '8px',
                  backgroundColor:
                    idx <= step ? 'var(--accent)' : 'var(--bg-elevated)'
                }}
              />
            ))}
          </div>

          <button
            type="button"
            onClick={handleFinish}
            className="text-xs font-medium hover:underline transition-opacity opacity-70 hover:opacity-100"
            style={{ color: 'var(--text-secondary)' }}
          >
            {t('onboarding.skip')}
          </button>
        </div>

        {/* Step Content */}
        <div
          key={step}
          className="flex-1 min-h-0 overflow-y-auto px-7 py-4 flex flex-col justify-center animate-page-in"
        >
          {step === 0 && (
            <div className="space-y-6 text-center">
              <div
                className="w-16 h-16 rounded-2xl mx-auto flex items-center justify-center shadow-lg transition-transform duration-500 hover:scale-105"
                style={{
                  backgroundColor: 'var(--accent-soft)',
                  color: 'var(--accent)',
                  border: '1px solid var(--accent-border)'
                }}
              >
                <Sparkles className="w-8 h-8" />
              </div>

              <div className="space-y-2">
                <h1 className="font-display font-bold text-2xl tracking-tight">
                  {t('onboarding.welcomeTitle')}
                </h1>
                <p
                  className="text-sm max-w-sm mx-auto leading-relaxed"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  {t('onboarding.welcomeSubtitle')}
                </p>
              </div>

              <div className="space-y-3 pt-2 max-w-xs mx-auto">
                {/* Language switcher */}
                <div className="grid grid-cols-2 gap-2">
                  {([
                    { id: 'en' as Language, label: 'English' },
                    { id: 'vi' as Language, label: 'Tiếng Việt' }
                  ]).map((lang) => (
                    <button
                      key={lang.id}
                      type="button"
                      onClick={() => onUpdateSettings({ language: lang.id })}
                      className={`py-2.5 rounded-xl text-xs font-semibold border transition-all ${
                        settings.language === lang.id
                          ? 'accent-soft-badge border-[var(--accent)]'
                          : 'elevated-box hover:bg-[var(--bg-hover)]'
                      }`}
                    >
                      {lang.label}
                    </button>
                  ))}
                </div>

                {/* Theme switcher */}
                <div className="grid grid-cols-2 gap-2">
                  {([
                    { id: 'light' as ThemeMode, label: t('settings.themeLight'), icon: Sun },
                    { id: 'dark' as ThemeMode, label: t('settings.themeDark'), icon: Moon }
                  ]).map((th) => {
                    const Icon = th.icon;
                    return (
                      <button
                        key={th.id}
                        type="button"
                        onClick={() => onUpdateSettings({ theme: th.id })}
                        className={`py-2 rounded-xl text-xs font-semibold border flex items-center justify-center gap-1.5 transition-all ${
                          settings.theme === th.id
                            ? 'accent-soft-badge border-[var(--accent)]'
                            : 'elevated-box hover:bg-[var(--bg-hover)]'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                        {th.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {step === 1 && (
            <div className="space-y-4">
              <div className="text-center space-y-1">
                <h2 className="font-display font-bold text-xl">
                  {t('onboarding.stepProfileTitle')}
                </h2>
                <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                  {t('onboarding.stepProfileSubtitle')}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label
                    className="text-[11px] font-semibold block"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    {t('profile.displayName')}
                  </label>
                  <input
                    autoFocus
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') setStep(2);
                    }}
                    placeholder={t('onboarding.namePlaceholder')}
                    className="w-full px-3 py-2 rounded-xl text-sm elevated-box focus:outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label
                    className="text-[11px] font-semibold block"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    {t('profile.handle')}
                  </label>
                  <input
                    value={handle}
                    onChange={(e) => setHandle(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') setStep(2);
                    }}
                    placeholder="@me"
                    className="w-full px-3 py-2 rounded-xl text-sm elevated-box focus:outline-none"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label
                  className="text-[11px] font-semibold block"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  {t('profile.bio')}
                </label>
                <input
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') setStep(2);
                  }}
                  placeholder={profile.bio}
                  className="w-full px-3 py-2 rounded-xl text-sm elevated-box focus:outline-none"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  className="text-[11px] font-semibold block"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  {t('profile.avatarIcon')}
                </label>
                <div className="grid grid-cols-6 gap-2">
                  {AVATAR_ICON_IDS.map((id) => {
                    const Icon = AVATAR_ICONS[id];
                    const active = avatarIcon === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setAvatarIcon(id)}
                        className="h-9 rounded-xl border flex items-center justify-center transition-all hover:scale-105"
                        style={{
                          backgroundColor: active
                            ? 'var(--accent-soft)'
                            : 'var(--bg-elevated)',
                          borderColor: active
                            ? 'var(--accent)'
                            : 'var(--border-subtle)',
                          color: active ? 'var(--accent)' : 'var(--text-secondary)'
                        }}
                      >
                        <Icon className="w-4 h-4" />
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  className="text-[11px] font-semibold block"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  {t('profile.accentColor')}
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  {PASTEL_PALETTE_IDS.slice(0, 8).map((pid) => {
                    const sw = PALETTES[pid].swatch;
                    const active = accentColor === pid;
                    return (
                      <button
                        key={pid}
                        type="button"
                        onClick={() => handlePickAccent(pid)}
                        className="w-7 h-7 rounded-lg transition-transform hover:scale-110"
                        style={{
                          backgroundColor: sw,
                          boxShadow: active
                            ? '0 0 0 2px var(--bg-surface), 0 0 0 4px var(--text-primary)'
                            : undefined
                        }}
                      />
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-6 text-center">
              <div className="flex justify-center">
                <div className="p-4 rounded-3xl elevated-box flex items-center gap-3.5 shadow-sm">
                  <ProfileAvatar profile={previewProfile} size="lg" />
                  <div className="text-left min-w-0">
                    <div className="font-display font-bold text-lg truncate">
                      {previewProfile.displayName}
                    </div>
                    <div
                      className="text-xs font-semibold"
                      style={{ color: 'var(--accent)' }}
                    >
                      {previewProfile.handle}
                    </div>
                    {previewProfile.bio && (
                      <div
                        className="text-xs truncate max-w-[200px] mt-0.5"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        {previewProfile.bio}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              <div className="space-y-1.5">
                <h2 className="font-display font-bold text-2xl">
                  {t('onboarding.stepReadyTitle')}
                </h2>
                <p
                  className="text-sm max-w-xs mx-auto"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  {t('onboarding.stepReadySubtitle')}
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Footer Controls */}
        <div
          className="px-7 py-4 border-t flex items-center justify-between gap-3 shrink-0"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          {step > 0 ? (
            <button
              type="button"
              onClick={() => setStep((s) => s - 1)}
              className="px-4 py-2 rounded-xl text-xs font-semibold elevated-box hover:bg-[var(--bg-hover)]"
            >
              {t('onboarding.back')}
            </button>
          ) : (
            <div />
          )}

          {step < 2 ? (
            <button
              type="button"
              onClick={() => setStep((s) => s + 1)}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl text-xs font-semibold accent-btn transition-transform active:scale-95"
            >
              {t('onboarding.continue')}
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          ) : (
            <button
              type="button"
              disabled={submitting}
              onClick={handleFinish}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl text-xs font-semibold accent-btn transition-transform active:scale-95 disabled:opacity-50"
            >
              <Check className="w-3.5 h-3.5" />
              {t('onboarding.getStarted')}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
