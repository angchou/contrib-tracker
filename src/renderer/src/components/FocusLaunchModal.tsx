import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Maximize2, PictureInPicture2, Timer, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
  formatFocusClockFull,
  type FocusTarget,
  type FocusTimerMode
} from '../../../shared/focusUtils';
import { PALETTES } from '../../../shared/palettes';
import { FocusDurationPicker } from './FocusDurationPicker';

interface FocusLaunchModalProps {
  target: FocusTarget;
  onClose: () => void;
  onLaunch: (opts: {
    launchAs: 'full' | 'corner';
    mode: FocusTimerMode;
    targetSeconds: number;
  }) => void;
}

export const FocusLaunchModal: React.FC<FocusLaunchModalProps> = ({
  target,
  onClose,
  onLaunch
}) => {
  const { t } = useTranslation();
  const [mode, setMode] = useState<FocusTimerMode>('stopwatch');
  const [targetSeconds, setTargetSeconds] = useState<number>(
    Math.max(60, target.defaultMinutes * 60)
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const swatch = (PALETTES[target.palette] ?? PALETTES.sage).swatch;
  const isCountdown = mode === 'countdown';
  const canLaunch = !isCountdown || targetSeconds > 0;

  return createPortal(
    <div
      className="fixed inset-0 z-[125] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="surface-card ui-modal w-full max-w-md flex flex-col gap-4 animate-modal-in"
        style={{ borderColor: 'var(--border-strong)' }}
      >
        {/* Header */}
        <div
          className="flex items-center justify-between gap-2 pb-3 border-b"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0"
              style={{ backgroundColor: `${swatch}22`, color: swatch }}
            >
              <Timer className="w-4 h-4" />
            </span>
            <h2 className="font-display font-bold text-base truncate">
              {target.kind === 'free' ? t('nav.focus') : target.title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)]"
            style={{ color: 'var(--text-muted)' }}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mode Switch: Stopwatch vs Countdown */}
        <div className="flex justify-center">
          <div className="inline-flex items-center p-1 rounded-xl elevated-box gap-1">
            <button
              type="button"
              onClick={() => setMode('stopwatch')}
              className={`px-3.5 py-1.5 rounded-lg ui-micro font-semibold transition-colors ${
                !isCountdown ? 'accent-btn' : 'hover:bg-[var(--bg-hover)]'
              }`}
              style={!isCountdown ? undefined : { color: 'var(--text-secondary)' }}
            >
              {t('focus.stopwatch')}
            </button>
            <button
              type="button"
              onClick={() => setMode('countdown')}
              className={`px-3.5 py-1.5 rounded-lg ui-micro font-semibold transition-colors ${
                isCountdown ? 'accent-btn' : 'hover:bg-[var(--bg-hover)]'
              }`}
              style={isCountdown ? undefined : { color: 'var(--text-secondary)' }}
            >
              {t('focus.countdown')}
            </button>
          </div>
        </div>

        {/* Duration Picker (Countdown) or 00:00:00 preview (Stopwatch) */}
        {isCountdown ? (
          <FocusDurationPicker
            totalSeconds={targetSeconds}
            onChangeSeconds={setTargetSeconds}
          />
        ) : (
          <div className="py-5 flex items-center justify-center">
            <span
              className="font-display font-bold tabular-num text-4xl tracking-tight"
              style={{ color: 'var(--text-primary)' }}
            >
              {formatFocusClockFull(0)}
            </span>
          </div>
        )}

        {/* Two Display Mode Launch Buttons */}
        <div
          className="grid grid-cols-2 gap-2.5 pt-3 border-t"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <button
            type="button"
            disabled={!canLaunch}
            onClick={() =>
              onLaunch({ launchAs: 'corner', mode, targetSeconds })
            }
            className="ui-press flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl ui-label font-semibold elevated-box hover:bg-[var(--bg-hover)] disabled:opacity-40"
          >
            <PictureInPicture2
              className="w-4 h-4 shrink-0"
              style={{ color: swatch }}
            />
            <span>{t('focus.launchCornerTag')}</span>
          </button>

          <button
            type="button"
            disabled={!canLaunch}
            onClick={() =>
              onLaunch({ launchAs: 'full', mode, targetSeconds })
            }
            className="ui-press flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl ui-label font-semibold text-white transition-transform hover:brightness-105 disabled:opacity-40"
            style={{ backgroundColor: swatch }}
          >
            <Maximize2 className="w-4 h-4 shrink-0" />
            <span>{t('focus.launchFullscreen')}</span>
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
