import React from 'react';
import { Flame, Target, TrendingUp, Trophy } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { TrackerStats } from '../../../shared/aggregations';
import type { Tracker } from '../../../shared/types';

interface StatsCardsProps {
  tracker: Tracker;
  stats: TrackerStats;
  year: number;
}

export const StatsCards: React.FC<StatsCardsProps> = ({ tracker, stats, year }) => {
  const { t } = useTranslation();
  const periodUnit = t('common.days');
  const unitLabel =
    tracker.mode === 'boolean'
      ? periodUnit
      : tracker.unit || '';

  const cards = [
    {
      label: t('tracker.yearTotal', { year }),
      value: `${stats.yearTotal}`,
      suffix: unitLabel,
      icon: Target
    },
    {
      label: t('tracker.currentStreak'),
      value: `${stats.currentStreak}`,
      suffix: periodUnit,
      icon: Flame
    },
    {
      label: t('tracker.longestStreak'),
      value: `${stats.longestStreak}`,
      suffix: periodUnit,
      icon: Trophy
    },
    {
      label:
        tracker.mode === 'count'
          ? t('tracker.averageDay')
          : t('tracker.completionRate'),
      value:
        tracker.mode === 'count'
          ? `${stats.averagePerActiveDay}`
          : `${stats.yearCompletionRate}%`,
      suffix:
        tracker.mode === 'count'
          ? unitLabel
          : `${stats.yearActiveDays}/${stats.elapsedScheduledDays} ${periodUnit}`,
      icon: TrendingUp
    }
  ];

  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
      {cards.map((card, i) => {
        const Icon = card.icon;
        return (
          <div
            key={i}
            className="kpi-card ui-card flex flex-col gap-2.5 animate-card-in"
            style={{ '--stagger': i } as React.CSSProperties}
          >
            <div className="flex items-center justify-between">
              <span
                className="text-xs font-medium"
                style={{ color: 'var(--text-secondary)' }}
              >
                {card.label}
              </span>
              <span className="icon-chip">
                <Icon className="w-4 h-4" />
              </span>
            </div>
            <div className="flex items-baseline gap-1.5">
              <span className="text-2xl font-display font-bold tabular-num">
                {card.value}
              </span>
              {card.suffix && (
                <span
                  className="text-xs truncate"
                  style={{ color: 'var(--text-muted)' }}
                >
                  {card.suffix}
                </span>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
};
