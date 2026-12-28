import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowRight,
  CalendarCheck2,
  CalendarOff,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Flame,
  Layers,
  Pencil,
  Plus,
  Sparkles,
  Star,
  Target,
  TrendingUp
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
import { isDateInBreak } from '../../../shared/holidays';
import { getLevelColor, PALETTES } from '../../../shared/palettes';
import { entryKey } from '../../../shared/types';
import type { AppData, DayTask, Tracker } from '../../../shared/types';
import { useDeferredWindowData } from '../hooks/useDeferredWindowData';
import { playCompletionSound } from '../utils/notificationSound';
import { CompletionRing, DashboardInsightsCard } from './DashboardCharts';
import { ProfileAvatar } from './ProfileAvatar';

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
  onDeleteDayTask
}) => {
  const { t } = useTranslation();
  const [year, setYear] = useState<number>(() => new Date().getFullYear());
  const [yearDir, setYearDir] = useState<'left' | 'right'>('right');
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
    () => `${data.trackers.length}:${Object.keys(data.entries).length}:${(data.dayTasks ?? []).length}:${data.settings.weekStart}`,
    [data.trackers, data.entries, data.dayTasks, data.settings.weekStart]
  );

  const { value: globalStats } = useDeferredWindowData(
    `gstats:${year}`,
    () => calculateGlobalStats(data.entries, data.trackers, year, today),
    `${dataVersionKey}:${today}:${data.entries === data.entries ? Object.values(data.entries).reduce((s, e) => s + e.value, 0) : 0}`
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
    `${dataVersionKey}:${data.entries === data.entries ? Object.values(data.entries).reduce((s, e) => s + e.value, 0) : 0}:${completedTrackerDates.size}`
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

  // Dashboard Today's Tasks only lists pending tasks (or tasks animating out on completion)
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

  const expiringSoonCount = useMemo(() => {
    const horizon = addDays(today, 7);
    return activeTrackers.filter(
      (tr) => tr.endDate && tr.endDate >= today && tr.endDate <= horizon
    ).length;
  }, [activeTrackers, today]);

  const weekRatePct = useMemo(() => {
    const completedTrackerDates = new Set<string>();
    for (const dt of data.dayTasks ?? []) {
      if (dt.trackerId && dt.completed) {
        completedTrackerDates.add(entryKey(dt.trackerId, dt.date));
      }
    }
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
  }, [activeTrackers, data.entries, data.dayTasks, today]);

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

  const trackerMetrics = useMemo(() => {
    const completedTrackerDates = new Set<string>();
    for (const dt of data.dayTasks ?? []) {
      if (dt.trackerId && dt.completed) {
        completedTrackerDates.add(entryKey(dt.trackerId, dt.date));
      }
    }

    return activeTrackers.map((tr) => {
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
        swatch: (PALETTES[tr.palette] ?? PALETTES.sage).swatch
      };
    });
  }, [activeTrackers, data.entries, data.dayTasks, todayMergedTrackerIds, today, year]);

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
    <div className="flex flex-col gap-3.5 max-w-6xl w-full mx-auto flex-1 min-h-0 overflow-hidden">
      {/* Row 1: Balanced Hero Banner + Compact KPIs + Today Completion Ring */}
      <div className="hero-card ui-card flex items-center justify-between gap-4 shrink-0 animate-card-in">
        <div className="flex items-center gap-3.5 min-w-0">
          <ProfileAvatar profile={data.profile} size="md" />
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="text-lg font-display font-bold truncate">
                {t('dashboard.greeting', { name: data.profile.displayName })}
              </h1>
              <span className="text-[11px] px-2 py-0.5 rounded-full accent-soft-badge font-semibold shrink-0">
                {data.profile.handle}
              </span>
            </div>
            <p
              className="text-xs truncate max-w-sm mt-0.5"
              style={{ color: 'var(--text-secondary)' }}
            >
              {data.profile.bio}
            </p>
          </div>
        </div>

        {/* Inline KPI Pills + Ring */}
        <div className="flex items-center gap-3 shrink-0">
          <div className="hidden sm:flex items-center gap-2">
            <div className="px-3 py-1.5 rounded-xl elevated-box flex items-center gap-2">
              <Sparkles className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent)' }} />
              <div>
                <div className="ui-meta leading-none" style={{ color: 'var(--text-muted)' }}>
                  {t('dashboard.kpiActiveDays', { year })}
                </div>
                <div className="text-sm font-display font-bold tabular-num mt-0.5 leading-none">
                  {globalStats.yearActiveDays}
                </div>
              </div>
            </div>

            <div className="px-3 py-1.5 rounded-xl elevated-box flex items-center gap-2">
              <Flame className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent)' }} />
              <div>
                <div className="ui-meta leading-none" style={{ color: 'var(--text-muted)' }}>
                  {t('dashboard.kpiBestStreak')}
                </div>
                <div className="ui-card-title font-display font-bold tabular-num mt-0.5 leading-none">
                  {globalStats.bestStreak}d
                </div>
              </div>
            </div>

            <div className="px-3 py-1.5 rounded-xl elevated-box flex items-center gap-2">
              <Target className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent)' }} />
              <div>
                <div className="ui-meta leading-none" style={{ color: 'var(--text-muted)' }}>
                  {t('dashboard.kpiWeekRate')}
                </div>
                <div className="ui-card-title font-display font-bold tabular-num mt-0.5 leading-none">
                  {weekRatePct}%
                </div>
              </div>
            </div>

            <div className="hidden lg:flex px-3 py-1.5 rounded-xl elevated-box items-center gap-2">
              <Layers className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent)' }} />
              <div>
                <div className="ui-meta leading-none" style={{ color: 'var(--text-muted)' }}>
                  {t('dashboard.kpiTotal', { year })}
                </div>
                <div className="ui-card-title font-display font-bold tabular-num mt-0.5 leading-none">
                  {globalStats.totalContributionsYear}
                </div>
              </div>
            </div>
          </div>

          <CompletionRing
            done={todayCombinedDone}
            total={todayCombinedTotal}
            label={t('dashboard.todayProgress')}
            size={48}
          />
        </div>
      </div>

      {/* Row 2: Full-Width Auto-Fitting Combined Activity Heatmap (Zero Horizontal Scroll) */}
      <div
        className="surface-card rounded-2xl px-5 py-3.5 shrink-0 animate-card-in"
        style={{ '--stagger': 2 } as React.CSSProperties}
      >
        <div className="flex items-center justify-between gap-2 mb-2.5">
          <div className="flex items-center gap-2 min-w-0">
            <h2 className="font-display font-bold ui-card-title truncate">
              {t('dashboard.combinedHeatmap')}
            </h2>
            {activeBreaksToday.length > 0 && (
              <span
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full ui-meta font-semibold shrink-0"
                style={{
                  backgroundColor: 'rgba(245, 158, 11, 0.14)',
                  color: '#f59e0b'
                }}
              >
                <CalendarOff className="w-3 h-3" />
                {activeBreaksToday[0].name}
              </span>
            )}
            <span
              className="ui-meta hidden md:inline truncate"
              style={{ color: 'var(--text-muted)' }}
            >
              {t('dashboard.combinedHeatmapSub')}
            </span>
          </div>
          <div className="flex items-center elevated-box rounded-lg p-0.5 shrink-0">
            <button
              onClick={() => {
                setYearDir('left');
                setYear((y) => y - 1);
              }}
              className="ui-press p-1 rounded-md hover:bg-[var(--bg-hover)]"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <span className="px-2 text-xs tabular-num font-semibold">
              {year}
            </span>
            <button
              onClick={() => {
                setYearDir('right');
                setYear((y) => y + 1);
              }}
              className="ui-press p-1 rounded-md hover:bg-[var(--bg-hover)]"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Fluid width grid that fits 100% at 100%, 125%, and 150% zoom */}
        <div
          key={year}
          className={`w-full transition-opacity duration-150 ${
            yearDir === 'right' ? 'animate-slide-in-right' : 'animate-slide-in-left'
          } ${isMatrixPending ? 'opacity-65' : 'opacity-100'}`}
        >
          {/* Month labels aligned by percentage */}
          <div className="relative h-4 mb-1 ml-7">
            {combinedMatrix.monthLabels.map((ml) => (
              <span
                key={ml.month}
                className="absolute ui-micro font-medium"
                style={{
                  left: `${(ml.weekIndex / totalWeeks) * 100}%`,
                  color: 'var(--text-muted)'
                }}
              >
                {monthsShort[ml.month]}
              </span>
            ))}
          </div>

          <div className="flex items-stretch gap-1.5">
            {/* Weekday labels */}
            <div
              className="w-5 shrink-0 grid grid-rows-7 gap-[3px] ui-micro font-medium select-none"
              style={{ color: 'var(--text-muted)' }}
            >
              {weekdays.map((wd, idx) => (
                <div key={idx} className="flex items-center justify-end">
                  {idx % 2 === 0 ? wd : ''}
                </div>
              ))}
            </div>

            {/* 52-53 week responsive columns */}
            <div
              className="flex-1 grid gap-[3px]"
              style={{
                gridTemplateColumns: `repeat(${totalWeeks}, minmax(0, 1fr))`
              }}
            >
              {combinedMatrix.weeks.map((week, wIdx) => (
                <div key={wIdx} className="grid grid-rows-7 gap-[3px]">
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
                        className={`w-full aspect-square rounded-[2.5px] transition-transform duration-150 hover:scale-125 ${isToday ? 'animate-today-ring' : ''}`}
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
      </div>

      {/* Row 3: 3-Column Bento Grid — shrinks on small screens, capped cleanly on tall screens */}
      <div className="flex-1 min-h-[210px] max-h-[290px] grid grid-cols-3 gap-3.5 overflow-hidden">
        {/* Column 1: 2-Tab Insights Chart (14-Day Trend / Weekday Consistency) */}
        <div className="min-h-0 h-full animate-slide-in-left">
          <DashboardInsightsCard data={data} />
        </div>

        {/* Column 2: 30-Day Consistency + Quick Check-in */}
        <div
          className="surface-card ui-card flex flex-col min-h-0 h-full animate-card-in"
          style={{ '--stagger': 5 } as React.CSSProperties}
        >
          <div className="flex items-start justify-between gap-2 mb-3 shrink-0">
            <div className="min-w-0">
              <h2 className="font-display font-bold text-sm truncate">
                {t('dashboard.consistency30d')}
              </h2>
              <p className="text-[11px] truncate" style={{ color: 'var(--text-secondary)' }}>
                {t('dashboard.quickCheckin')}
              </p>
            </div>
            <span className="icon-chip !w-7 !h-7 shrink-0">
              <TrendingUp className="w-3.5 h-3.5" />
            </span>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto space-y-2 pr-0.5">
            {trackerMetrics.map(({ tracker, pct, streak, todayVal, isDueToday, hasTrackerTimeToday, swatch }) => (
              <div
                key={tracker.id}
                className="p-2.5 rounded-xl elevated-box space-y-1.5"
              >
                <div className="flex items-center justify-between gap-1.5">
                  <button
                    type="button"
                    onClick={() => onOpenTracker(tracker.id)}
                    className="flex items-center gap-1.5 min-w-0 text-left group"
                  >
                    {hasTrackerTimeToday ? (
                      <Star
                        className="w-3 h-3 shrink-0"
                        style={{ color: swatch }}
                        fill={todayVal > 0 ? swatch : 'none'}
                      />
                    ) : (
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: swatch }}
                      />
                    )}
                    <span className="text-xs font-semibold truncate group-hover:underline">
                      {tracker.name}
                    </span>
                    <ArrowRight className="w-3 h-3 opacity-0 group-hover:opacity-70 transition-opacity shrink-0" />
                  </button>

                  <div className="flex items-center gap-1 shrink-0">
                    <span
                      className="ui-meta tabular-num inline-flex items-center gap-0.5"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      <Flame className="w-3 h-3" style={{ color: swatch }} />
                      {streak}d
                    </span>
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
                          className="px-2 py-0.5 rounded-lg text-[11px] tabular-num font-bold border flex items-center gap-0.5 transition-all hover:scale-105 active:scale-95"
                          style={{
                            backgroundColor: todayVal > 0 ? swatch : 'transparent',
                            borderColor: todayVal > 0 ? swatch : 'var(--border-strong)',
                            color: todayVal > 0 ? '#ffffff' : 'var(--text-primary)'
                          }}
                        >
                          {tracker.mode === 'boolean' ? (
                            <Check className="w-3 h-3" />
                          ) : (
                            <>
                              <Plus className="w-3 h-3" />
                              {todayVal}
                            </>
                          )}
                        </button>
                      </>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <div
                    className="flex-1 h-1.5 rounded-full overflow-hidden"
                    style={{ backgroundColor: 'var(--bg-surface)' }}
                  >
                    <div
                      className="h-full rounded-full transition-all duration-500"
                      style={{
                        width: `${Math.max(pct, pct > 0 ? 4 : 0)}%`,
                        backgroundColor: swatch
                      }}
                    />
                  </div>
                  <span
                    className="ui-meta tabular-num font-semibold w-8 text-right"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    {pct}%
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Column 3: Today's One-Off Day Tasks */}
        <div
          className="surface-card ui-card flex flex-col min-h-0 h-full animate-slide-in-right"
          style={{ '--stagger': 6 } as React.CSSProperties}
        >
          <div className="flex items-center justify-between gap-2 mb-3 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <CalendarCheck2
                className="w-4 h-4 shrink-0"
                style={{ color: 'var(--accent)' }}
              />
              <h2 className="font-display font-bold text-sm truncate">
                {t('dashboard.todayTasks')}
              </h2>
            </div>
            <button
              onClick={() => onAddDayTask(today)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold accent-btn shrink-0"
            >
              <Plus className="w-3 h-3" />
              {t('dayTask.addTask')}
            </button>
          </div>

          {(activeBreaksToday.length > 0 || expiringSoonCount > 0) && (
            <div className="flex flex-wrap items-center gap-1.5 mb-2 shrink-0">
              {activeBreaksToday.length > 0 && (
                <span
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg ui-meta font-semibold"
                  style={{
                    backgroundColor: 'rgba(245, 158, 11, 0.14)',
                    color: '#f59e0b'
                  }}
                >
                  <CalendarOff className="w-3 h-3" />
                  {t('dashboard.activeBreak', { name: activeBreaksToday[0].name })}
                </span>
              )}
              {expiringSoonCount > 0 && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg ui-meta font-semibold accent-soft-badge">
                  {t('dashboard.expiringSoon', { count: expiringSoonCount })}
                </span>
              )}
            </div>
          )}

          <div className="flex-1 min-h-0 overflow-y-auto overflow-x-clip -mx-1.5 px-1.5 py-1">
            {visibleTodayTasks.length === 0 ? (
              <div
                className="h-full flex items-center justify-center ui-label text-center px-3"
                style={{ color: 'var(--text-muted)' }}
              >
                {t('dashboard.noTasksToday')}
              </div>
            ) : (
              visibleTodayTasks.map((task) => {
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
                    style={{ marginBottom: isCollapsing ? 0 : 8 }}
                  >
                    <div className="task-collapse-inner">
                      <div
                        onDoubleClick={() => onFocusTask?.(task)}
                        className={`relative flex items-center justify-between gap-2 p-2.5 rounded-xl elevated-box transition-colors ${
                          isDismissing ? 'z-20 animate-task-pop-slide-compact' : ''
                        }`}
                        style={
                          isDismissing
                            ? { borderColor: swatch }
                            : isNextUp
                            ? { borderColor: 'var(--accent-border)' }
                            : undefined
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
                                className="w-2.5 h-2.5 rounded-[2px] rotate-45 shrink-0"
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
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span
                                className={`ui-label font-semibold truncate ${
                                  isDismissing ? 'line-through opacity-60' : ''
                                }`}
                              >
                                {task.title}
                              </span>
                              {isNextUp && !isDismissing && (
                                <span className="ui-meta font-semibold px-1.5 py-0.5 rounded accent-soft-badge shrink-0 leading-none">
                                  {t('dashboard.nextUp')}
                                </span>
                              )}
                            </div>
                            <div
                              className="ui-meta inline-flex items-center gap-1 tabular-num"
                              style={{ color: 'var(--text-secondary)' }}
                            >
                              <Clock className="w-2.5 h-2.5" />
                              {formatTaskTime(task)}
                            </div>
                          </div>
                        </div>

                        <div className="relative z-10 flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleCompleteAndDismiss(task)}
                            className={`ui-press w-6 h-6 rounded-lg border flex items-center justify-center transition-all hover:scale-105 ${
                              isDismissing ? 'animate-task-symbol-pop' : ''
                            }`}
                            style={{
                              backgroundColor: isDismissing ? swatch : 'transparent',
                              borderColor: isDismissing ? swatch : 'var(--border-strong)',
                              color: isDismissing ? '#ffffff' : 'var(--text-muted)'
                            }}
                            title={t('schedule.markDone')}
                          >
                            {isDismissing && <Check className="w-3.5 h-3.5" />}
                          </button>
                          {onFocusTask && (
                            <button
                              type="button"
                              onClick={() => onFocusTask(task)}
                              className="p-1 rounded-md hover:bg-[var(--bg-hover)]"
                              style={{ color: 'var(--accent)' }}
                              title={t('focus.action')}
                            >
                              <Target className="w-3 h-3" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onEditDayTask(task)}
                            className="p-1 rounded-md hover:bg-[var(--bg-hover)]"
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

      {/* Tooltip rendered in body portal */}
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
