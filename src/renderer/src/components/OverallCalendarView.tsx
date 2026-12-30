import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  CalendarOff,
  CalendarPlus,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Eye,
  EyeOff,
  Minus,
  PanelRightOpen,
  Pencil,
  Plus,
  Sparkles,
  Star,
  Target,
  X
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
  buildMonthCalendarGrid,
  getTodayString,
  isTrackerDueOnDate
} from '../../../shared/aggregations';
import {
  getBreakSegments,
  getHolidaysOnDate,
  getSegmentTrackerIds,
  isDateInBreak
} from '../../../shared/holidays';
import { PALETTES } from '../../../shared/palettes';
import { entryKey } from '../../../shared/types';
import type { AppData, DayTask, Tracker } from '../../../shared/types';
import { playCompletionSound } from '../utils/notificationSound';

interface OverallCalendarViewProps {
  data: AppData;
  onOpenDayDrawer: (date: string) => void;
  onOpenDaySchedule: (date: string) => void;
  onUpsertEntry: (
    trackerId: string,
    date: string,
    value: number,
    note?: string
  ) => Promise<void>;
  onOpenFullEntry: (tracker: Tracker, date: string) => void;
  onAddDayTask: (date: string) => void;
  onEditDayTask: (task: DayTask) => void;
  onToggleDayTask: (task: DayTask) => Promise<void>;
  onFocusTask?: (task: DayTask) => void;
  onFocusTracker?: (tracker: Tracker, date: string) => void;
  onToggleShowDots: () => void;
  onOpenBreaks: () => void;
  onImportIcs: () => Promise<void>;
  morphingTrackerKeys?: ReadonlySet<string>;
  onMorphTrackerChange?: (key: string, active: boolean) => void;
  completingDayTaskIds?: ReadonlySet<string>;
  onCompletingDayTaskChange?: (taskId: string, active: boolean) => void;
}

interface PopoverState {
  date: string;
  anchorRect: {
    top: number;
    bottom: number;
    left: number;
    right: number;
    width: number;
  };
}

interface QuickViewLayout {
  style: React.CSSProperties;
  constrained: boolean;
}

function computeQuickViewPosition(
  anchorRect: PopoverState['anchorRect'],
  viewport: { width: number; height: number },
  measuredHeight: number
): QuickViewLayout {
  const width = 320;
  const gap = 8;
  const pad = 12;
  const left = Math.min(
    Math.max(pad, anchorRect.left + anchorRect.width / 2 - width / 2),
    Math.max(pad, viewport.width - width - pad)
  );
  const spaceBelow = viewport.height - anchorRect.bottom - gap - pad;
  const spaceAbove = anchorRect.top - gap - pad;

  if (measuredHeight <= spaceBelow) {
    return {
      style: { width, left, top: anchorRect.bottom + gap },
      constrained: false
    };
  }

  if (spaceAbove > spaceBelow) {
    const constrained = measuredHeight > spaceAbove;
    const maxHeight = constrained ? Math.max(120, spaceAbove) : undefined;
    return {
      style: {
        width,
        left,
        bottom: viewport.height - anchorRect.top + gap,
        ...(maxHeight ? { maxHeight } : {})
      },
      constrained
    };
  }

  return {
    style: {
      width,
      left,
      top: anchorRect.bottom + gap,
      maxHeight: Math.max(120, spaceBelow)
    },
    constrained: true
  };
}

