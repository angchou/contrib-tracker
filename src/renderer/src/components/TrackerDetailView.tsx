import React, { useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Plus,
  SlidersHorizontal
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
  calculateTrackerStats,
  getTodayString,
  getTrackerActiveSegments,
  isTrackerDueOnDate,
  isTrackerEnded
} from '../../../shared/aggregations';
import { getTaskCssVars, PALETTES } from '../../../shared/palettes';
import type {
  ContributionEntry,
  Tracker,
  ViewMode,
  WeekStart
} from '../../../shared/types';
import { DayHeatmap } from './DayHeatmap';
import { MonthView } from './MonthView';
import { StatsCards } from './StatsCards';
import { WeekView } from './WeekView';

interface TrackerDetailViewProps {
  tracker: Tracker;
  entries: Record<string, ContributionEntry>;
  weekStart: WeekStart;
  viewMode: ViewMode;
  isDark: boolean;
  onChangeViewMode: (mode: ViewMode) => void;
  onEditTracker: (tracker: Tracker) => void;
  onSelectDate: (tracker: Tracker, date: string) => void;
  onQuickIncrement: (tracker: Tracker, date: string) => void;
}

export const TrackerDetailView: React.FC<TrackerDetailViewProps> = ({
  tracker,
  entries,
  weekStart,
  viewMode,
  isDark,
  onChangeViewMode,
  onEditTracker,
  onSelectDate,
  onQuickIncrement
}) => {
  const { t } = useTranslation();
  const [year, setYear] = useState<number>(() => new Date().getFullYear());
  const [yearDir, setYearDir] = useState<'left' | 'right'>('right');
  const today = getTodayString();
  const isEnded = isTrackerEnded(tracker, today);
  const isDueToday = isTrackerDueOnDate(tracker, today);
  const swatch = (PALETTES[tracker.palette] ?? PALETTES.sage).swatch;
  const taskVars = useMemo(
    () => getTaskCssVars(tracker.palette, isDark),
    [tracker.palette, isDark]
  );

  const stats = useMemo(
    () => calculateTrackerStats(entries, tracker, year, today),
    [entries, tracker, year, today]
  );

  return (
    <div
      className="space-y-5 max-w-6xl mx-auto"
      style={taskVars as React.CSSProperties}
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5 flex-wrap">
            <span
              className="w-3.5 h-3.5 rounded-full shrink-0"
              style={{ backgroundColor: swatch }}
            />
            <h1 className="text-2xl font-display font-bold">{tracker.name}</h1>
            {isEnded && (
              <span className="text-[11px] px-2 py-0.5 rounded-full font-semibold elevated-box" style={{ color: 'var(--text-secondary)' }}>
                {t('tracker.ended')}
              </span>
            )}
          </div>
          {tracker.description && (
            <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
              {tracker.description}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-1.5 ui-meta tabular-num" style={{ color: 'var(--text-muted)' }}>
            {getTrackerActiveSegments(tracker).map((seg, idx) => (
              <span
                key={idx}
                className="px-2 py-0.5 rounded-md elevated-box"
              >
                {seg.label ? `${seg.label}: ` : ''}
                {seg.from} → {seg.to || t('tracker.ongoing')}
              </span>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Year switcher */}
          <div className="flex items-center elevated-box rounded-xl p-1">
            <button
              onClick={() => {
                setYearDir('left');
                setYear((y) => y - 1);
              }}
              className="ui-press p-1.5 rounded-lg hover:bg-[var(--bg-hover)] transition-colors"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="px-2.5 text-sm tabular-num font-semibold">
              {year}
            </span>
            <button
              onClick={() => {
                setYearDir('right');
                setYear((y) => y + 1);
              }}
              className="ui-press p-1.5 rounded-lg hover:bg-[var(--bg-hover)] transition-colors"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {/* Day / Week / Month switcher */}
          <div className="flex items-center elevated-box rounded-xl p-1 text-xs font-semibold">
            {(['day', 'week', 'month'] as ViewMode[]).map((mode) => (
              <button
                key={mode}
                onClick={() => onChangeViewMode(mode)}
                className={`px-3 py-1.5 rounded-lg transition-colors ${
                  viewMode === mode
                    ? 'accent-btn shadow-sm'
                    : 'hover:bg-[var(--bg-hover)]'
                }`}
              >
                {t(`views.${mode}`)}
              </button>
            ))}
          </div>

          <button
            onClick={() => onEditTracker(tracker)}
            className="p-2 rounded-xl elevated-box hover:bg-[var(--bg-hover)] transition-colors"
            title={t('tracker.editTitle')}
          >
            <SlidersHorizontal className="w-4 h-4" />
          </button>

          {isDueToday && (
            <button
              onClick={() => onSelectDate(tracker, today)}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-sm font-semibold accent-btn transition-all shadow-sm"
            >
              <Plus className="w-4 h-4" />
              {t('common.logToday')}
            </button>
          )}
        </div>
      </div>

      {/* KPI Cards */}
      <StatsCards tracker={tracker} stats={stats} year={year} />

      {/* Active View */}
      <div
        key={`${viewMode}:${year}`}
        className={yearDir === 'right' ? 'animate-slide-in-right' : 'animate-slide-in-left'}
      >
        {viewMode === 'day' && (
          <DayHeatmap
            tracker={tracker}
            year={year}
            weekStart={weekStart}
            entries={entries}
            isDark={isDark}
            onSelectDate={(date) => onSelectDate(tracker, date)}
            onQuickIncrement={(date) => onQuickIncrement(tracker, date)}
          />
        )}

        {viewMode === 'week' && (
          <WeekView
            tracker={tracker}
            year={year}
            weekStart={weekStart}
            entries={entries}
            isDark={isDark}
            onSelectDate={(date) => onSelectDate(tracker, date)}
          />
        )}

        {viewMode === 'month' && (
          <MonthView
            tracker={tracker}
            year={year}
            weekStart={weekStart}
            entries={entries}
            isDark={isDark}
            onSelectDate={(date) => onSelectDate(tracker, date)}
          />
        )}
      </div>
    </div>
  );
};
