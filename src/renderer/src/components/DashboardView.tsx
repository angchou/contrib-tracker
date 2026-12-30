import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Activity,
  ArrowRight,
  CalendarCheck2,
  CalendarOff,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Flame,
  Pencil,
  Plus,
  Share2,
  Sparkles,
  Star,
  Target
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
  addDays,
  buildCombinedDayMatrix,
  calculateGlobalStats,
  calculateTrackerStats,
  getTodayString,
  indexDayTasksByDate,
  isTrackerDueOnDate,
  isTrackerEnded
} from '../../../shared/aggregations';
import {
  analyzeBurnoutRisk,
  formatHoursCompact
} from '../../../shared/burnoutUtils';
import {
  calculateFocusSummary,
  formatFocusHoursShort
} from '../../../shared/focusUtils';
import { isDateInBreak } from '../../../shared/holidays';
import { getContrastFocusColor, getLevelColor, PALETTES } from '../../../shared/palettes';
import { entryKey } from '../../../shared/types';
import type { AppData, DayTask, Tracker } from '../../../shared/types';
import { useDeferredWindowData } from '../hooks/useDeferredWindowData';
import { playCompletionSound } from '../utils/notificationSound';
import {
  Compact14DayBars,
  DualTrendAreaChart,
  HorizontalDayTimeline,
  MiniAreaSparkline,
  MomentumGaugeCard,
  StatRingCard,
  TrackerShareDonut
} from './DashboardCharts';
import { ProfileAvatar } from './ProfileAvatar';
import { WorkloadPopover } from './WorkloadPopover';