export const OverallCalendarView: React.FC<OverallCalendarViewProps> = ({
  data,
  onOpenDayDrawer,
  onOpenDaySchedule,
  onUpsertEntry,
  onOpenFullEntry,
  onAddDayTask,
  onEditDayTask,
  onToggleDayTask,
  onFocusTask,
  onFocusTracker,
  onToggleShowDots,
  onOpenBreaks,
  onImportIcs,
  morphingTrackerKeys,
  onMorphTrackerChange,
  completingDayTaskIds,
  onCompletingDayTaskChange
}) => {
  const { t } = useTranslation();
  const showDots = data.settings.showCalendarDots ?? true;
  const now = new Date();
  const [year, setYear] = useState<number>(now.getFullYear());
  const [month, setMonth] = useState<number>(now.getMonth());
  const [monthSlideDir, setMonthSlideDir] = useState<'left' | 'right' | null>(null);
  const [selectedTrackerIds, setSelectedTrackerIds] = useState<string[] | null>(
    null
  );
  const [hoveredDot, setHoveredDot] = useState<{
    name: string;
    sub?: string;
    color: string;
    shape?: 'circle' | 'diamond' | 'star';
    x: number;
    y: number;
  } | null>(null);
  const [popover, setPopover] = useState<PopoverState | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const popoverListRef = useRef<HTMLDivElement | null>(null);
  const popoverAnchorElRef = useRef<HTMLButtonElement | null>(null);
  const [popoverLayout, setPopoverLayout] = useState<QuickViewLayout | null>(null);
  const [waveState, setWaveState] = useState<{ date: string; seq: number } | null>(null);
  const waveTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (waveTimerRef.current) window.clearTimeout(waveTimerRef.current);
    };
  }, []);
  const popoverItemOrderRef = useRef<{ date: string; keys: string[] }>({
    date: '',
    keys: []
  });
  const [completingTaskMap, setCompletingTaskMap] = useState<
    Record<string, 'exit' | 'collapse' | 'morph'>
  >({});
  const [morphingCellKeys, setMorphingCellKeys] = useState<Set<string>>(() => new Set());
  const completeTimersRef = useRef<number[]>([]);

  useEffect(() => {
    return () => {
      for (const id of completeTimersRef.current) window.clearTimeout(id);
      completeTimersRef.current = [];
    };
  }, []);

  const handleCompletePopoverTask = (task: DayTask) => {
    if (completingTaskMap[task.id]) return;
    playCompletionSound(data.settings.reminder.sound);

    // Tracker Time: true in-place Star -> filled Circle morph (same React key `tr:<id>`, zero unmount!)
    if (task.trackerId) {
      const cellKey = entryKey(task.trackerId, task.date);
      setCompletingTaskMap((prev) => ({ ...prev, [task.id]: 'morph' }));
      setMorphingCellKeys((prev) => {
        const next = new Set(prev);
        next.add(cellKey);
        return next;
      });
      onMorphTrackerChange?.(cellKey, true);

      const tCommit = window.setTimeout(async () => {
        try {
          await onToggleDayTask(task);
        } finally {
          setCompletingTaskMap((prev) => {
            const next = { ...prev };
            delete next[task.id];
            return next;
          });
          setMorphingCellKeys((prev) => {
            const next = new Set(prev);
            next.delete(cellKey);
            return next;
          });
          onMorphTrackerChange?.(cellKey, false);
        }
      }, 480);

      completeTimersRef.current.push(tCommit);
      return;
    }

    // Standalone Day Task: fill sweep -> gentle slide -> collapse upward
    setCompletingTaskMap((prev) => ({ ...prev, [task.id]: 'exit' }));
    onCompletingDayTaskChange?.(task.id, true);

    const tCollapse = window.setTimeout(() => {
      setCompletingTaskMap((prev) =>
        prev[task.id] ? { ...prev, [task.id]: 'collapse' } : prev
      );
    }, 240);

    const tDone = window.setTimeout(async () => {
      try {
        await onToggleDayTask(task);
      } finally {
        setCompletingTaskMap((prev) => {
          const next = { ...prev };
          delete next[task.id];
          return next;
        });
        onCompletingDayTaskChange?.(task.id, false);
      }
    }, 490);

    completeTimersRef.current.push(tCollapse, tDone);
  };

  const dayTasksByDate = useMemo(() => {
    const map = new Map<string, DayTask[]>();
    for (const task of data.dayTasks ?? []) {
      const list = map.get(task.date) ?? [];
      list.push(task);
      map.set(task.date, list);
    }
    return map;
  }, [data.dayTasks]);

  const formatTaskTime = (task: DayTask) => {
    if (task.allDay || (!task.startTime && !task.endTime)) {
      return t('dayTask.allDay');
    }
    if (task.startTime && task.endTime) {
      return `${task.startTime}–${task.endTime}`;
    }
    return task.startTime || task.endTime || t('dayTask.allDay');
  };

  useEffect(() => {
    if (!popover) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPopover(null);
    };
    const handleMouseDown = (e: MouseEvent) => {
      if (
        popoverRef.current &&
        !popoverRef.current.contains(e.target as Node)
      ) {
        setPopover(null);
      }
    };
    window.addEventListener('keydown', handleKey);
    window.addEventListener('mousedown', handleMouseDown);
    return () => {
      window.removeEventListener('keydown', handleKey);
      window.removeEventListener('mousedown', handleMouseDown);
    };
  }, [popover]);

  // Include ended trackers so their historical active dates remain visible & counted in Overall Calendar
  const activeTrackers = useMemo(
    () => data.trackers.filter((tr) => !tr.archived),
    [data.trackers]
  );

  const visibleTrackers = useMemo(() => {
    if (!selectedTrackerIds) return activeTrackers;
    return activeTrackers.filter((tr) => selectedTrackerIds.includes(tr.id));
  }, [activeTrackers, selectedTrackerIds]);

  const visibleTrackerIdSet = useMemo(
    () => new Set(visibleTrackers.map((tr) => tr.id)),
    [visibleTrackers]
  );

  const cells = useMemo(
    () =>
      buildMonthCalendarGrid(
        year,
        month,
        data.settings.weekStart,
        getTodayString()
      ),
    [year, month, data.settings.weekStart]
  );

  const monthsFull = t('monthsFull', { returnObjects: true }) as string[];
  const weekdays = t(
    data.settings.weekStart === 1
      ? 'weekdaysShortMonFirst'
      : 'weekdaysShortSunFirst',
    { returnObjects: true }
  ) as string[];

  const goPrevMonth = () => {
    setPopover(null);
    setMonthSlideDir('left');
    if (month === 0) {
      setYear((y) => y - 1);
      setMonth(11);
    } else {
      setMonth((m) => m - 1);
    }
  };

  const goNextMonth = () => {
    setPopover(null);
    setMonthSlideDir('right');
    if (month === 11) {
      setYear((y) => y + 1);
      setMonth(0);
    } else {
      setMonth((m) => m + 1);
    }
  };

  const goToday = () => {
    setPopover(null);
    const d = new Date();
    setYear(d.getFullYear());
    setMonth(d.getMonth());
  };

  useEffect(() => {
    const onNav = (e: Event) => {
      const detail = (e as CustomEvent<'prev' | 'next' | 'today'>).detail;
      if (detail === 'prev') {
        setPopover(null);
        setMonth((m) => {
          if (m === 0) {
            setYear((y) => y - 1);
            return 11;
          }
          return m - 1;
        });
      } else if (detail === 'next') {
        setPopover(null);
        setMonth((m) => {
          if (m === 11) {
            setYear((y) => y + 1);
            return 0;
          }
          return m + 1;
        });
      } else if (detail === 'today') {
        setPopover(null);
        const d = new Date();
        setYear(d.getFullYear());
        setMonth(d.getMonth());
      }
    };
    window.addEventListener('ct:calendar-nav', onNav);
    return () => window.removeEventListener('ct:calendar-nav', onNav);
  }, []);

  const toggleFilter = (id: string) => {
    setPopover(null);
    if (!selectedTrackerIds) {
      setSelectedTrackerIds([id]);
      return;
    }
    if (selectedTrackerIds.includes(id)) {
      const next = selectedTrackerIds.filter((x) => x !== id);
      setSelectedTrackerIds(next.length === 0 ? null : next);
    } else {
      setSelectedTrackerIds([...selectedTrackerIds, id]);
    }
  };

  const handleCellClick = (
    e: React.MouseEvent<HTMLButtonElement>,
    date: string,
    dueCount: number
  ) => {
    setHoveredDot(null);
    setWaveState({ date, seq: Date.now() });
    if (waveTimerRef.current) window.clearTimeout(waveTimerRef.current);
    waveTimerRef.current = window.setTimeout(() => {
      setWaveState(null);
      waveTimerRef.current = null;
    }, 900);
    if (e.shiftKey) {
      setPopover(null);
      onOpenDaySchedule(date);
      return;
    }
    const maxInlineTasks =
      window.innerHeight < 720 ? 2 : window.innerHeight < 860 ? 3 : 4;

    if (dueCount > 0 && dueCount <= maxInlineTasks) {
      if (popover?.date === date) {
        popoverAnchorElRef.current = null;
        setPopover(null);
        return;
      }
      popoverAnchorElRef.current = e.currentTarget;
      const rect = e.currentTarget.getBoundingClientRect();
      setPopover({
        date,
        anchorRect: {
          top: rect.top,
          bottom: rect.bottom,
          left: rect.left,
          right: rect.right,
          width: rect.width
        }
      });
    } else {
      popoverAnchorElRef.current = null;
      setPopover(null);
      onOpenDayDrawer(date);
    }
  };

  const popoverDayTasks = useMemo(() => {
    if (!popover) return [];
    const all = dayTasksByDate.get(popover.date) ?? [];
    if (!selectedTrackerIds) return all;
    return all.filter(
      (dt) => Boolean(dt.trackerId && visibleTrackerIdSet.has(dt.trackerId))
    );
  }, [popover, dayTasksByDate, selectedTrackerIds, visibleTrackerIdSet]);

  const popoverTasks = useMemo(() => {
    if (!popover) return [];
    const mergedTrackerIds = new Set(
      popoverDayTasks.filter((dt) => Boolean(dt.trackerId)).map((dt) => dt.trackerId as string)
    );
    return visibleTrackers.filter(
      (tr) => isTrackerDueOnDate(tr, popover.date) && !mergedTrackerIds.has(tr.id)
    );
  }, [popover, visibleTrackers, popoverDayTasks]);

  const fallbackPopoverLayout = useMemo<QuickViewLayout | null>(() => {
    if (!popover) return null;
    const estHeight = 76 + popoverDayTasks.length * 56 + popoverTasks.length * 46;
    return computeQuickViewPosition(
      popover.anchorRect,
      { width: window.innerWidth, height: window.innerHeight },
      estHeight
    );
  }, [popover, popoverTasks.length, popoverDayTasks.length]);

  useLayoutEffect(() => {
    if (!popover) {
      setPopoverLayout(null);
      return;
    }

    const updateLayout = () => {
      const anchorEl = popoverAnchorElRef.current;
      const liveRect = anchorEl ? anchorEl.getBoundingClientRect() : popover.anchorRect;

      if (
        anchorEl &&
        (liveRect.bottom < 0 ||
          liveRect.top > window.innerHeight ||
          liveRect.right < 0 ||
          liveRect.left > window.innerWidth)
      ) {
        setPopover(null);
        return;
      }

      const popEl = popoverRef.current;
      const listEl = popoverListRef.current;
      let measuredHeight = 76 + popoverDayTasks.length * 56 + popoverTasks.length * 46;
      if (popEl) {
        if (listEl) {
          const chromeHeight = Math.max(0, popEl.offsetHeight - listEl.clientHeight);
          measuredHeight = chromeHeight + listEl.scrollHeight;
        } else {
          measuredHeight = popEl.offsetHeight;
        }
      }

      const next = computeQuickViewPosition(
        {
          top: liveRect.top,
          bottom: liveRect.bottom,
          left: liveRect.left,
          right: liveRect.right,
          width: liveRect.width
        },
        { width: window.innerWidth, height: window.innerHeight },
        measuredHeight
      );
      setPopoverLayout(next);
    };

    updateLayout();
    window.addEventListener('scroll', updateLayout, true);
    window.addEventListener('resize', updateLayout);
    return () => {
      window.removeEventListener('scroll', updateLayout, true);
      window.removeEventListener('resize', updateLayout);
    };
  }, [popover, popoverTasks.length, popoverDayTasks.length]);

  const activePopoverLayout = popoverLayout ?? fallbackPopoverLayout;

  return (
    <div className="space-y-5 max-w-6xl mx-auto">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="ui-page-title font-display font-bold">{t('calendar.title')}</h1>
          <p className="text-sm mt-0.5" style={{ color: 'var(--text-secondary)' }}>
            {t('calendar.subtitle')}
          </p>
        </div>

        <div data-tour="calendar-actions" className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => onAddDayTask(getTodayString())}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold accent-btn"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{t('dayTask.addTask')}</span>
          </button>

          <button
            onClick={onImportIcs}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold elevated-box hover:bg-[var(--bg-hover)] transition-colors"
            title={t('ics.settingsButton')}
          >
            <CalendarPlus className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
            <span>{t('ics.button')}</span>
          </button>

          <button
            onClick={onOpenBreaks}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold elevated-box hover:bg-[var(--bg-hover)] transition-colors"
            title={t('breaks.title')}
          >
            <CalendarOff className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
            <span>
              {t('breaks.title')}
              {(data.breaks?.length ?? 0) > 0 ? ` (${data.breaks.length})` : ''}
            </span>
          </button>

          <button
            onClick={onToggleShowDots}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border transition-all ${
              showDots
                ? 'accent-soft-badge border-[var(--accent-border)]'
                : 'elevated-box hover:bg-[var(--bg-hover)]'
            }`}
            title={showDots ? t('calendar.hideDots') : t('calendar.showDots')}
          >
            {showDots ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
            <span>{t('calendar.showDots')}</span>
          </button>

          <button
            onClick={goToday}
            className="px-3 py-2 rounded-xl text-xs font-semibold elevated-box hover:bg-[var(--bg-hover)] transition-colors"
          >
            {t('common.today')}
          </button>

          <div className="flex items-center elevated-box rounded-xl p-1">
            <button
              onClick={goPrevMonth}
              className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)]"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="px-3 text-sm font-display font-bold min-w-[140px] text-center">
              {monthsFull[month]} {year}
            </span>
            <button
              onClick={goNextMonth}
              className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)]"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Tracker Filter Pills */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          onClick={() => {
            setPopover(null);
            setSelectedTrackerIds(null);
          }}
          className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors ${
            selectedTrackerIds === null
              ? 'accent-btn'
              : 'elevated-box hover:bg-[var(--bg-hover)]'
          }`}
        >
          {t('common.all')} ({activeTrackers.length})
        </button>

        {activeTrackers.map((tr) => {
          const active =
            selectedTrackerIds === null || selectedTrackerIds.includes(tr.id);
          const swatch = (PALETTES[tr.palette] ?? PALETTES.sage).swatch;
          return (
            <button
              key={tr.id}
              onClick={() => toggleFilter(tr.id)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium border transition-all"
              style={{
                backgroundColor: active ? 'var(--bg-surface)' : 'transparent',
                borderColor: active ? swatch : 'var(--border-subtle)',
                opacity: active ? 1 : 0.5
              }}
            >
              <span
                className="w-2.5 h-2.5 rounded-full"
                style={{ backgroundColor: swatch }}
              />
              {tr.name}
            </button>
          );
        })}
      </div>

      {/* Unified Calendar Grid */}
      <div className="surface-card ui-card animate-card-in">
        {/* Symbol Legend (Circle, Diamond, Star + Done/Pending) */}
        <div
          className="flex flex-wrap items-center justify-between gap-2 pb-2.5 mb-2.5 border-b ui-meta"
          style={{
            borderColor: 'var(--border-subtle)',
            color: 'var(--text-secondary)'
          }}
        >
          <div className="flex flex-wrap items-center gap-4">
            <span className="inline-flex items-center gap-1.5">
              <span
                className="w-2.5 h-2.5 rounded-full inline-block"
                style={{ backgroundColor: 'var(--accent)' }}
              />
              <span>{t('calendar.legendCircle')}</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span
                className="w-2 h-2 rounded-[1.5px] rotate-45 inline-block"
                style={{ backgroundColor: 'var(--accent)' }}
              />
              <span>{t('calendar.legendDiamond')}</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Star
                className="w-3 h-3 shrink-0"
                style={{ color: 'var(--accent)' }}
                fill="var(--accent)"
              />
              <span>{t('calendar.legendStar')}</span>
            </span>
          </div>
          <div
            className="flex items-center gap-3"
            style={{ color: 'var(--text-muted)' }}
          >
            <span className="inline-flex items-center gap-1">
              <span
                className="w-2 h-2 rounded-full inline-block border"
                style={{ borderColor: 'var(--accent)' }}
              />
              <span>{t('calendar.legendPending')}</span>
            </span>
            <span className="inline-flex items-center gap-1">
              <span
                className="w-2 h-2 rounded-full inline-block"
                style={{ backgroundColor: 'var(--accent)' }}
              />
              <span>{t('calendar.legendDone')}</span>
            </span>
          </div>
        </div>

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

        <div
          key={`${year}-${month}`}
          className={`grid grid-cols-7 gap-2 ${
            monthSlideDir === 'right'
              ? 'animate-slide-in-right'
              : monthSlideDir === 'left'
              ? 'animate-slide-in-left'
              : ''
          }`}
        >
          {cells.map((cell) => {
            const dueTasks = visibleTrackers
              .filter((tr) => isTrackerDueOnDate(tr, cell.date))
              .map((tr) => {
                const entry = data.entries[entryKey(tr.id, cell.date)];
                const completed = Boolean(entry && entry.value > 0);
                return { tracker: tr, completed };
              });
            const rawCellDayTasks = dayTasksByDate.get(cell.date) ?? [];
            const trackerTimeTasks = rawCellDayTasks.filter((dt) =>
              Boolean(dt.trackerId && visibleTrackerIdSet.has(dt.trackerId))
            );
            const standaloneDayTasks = selectedTrackerIds
              ? []
              : rawCellDayTasks.filter((dt) => !dt.trackerId);
            const trackerIdsWithTime = new Set(
              trackerTimeTasks.map((dt) => dt.trackerId as string)
            );
            const circleTrackers = dueTasks.filter(
              (item) => !trackerIdsWithTime.has(item.tracker.id)
            );
            const totalItems =
              circleTrackers.length + trackerTimeTasks.length + standaloneDayTasks.length;
            const completedCount =
              circleTrackers.filter((item) => item.completed).length +
              trackerTimeTasks.filter((dt) => {
                const entryDone = Boolean(
                  dt.trackerId &&
                    (data.entries[entryKey(dt.trackerId, cell.date)]?.value ?? 0) > 0
                );
                return dt.completed || entryDone;
              }).length +
              standaloneDayTasks.filter((dt) => dt.completed).length;
            const cellBreaks = (data.breaks ?? []).filter(
              (bp) =>
                isDateInBreak(bp, cell.date) &&
                (!selectedTrackerIds ||
                  getBreakSegments(bp).some(
                    (seg) =>
                      cell.date >= seg.from &&
                      cell.date <= seg.to &&
                      getSegmentTrackerIds(bp, seg).some((id) =>
                        visibleTrackerIdSet.has(id)
                      )
                  ))
            );
            const cellHolidays = getHolidaysOnDate(
              cell.date,
              data.customHolidays,
              data.settings.showInternationalHolidays ?? true,
              data.settings.language
            );
            const isPopoverOpen = popover?.date === cell.date;

            return (
              <button
                key={cell.date}
                onClick={(e) => handleCellClick(e, cell.date, totalItems)}
                className={`min-h-[84px] p-2.5 rounded-xl border flex flex-col justify-between text-left transition-all hover:border-[var(--accent)] hover:-translate-y-0.5 ${
                  cell.inMonth ? '' : 'opacity-35'
                }`}
                style={{
                  backgroundColor: cell.isToday
                    ? 'var(--accent-soft)'
                    : cellBreaks.length > 0
                      ? 'rgba(245, 158, 11, 0.08)'
                      : 'var(--bg-elevated)',
                  borderColor:
                    isPopoverOpen || cell.isToday
                      ? 'var(--accent)'
                      : cellBreaks.length > 0
                        ? 'rgba(245, 158, 11, 0.45)'
                        : 'var(--border-subtle)',
                  boxShadow:
                    isPopoverOpen || cell.isToday
                      ? '0 0 0 1.5px var(--accent)'
                      : undefined
                }}
              >
                <div className="flex items-center justify-between w-full">
                  <span
                    className={`text-xs tabular-num font-bold ${
                      cell.isToday ? 'px-1.5 py-0.5 rounded-md accent-btn' : ''
                    }`}
                  >
                    {cell.dayOfMonth}
                  </span>
                  {totalItems > 0 && (
                    <span
                      className="ui-meta tabular-num font-semibold"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      {completedCount}/{totalItems}
                    </span>
                  )}
                </div>

                {/* Display-only Holidays (NOT BreakPeriods) */}
                {cellHolidays.length > 0 && (
                  <div className="flex flex-col gap-1 mt-1 w-full">
                    {cellHolidays.slice(0, 2).map((hol) => (
                      <div
                        key={hol.id}
                        className="flex items-center gap-1 px-1.5 py-0.5 ui-chip font-semibold truncate"
                        style={{
                          backgroundColor: 'rgba(168, 85, 247, 0.14)',
                          color: 'rgb(168, 85, 247)'
                        }}
                        title={hol.note ? `${hol.name} — ${hol.note}` : hol.name}
                      >
                        <Sparkles className="w-2.5 h-2.5 shrink-0" />
                        <span className="truncate">{hol.name}</span>
                      </div>
                    ))}
                  </div>
                )}

                {/* Break banner pills (Google Calendar holiday style) */}
                {cellBreaks.length > 0 && (
                  <div className="flex flex-col gap-1 mt-1.5 w-full">
                    {cellBreaks.slice(0, 2).map((bp) => (
                      <div
                        key={bp.id}
                        className="flex items-center gap-1 px-1.5 py-0.5 ui-chip font-semibold truncate"
                        style={{
                          backgroundColor: 'rgba(245, 158, 11, 0.2)',
                          color: 'rgb(217, 119, 6)'
                        }}
                        title={bp.note ? `${bp.name} — ${bp.note}` : bp.name}
                      >
                        <CalendarOff className="w-2.5 h-2.5 shrink-0" />
                        <span className="truncate">{bp.name}</span>
                      </div>
                    ))}
                    {cellBreaks.length > 2 && (
                      <span
                        className="ui-meta font-semibold px-1"
                        style={{ color: 'rgb(217, 119, 6)' }}
                      >
                        +{cellBreaks.length - 2}
                      </span>
                    )}
                  </div>
                )}

                {/* Colored markers: circle (tracker) & star (tracker time) unified in stable tracker order, then diamond (standalone day task) */}
                {showDots && totalItems > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 mt-3 w-full">
                    {(() => {
                      const trackerIndexMap = new Map(
                        activeTrackers.map((tr, i) => [tr.id, i])
                      );
                      const unifiedDots: Array<
                        | { kind: 'circle'; order: number; tracker: Tracker; completed: boolean }
                        | { kind: 'star'; order: number; task: DayTask }
                      > = [
                        ...circleTrackers.map(({ tracker, completed }) => ({
                          kind: 'circle' as const,
                          order: trackerIndexMap.get(tracker.id) ?? 9999,
                          tracker,
                          completed
                        })),
                        ...trackerTimeTasks.map((task) => ({
                          kind: 'star' as const,
                          order: task.trackerId
                            ? trackerIndexMap.get(task.trackerId) ?? 9999
                            : 9999,
                          task
                        }))
                      ];
                      unifiedDots.sort((a, b) => a.order - b.order);

                      const isCellWaving = waveState?.date === cell.date;

                      return unifiedDots.map((dot, dotIdx) => {
                        const waveStyle = isCellWaving
                          ? { animationDelay: `${dotIdx * 55}ms` }
                          : undefined;
                        if (dot.kind === 'circle') {
                          const { tracker, completed } = dot;
                          const swatch = (PALETTES[tracker.palette] ?? PALETTES.sage).swatch;
                          return (
                            <span
                              key={`tr:${tracker.id}`}
                              className={`inline-flex items-center justify-center w-3.5 h-3.5 shrink-0 transition-transform duration-150 ${
                                isCellWaving ? 'animate-dot-wave' : 'hover:scale-125'
                              }`}
                              style={waveStyle}
                              onMouseEnter={(e) => {
                                const rect = e.currentTarget.getBoundingClientRect();
                                setHoveredDot({
                                  name: tracker.name,
                                  color: swatch,
                                  shape: 'circle',
                                  x: rect.left + rect.width / 2,
                                  y: rect.top
                                });
                              }}
                              onMouseLeave={() => setHoveredDot(null)}
                            >
                              <span
                                className="w-2.5 h-2.5 rounded-full"
                                style={
                                  completed
                                    ? {
                                        backgroundColor: swatch,
                                        boxShadow: `0 0 0 2px ${swatch}2e`
                                      }
                                    : {
                                        backgroundColor: 'transparent',
                                        border: `1.5px solid ${swatch}`
                                      }
                                }
                              />
                            </span>
                          );
                        }

                        const { task } = dot;
                        const swatch = (PALETTES[task.palette] ?? PALETTES.sage).swatch;
                        const entryDone = Boolean(
                          task.trackerId &&
                            (data.entries[entryKey(task.trackerId, cell.date)]?.value ?? 0) > 0
                        );
                        const isDone = task.completed || entryDone;
                        const cellKey = task.trackerId
                          ? entryKey(task.trackerId, cell.date)
                          : '';
                        const isCellMorphing = Boolean(
                          cellKey &&
                            (morphingCellKeys.has(cellKey) ||
                              morphingTrackerKeys?.has(cellKey))
                        );
                        return (
                          <span
                            key={task.trackerId ? `tr:${task.trackerId}` : task.id}
                            className={`relative inline-flex items-center justify-center w-3.5 h-3.5 shrink-0 transition-transform duration-150 ${
                              isCellWaving && !isCellMorphing ? 'animate-dot-wave' : 'hover:scale-125'
                            }`}
                            style={isCellWaving && !isCellMorphing ? waveStyle : undefined}
                            onMouseEnter={(e) => {
                              const rect = e.currentTarget.getBoundingClientRect();
                              setHoveredDot({
                                name: task.title,
                                sub: formatTaskTime(task),
                                color: swatch,
                                shape: isCellMorphing ? 'circle' : 'star',
                                x: rect.left + rect.width / 2,
                                y: rect.top
                              });
                            }}
                            onMouseLeave={() => setHoveredDot(null)}
                          >
                            <Star
                              className={`w-3.5 h-3.5 ${
                                isCellMorphing ? 'animate-star-morph-out' : ''
                              }`}
                              style={{ color: swatch }}
                              fill={isDone || isCellMorphing ? swatch : 'none'}
                              strokeWidth={2}
                            />
                            {isCellMorphing && (
                              <span
                                className="absolute w-2.5 h-2.5 rounded-full animate-circle-morph-in"
                                style={{
                                  backgroundColor: swatch,
                                  boxShadow: `0 0 0 2px ${swatch}2e`
                                }}
                              />
                            )}
                          </span>
                        );
                      });
                    })()}

                    {standaloneDayTasks.map((task, dIdx) => {
                      const swatch = (PALETTES[task.palette] ?? PALETTES.sage).swatch;
                      const isDiamondDoneAnim = Boolean(
                        completingTaskMap[task.id] ||
                          completingDayTaskIds?.has(task.id)
                      );
                      const isCellWaving = waveState?.date === cell.date;
                      const trackerDotCount = circleTrackers.length + trackerTimeTasks.length;
                      const waveIdx = trackerDotCount + dIdx;
                      return (
                        <span
                          key={task.id}
                          className={`inline-flex items-center justify-center w-3.5 h-3.5 shrink-0 transition-transform duration-150 ${
                            isDiamondDoneAnim
                              ? 'animate-diamond-slot-collapse pointer-events-none'
                              : isCellWaving
                              ? 'animate-dot-wave'
                              : 'hover:scale-125'
                          }`}
                          style={
                            isCellWaving && !isDiamondDoneAnim
                              ? { animationDelay: `${waveIdx * 55}ms` }
                              : undefined
                          }
                          onMouseEnter={(e) => {
                            const rect = e.currentTarget.getBoundingClientRect();
                            setHoveredDot({
                              name: task.title,
                              sub: formatTaskTime(task),
                              color: swatch,
                              shape: 'diamond',
                              x: rect.left + rect.width / 2,
                              y: rect.top
                            });
                          }}
                          onMouseLeave={() => setHoveredDot(null)}
                        >
                          <span
                            className={`w-2.5 h-2.5 rounded-[2px] ${
                              isDiamondDoneAnim
                                ? 'animate-diamond-done-out'
                                : 'rotate-45'
                            }`}
                            style={
                              task.completed || isDiamondDoneAnim
                                ? {
                                    backgroundColor: swatch,
                                    boxShadow: `0 0 0 2px ${swatch}2e`
                                  }
                                : {
                                    backgroundColor: 'transparent',
                                    border: `1.5px solid ${swatch}`
                                  }
                            }
                          />
                        </span>
                      );
                    })}
                  </div>
                )}
              </button>
            );
          })}
        </div>

        <p
          className="text-xs mt-4 text-center"
          style={{ color: 'var(--text-muted)' }}
        >
          {t('calendar.clickDayHint')}
        </p>
      </div>

      {/* Inline Adaptive Dropdown Popover */}
      {popover &&
        activePopoverLayout &&
        createPortal(
          <div
            ref={popoverRef}
            className="fixed z-50 surface-card rounded-2xl p-3.5 flex flex-col gap-2.5 shadow-xl animate-popover-in"
            style={{
              ...activePopoverLayout.style,
              borderColor: 'var(--border-strong)'
            }}
          >
            <div
              className="flex items-center justify-between pb-2 border-b shrink-0"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              <span className="font-display font-bold text-sm tabular-num">
                {popover.date}
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    const d = popover.date;
                    setPopover(null);
                    onAddDayTask(d);
                  }}
                  className="p-1 rounded-lg hover:bg-[var(--bg-elevated)] transition-colors"
                  style={{ color: 'var(--text-secondary)' }}
                  title={t('dayTask.addTask')}
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const d = popover.date;
                    setPopover(null);
                    onOpenDayDrawer(d);
                  }}
                  className="p-1 rounded-lg hover:bg-[var(--bg-elevated)] transition-colors"
                  style={{ color: 'var(--text-secondary)' }}
                  title={t('calendar.openSidePanel')}
                >
                  <PanelRightOpen className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setPopover(null)}
                  className="p-1 rounded-lg hover:bg-[var(--bg-elevated)] transition-colors"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div
              ref={popoverListRef}
              className={`-mx-1 px-1 py-0.5 min-h-0 flex-1 ${
                activePopoverLayout.constrained ? 'overflow-y-auto' : ''
              }`}
            >
              {(() => {
                // Build unified list keyed by stable identity (`tr:<trackerId>` or `dt:<taskId>`)
                // and lock order for the open popover session so morphing a Tracker Time
                // NEVER moves it down to the bottom of the list.
                const rawEntries: Array<
                  | { key: string; kind: 'task'; task: DayTask }
                  | { key: string; kind: 'tracker'; tracker: Tracker }
                > = [
                  ...popoverDayTasks.map((task) => ({
                    key: task.trackerId ? `tr:${task.trackerId}` : `dt:${task.id}`,
                    kind: 'task' as const,
                    task
                  })),
                  ...popoverTasks.map((tracker) => ({
                    key: `tr:${tracker.id}`,
                    kind: 'tracker' as const,
                    tracker
                  }))
                ];

                if (popoverItemOrderRef.current.date !== popover.date) {
                  popoverItemOrderRef.current = {
                    date: popover.date,
                    keys: rawEntries.map((e) => e.key)
                  };
                } else {
                  const existingKeys = new Set(popoverItemOrderRef.current.keys);
                  for (const e of rawEntries) {
                    if (!existingKeys.has(e.key)) {
                      popoverItemOrderRef.current.keys.push(e.key);
                      existingKeys.add(e.key);
                    }
                  }
                }
                const orderIdx = new Map(
                  popoverItemOrderRef.current.keys.map((k, i) => [k, i])
                );
                rawEntries.sort(
                  (a, b) => (orderIdx.get(a.key) ?? 9999) - (orderIdx.get(b.key) ?? 9999)
                );

                return rawEntries.map((item, idx) => {
                  const isLastInPopover = idx === rawEntries.length - 1;

                  if (item.kind === 'task') {
                    const task = item.task;
                    const swatch = (PALETTES[task.palette] ?? PALETTES.sage).swatch;
                    const isTrackerTime = Boolean(task.trackerId);
                    const linkedEntryDone = Boolean(
                      task.trackerId &&
                        (data.entries[entryKey(task.trackerId, popover.date)]?.value ?? 0) > 0
                    );
                    const isDone = isTrackerTime ? task.completed || linkedEntryDone : task.completed;
                    const linkedTracker = task.trackerId
                      ? data.trackers.find((tr) => tr.id === task.trackerId)
                      : undefined;
                    const trackerNameChanged = Boolean(
                      linkedTracker && linkedTracker.name !== task.title
                    );
                    const phase = completingTaskMap[task.id];
                    const isMorphing = phase === 'morph';
                    const isCompleting = Boolean(phase);
                    const isCollapsing = phase === 'collapse';
                    const visualDone = isDone || isCompleting;

                    if (isTrackerTime && task.trackerId) {
                      return (
                        <div
                          key={item.key}
                          style={{
                            marginBottom: isLastInPopover ? 0 : 8
                          }}
                        >
                          <div
                            onDoubleClick={() => {
                              setPopover(null);
                              onFocusTask?.(task);
                            }}
                            className="relative flex items-center justify-between gap-2 p-2 rounded-xl elevated-box"
                          >
                            <div className="relative z-10 flex items-center gap-2 min-w-0 flex-1">
                              <span className="relative inline-flex items-center justify-center w-3.5 h-3.5 shrink-0">
                                <Star
                                  className={`w-3.5 h-3.5 ${
                                    isMorphing ? 'animate-star-morph-out' : ''
                                  }`}
                                  style={{ color: swatch }}
                                  fill={visualDone ? swatch : 'none'}
                                  strokeWidth={2}
                                />
                                {isMorphing && (
                                  <span
                                    className="absolute w-2.5 h-2.5 rounded-full animate-circle-morph-in"
                                    style={{ backgroundColor: swatch }}
                                  />
                                )}
                              </span>
                              <div className="min-w-0 flex-1">
                                {trackerNameChanged && linkedTracker ? (
                                  <div className="grid min-w-0">
                                    <div
                                      className={`col-start-1 row-start-1 text-xs font-semibold leading-4 truncate transition-opacity duration-300 ${
                                        isMorphing ? 'opacity-0' : 'opacity-100'
                                      } ${
                                        visualDone && !isMorphing
                                          ? 'line-through opacity-60'
                                          : ''
                                      }`}
                                    >
                                      {task.title}
                                    </div>
                                    <div
                                      className={`col-start-1 row-start-1 text-xs font-semibold leading-4 truncate transition-opacity duration-300 ${
                                        isMorphing ? 'opacity-100' : 'opacity-0 pointer-events-none'
                                      }`}
                                    >
                                      {linkedTracker.name}
                                    </div>
                                  </div>
                                ) : (
                                  <div
                                    className={`text-xs font-semibold leading-4 truncate transition-opacity ${
                                      visualDone && !isMorphing
                                        ? 'line-through opacity-60'
                                        : ''
                                    }`}
                                  >
                                    {task.title}
                                  </div>
                                )}
                                <div
                                  className="grid transition-[grid-template-rows,opacity] duration-300"
                                  style={{
                                    gridTemplateRows: isMorphing ? '0fr' : '1fr',
                                    opacity: isMorphing ? 0 : 1,
                                    transitionTimingFunction: 'cubic-bezier(0.22, 1, 0.36, 1)'
                                  }}
                                >
                                  <div className="min-h-0 overflow-hidden">
                                    <div
                                      className="ui-meta inline-flex items-center gap-1 tabular-num"
                                      style={{ color: 'var(--text-muted)' }}
                                    >
                                      <Clock className="w-2.5 h-2.5" />
                                      {formatTaskTime(task)}
                                    </div>
                                  </div>
                                </div>
                              </div>
                            </div>

                            <div className="relative z-10 flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => handleCompletePopoverTask(task)}
                                className="w-6 h-6 rounded-lg border flex items-center justify-center transition-all hover:scale-105"
                                style={{
                                  backgroundColor: visualDone ? swatch : 'transparent',
                                  borderColor: visualDone ? swatch : 'var(--border-strong)',
                                  color: visualDone ? '#ffffff' : 'var(--text-muted)'
                                }}
                                title={t('dayTask.completed')}
                              >
                                {visualDone && <Check className="w-3.5 h-3.5" />}
                              </button>
                              {onFocusTask && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setPopover(null);
                                    onFocusTask(task);
                                  }}
                                  className="p-1 rounded-md hover:bg-[var(--bg-hover)]"
                                  style={{ color: 'var(--accent)' }}
                                  title={t('focus.action')}
                                >
                                  <Target className="w-3 h-3" />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  setPopover(null);
                                  onEditDayTask(task);
                                }}
                                className="p-1 rounded-md hover:bg-[var(--bg-hover)]"
                                style={{ color: 'var(--text-secondary)' }}
                                title={t('common.edit')}
                              >
                                <Pencil className="w-3 h-3" />
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    }

                    return (
                      <div
                        key={item.key}
                        className={`task-collapse-wrap is-compact ${
                          isCollapsing ? 'is-collapsing' : ''
                        }`}
                        style={{
                          marginBottom: isCollapsing || isLastInPopover ? 0 : 8
                        }}
                      >
                        <div className="task-collapse-inner">
                          <div
                            onDoubleClick={() => {
                              setPopover(null);
                              onFocusTask?.(task);
                            }}
                            className={`relative flex items-center justify-between gap-2 p-2 rounded-xl elevated-box transition-colors ${
                              isCompleting && !isMorphing
                                ? 'z-20 animate-task-pop-slide-compact'
                                : isMorphing
                                ? 'z-20'
                                : ''
                            }`}
                            style={
                              isCompleting && !isMorphing
                                ? { borderColor: swatch }
                                : undefined
                            }
                          >
                            {isCompleting && !isMorphing && (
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
                            <div className="relative z-10 flex items-center gap-2 min-w-0 flex-1">
                              <span
                                className={`inline-flex items-center justify-center w-3.5 h-3.5 shrink-0 ${
                                  isCompleting ? 'animate-task-symbol-pop' : ''
                                }`}
                              >
                                <span
                                  className="w-2.5 h-2.5 rounded-[2px] rotate-45 shrink-0"
                                  style={
                                    visualDone
                                      ? { backgroundColor: swatch }
                                      : {
                                          backgroundColor: 'transparent',
                                          border: `1.5px solid ${swatch}`
                                        }
                                  }
                                />
                              </span>
                              <div className="min-w-0 flex-1">
                                <div
                                  className={`text-xs font-semibold leading-4 truncate transition-opacity ${
                                    visualDone ? 'line-through opacity-60' : ''
                                  }`}
                                >
                                  {task.title}
                                </div>
                                <div
                                  className="ui-meta inline-flex items-center gap-1 tabular-num"
                                  style={{ color: 'var(--text-muted)' }}
                                >
                                  <Clock className="w-2.5 h-2.5" />
                                  {formatTaskTime(task)}
                                </div>
                              </div>
                            </div>

                            <div className="relative z-10 flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => handleCompletePopoverTask(task)}
                                className={`w-6 h-6 rounded-lg border flex items-center justify-center transition-all hover:scale-105 ${
                                  isCompleting ? 'animate-task-symbol-pop' : ''
                                }`}
                                style={{
                                  backgroundColor: visualDone ? swatch : 'transparent',
                                  borderColor: visualDone ? swatch : 'var(--border-strong)',
                                  color: visualDone ? '#ffffff' : 'var(--text-muted)'
                                }}
                                title={t('dayTask.completed')}
                              >
                                {visualDone && <Check className="w-3.5 h-3.5" />}
                              </button>
                              {onFocusTask && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setPopover(null);
                                    onFocusTask(task);
                                  }}
                                  className="p-1 rounded-md hover:bg-[var(--bg-hover)]"
                                  style={{ color: 'var(--accent)' }}
                                  title={t('focus.action')}
                                >
                                  <Target className="w-3 h-3" />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  setPopover(null);
                                  onEditDayTask(task);
                                }}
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
                  }

                  const tracker = item.tracker;
                  const entry = data.entries[entryKey(tracker.id, popover.date)];
                  const val = entry?.value ?? 0;
                  const swatch = (PALETTES[tracker.palette] ?? PALETTES.sage).swatch;

                  return (
                    <div
                      key={item.key}
                      style={{ marginBottom: isLastInPopover ? 0 : 8 }}
                    >
                      <div
                        onDoubleClick={() => {
                          const d = popover.date;
                          setPopover(null);
                          onFocusTracker?.(tracker, d);
                        }}
                        className="relative flex items-center justify-between gap-2 p-2 rounded-xl elevated-box"
                      >
                        <div className="relative z-10 flex items-center gap-2 min-w-0 flex-1">
                          <span className="relative inline-flex items-center justify-center w-3.5 h-3.5 shrink-0">
                            <span
                              className="w-2.5 h-2.5 rounded-full"
                              style={
                                val > 0
                                  ? { backgroundColor: swatch }
                                  : {
                                      backgroundColor: 'transparent',
                                      border: `1.5px solid ${swatch}`
                                    }
                              }
                            />
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-semibold leading-4 truncate">
                              {tracker.name}
                            </div>
                          </div>
                        </div>

                        <div className="relative z-10 flex items-center gap-1 shrink-0">
                          {tracker.mode === 'boolean' ? (
                            <button
                              type="button"
                              onClick={() =>
                                onUpsertEntry(
                                  tracker.id,
                                  popover.date,
                                  val > 0 ? 0 : 1,
                                  entry?.note
                                )
                              }
                              className="w-6 h-6 rounded-lg border flex items-center justify-center transition-all hover:scale-105"
                              style={{
                                backgroundColor: val > 0 ? swatch : 'transparent',
                                borderColor: val > 0 ? swatch : 'var(--border-strong)',
                                color: val > 0 ? '#ffffff' : 'var(--text-muted)'
                              }}
                              title={val > 0 ? t('common.done') : t('common.yes')}
                              aria-label={val > 0 ? t('common.done') : t('common.yes')}
                            >
                              {val > 0 && <Check className="w-3.5 h-3.5" />}
                            </button>
                          ) : (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() =>
                                  onUpsertEntry(
                                    tracker.id,
                                    popover.date,
                                    Math.max(0, val - 1),
                                    entry?.note
                                  )
                                }
                                className="p-1 rounded-md hover:bg-[var(--bg-hover)] border"
                                style={{ borderColor: 'var(--border-subtle)' }}
                              >
                                <Minus className="w-3 h-3" />
                              </button>
                              <span className="min-w-[24px] text-center tabular-num font-bold text-xs">
                                {val}
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  onUpsertEntry(
                                    tracker.id,
                                    popover.date,
                                    val + 1,
                                    entry?.note
                                  )
                                }
                                className="p-1 rounded-md hover:bg-[var(--bg-hover)] border"
                                style={{ borderColor: 'var(--border-subtle)' }}
                              >
                                <Plus className="w-3 h-3" />
                              </button>
                            </div>
                          )}

                          {onFocusTracker && (
                            <button
                              type="button"
                              onClick={() => {
                                const d = popover.date;
                                setPopover(null);
                                onFocusTracker(tracker, d);
                              }}
                              className="p-1 rounded-md hover:bg-[var(--bg-hover)]"
                              style={{ color: 'var(--accent)' }}
                              title={t('focus.action')}
                            >
                              <Target className="w-3 h-3" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              const d = popover.date;
                              setPopover(null);
                              onOpenFullEntry(tracker, d);
                            }}
                            className="p-1 rounded-md hover:bg-[var(--bg-hover)]"
                            style={{ color: 'var(--text-secondary)' }}
                            title={t('common.edit')}
                          >
                            <Pencil className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                });
              })()}
            </div>
          </div>,
          document.body
        )}

      {/* Dot hover tooltip rendered in body portal (task name only) */}
      {hoveredDot &&
        createPortal(
          <div
            className="fixed z-50 pointer-events-none px-2.5 py-1.5 rounded-lg text-xs shadow-lg border -translate-x-1/2 -translate-y-full -mt-2 flex items-center gap-1.5 whitespace-nowrap"
            style={{
              left: hoveredDot.x,
              top: hoveredDot.y,
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-strong)',
              color: 'var(--text-primary)'
            }}
          >
            {hoveredDot.shape === 'star' ? (
              <Star
                className="w-3 h-3 shrink-0"
                style={{ color: hoveredDot.color }}
                fill={hoveredDot.color}
              />
            ) : (
              <span
                className={`shrink-0 ${
                  hoveredDot.shape === 'diamond'
                    ? 'w-2 h-2 rounded-[2px] rotate-45'
                    : 'w-2 h-2 rounded-full'
                }`}
                style={{ backgroundColor: hoveredDot.color }}
              />
            )}
            <span className="font-semibold">{hoveredDot.name}</span>
            {hoveredDot.sub && (
              <span className="text-[11px] tabular-num" style={{ color: 'var(--text-secondary)' }}>
                • {hoveredDot.sub}
              </span>
            )}
          </div>,
          document.body
        )}
    </div>
  );
};
