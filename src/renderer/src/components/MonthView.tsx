import React, { useMemo, useState } from 'react';
import { Check } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
  buildMonthCalendarGrid,
  buildMonthSummaries
} from '../../../shared/aggregations';
import { getContributionLevel } from '../../../shared/levels';
import { getLevelColor } from '../../../shared/palettes';
import { entryKey } from '../../../shared/types';
import type { ContributionEntry, Tracker, WeekStart } from '../../../shared/types';

interface MonthViewProps {
  tracker: Tracker;
  year: number;
  weekStart: WeekStart;
  entries: Record<string, ContributionEntry>;
  isDark: boolean;
  onSelectDate: (date: string) => void;
}

export const MonthView: React.FC<MonthViewProps> = ({
  tracker,
  year,
  weekStart,
  entries,
  isDark,
  onSelectDate
}) => {
  const { t } = useTranslation();
  const [selectedMonth, setSelectedMonth] = useState<number>(() => {
    const now = new Date();
    return now.getFullYear() === year ? now.getMonth() : 0;
  });

  const summaries = useMemo(
    () => buildMonthSummaries(year, entries, tracker),
    [year, entries, tracker]
  );

  const calendarCells = useMemo(
    () => buildMonthCalendarGrid(year, selectedMonth, weekStart),
    [year, selectedMonth, weekStart]
  );

  const monthsShort = t('monthsShort', { returnObjects: true }) as string[];
  const monthsFull = t('monthsFull', { returnObjects: true }) as string[];
  const weekdays = t(
    weekStart === 1 ? 'weekdaysShortMonFirst' : 'weekdaysShortSunFirst',
    { returnObjects: true }
  ) as string[];
  const unitLabel =
    tracker.mode === 'boolean' ? t('common.days') : tracker.unit || '';
  const hasTarget = tracker.monthlyTarget !== null && tracker.monthlyTarget > 0;

  return (
    <div className="space-y-4">
      {/* 12-Month Overview */}
      <div className="surface-card ui-card">
        <div className="flex items-center justify-between mb-4">
          <h3 className="font-display font-bold text-base">
            {t('tracker.monthlyOverview', { year })}
          </h3>
          {hasTarget && (
            <span className="text-xs tabular-num" style={{ color: 'var(--text-muted)' }}>
              {t('common.target')}: {tracker.monthlyTarget} {unitLabel}
            </span>
          )}
        </div>

        <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-2.5">
          {summaries.map((ms) => {
            const bg = getLevelColor(tracker.palette, ms.level, isDark);
            const isSelected = ms.month === selectedMonth;
            return (
              <button
                key={ms.month}
                onClick={() => setSelectedMonth(ms.month)}
                className="p-3 rounded-xl text-left transition-all hover:scale-[1.02] border"
                style={{
                  backgroundColor: ms.level > 0 ? bg : 'var(--bg-elevated)',
                  borderColor: isSelected ? 'var(--accent)' : 'var(--border-subtle)',
                  boxShadow: isSelected ? '0 0 0 1.5px var(--accent)' : undefined,
                  color: ms.level >= 3 ? '#ffffff' : 'var(--text-primary)'
                }}
              >
                <div className="flex items-center justify-between text-xs opacity-85">
                  <span className="font-semibold">{monthsShort[ms.month]}</span>
                  {ms.percent !== null && (
                    <span className="tabular-num">{ms.percent}%</span>
                  )}
                </div>
                <div className="mt-1.5 text-xl font-display font-bold tabular-num">
                  {ms.total}
                </div>
                <div className="ui-meta opacity-80 tabular-num">
                  {ms.activeDays}/{ms.scheduledDays > 0 ? ms.scheduledDays : ms.daysInMonth}{' '}
                  {t('common.days')}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Detailed Month Calendar */}
      <div className="surface-card ui-card">
        <h3 className="font-display font-bold text-base mb-4">
          {t('tracker.monthlyCalendar', {
            month: monthsFull[selectedMonth],
            year
          })}
        </h3>

        <div className="grid grid-cols-7 gap-2 mb-2">
          {weekdays.map((wd) => (
            <div
              key={wd}
              className="text-center text-xs font-semibold py-1"
              style={{ color: 'var(--text-muted)' }}
            >
              {wd}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-7 gap-2">
          {calendarCells.map((cell) => {
            const entry = entries[entryKey(tracker.id, cell.date)];
            const value = entry?.value ?? 0;
            const level = cell.inMonth
              ? getContributionLevel(value, tracker.mode, tracker.thresholds)
              : 0;
            const bg = getLevelColor(tracker.palette, level, isDark);

            return (
              <button
                key={cell.date}
                onClick={() => onSelectDate(cell.date)}
                className={`min-h-[72px] p-2.5 rounded-xl border flex flex-col justify-between text-left transition-all hover:scale-[1.02] ${
                  cell.inMonth ? '' : 'opacity-35'
                }`}
                style={{
                  backgroundColor: level > 0 ? bg : 'var(--bg-elevated)',
                  borderColor: cell.isToday ? 'var(--accent)' : 'var(--border-subtle)',
                  boxShadow: cell.isToday ? '0 0 0 1.5px var(--accent)' : undefined,
                  color: level >= 3 ? '#ffffff' : 'var(--text-primary)'
                }}
              >
                <div className="flex items-center justify-between w-full">
                  <span className="text-xs tabular-num font-semibold">
                    {cell.dayOfMonth}
                  </span>
                  {entry?.note && (
                    <span
                      className="w-1.5 h-1.5 rounded-full"
                      style={{
                        backgroundColor: level >= 3 ? '#ffffff' : 'var(--accent)'
                      }}
                      title={entry.note}
                    />
                  )}
                </div>

                <div className="text-base font-display font-bold tabular-num flex items-center">
                  {value > 0 ? (
                    tracker.mode === 'boolean' ? (
                      <Check className="w-4 h-4" />
                    ) : (
                      value
                    )
                  ) : null}
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
