import React, { useEffect, useMemo, useRef, useState } from 'react';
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
  onToggleShowDots: () => void;
  onOpenBreaks: () => void;
  onImportIcs: () => Promise<void>;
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

export const OverallCalendarView: React.FC<OverallCalendarViewProps> = ({
  data,
  onOpenDayDrawer,
  onOpenDaySchedule,
  onUpsertEntry,
  onOpenFullEntry,
  onAddDayTask,
  onEditDayTask,
  onToggleDayTask,
  onToggleShowDots,
  onOpenBreaks,
  onImportIcs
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
    if (e.shiftKey) {
      setPopover(null);
      onOpenDaySchedule(date);
      return;
    }
    const maxInlineTasks =
      window.innerHeight < 720 ? 2 : window.innerHeight < 860 ? 3 : 4;

    if (dueCount > 0 && dueCount <= maxInlineTasks) {
      if (popover?.date === date) {
        setPopover(null);
        return;
      }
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

  const popoverStyle = useMemo<React.CSSProperties | null>(() => {
    if (!popover) return null;
    const width = 320;
    const totalRows = popoverTasks.length + popoverDayTasks.length;
    const estHeight = 128 + totalRows * 56;
    const pad = 12;
    const left = Math.min(
      Math.max(pad, popover.anchorRect.left + popover.anchorRect.width / 2 - width / 2),
      window.innerWidth - width - pad
    );
    const spaceBelow = window.innerHeight - popover.anchorRect.bottom;
    const openAbove =
      spaceBelow < estHeight + 16 && popover.anchorRect.top > estHeight + 16;
    const top = openAbove
      ? Math.max(pad, popover.anchorRect.top - estHeight - 8)
      : Math.min(window.innerHeight - estHeight - pad, popover.anchorRect.bottom + 8);
    return { width, left, top };
  }, [popover, popoverTasks.length, popoverDayTasks.length]);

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

        <div className="flex flex-wrap items-center gap-2">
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

                {/* Colored markers: circle (tracker), star (tracker time merged), diamond (standalone day task) */}
                {showDots && totalItems > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 mt-3 w-full">
                    {circleTrackers.map(({ tracker, completed }) => {
                      const swatch = (PALETTES[tracker.palette] ?? PALETTES.sage).swatch;

                      return (
                        <span
                          key={tracker.id}
                          className="w-3 h-3 rounded-full shrink-0 transition-transform duration-150 hover:scale-125"
                          style={
                            completed
                              ? {
                                  backgroundColor: swatch,
                                  boxShadow: `0 0 0 2px ${swatch}2e`
                                }
                              : {
                                  backgroundColor: `${swatch}26`,
                                  border: `1.5px solid ${swatch}`
                                }
                          }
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
                        />
                      );
                    })}

                    {trackerTimeTasks.map((task) => {
                      const swatch = (PALETTES[task.palette] ?? PALETTES.sage).swatch;
                      const entryDone = Boolean(
                        task.trackerId &&
                          (data.entries[entryKey(task.trackerId, cell.date)]?.value ?? 0) > 0
                      );
                      const isDone = task.completed || entryDone;
                      return (
                        <Star
                          key={task.id}
                          className="w-3.5 h-3.5 shrink-0 transition-transform duration-150 hover:scale-125"
                          style={{ color: swatch }}
                          fill={isDone ? swatch : `${swatch}26`}
                          strokeWidth={2}
                          onMouseEnter={(e) => {
                            const rect = e.currentTarget.getBoundingClientRect();
                            setHoveredDot({
                              name: task.title,
                              sub: formatTaskTime(task),
                              color: swatch,
                              shape: 'star',
                              x: rect.left + rect.width / 2,
                              y: rect.top
                            });
                          }}
                          onMouseLeave={() => setHoveredDot(null)}
                        />
                      );
                    })}

                    {standaloneDayTasks.map((task) => {
                      const swatch = (PALETTES[task.palette] ?? PALETTES.sage).swatch;
                      return (
                        <span
                          key={task.id}
                          className="w-2.5 h-2.5 rounded-[2px] rotate-45 shrink-0 transition-transform duration-150 hover:scale-125"
                          style={
                            task.completed
                              ? {
                                  backgroundColor: swatch,
                                  boxShadow: `0 0 0 2px ${swatch}2e`
                                }
                              : {
                                  backgroundColor: `${swatch}26`,
                                  border: `1.5px solid ${swatch}`
                                }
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
                        />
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
        popoverStyle &&
        createPortal(
          <div
            ref={popoverRef}
            className="fixed z-50 surface-card rounded-2xl p-3.5 space-y-2.5 shadow-xl animate-popover-in"
            style={{
              ...popoverStyle,
              borderColor: 'var(--border-strong)'
            }}
          >
            <div
              className="flex items-center justify-between pb-2 border-b"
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

            <div className="space-y-2">
              {popoverDayTasks.map((task) => {
                const swatch = (PALETTES[task.palette] ?? PALETTES.sage).swatch;
                const isTrackerTime = Boolean(task.trackerId);
                const linkedEntryDone = Boolean(
                  task.trackerId &&
                    (data.entries[entryKey(task.trackerId, popover.date)]?.value ?? 0) > 0
                );
                const isDone = isTrackerTime ? task.completed || linkedEntryDone : task.completed;

                return (
                  <div
                    key={task.id}
                    className="flex items-center justify-between gap-2 p-2 rounded-xl elevated-box"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      {isTrackerTime ? (
                        <Star
                          className="w-3.5 h-3.5 shrink-0"
                          style={{ color: swatch }}
                          fill={isDone ? swatch : `${swatch}26`}
                          strokeWidth={2}
                        />
                      ) : (
                        <span
                          className="w-2.5 h-2.5 rounded-[2px] rotate-45 shrink-0"
                          style={{ backgroundColor: swatch }}
                        />
                      )}
                      <div className="min-w-0">
                        <div
                          className={`text-xs font-semibold truncate ${
                            isDone ? 'line-through opacity-60' : ''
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

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => onToggleDayTask(task)}
                        className="w-6 h-6 rounded-lg border flex items-center justify-center transition-all hover:scale-105"
                        style={{
                          backgroundColor: isDone ? swatch : 'transparent',
                          borderColor: isDone ? swatch : 'var(--border-strong)',
                          color: isDone ? '#ffffff' : 'var(--text-muted)'
                        }}
                        title={t('dayTask.completed')}
                      >
                        {isDone && <Check className="w-3.5 h-3.5" />}
                      </button>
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
                );
              })}

              {popoverTasks.map((tracker) => {
                const entry = data.entries[entryKey(tracker.id, popover.date)];
                const val = entry?.value ?? 0;
                const swatch = (PALETTES[tracker.palette] ?? PALETTES.sage).swatch;

                return (
                  <div
                    key={tracker.id}
                    className="flex items-center justify-between gap-2 p-2 rounded-xl elevated-box"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: swatch }}
                      />
                      <span className="text-xs font-semibold truncate">
                        {tracker.name}
                      </span>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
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
                          className="px-2.5 py-1 rounded-lg text-[11px] font-semibold border flex items-center gap-1 transition-all"
                          style={{
                            backgroundColor: val > 0 ? swatch : 'transparent',
                            borderColor: val > 0 ? swatch : 'var(--border-strong)',
                            color: val > 0 ? '#ffffff' : 'var(--text-primary)'
                          }}
                        >
                          <Check className="w-3 h-3" />
                          {val > 0 ? t('common.done') : t('common.yes')}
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
                );
              })}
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
