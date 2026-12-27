import React, { useMemo, useState } from 'react';
import { Check } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { buildWeekSummaries } from '../../../shared/aggregations';
import { getLevelColor } from '../../../shared/palettes';
import type { ContributionEntry, Tracker, WeekStart } from '../../../shared/types';

interface WeekViewProps {
  tracker: Tracker;
  year: number;
  weekStart: WeekStart;
  entries: Record<string, ContributionEntry>;
  isDark: boolean;
  onSelectDate: (date: string) => void;
}

export const WeekView: React.FC<WeekViewProps> = ({
  tracker,
  year,
  weekStart,
  entries,
  isDark,
  onSelectDate
}) => {
  const { t } = useTranslation();
  const weeks = useMemo(
    () => buildWeekSummaries(year, weekStart, entries, tracker),
    [year, weekStart, entries, tracker]
  );

  const [selectedWeekIdx, setSelectedWeekIdx] = useState<number>(() => {
    const now = new Date();
    if (now.getFullYear() === year) {
      const start = new Date(year, 0, 1);
      const diffDays = Math.floor((now.getTime() - start.getTime()) / 86400000);
      return Math.min(weeks.length - 1, Math.max(0, Math.floor(diffDays / 7)));
    }
    return 0;
  });

  const activeWeek = weeks[Math.min(selectedWeekIdx, weeks.length - 1)] ?? weeks[0];
  const hasTarget = tracker.weeklyTarget !== null && tracker.weeklyTarget > 0;
  const maxVal = Math.max(tracker.weeklyTarget ?? 0, ...weeks.map((w) => w.total), 1);
  const unitLabel =
    tracker.mode === 'boolean' ? t('common.days') : tracker.unit || '';

  return (
    <div className="space-y-4">
      {/* 52-week grid */}
      <div className="surface-card ui-card">
        <div className="flex items-center justify-between mb-4">
          <div className="text-sm font-semibold">
            {t('views.week')} ({year})
            {hasTarget && (
              <>
                {' '}— {t('common.target')}:{' '}
                <span className="tabular-num">
                  {tracker.weeklyTarget} {unitLabel}
                </span>
              </>
            )}
          </div>
          <div
            className="text-xs tabular-num"
            style={{ color: 'var(--text-muted)' }}
          >
            {weeks.length} {t('common.weeks')}
          </div>
        </div>

        <div className="grid gap-1.5" style={{ gridTemplateColumns: 'repeat(13, minmax(0, 1fr))' }}>
          {weeks.map((wk, idx) => {
            const bg = getLevelColor(tracker.palette, wk.level, isDark);
            const selected = idx === selectedWeekIdx;
            return (
              <button
                key={wk.weekNumber}
                onClick={() => setSelectedWeekIdx(idx)}
                className="h-11 rounded-xl flex flex-col items-center justify-center text-[11px] tabular-num transition-transform hover:scale-105"
                style={{
                  backgroundColor: bg,
                  color: wk.level >= 3 ? '#ffffff' : 'var(--text-primary)',
                  boxShadow: selected ? '0 0 0 2px var(--accent)' : undefined
                }}
                title={`${t('tracker.weekLabel', { num: wk.weekNumber })} (${wk.startDate} → ${wk.endDate}): ${
                  tracker.mode === 'boolean' && wk.scheduledDays > 0
                    ? `${wk.activeDays}/${wk.scheduledDays} ${unitLabel}`
                    : `${wk.total} ${unitLabel}`
                }${wk.percent !== null ? ` (${wk.percent}%)` : ''}`}
              >
                <span className="font-bold">W{wk.weekNumber}</span>
                <span className="ui-meta opacity-85">
                  {tracker.mode === 'boolean' && wk.scheduledDays > 0
                    ? `${wk.activeDays}/${wk.scheduledDays}`
                    : wk.total}
                </span>
              </button>
            );
          })}
        </div>

        {/* Mini Bar Chart */}
        <div className="mt-5 pt-4 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
          <div className="h-24 flex items-end gap-1">
            {weeks.map((wk, idx) => {
              const heightPct = Math.max(4, Math.round((wk.total / maxVal) * 100));
              const bg = getLevelColor(tracker.palette, wk.level || 1, isDark);
              const selected = idx === selectedWeekIdx;
              return (
                <button
                  key={wk.weekNumber}
                  onClick={() => setSelectedWeekIdx(idx)}
                  className="flex-1 rounded-t-sm transition-all"
                  style={{
                    height: `${wk.total > 0 ? heightPct : 4}%`,
                    backgroundColor:
                      wk.total > 0
                        ? bg
                        : getLevelColor(tracker.palette, 0, isDark),
                    opacity: selected ? 1 : 0.8
                  }}
                  title={`W${wk.weekNumber}: ${wk.total} ${unitLabel}`}
                />
              );
            })}
          </div>
        </div>
      </div>

      {/* Selected Week Breakdown */}
      {activeWeek && (
        <div className="surface-card ui-card">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <h3 className="font-display font-bold text-base">
              {t('tracker.weekDetail', {
                num: activeWeek.weekNumber,
                start: activeWeek.startDate,
                end: activeWeek.endDate
              })}
            </h3>
            <div className="flex items-center gap-2">
              <span className="text-xs tabular-num px-2.5 py-1 rounded-lg accent-soft-badge font-semibold">
                {activeWeek.target !== null
                  ? `${activeWeek.total} / ${activeWeek.target} ${unitLabel} (${activeWeek.percent}%)`
                  : `${activeWeek.total} ${unitLabel}`.trim()}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-2">
            {activeWeek.days.map((day) => {
              const bg = getLevelColor(tracker.palette, day.level, isDark);
              return (
                <button
                  key={day.date}
                  disabled={!day.inYear}
                  onClick={() => onSelectDate(day.date)}
                  className="p-3 rounded-xl border text-left transition-all hover:scale-[1.02] disabled:opacity-35"
                  style={{
                    backgroundColor: day.level > 0 ? bg : 'var(--bg-elevated)',
                    borderColor: 'var(--border-subtle)',
                    color: day.level >= 3 ? '#ffffff' : 'var(--text-primary)'
                  }}
                >
                  <div className="text-[11px] tabular-num opacity-80">
                    {day.date.slice(5)}
                  </div>
                  <div className="mt-1.5 text-lg font-display font-bold tabular-num flex items-center">
                    {tracker.mode === 'boolean' ? (
                      day.value > 0 ? <Check className="w-4 h-4" /> : '—'
                    ) : (
                      day.value
                    )}
                  </div>
                  {day.note && (
                    <div className="ui-meta truncate mt-1 opacity-80">
                      {day.note}
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