interface DashboardViewProps {
  data: AppData;
  isDark: boolean;
  onOpenTracker: (trackerId: string) => void;
  onOpenDayDrawer: (date: string) => void;
  onQuickLogToday: (tracker: Tracker) => void;
  onOpenEntryModal: (tracker: Tracker, date: string) => void;
  onAddDayTask: (date: string) => void;
  onEditDayTask: (task: DayTask) => void;
  onToggleDayTask: (task: DayTask) => Promise<void>;
  onFocusTask?: (task: DayTask) => void;
  onFocusTracker?: (tracker: Tracker, date: string) => void;
  onOpenFocus?: () => void;
  onOpenShareCard?: () => void;
  onPlanBreak?: () => void;
  onOpenDaySchedule?: (date: string) => void;
  onDeleteDayTask?: (taskId: string) => Promise<void>;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  data,
  isDark,
  onOpenTracker,
  onOpenDayDrawer,
  onQuickLogToday,
  onOpenEntryModal,
  onAddDayTask,
  onEditDayTask,
  onToggleDayTask,
  onFocusTask,
  onFocusTracker,
  onOpenFocus,
  onOpenShareCard,
  onPlanBreak,
  onOpenDaySchedule
}) => {
  const { t } = useTranslation();
  const [year, setYear] = useState<number>(() => new Date().getFullYear());
  const [yearDir, setYearDir] = useState<'left' | 'right'>('right');
  const [trackerFilter, setTrackerFilter] = useState<'due' | 'all'>('due');
  const [bottomLeftTab, setBottomLeftTab] = useState<'heatmap' | 'bars'>('heatmap');
  const [workloadAnchor, setWorkloadAnchor] = useState<{
    top: number;
    bottom: number;
    left: number;
    right: number;
    width: number;
  } | null>(null);
  const [dismissingMap, setDismissingMap] = useState<
    Record<string, 'exit' | 'collapse'>
  >({});
  const [hovered, setHovered] = useState<{
    date: string;
    done: number;
    total: number;
    x: number;
    y: number;
  } | null>(null);

  const today = getTodayString();
  const todayFormatted = useMemo(() => {
    try {
      return new Intl.DateTimeFormat(
        data.settings.language === 'vi' ? 'vi-VN' : 'en-US',
        { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }
      ).format(new Date());
    } catch {
      return today;
    }
  }, [data.settings.language, today]);

  const activeTrackers = useMemo(
    () => data.trackers.filter((tr) => !tr.archived && !isTrackerEnded(tr, today)),
    [data.trackers, today]
  );

  const completedTrackerDates = useMemo(() => {
    const set = new Set<string>();
    for (const dt of data.dayTasks ?? []) {
      if (dt.trackerId && dt.completed) {
        set.add(entryKey(dt.trackerId, dt.date));
      }
    }
    return set;
  }, [data.dayTasks]);

  const dataVersionKey = useMemo(
    () =>
      `${data.trackers.length}:${Object.keys(data.entries).length}:${(data.dayTasks ?? []).length}:${data.settings.weekStart}`,
    [data.trackers, data.entries, data.dayTasks, data.settings.weekStart]
  );

  const entryTotalSum = useMemo(
    () => Object.values(data.entries).reduce((s, e) => s + e.value, 0),
    [data.entries]
  );

  const { value: globalStats } = useDeferredWindowData(
    `gstats:${year}`,
    () => calculateGlobalStats(data.entries, data.trackers, year, today),
    `${dataVersionKey}:${today}:${entryTotalSum}`
  );

  const { value: combinedMatrix, isPending: isMatrixPending } = useDeferredWindowData(
    `cmatrix:${year}:${data.settings.weekStart}`,
    () =>
      buildCombinedDayMatrix(
        year,
        data.settings.weekStart,
        data.entries,
        data.trackers,
        completedTrackerDates
      ),
    `${dataVersionKey}:${entryTotalSum}:${completedTrackerDates.size}`
  );

  const monthsShort = t('monthsShort', { returnObjects: true }) as string[];
  const weekdays = t(
    data.settings.weekStart === 1
      ? 'weekdaysShortMonFirst'
      : 'weekdaysShortSunFirst',
    { returnObjects: true }
  ) as string[];

  const totalWeeks = Math.max(1, combinedMatrix.weeks.length);

  const todayDayTasks = useMemo(() => {
    const map = indexDayTasksByDate(data.dayTasks ?? []);
    return [...(map.get(today) ?? [])].sort((a, b) => {
      if (a.allDay !== b.allDay) return a.allDay ? -1 : 1;
      return (a.startTime ?? '').localeCompare(b.startTime ?? '');
    });
  }, [data.dayTasks, today]);

  const visibleTodayTasks = useMemo(
    () =>
      todayDayTasks.filter((task) => {
        if (dismissingMap[task.id]) return true;
        const linkedDone = Boolean(
          task.trackerId &&
            (data.entries[entryKey(task.trackerId, today)]?.value ?? 0) > 0
        );
        const isDone = task.trackerId ? task.completed || linkedDone : task.completed;
        return !isDone;
      }),
    [todayDayTasks, dismissingMap, data.entries, today]
  );

  const handleCompleteAndDismiss = (task: DayTask) => {
    if (dismissingMap[task.id]) return;
    playCompletionSound(data.settings.reminder.sound);
    setDismissingMap((prev) => ({ ...prev, [task.id]: 'exit' }));

    window.setTimeout(() => {
      setDismissingMap((prev) =>
        prev[task.id] ? { ...prev, [task.id]: 'collapse' } : prev
      );
    }, 240);

    window.setTimeout(async () => {
      try {
        await onToggleDayTask(task);
      } finally {
        setDismissingMap((prev) => {
          const next = { ...prev };
          delete next[task.id];
          return next;
        });
      }
    }, 490);
  };

  const activeBreaksToday = useMemo(
    () => (data.breaks ?? []).filter((b) => isDateInBreak(b, today)),
    [data.breaks, today]
  );

  const focusSummary = useMemo(
    () => calculateFocusSummary(data.focusSessions, today),
    [data.focusSessions, today]
  );

  const burnoutEnabled = data.settings.burnoutIndicatorEnabled !== false;
  const burnoutReport = useMemo(
    () => analyzeBurnoutRisk(data, today),
    [data, today]
  );

  const weekRatePct = useMemo(() => {
    let due = 0;
    let done = 0;
    for (let i = 0; i < 7; i++) {
      const d = addDays(today, -i);
      for (const tr of activeTrackers) {
        if (!isTrackerDueOnDate(tr, d)) continue;
        due++;
        const entry = data.entries[entryKey(tr.id, d)];
        if (
          (entry && entry.value > 0) ||
          completedTrackerDates.has(entryKey(tr.id, d))
        ) {
          done++;
        }
      }
    }
    return due > 0 ? Math.round((done / due) * 100) : 0;
  }, [activeTrackers, data.entries, completedTrackerDates, today]);

  const nextUpTaskId = useMemo(() => {
    const now = new Date();
    const nowHhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    const pendingTimed = todayDayTasks.find((task) => {
      const linkedDone = Boolean(
        task.trackerId &&
          (data.entries[entryKey(task.trackerId, today)]?.value ?? 0) > 0
      );
      const isDone = task.trackerId ? task.completed || linkedDone : task.completed;
      if (isDone || task.allDay) return false;
      return !task.endTime || task.endTime >= nowHhmm;
    });
    return pendingTimed?.id ?? null;
  }, [todayDayTasks, data.entries, today]);

  const dueTrackersToday = useMemo(
    () => activeTrackers.filter((tr) => isTrackerDueOnDate(tr, today)),
    [activeTrackers, today]
  );

  const todayMergedTrackerIds = useMemo(
    () =>
      new Set(
        todayDayTasks
          .filter((dt) => Boolean(dt.trackerId))
          .map((dt) => dt.trackerId as string)
      ),
    [todayDayTasks]
  );

  const todayStandaloneTrackers = useMemo(
    () => dueTrackersToday.filter((tr) => !todayMergedTrackerIds.has(tr.id)),
    [dueTrackersToday, todayMergedTrackerIds]
  );

  const todayCombinedTotal = todayStandaloneTrackers.length + todayDayTasks.length;
  const todayCombinedDone =
    todayStandaloneTrackers.filter(
      (tr) => (data.entries[entryKey(tr.id, today)]?.value ?? 0) > 0
    ).length +
    todayDayTasks.filter((dt) => {
      if (dt.completed) return true;
      if (dt.trackerId) {
        return (data.entries[entryKey(dt.trackerId, today)]?.value ?? 0) > 0;
      }
      return false;
    }).length;
  const todayPct =
    todayCombinedTotal > 0
      ? Math.round((todayCombinedDone / todayCombinedTotal) * 100)
      : 0;
  const todayRemaining = Math.max(0, todayCombinedTotal - todayCombinedDone);

  const trackerMetrics = useMemo(() => {
    const items = activeTrackers.map((tr) => {
      let scheduled = 0;
      let done = 0;
      for (let i = 29; i >= 0; i--) {
        const d = addDays(today, -i);
        if (isTrackerDueOnDate(tr, d)) {
          scheduled++;
          const entry = data.entries[entryKey(tr.id, d)];
          if (
            (entry && entry.value > 0) ||
            completedTrackerDates.has(entryKey(tr.id, d))
          ) {
            done++;
          }
        }
      }
      const spark14: number[] = [];
      for (let i = 13; i >= 0; i--) {
        const d = addDays(today, -i);
        const val = data.entries[entryKey(tr.id, d)]?.value ?? 0;
        spark14.push(
          val > 0 ? val : completedTrackerDates.has(entryKey(tr.id, d)) ? 1 : 0
        );
      }
      const pct = scheduled > 0 ? Math.round((done / scheduled) * 100) : 0;
      const stats = calculateTrackerStats(data.entries, tr, year, today);
      const todayEntryVal = data.entries[entryKey(tr.id, today)]?.value ?? 0;
      const hasTrackerTimeToday = todayMergedTrackerIds.has(tr.id);
      const todayVal =
        todayEntryVal > 0
          ? todayEntryVal
          : completedTrackerDates.has(entryKey(tr.id, today))
            ? 1
            : 0;
      const isDueToday = isTrackerDueOnDate(tr, today);
      return {
        tracker: tr,
        pct,
        streak: stats.currentStreak,
        todayVal,
        isDueToday,
        hasTrackerTimeToday,
        spark14,
        swatch: (PALETTES[tr.palette] ?? PALETTES.sage).swatch
      };
    });

    return items.sort((a, b) => {
      const aPending = a.isDueToday && a.todayVal === 0 ? 0 : a.isDueToday ? 1 : 2;
      const bPending = b.isDueToday && b.todayVal === 0 ? 0 : b.isDueToday ? 1 : 2;
      return aPending - bPending;
    });
  }, [activeTrackers, data.entries, completedTrackerDates, todayMergedTrackerIds, today, year]);

  const consistency30Pct = useMemo(() => {
    if (trackerMetrics.length === 0) return 0;
    const sum = trackerMetrics.reduce((acc, m) => acc + m.pct, 0);
    return Math.round(sum / trackerMetrics.length);
  }, [trackerMetrics]);

  // Daily focus ring scaled against a calm 60-minute daily target
  const focusTodayPct = Math.min(
    100,
    Math.round((focusSummary.todaySeconds / 3600) * 100)
  );
  // Momentum gauge blends today's progress, 7-day rate, and 30-day consistency
  const momentumScore = Math.round(
    todayPct * 0.35 + weekRatePct * 0.4 + consistency30Pct * 0.25
  );

  const displayedTrackers = useMemo(
    () =>
      trackerFilter === 'due'
        ? trackerMetrics.filter((m) => m.isDueToday)
        : trackerMetrics,
    [trackerFilter, trackerMetrics]
  );

  const formatTaskTime = (task: DayTask) => {
    if (task.allDay || (!task.startTime && !task.endTime)) {
      return t('dayTask.allDay');
    }
    if (task.startTime && task.endTime) {
      return `${task.startTime}–${task.endTime}`;
    }
    return task.startTime || task.endTime || t('dayTask.allDay');
  };

  return (
    <div
      data-tour="dashboard-main"
      className="flex flex-col gap-2.5 max-w-6xl w-full mx-auto flex-1 min-h-0 overflow-hidden"
    >
      {/* Slim Header Bar */}
      <div className="flex items-center justify-between gap-3 shrink-0 px-1">
        <div className="flex items-center gap-2.5 min-w-0">
          <ProfileAvatar profile={data.profile} size="sm" />
          <div className="min-w-0 flex items-center gap-2 flex-wrap">
            <h1 className="text-sm font-display font-bold truncate">
              {t('dashboard.greeting', { name: data.profile.displayName })}
            </h1>
            <span
              className="ui-meta truncate capitalize"
              style={{ color: 'var(--text-muted)' }}
            >
              • {todayFormatted}
            </span>
            {activeBreaksToday.length > 0 && (
              <span
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full ui-micro font-semibold shrink-0"
                style={{
                  backgroundColor: 'rgba(245, 158, 11, 0.14)',
                  color: '#f59e0b'
                }}
              >
                <CalendarOff className="w-2.5 h-2.5" />
                {activeBreaksToday[0].name}
              </span>
            )}
            {burnoutEnabled && (
              <button
                type="button"
                onClick={(e) => {
                  if (workloadAnchor) {
                    setWorkloadAnchor(null);
                    return;
                  }
                  const r = e.currentTarget.getBoundingClientRect();
                  setWorkloadAnchor({
                    top: r.top,
                    bottom: r.bottom,
                    left: r.left,
                    right: r.right,
                    width: r.width
                  });
                }}
                className="ui-press inline-flex items-center gap-1 px-2 py-0.5 rounded-full ui-micro font-semibold shrink-0 transition-all hover:brightness-110"
                style={{
                  backgroundColor:
                    burnoutReport.tier === 'overload'
                      ? 'rgba(244, 63, 94, 0.16)'
                      : burnoutReport.tier === 'heavy'
                        ? 'rgba(245, 158, 11, 0.15)'
                        : 'rgba(16, 185, 129, 0.14)',
                  color:
                    burnoutReport.tier === 'overload'
                      ? '#f43f5e'
                      : burnoutReport.tier === 'heavy'
                        ? '#f59e0b'
                        : '#10b981'
                }}
                title={t('workload.openDetails')}
              >
                <Activity className="w-2.5 h-2.5" />
                <span>{t(`workload.tier_${burnoutReport.tier}`)}</span>
                {burnoutReport.todayMinutes > 0 && (
                  <span className="tabular-num opacity-85">
                    • {formatHoursCompact(burnoutReport.todayMinutes)}
                  </span>
                )}
              </button>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {onOpenShareCard && (
            <button
              type="button"
              onClick={onOpenShareCard}
              className="ui-press p-1.5 rounded-xl elevated-box hover:bg-[var(--bg-hover)] transition-colors"
              style={{ color: 'var(--text-secondary)' }}
              title={t('share.button')}
              aria-label={t('share.button')}
            >
              <Share2 className="w-3.5 h-3.5" />
            </button>
          )}
          {onOpenFocus && (
            <button
              type="button"
              onClick={onOpenFocus}
              className="ui-press inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl ui-label font-semibold elevated-box hover:bg-[var(--bg-hover)] transition-colors"
            >
              <Target className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
              <span>{t('dashboard.quickFocus')}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => onAddDayTask(today)}
            className="ui-press inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl ui-label font-semibold accent-btn"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{t('dayTask.addTask')}</span>
          </button>
        </div>
      </div>

      {/* Row 1: 5 Visual Stat Cards (4 Circular Rings + 1 Speedometer Gauge) */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-2.5 shrink-0">
        <StatRingCard
          title={t('dashboard.todayProgress')}
          value={`${todayCombinedDone}/${todayCombinedTotal}`}
          sub={
            todayCombinedTotal > 0 && todayRemaining === 0
              ? t('dashboard.allDoneToday')
              : t('dashboard.remainingToday', { count: todayRemaining })
          }
          pct={todayPct}
          stagger={1}
        />
        <StatRingCard
          title={t('dashboard.kpiWeekRate')}
          value={`${weekRatePct}%`}
          sub={t('dashboard.thisWeek')}
          pct={weekRatePct}
          color="#3b82f6"
          stagger={2}
        />
        <StatRingCard
          title={t('dashboard.consistency30d')}
          value={`${consistency30Pct}%`}
          sub={`${globalStats.yearActiveDays}d (${year})`}
          pct={consistency30Pct}
          color="#8b5cf6"
          stagger={3}
        />
        <StatRingCard
          title={t('dashboard.kpiFocusToday')}
          value={formatFocusHoursShort(
            focusSummary.todaySeconds,
            data.settings.language
          )}
          sub={`7d: ${formatFocusHoursShort(
            focusSummary.weekSeconds,
            data.settings.language
          )}`}
          pct={focusTodayPct}
          color={getContrastFocusColor(data.profile.accentColor)}
          stagger={4}
          onClick={onOpenFocus}
        />
        <MomentumGaugeCard
          title={t('dashboard.momentum')}
          score={momentumScore}
          bestStreak={globalStats.bestStreak}
          stagger={5}
        />
      </div>

      {/* Row 2: Main Analytics Stage (col-span-8 Dual Trend + Sparklines | col-span-4 Donut + Tasks) */}
      <div className="flex-1 min-h-0 max-h-[310px] grid grid-cols-12 gap-3 overflow-hidden">
        {/* Left Main Card (8 cols): Dual Area Chart + Scrollable Tracker Sparklines */}
        <div className="col-span-8 surface-card rounded-2xl p-3.5 grid grid-cols-12 gap-4 min-h-0 h-full overflow-hidden animate-card-in">
          {/* Left sub-column (7/12): Dual Area/Line Trend Chart */}
          <div className="col-span-7 min-h-0 h-full pr-3 border-r" style={{ borderColor: 'var(--border-subtle)' }}>
            <DualTrendAreaChart data={data} />
          </div>

          {/* Right sub-column (5/12): Tracker Sparkline Quick Check-in */}
          <div className="col-span-5 flex flex-col min-h-0 h-full">
            <div className="flex items-center justify-between gap-1.5 mb-2 shrink-0">
              <h2 className="font-display font-bold ui-card-title truncate">
                {t('dashboard.quickCheckin')}
              </h2>
              <div className="flex items-center elevated-box rounded-lg p-0.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setTrackerFilter('due')}
                  className={`px-1.5 py-0.5 rounded-md ui-micro font-semibold transition-colors ${
                    trackerFilter === 'due'
                      ? 'accent-soft-badge'
                      : 'hover:bg-[var(--bg-hover)]'
                  }`}
                >
                  {t('dashboard.filterDueToday')} ({dueTrackersToday.length})
                </button>
                <button
                  type="button"
                  onClick={() => setTrackerFilter('all')}
                  className={`px-1.5 py-0.5 rounded-md ui-micro font-semibold transition-colors ${
                    trackerFilter === 'all'
                      ? 'accent-soft-badge'
                      : 'hover:bg-[var(--bg-hover)]'
                  }`}
                >
                  {t('dashboard.filterAll')}
                </button>
              </div>
            </div>

            <div className="flex-1 min-h-0 max-h-[238px] overflow-y-auto no-scrollbar space-y-1.5 pb-1">
              {displayedTrackers.length === 0 ? (
                <div
                  className="h-full flex items-center justify-center text-center ui-meta px-2"
                  style={{ color: 'var(--text-muted)' }}
                >
                  {t('dashboard.noDueTrackersToday')}
                </div>
              ) : (
                displayedTrackers.map(
                  ({
                    tracker,
                    pct,
                    streak,
                    todayVal,
                    isDueToday,
                    hasTrackerTimeToday,
                    spark14,
                    swatch
                  }) => {
                    const isDoneToday = todayVal > 0;
                    return (
                      <div
                        key={tracker.id}
                        onDoubleClick={() => onFocusTracker?.(tracker, today)}
                        className={`px-2.5 py-2 rounded-xl elevated-box flex items-center justify-between gap-2 transition-all hover:border-[var(--border-strong)] ${
                          isDoneToday ? 'opacity-80' : ''
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <button
                            type="button"
                            onClick={() => onOpenTracker(tracker.id)}
                            className="flex items-center gap-1.5 min-w-0 text-left group w-full"
                          >
                            {hasTrackerTimeToday ? (
                              <Star
                                className="w-3 h-3 shrink-0"
                                style={{ color: swatch }}
                                fill={isDoneToday ? swatch : 'none'}
                              />
                            ) : (
                              <span
                                className="w-2 h-2 rounded-full shrink-0"
                                style={
                                  isDoneToday
                                    ? { backgroundColor: swatch }
                                    : {
                                        backgroundColor: 'transparent',
                                        border: `1.5px solid ${swatch}`
                                      }
                                }
                              />
                            )}
                            <span className="ui-label font-semibold truncate group-hover:underline">
                              {tracker.name}
                            </span>
                            <ArrowRight className="w-2.5 h-2.5 opacity-0 group-hover:opacity-70 transition-opacity shrink-0" />
                          </button>
                          <div className="flex items-center gap-2 mt-0.5 ui-micro tabular-num">
                            <span className="font-display font-bold text-xs">
                              {pct}%
                            </span>
                            <span
                              className="inline-flex items-center gap-0.5"
                              style={{ color: 'var(--text-muted)' }}
                            >
                              <Flame className="w-2.5 h-2.5" style={{ color: swatch }} />
                              {streak}d
                            </span>
                          </div>
                        </div>

                        <div className="hidden xl:block shrink-0">
                          <MiniAreaSparkline values={spark14} color={swatch} />
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          {isDueToday && (
                            <>
                              <button
                                type="button"
                                onClick={() => onOpenEntryModal(tracker, today)}
                                className="p-1 rounded-md hover:bg-[var(--bg-hover)]"
                                style={{ color: 'var(--text-secondary)' }}
                                title={t('common.edit')}
                              >
                                <Pencil className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => onQuickLogToday(tracker)}
                                className="ui-press px-2 py-1 rounded-lg ui-micro tabular-num font-bold border flex items-center gap-0.5 transition-all hover:scale-105 active:scale-95"
                                style={{
                                  backgroundColor: isDoneToday ? swatch : 'transparent',
                                  borderColor: isDoneToday
                                    ? swatch
                                    : 'var(--border-strong)',
                                  color: isDoneToday ? '#ffffff' : 'var(--text-primary)'
                                }}
                              >
                                {tracker.mode === 'boolean' ? (
                                  <Check className="w-3 h-3" />
                                ) : (
                                  <>
                                    <Plus className="w-2.5 h-2.5" />
                                    {todayVal}
                                  </>
                                )}
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    );
                  }
                )
              )}
            </div>
          </div>
        </div>

        {/* Right Main Card (4 cols): Multi-Segment Donut + Compact Today's Tasks Table */}
        <div className="col-span-4 surface-card rounded-2xl p-3.5 flex flex-col gap-3 min-h-0 h-full overflow-hidden animate-slide-in-right">
          {/* Top half: Multi-segment Donut */}
          <TrackerShareDonut data={data} />

          {/* Divider */}
          <div className="border-t shrink-0" style={{ borderColor: 'var(--border-subtle)' }} />

          {/* Bottom half: Compact Today's Tasks Table */}
          <div className="flex-1 min-h-0 flex flex-col">
            <div className="flex items-center justify-between gap-2 mb-1.5 shrink-0">
              <div className="flex items-center gap-1.5 min-w-0">
                <CalendarCheck2
                  className="w-3.5 h-3.5 shrink-0"
                  style={{ color: 'var(--accent)' }}
                />
                <h2 className="font-display font-bold ui-card-title truncate">
                  {t('dashboard.todayTasks')}
                </h2>
                {visibleTodayTasks.length > 0 && (
                  <span className="px-1.5 py-0.5 rounded-md ui-micro font-bold accent-soft-badge tabular-num">
                    {visibleTodayTasks.length}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => onAddDayTask(today)}
                className="ui-press inline-flex items-center gap-1 px-2 py-0.5 rounded-lg ui-micro font-semibold elevated-box hover:bg-[var(--bg-hover)] shrink-0"
              >
                <Plus className="w-2.5 h-2.5" style={{ color: 'var(--accent)' }} />
                {t('dayTask.addTask')}
              </button>
            </div>

            <div className="flex-1 min-h-0 max-h-[156px] overflow-y-auto no-scrollbar overflow-x-clip -mx-1 px-1 py-0.5">
              {visibleTodayTasks.length === 0 ? (
                <div
                  className="h-full flex flex-col items-center justify-center gap-1 ui-meta text-center"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <Sparkles className="w-4 h-4 opacity-50" style={{ color: 'var(--accent)' }} />
                  <span>{t('dashboard.noTasksToday')}</span>
                </div>
              ) : (
                visibleTodayTasks.map((task, idx) => {
                  const swatch = (PALETTES[task.palette] ?? PALETTES.sage).swatch;
                  const phase = dismissingMap[task.id];
                  const isDismissing = Boolean(phase);
                  const isCollapsing = phase === 'collapse';
                  const isNextUp = task.id === nextUpTaskId;
                  return (
                    <div
                      key={task.id}
                      className={`task-collapse-wrap is-compact ${
                        isCollapsing ? 'is-collapsing' : ''
                      }`}
                      style={{ marginBottom: isCollapsing ? 0 : 6 }}
                    >
                      <div className="task-collapse-inner">
                        <div
                          onDoubleClick={() => onFocusTask?.(task)}
                          className={`relative flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl border transition-colors ${
                            isDismissing ? 'z-20 animate-task-pop-slide-compact' : ''
                          }`}
                          style={
                            isDismissing
                              ? {
                                  borderColor: swatch,
                                  backgroundColor: 'var(--bg-elevated)'
                                }
                              : isNextUp
                              ? {
                                  borderColor: 'var(--accent-border)',
                                  background:
                                    'linear-gradient(135deg, var(--accent-soft) 0%, var(--bg-elevated) 75%)'
                                }
                              : {
                                  borderColor: 'var(--border-subtle)',
                                  backgroundColor:
                                    idx % 2 === 0
                                      ? 'var(--bg-elevated)'
                                      : 'transparent'
                                }
                          }
                        >
                          {isDismissing && (
                            <span
                              aria-hidden="true"
                              className="pointer-events-none absolute inset-0 rounded-[inherit] overflow-hidden"
                            >
                              <span
                                className="block w-full h-full animate-task-fill-sweep"
                                style={{ backgroundColor: swatch }}
                              />
                            </span>
                          )}
                          <div className="relative z-10 flex items-center gap-2 min-w-0">
                            <span
                              className={`inline-flex items-center justify-center shrink-0 ${
                                isDismissing ? 'animate-task-symbol-pop' : ''
                              }`}
                            >
                              {task.trackerId ? (
                                <Star
                                  className="w-3 h-3 shrink-0"
                                  style={{ color: swatch }}
                                  fill={isDismissing ? swatch : 'none'}
                                />
                              ) : (
                                <span
                                  className="w-2 h-2 rounded-[2px] rotate-45 shrink-0"
                                  style={
                                    isDismissing
                                      ? { backgroundColor: swatch }
                                      : {
                                          backgroundColor: 'transparent',
                                          border: `1.5px solid ${swatch}`
                                        }
                                  }
                                />
                              )}
                            </span>
                            <div className="min-w-0">
                              <div className="flex items-center gap-1 min-w-0">
                                <span
                                  className={`ui-meta font-semibold truncate ${
                                    isDismissing ? 'line-through opacity-60' : ''
                                  }`}
                                >
                                  {task.title}
                                </span>
                                {isNextUp && !isDismissing && (
                                  <span className="ui-micro font-bold px-1 py-0.5 rounded accent-soft-badge shrink-0 leading-none">
                                    {t('dashboard.nextUp')}
                                  </span>
                                )}
                              </div>
                              <div
                                className="ui-micro tabular-num"
                                style={{ color: 'var(--text-muted)' }}
                              >
                                {formatTaskTime(task)}
                              </div>
                            </div>
                          </div>

                          <div className="relative z-10 flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleCompleteAndDismiss(task)}
                              className={`ui-press w-5 h-5 rounded-md border flex items-center justify-center transition-all hover:scale-105 ${
                                isDismissing ? 'animate-task-symbol-pop' : ''
                              }`}
                              style={{
                                backgroundColor: isDismissing ? swatch : 'transparent',
                                borderColor: isDismissing
                                  ? swatch
                                  : 'var(--border-strong)',
                                color: isDismissing ? '#ffffff' : 'var(--text-muted)'
                              }}
                              title={t('schedule.markDone')}
                            >
                              {isDismissing && <Check className="w-3 h-3" />}
                            </button>
                            {onFocusTask && (
                              <button
                                type="button"
                                onClick={() => onFocusTask(task)}
                                className="p-0.5 rounded-md hover:bg-[var(--bg-hover)]"
                                style={{ color: 'var(--accent)' }}
                                title={t('focus.action')}
                              >
                                <Target className="w-3 h-3" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => onEditDayTask(task)}
                              className="p-0.5 rounded-md hover:bg-[var(--bg-hover)]"
                              style={{ color: 'var(--text-secondary)' }}
                              title={t('common.edit')}
                            >
                              <Pencil className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Row 3: Full-Width Combined Activity Heatmap / 14d Bar Chart */}
      <div className="surface-card rounded-2xl px-4 py-3 flex flex-col justify-between shrink-0 animate-card-in">
          <div className="flex items-center justify-between gap-2 mb-2 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <h2 className="font-display font-bold ui-card-title truncate">
                {bottomLeftTab === 'heatmap'
                  ? t('dashboard.combinedHeatmap')
                  : t('dashboard.last14Days')}
              </h2>
              <div className="flex items-center elevated-box rounded-lg p-0.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setBottomLeftTab('heatmap')}
                  className={`px-2 py-0.5 rounded-md ui-micro font-semibold transition-colors ${
                    bottomLeftTab === 'heatmap'
                      ? 'accent-soft-badge'
                      : 'hover:bg-[var(--bg-hover)]'
                  }`}
                >
                  {t('dashboard.tabHeatmap')}
                </button>
                <button
                  type="button"
                  onClick={() => setBottomLeftTab('bars')}
                  className={`px-2 py-0.5 rounded-md ui-micro font-semibold transition-colors ${
                    bottomLeftTab === 'bars'
                      ? 'accent-soft-badge'
                      : 'hover:bg-[var(--bg-hover)]'
                  }`}
                >
                  {t('dashboard.tabBars')}
                </button>
              </div>
            </div>

            {bottomLeftTab === 'heatmap' && (
              <div className="flex items-center gap-2 shrink-0">
                <div
                  className="hidden xl:flex items-center gap-1 ui-micro"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <span>{t('dashboard.heatmapLess')}</span>
                  {([0, 1, 2, 3, 4] as const).map((lvl) => (
                    <span
                      key={lvl}
                      className="w-2 h-2 rounded-[2px] inline-block"
                      style={{
                        backgroundColor: getLevelColor(
                          data.profile.accentColor,
                          lvl,
                          isDark
                        )
                      }}
                    />
                  ))}
                  <span>{t('dashboard.heatmapMore')}</span>
                </div>
                <div className="flex items-center elevated-box rounded-lg p-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      setYearDir('left');
                      setYear((y) => y - 1);
                    }}
                    className="ui-press p-0.5 rounded-md hover:bg-[var(--bg-hover)]"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </button>
                  <span className="px-1.5 ui-meta tabular-num font-semibold">
                    {year}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setYearDir('right');
                      setYear((y) => y + 1);
                    }}
                    className="ui-press p-0.5 rounded-md hover:bg-[var(--bg-hover)]"
                  >
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}
          </div>

          {bottomLeftTab === 'bars' ? (
            <Compact14DayBars data={data} />
          ) : (
            <div
              key={year}
              className={`w-full transition-opacity duration-150 ${
                yearDir === 'right'
                  ? 'animate-slide-in-right'
                  : 'animate-slide-in-left'
              } ${isMatrixPending ? 'opacity-65' : 'opacity-100'}`}
            >
              <div className="relative h-3 mb-1 ml-6">
                {combinedMatrix.monthLabels.map((ml) => (
                  <span
                    key={ml.month}
                    className="absolute ui-micro font-medium leading-none"
                    style={{
                      left: `${(ml.weekIndex / totalWeeks) * 100}%`,
                      color: 'var(--text-muted)'
                    }}
                  >
                    {monthsShort[ml.month]}
                  </span>
                ))}
              </div>

              <div className="flex items-stretch gap-1">
                <div
                  className="w-5 shrink-0 grid grid-rows-7 gap-[2px] ui-micro font-medium select-none"
                  style={{ color: 'var(--text-muted)' }}
                >
                  {weekdays.map((wd, idx) => (
                    <div key={idx} className="flex items-center justify-end leading-none">
                      {idx % 2 === 0 ? wd : ''}
                    </div>
                  ))}
                </div>

                <div
                  className="flex-1 grid gap-[2px]"
                  style={{
                    gridTemplateColumns: `repeat(${totalWeeks}, minmax(0, 1fr))`
                  }}
                >
                  {combinedMatrix.weeks.map((week, wIdx) => (
                    <div key={wIdx} className="grid grid-rows-7 gap-[2px]">
                      {week.map((cell) => {
                        if (!cell.inYear) {
                          return <div key={cell.date} className="w-full aspect-square" />;
                        }
                        const bg = getLevelColor(
                          data.profile.accentColor,
                          cell.level,
                          isDark
                        );
                        const isToday = cell.date === today;
                        return (
                          <button
                            key={cell.date}
                            onClick={() => onOpenDayDrawer(cell.date)}
                            onMouseEnter={(e) => {
                              const rect = e.currentTarget.getBoundingClientRect();
                              setHovered({
                                date: cell.date,
                                done: cell.completedTrackers,
                                total: cell.totalTrackers,
                                x: rect.left + rect.width / 2,
                                y: rect.top
                              });
                            }}
                            onMouseLeave={() => setHovered(null)}
                            className={`w-full aspect-square rounded-[2px] transition-transform duration-150 hover:scale-125 ${
                              isToday ? 'animate-today-ring' : ''
                            }`}
                            style={{
                              backgroundColor: bg,
                              boxShadow: isToday
                                ? '0 0 0 1.5px var(--accent)'
                                : undefined
                            }}
                          />
                        );
                      })}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>

      {/* Row 4: Full-Width Borderless Today's Timeline (blends directly into canvas) */}
      <div className="shrink-0">
        <HorizontalDayTimeline
          tasks={todayDayTasks}
          nextUpTaskId={nextUpTaskId}
          onEditDayTask={onEditDayTask}
          onFocusTask={onFocusTask}
        />
      </div>

      {workloadAnchor && (
        <WorkloadPopover
          report={burnoutReport}
          anchorRect={workloadAnchor}
          onClose={() => setWorkloadAnchor(null)}
          onPlanBreak={onPlanBreak}
          onOpenHeaviestDay={onOpenDaySchedule}
        />
      )}

      {/* Heatmap tooltip rendered in body portal */}
      {hovered &&
        createPortal(
          <div
            className="fixed z-50 pointer-events-none px-2.5 py-1.5 rounded-lg text-xs shadow-lg border -translate-x-1/2 -translate-y-full -mt-2 tabular-num"
            style={{
              left: hovered.x,
              top: hovered.y,
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-strong)',
              color: 'var(--text-primary)'
            }}
          >
            {hovered.total === 0
              ? t('dashboard.combinedTooltipEmpty', { date: hovered.date })
              : t('dashboard.combinedTooltip', {
                  date: hovered.date,
                  done: hovered.done,
                  total: hovered.total
                })}
          </div>,
          document.body
        )}
    </div>
  );
};
