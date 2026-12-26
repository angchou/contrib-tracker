import React from 'react';
import { BellRing, Check, Clock, VolumeX, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { PALETTES } from '../../../shared/palettes';
import type { TaskNotificationPayload } from '../../../shared/types';

interface TaskNotificationBannerProps {
  payload: TaskNotificationPayload;
  onDismiss: () => void;
  onStopSound: () => void;
  onSnooze: (minutes: number) => void;
  onMarkDone: () => void;
}

export const TaskNotificationBanner: React.FC<TaskNotificationBannerProps> = ({
  payload,
  onDismiss,
  onStopSound,
  onSnooze,
  onMarkDone
}) => {
  const { t } = useTranslation();
  const palette = PALETTES[payload.palette] ?? PALETTES.sage;

  return (
    <div
      className="fixed top-4 right-4 z-[130] w-[340px] max-w-[calc(100vw-2rem)] surface-card rounded-2xl p-3.5 shadow-2xl animate-toast-in space-y-2.5"
      style={{
        border: 'var(--border-w) solid var(--accent-border)',
        boxShadow: '0 12px 32px rgba(0, 0, 0, 0.28)'
      }}
    >
      <div className="flex items-start justify-between gap-2.5">
        <div className="flex items-start gap-2.5 min-w-0">
          <div
            className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0 mt-0.5"
            style={{
              backgroundColor: `${palette.swatch}22`,
              color: palette.swatch,
              border: `var(--border-w) solid ${palette.swatch}55`
            }}
          >
            <BellRing className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div
              className="ui-meta font-semibold uppercase tracking-wide"
              style={{ color: 'var(--accent)' }}
            >
              {payload.isSnooze
                ? t('notifications.snoozedLabel')
                : payload.leadMinutes > 0
                ? t('notifications.startingIn', { minutes: payload.leadMinutes })
                : t('notifications.startingNow')}
            </div>
            <div className="ui-card-title font-bold truncate mt-0.5">
              {payload.title}
            </div>
            <div
              className="ui-meta tabular-num flex items-center gap-1 mt-0.5"
              style={{ color: 'var(--text-muted)' }}
            >
              <Clock className="w-3 h-3" />
              <span>
                {payload.endTime
                  ? `${payload.startTime} – ${payload.endTime}`
                  : payload.startTime}
              </span>
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={onDismiss}
          className="p-1 rounded-lg hover:bg-[var(--bg-hover)] transition-colors shrink-0"
          style={{ color: 'var(--text-muted)' }}
          title={t('common.close')}
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="flex items-center justify-between gap-1.5 pt-1">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onStopSound}
            className="ui-press inline-flex items-center gap-1 px-2 py-1 rounded-lg ui-meta font-semibold elevated-box hover:bg-[var(--bg-hover)]"
            title={t('notifications.stopSound')}
          >
            <VolumeX className="w-3 h-3" />
            <span>{t('notifications.mute')}</span>
          </button>
          <button
            type="button"
            onClick={() => onSnooze(5)}
            className="ui-press px-2 py-1 rounded-lg ui-meta font-semibold elevated-box hover:bg-[var(--bg-hover)] tabular-num"
          >
            +5m
          </button>
          <button
            type="button"
            onClick={() => onSnooze(10)}
            className="ui-press px-2 py-1 rounded-lg ui-meta font-semibold elevated-box hover:bg-[var(--bg-hover)] tabular-num"
          >
            +10m
          </button>
        </div>

        <button
          type="button"
          onClick={onMarkDone}
          className="ui-press inline-flex items-center gap-1 px-2.5 py-1 rounded-lg ui-meta font-semibold accent-btn"
        >
          <Check className="w-3 h-3" />
          <span>{t('common.done')}</span>
        </button>
      </div>
    </div>
  );
};
