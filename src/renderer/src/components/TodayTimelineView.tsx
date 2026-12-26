import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CalendarOff,
  Check,
  ChevronLeft,
  ChevronRight,
  Plus,
  Star
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
  addDays,
  formatLocalDate,
  getTodayString,
  isTrackerActiveOnDate,
  isTrackerDueOnDate,
  parseLocalDate,
  startOfWeek
} from '../../../shared/aggregations';
import { PALETTES } from '../../../shared/palettes';
import { entryKey } from '../../../shared/types';
import type { AppData, DayTask, Tracker } from '../../../shared/types';

interface TodayTimelineViewProps {
  data: AppData;
  selectedDate: string;
  onChangeDate: (date: string) => void;
  onAddDayTask: (date: string, startTime?: string, endTime?: string) => void;
  onEditDayTask: (task: DayTask) => void;
  onToggleDayTask: (task: DayTask) => Promise<void>;
  onCreateDayTask: (
    input: Omit<DayTask, 'id' | 'createdAt' | 'updatedAt'>
  ) => Promise<void>;
  onUpdateDayTask: (task: DayTask) => Promise<void>;
  onUpsertEntry: (
    trackerId: string,
    date: string,
    value: number,
    note?: string
  ) => Promise<void>;
  onOpenEntryModal: (tracker: Tracker, date: string) => void;
}

const HOURS = Array.from({ length: 24 }, (_, i) => i);
const TOTAL_MINUTES = 24 * 60;
const SNAP = 30;

function timeToMinutes(timeStr?: string): number | null {
  if (!timeStr) return null;
  const [h, m] = timeStr.split(':').map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return null;
  return h * 60 + m;
}

function minutesToTime(totalMin: number): string {
  const clamped = Math.max(0, Math.min(TOTAL_MINUTES - 1, Math.round(totalMin)));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function snapTo30(totalMin: number, mode: 'floor' | 'round' = 'floor'): number {
  const snapped =
    mode === 'floor'
      ? Math.floor(totalMin / SNAP) * SNAP
      : Math.round(totalMin / SNAP) * SNAP;
  return Math.max(0, Math.min(TOTAL_MINUTES, snapped));
}

function getTaskBounds(task: DayTask): { startMin: number; endMin: number } {
  const s = timeToMinutes(task.startTime);
  const e = timeToMinutes(task.endTime);
  const startMin = s ?? (e !== null ? Math.max(0, e - 60) : 9 * 60);
  const endMin =
    e !== null && e > startMin ? e : Math.min(TOTAL_MINUTES, startMin + 60);
  return { startMin, endMin };
}

interface PositionedEvent {
  task: DayTask;
  startMin: number;
  endMin: number;
  col: number;
  totalCols: number;
}

function layoutOverlappingEvents(
  items: Array<{ task: DayTask; startMin: number; endMin: number }>
): PositionedEvent[] {
  const sorted = [...items].sort(
    (a, b) => a.startMin - b.startMin || b.endMin - a.endMin
  );

  const positioned: PositionedEvent[] = [];
  let cluster: Array<{
    task: DayTask;
    startMin: number;
    endMin: number;
    col: number;
  }> = [];
  let clusterEnd = -1;

  const flushCluster = () => {
    if (cluster.length === 0) return;
    const totalCols = Math.max(...cluster.map((c) => c.col)) + 1;
    for (const item of cluster) {
      positioned.push({ ...item, totalCols });
    }
    cluster = [];
    clusterEnd = -1;
  };

  for (const item of sorted) {
    if (cluster.length > 0 && item.startMin >= clusterEnd) {
      flushCluster();
    }
    const usedCols = new Set(
      cluster.filter((c) => c.endMin > item.startMin).map((c) => c.col)
    );
    let col = 0;
    while (usedCols.has(col)) col++;
    cluster.push({ ...item, col });
    clusterEnd = Math.max(clusterEnd, item.endMin);
  }
  flushCluster();
  return positioned;
}

type EventDragState = {
  kind: 'move' | 'resize-top' | 'resize-bottom';
  task: DayTask;
  initialDate: string;
  currentDate: string;
  initialStartMin: number;
  initialEndMin: number;
  grabOffsetMin: number;
  currentStartMin: number;
  currentEndMin: number;
  moved: boolean;
};

export const TodayTimelineView: React.FC<TodayTimelineViewProps> = ({
  data,
  selectedDate,
  onChangeDate,
  onAddDayTask,
  onEditDayTask,
  onToggleDayTask,
  onCreateDayTask,
  onUpdateDayTask
}) => {
  const { t, i18n } = useTranslation();
  const today = getTodayString();
  const [nowMinutes, setNowMinutes] = useState<number>(() => {
    const d = new Date();
    return d.getHours() * 60 + d.getMinutes();
  });

  const weekGridRef = useRef<HTMLDivElement | null>(null);
  const [dragSelection, setDragSelection] = useState<{
    date: string;
    anchorMin: number;
    currentMin: number;
  } | null>(null);
  const [hoverState, setHoverState] = useState<{
    date: string;
    min: number;
  } | null>(null);
  const [trackerDrop, setTrackerDrop] = useState<{
    date: string;
    min: number;
  } | null>(null);
  const [allDayDropDate, setAllDayDropDate] = useState<string | null>(null);
  const [dropNotice, setDropNotice] = useState<string | null>(null);
  const [eventDrag, setEventDrag] = useState<EventDragState | null>(null);

  const weekDays = useMemo(() => {
    const start = startOfWeek(
      parseLocalDate(selectedDate),
      data.settings.weekStart
    );
    const startStr = formatLocalDate(start);
    return Array.from({ length: 7 }, (_, i) => addDays(startStr, i));
  }, [selectedDate, data.settings.weekStart]);

  const weekDaysRef = useRef<string[]>(weekDays);
  weekDaysRef.current = weekDays;

  const clientYToMinutes = (clientY: number): number => {
    const el = weekGridRef.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
    return ratio * TOTAL_MINUTES;
  };

  const clientXToDate = (clientX: number): string => {
    const el = weekGridRef.current;
    const days = weekDaysRef.current;
    if (!el || days.length === 0) return selectedDate;
    const rect = el.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(0.9999, (clientX - rect.left) / rect.width));
    const idx = Math.min(days.length - 1, Math.floor(ratio * days.length));
    return days[idx];
  };

  useEffect(() => {
    const id = window.setInterval(() => {
      const d = new Date();
      setNowMinutes(d.getHours() * 60 + d.getMinutes());
    }, 30000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (!dropNotice) return;
    const id = window.setTimeout(() => setDropNotice(null), 3200);
    return () => window.clearTimeout(id);
  }, [dropNotice]);

  // Drag-to-create selection inside a day column (snapped to 30m)
  useEffect(() => {
    if (!dragSelection) return;

    const handleMove = (e: MouseEvent) => {
      const snapped = snapTo30(clientYToMinutes(e.clientY), 'round');
      setDragSelection((prev) => (prev ? { ...prev, currentMin: snapped } : null));
    };

    const handleUp = () => {
      setDragSelection((prev) => {
        if (!prev) return null;
        let startMin = Math.min(prev.anchorMin, prev.currentMin);
        let endMin = Math.max(prev.anchorMin, prev.currentMin);
        if (endMin - startMin < SNAP) {
          endMin = Math.min(TOTAL_MINUTES, startMin + SNAP);
          if (endMin - startMin < SNAP) {
            startMin = Math.max(0, TOTAL_MINUTES - SNAP);
          }
        }
        onAddDayTask(
          prev.date,
          minutesToTime(startMin),
          minutesToTime(endMin >= TOTAL_MINUTES ? TOTAL_MINUTES - 1 : endMin)
        );
        return null;
      });
    };

    window.addEventListener('mousemove', handleMove);
    window.addEventListener('mouseup', handleUp);
    return () => {
      window.removeEventListener('mousemove', handleMove);
      window.removeEventListener('mouseup', handleUp);
    };
  }, [Boolean(dragSelection), onAddDayTask]);

  // Move (vertical 30m snap + horizontal across days) & Resize existing timed events
  useEffect(() => {
    if (!eventDrag) return;

    const handleMove = (e: MouseEvent) => {
      const pointerMin = clientYToMinutes(e.clientY);
      const pointerDate = clientXToDate(e.clientX);
      setEventDrag((prev) => {
        if (!prev) return null;
        const duration = prev.initialEndMin - prev.initialStartMin;
        if (prev.kind === 'move') {
          const rawStart = pointerMin - prev.grabOffsetMin;
          const nextStart = Math.max(
            0,
            Math.min(TOTAL_MINUTES - duration, snapTo30(rawStart, 'round'))
          );
          const nextEnd = nextStart + duration;
          return {
            ...prev,
            currentDate: pointerDate,
            currentStartMin: nextStart,
            currentEndMin: nextEnd,
            moved:
              prev.moved ||
              pointerDate !== prev.initialDate ||
              nextStart !== prev.initialStartMin ||
              nextEnd !== prev.initialEndMin
          };
        }
        if (prev.kind === 'resize-top') {
          const nextStart = Math.max(
            0,
            Math.min(prev.initialEndMin - SNAP, snapTo30(pointerMin, 'round'))
          );
          return {
            ...prev,
            currentStartMin: nextStart,
            moved: prev.moved || nextStart !== prev.initialStartMin
          };
        }
        const nextEnd = Math.max(
          prev.initialStartMin + SNAP,
          Math.min(TOTAL_MINUTES, snapTo30(pointerMin, 'round'))
        );
        return {
          ...prev,
          currentEndMin: nextEnd,
          moved: prev.moved || nextEnd !== prev.initialEndMin
        };
      });
    };

    const handleUp = () => {
      setEventDrag((prev) => {
        if (!prev) return null;
        if (
          prev.moved &&
          (prev.currentDate !== prev.initialDate ||
            prev.currentStartMin !== prev.initialStartMin ||
            prev.currentEndMin !== prev.initialEndMin)
        ) {
          onUpdateDayTask({
            ...prev.task,
            date: prev.currentDate,
            allDay: false,
            startTime: minutesToTime(prev.currentStartMin),
            endTime: minutesToTime(
              prev.currentEndMin >= TOTAL_MINUTES
                ? TOTAL_MINUTES - 1
                : prev.currentEndMin
            )
          });
        } else if (prev.kind === 'move') {
          onEditDayTask(prev.task);
        }
        return null;
      });
    };

    window.addEventListener('mousemove', handleMove);
    window.addEventListener('mouseup', handleUp);
    return () => {
      window.removeEventListener('mousemove', handleMove);
      window.removeEventListener('mouseup', handleUp);
    };
  }, [Boolean(eventDrag), onUpdateDayTask, onEditDayTask]);

  const dragPreview = useMemo(() => {
    if (!dragSelection) return null;
    let startMin = Math.min(dragSelection.anchorMin, dragSelection.currentMin);
    let endMin = Math.max(dragSelection.anchorMin, dragSelection.currentMin);
    if (endMin - startMin < SNAP) {
      endMin = Math.min(TOTAL_MINUTES, startMin + SNAP);
      if (endMin - startMin < SNAP) {
        startMin = Math.max(0, TOTAL_MINUTES - SNAP);
      }
    }
    return {
      date: dragSelection.date,
      startMin,
      endMin,
      label: `${minutesToTime(startMin)}–${minutesToTime(endMin >= TOTAL_MINUTES ? TOTAL_MINUTES - 1 : endMin)}`
    };
  }, [dragSelection]);

  const weekSet = useMemo(() => new Set(weekDays), [weekDays]);

  const dayTasksInWeek = useMemo(
    () => (data.dayTasks ?? []).filter((dt) => weekSet.has(dt.date)),
    [data.dayTasks, weekSet]
  );

  const allDayByDate = useMemo(() => {
    const map = new Map<string, DayTask[]>();
    for (const d of weekDays) map.set(d, []);
    for (const dt of dayTasksInWeek) {
      if (dt.allDay || (!dt.startTime && !dt.endTime)) {
        map.get(dt.date)?.push(dt);
      }
    }
    return map;
  }, [dayTasksInWeek, weekDays]);

  const timedByDate = useMemo(() => {
    const map = new Map<string, PositionedEvent[]>();
    for (const d of weekDays) {
      const items: Array<{ task: DayTask; startMin: number; endMin: number }> = [];
      for (const task of dayTasksInWeek) {
        if (task.allDay || (!task.startTime && !task.endTime)) continue;
        const isDraggingThis = eventDrag?.task.id === task.id;
        const effectiveDate = isDraggingThis ? eventDrag.currentDate : task.date;
        if (effectiveDate !== d) continue;
        if (isDraggingThis) {
          items.push({
            task,
            startMin: eventDrag.currentStartMin,
            endMin: eventDrag.currentEndMin
          });
        } else {
          const { startMin, endMin } = getTaskBounds(task);
          items.push({ task, startMin, endMin });
        }
      }
      map.set(d, layoutOverlappingEvents(items));
    }
    return map;
  }, [dayTasksInWeek, weekDays, eventDrag]);

  const breaksByDate = useMemo(() => {
    const map = new Map<string, typeof data.breaks>();
    for (const d of weekDays) {
      map.set(
        d,
        (data.breaks ?? []).filter((bp) => bp.from <= d && d <= bp.to)
      );
    }
    return map;
  }, [data.breaks, weekDays]);

  const hasAnyAllDayOrBreak = useMemo(() => {
    for (const d of weekDays) {
      if ((allDayByDate.get(d)?.length ?? 0) > 0) return true;
      if ((breaksByDate.get(d)?.length ?? 0) > 0) return true;
    }
    return false;
  }, [weekDays, allDayByDate, breaksByDate]);

  const weekRangeHeading = useMemo(() => {
    const first = parseLocalDate(weekDays[0]);
    const last = parseLocalDate(weekDays[6]);
    const locale = i18n.language === 'vi' ? 'vi-VN' : 'en-US';
    try {
      const fmtMonthDay = new Intl.DateTimeFormat(locale, {
        month: 'short',
        day: 'numeric'
      });
      if (first.getFullYear() === last.getFullYear()) {
        return `${fmtMonthDay.format(first)} – ${fmtMonthDay.format(last)}, ${last.getFullYear()}`;
      }
      return `${fmtMonthDay.format(first)}, ${first.getFullYear()} – ${fmtMonthDay.format(last)}, ${last.getFullYear()}`;
    } catch {
      return `${weekDays[0]} – ${weekDays[6]}`;
    }
  }, [weekDays, i18n.language]);

  const weekdayLabels = t(
    data.settings.weekStart === 1
      ? 'weekdaysShortMonFirst'
      : 'weekdaysShortSunFirst',
    { returnObjects: true }
  ) as string[];

  const isCurrentWeek = weekSet.has(today);
  const formatHour = (h: number) => `${String(h).padStart(2, '0')}:00`;

  const validateDropTracker = (tracker: Tracker, targetDate: string): boolean => {
    if (isTrackerActiveOnDate(tracker, targetDate)) return true;
    if (tracker.startDate && targetDate < tracker.startDate) {
      setDropNotice(`${tracker.name}: ${t('tracker.startDate')} ${tracker.startDate}`);
    } else if (tracker.endDate && targetDate > tracker.endDate) {
      setDropNotice(`${tracker.name}: ${t('tracker.ended')} (${tracker.endDate})`);
    } else {
      setDropNotice(`${tracker.name}: ${t('dayTask.datePausedTracker')}`);
    }
    return false;
  };

  const handleDropTrackerTimed = async (
    e: React.DragEvent<HTMLDivElement>,
    targetDate: string
  ) => {
    e.preventDefault();
    const trackerId =
      e.dataTransfer.getData('application/x-tracker-id') ||
      e.dataTransfer.getData('text/plain');
    const dropStart =
      trackerDrop?.date === targetDate
        ? trackerDrop.min
        : snapTo30(clientYToMinutes(e.clientY), 'floor');
    setTrackerDrop(null);
    if (!trackerId) return;
    const tracker = data.trackers.find((tr) => tr.id === trackerId);
    if (!tracker || !validateDropTracker(tracker, targetDate)) return;

    const endMin = Math.min(TOTAL_MINUTES, dropStart + 60);
    const startTime = minutesToTime(dropStart);
    const endTime = minutesToTime(
      endMin >= TOTAL_MINUTES ? TOTAL_MINUTES - 1 : endMin
    );
    const isDue = isTrackerDueOnDate(tracker, targetDate);
    if (isDue) {
      const existing = (data.dayTasks ?? []).find(
        (dt) => dt.trackerId === tracker.id && dt.date === targetDate
      );
      if (existing) {
        await onUpdateDayTask({
          ...existing,
          allDay: false,
          startTime,
          endTime
        });
        return;
      }
    }

    await onCreateDayTask({
      date: targetDate,
      title: tracker.name,
      trackerId: isDue ? tracker.id : undefined,
      note: tracker.description || undefined,
      allDay: false,
      startTime,
      endTime,
      completed: false,
      palette: tracker.palette
    });
  };

  const handleDropTrackerAllDay = async (
    e: React.DragEvent<HTMLDivElement>,
    targetDate: string
  ) => {
    e.preventDefault();
    setAllDayDropDate(null);
    const trackerId =
      e.dataTransfer.getData('application/x-tracker-id') ||
      e.dataTransfer.getData('text/plain');
    if (!trackerId) return;
    const tracker = data.trackers.find((tr) => tr.id === trackerId);
    if (!tracker || !validateDropTracker(tracker, targetDate)) return;

    const isDue = isTrackerDueOnDate(tracker, targetDate);
    if (isDue) {
      const existing = (data.dayTasks ?? []).find(
        (dt) => dt.trackerId === tracker.id && dt.date === targetDate
      );
      if (existing) {
        await onUpdateDayTask({
          ...existing,
          allDay: true,
          startTime: undefined,
          endTime: undefined
        });
        return;
      }
    }

    await onCreateDayTask({
      date: targetDate,
      title: tracker.name,
      trackerId: isDue ? tracker.id : undefined,
      note: tracker.description || undefined,
      allDay: true,
      completed: false,
      palette: tracker.palette
    });
  };

  return (
    <div className="space-y-3 w-full pr-14 flex flex-col flex-1 min-h-0 overflow-hidden">
      {dropNotice && (
        <div
          className="px-3.5 py-2 rounded-xl text-xs font-medium border shrink-0 animate-card-in"
          style={{
            backgroundColor: 'rgba(245, 158, 11, 0.14)',
            borderColor: 'rgba(245, 158, 11, 0.45)',
            color: 'var(--text-primary)'
          }}
        >
          {dropNotice}
        </div>
      )}

      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 flex-wrap">
          <button
            onClick={() => onChangeDate(today)}
            className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all ${
              isCurrentWeek
                ? 'accent-soft-badge border-[var(--accent-border)]'
                : 'elevated-box hover:bg-[var(--bg-hover)]'
            }`}
          >
            {t('common.today')}
          </button>

          <div className="flex items-center gap-0.5">
            <button
              onClick={() => onChangeDate(addDays(selectedDate, -7))}
              className="p-1.5 rounded-full hover:bg-[var(--bg-elevated)] transition-colors"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              onClick={() => onChangeDate(addDays(selectedDate, 7))}
              className="p-1.5 rounded-full hover:bg-[var(--bg-elevated)] transition-colors"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <input
            type="date"
            value={selectedDate}
            onChange={(e) => {
              if (e.target.value) onChangeDate(e.target.value);
            }}
            className="px-2.5 py-1.5 rounded-xl text-xs tabular-num font-semibold elevated-box focus:outline-none cursor-pointer"
          />

          <h1 className="text-lg font-display font-bold hidden sm:block">
            {weekRangeHeading}
          </h1>
        </div>

        <button
          onClick={() => onAddDayTask(selectedDate)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold accent-btn"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>{t('dayTask.addTask')}</span>
        </button>
      </div>

      {/* Main Viewport-Fitted Google Calendar 7-Day Card */}
      <div className="surface-card rounded-2xl overflow-hidden flex flex-col flex-1 min-h-0 animate-card-in">
        {/* 7-Day Column Headers */}
        <div
          className="flex border-b shrink-0"
          style={{
            borderColor: 'var(--border-subtle)',
            backgroundColor: 'var(--bg-elevated)'
          }}
        >
          <div className="w-12 shrink-0" />
          <div className="flex-1 grid grid-cols-7">
            {weekDays.map((dateStr, idx) => {
              const isToday = dateStr === today;
              const isSelected = dateStr === selectedDate;
              const dayNum = Number(dateStr.slice(8));
              return (
                <button
                  key={dateStr}
                  type="button"
                  onClick={() => onChangeDate(dateStr)}
                  className="py-2 px-1 flex flex-col items-center gap-0.5 border-l transition-colors hover:bg-[var(--bg-hover)]"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    backgroundColor: isToday ? 'var(--accent-soft)' : undefined
                  }}
                >
                  <span
                    className="text-[10px] font-semibold uppercase tracking-wider"
                    style={{
                      color: isToday ? 'var(--accent)' : 'var(--text-muted)'
                    }}
                  >
                    {weekdayLabels[idx]}
                  </span>
                  <span
                    className={`w-7 h-7 rounded-full flex items-center justify-center text-xs tabular-num font-bold transition-all ${
                      isToday
                        ? 'accent-btn'
                        : isSelected
                          ? 'border border-[var(--accent)]'
                          : ''
                    }`}
                  >
                    {dayNum}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* All-Day & Breaks Row (aligned column-by-column under each day) */}
        <div
          className="flex border-b shrink-0"
          style={{
            borderColor: 'var(--border-subtle)',
            backgroundColor: 'var(--bg-surface)'
          }}
        >
          <div
            className="w-12 shrink-0 flex items-center justify-end pr-2 text-[9px] font-semibold uppercase"
            style={{ color: 'var(--text-muted)' }}
          >
            {t('dayTask.allDay')}
          </div>
          <div
            className={`flex-1 grid grid-cols-7 ${
              hasAnyAllDayOrBreak ? 'min-h-[34px] max-h-20' : 'min-h-[26px]'
            }`}
          >
            {weekDays.map((dateStr) => {
              const dayAllDays = allDayByDate.get(dateStr) ?? [];
              const dayBreaks = breaksByDate.get(dateStr) ?? [];
              const isDropHover = allDayDropDate === dateStr;
              return (
                <div
                  key={dateStr}
                  onDragEnter={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    e.dataTransfer.dropEffect = 'copy';
                    if (allDayDropDate !== dateStr) setAllDayDropDate(dateStr);
                  }}
                  onDragLeave={(e) => {
                    if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                      if (allDayDropDate === dateStr) setAllDayDropDate(null);
                    }
                  }}
                  onDrop={(e) => handleDropTrackerAllDay(e, dateStr)}
                  className="border-l p-1 space-y-1 overflow-y-auto transition-colors"
                  style={{
                    borderColor: isDropHover
                      ? 'var(--accent)'
                      : 'var(--border-subtle)',
                    backgroundColor: isDropHover
                      ? 'var(--accent-soft)'
                      : undefined
                  }}
                >
                  {dayBreaks.map((bp) => (
                    <div
                      key={bp.id}
                      className="flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold truncate"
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

                  {dayAllDays.map((task) => {
                    const swatch = (PALETTES[task.palette] ?? PALETTES.sage)
                      .swatch;
                    const linkedDone = Boolean(
                      task.trackerId &&
                        (data.entries[entryKey(task.trackerId, dateStr)]?.value ??
                          0) > 0
                    );
                    const isDone = task.trackerId
                      ? task.completed || linkedDone
                      : task.completed;
                    return (
                      <div
                        key={task.id}
                        onClick={() => onEditDayTask(task)}
                        className="flex items-center justify-between gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold cursor-pointer border-l-2 hover:brightness-95"
                        style={{
                          backgroundColor: isDone
                            ? `${swatch}1d`
                            : `${swatch}33`,
                          borderLeftColor: swatch,
                          opacity: isDone ? 0.65 : 1
                        }}
                      >
                        <span className="flex items-center gap-1 min-w-0">
                          {task.trackerId ? (
                            <Star
                              className="w-2.5 h-2.5 shrink-0"
                              style={{ color: swatch }}
                              fill={isDone ? swatch : 'none'}
                            />
                          ) : (
                            <span
                              className="w-1.5 h-1.5 rounded-[1px] rotate-45 shrink-0"
                              style={{ backgroundColor: swatch }}
                            />
                          )}
                          <span
                            className={`truncate ${isDone ? 'line-through' : ''}`}
                          >
                            {task.title}
                          </span>
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onToggleDayTask(task);
                          }}
                          className="w-3.5 h-3.5 rounded border flex items-center justify-center shrink-0"
                          style={{
                            backgroundColor: isDone ? swatch : 'var(--bg-surface)',
                            borderColor: swatch,
                            color: isDone ? '#ffffff' : 'transparent'
                          }}
                        >
                          <Check className="w-2 h-2" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>

        {/* 24-Hour 7-Column Weekly Grid (No Scrolling) */}
        <div className="flex-1 min-h-0 overflow-hidden flex py-1.5 pr-1">
          {/* Left Time Axis */}
          <div className="w-12 shrink-0 relative select-none h-full">
            {HOURS.map((hour) => (
              <div
                key={hour}
                className="absolute right-2 text-[10px] tabular-num font-medium -translate-y-1/2"
                style={{
                  top: `${(hour / 24) * 100}%`,
                  color: 'var(--text-muted)'
                }}
              >
                {hour > 0 && hour % 2 === 0 ? formatHour(hour) : ''}
              </div>
            ))}
          </div>

          {/* 7 Day Columns */}
          <div
            ref={weekGridRef}
            className="flex-1 grid grid-cols-7 relative h-full select-none"
          >
            {/* Shared horizontal 24-hour gridlines across all 7 columns */}
            {HOURS.map((hour) => (
              <div
                key={hour}
                className={`absolute inset-x-0 pointer-events-none ${
                  hour % 2 === 0 ? 'border-t' : 'border-t border-dashed opacity-50'
                }`}
                style={{
                  top: `${(hour / 24) * 100}%`,
                  borderColor: 'var(--border-subtle)'
                }}
              />
            ))}

            {weekDays.map((dateStr) => {
              const isToday = dateStr === today;
              const events = timedByDate.get(dateStr) ?? [];
              const colHoverMin =
                hoverState?.date === dateStr ? hoverState.min : null;
              const colDropMin =
                trackerDrop?.date === dateStr ? trackerDrop.min : null;
              const colDragPreview =
                dragPreview?.date === dateStr ? dragPreview : null;

              return (
                <div
                  key={dateStr}
                  onMouseMove={(e) => {
                    if (dragSelection || eventDrag) {
                      setHoverState(null);
                      return;
                    }
                    setHoverState({
                      date: dateStr,
                      min: snapTo30(clientYToMinutes(e.clientY), 'floor')
                    });
                  }}
                  onMouseLeave={() => {
                    setHoverState((prev) => (prev?.date === dateStr ? null : prev));
                  }}
                  onMouseDown={(e) => {
                    if (e.button !== 0) return;
                    setHoverState(null);
                    const startSnapped = snapTo30(
                      clientYToMinutes(e.clientY),
                      'floor'
                    );
                    setDragSelection({
                      date: dateStr,
                      anchorMin: startSnapped,
                      currentMin: Math.min(TOTAL_MINUTES, startSnapped + SNAP)
                    });
                  }}
                  onDragEnter={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    e.dataTransfer.dropEffect = 'copy';
                    setHoverState(null);
                    setTrackerDrop({
                      date: dateStr,
                      min: snapTo30(clientYToMinutes(e.clientY), 'floor')
                    });
                  }}
                  onDragLeave={(e) => {
                    if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                      setTrackerDrop((prev) =>
                        prev?.date === dateStr ? null : prev
                      );
                    }
                  }}
                  onDrop={(e) => handleDropTrackerTimed(e, dateStr)}
                  className="relative h-full border-l cursor-crosshair"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    backgroundColor: isToday
                      ? 'rgba(134, 179, 152, 0.04)'
                      : undefined
                  }}
                >
                  {/* Hover Guideline + Time Pill */}
                  {colHoverMin !== null &&
                    !dragSelection &&
                    !eventDrag &&
                    colDropMin === null && (
                      <div
                        className="absolute inset-x-0 z-10 pointer-events-none flex items-center"
                        style={{ top: `${(colHoverMin / TOTAL_MINUTES) * 100}%` }}
                      >
                        <span
                          className="ml-1 text-[9px] tabular-num font-semibold px-1 rounded border -translate-y-1/2"
                          style={{
                            backgroundColor: 'var(--bg-surface)',
                            borderColor: 'var(--accent-border)',
                            color: 'var(--accent)'
                          }}
                        >
                          {minutesToTime(colHoverMin)}
                        </span>
                        <div
                          className="flex-1 border-t border-dashed"
                          style={{ borderColor: 'var(--accent)', opacity: 0.45 }}
                        />
                      </div>
                    )}

                  {/* Tracker Drop Preview */}
                  {colDropMin !== null && (
                    <div
                      className="absolute inset-x-0.5 z-30 rounded-md border-2 border-dashed px-1.5 flex items-center pointer-events-none"
                      style={{
                        top: `${(colDropMin / TOTAL_MINUTES) * 100}%`,
                        height: `${(60 / TOTAL_MINUTES) * 100}%`,
                        minHeight: '20px',
                        backgroundColor: 'var(--accent-soft)',
                        borderColor: 'var(--accent)',
                        color: 'var(--accent)'
                      }}
                    >
                      <span className="text-[10px] font-bold tabular-num truncate">
                        {minutesToTime(colDropMin)}–
                        {minutesToTime(Math.min(TOTAL_MINUTES - 1, colDropMin + 60))}
                      </span>
                    </div>
                  )}

                  {/* Drag-to-Create Preview */}
                  {colDragPreview && (
                    <div
                      className="absolute inset-x-0.5 z-30 rounded-md border-2 border-dashed px-1.5 flex items-center pointer-events-none"
                      style={{
                        top: `${(colDragPreview.startMin / TOTAL_MINUTES) * 100}%`,
                        height: `${Math.max(2.2, ((colDragPreview.endMin - colDragPreview.startMin) / TOTAL_MINUTES) * 100)}%`,
                        minHeight: '20px',
                        backgroundColor: 'var(--accent-soft)',
                        borderColor: 'var(--accent)',
                        color: 'var(--accent)'
                      }}
                    >
                      <span className="text-[10px] font-bold tabular-num truncate">
                        {colDragPreview.label}
                      </span>
                    </div>
                  )}

                  {/* Current Time Indicator (Today column only) */}
                  {isToday && (
                    <div
                      className="absolute inset-x-0 z-20 pointer-events-none flex items-center"
                      style={{ top: `${(nowMinutes / TOTAL_MINUTES) * 100}%` }}
                    >
                      <span
                        className="w-2 h-2 rounded-full -ml-[4px] shrink-0"
                        style={{ backgroundColor: 'var(--accent)' }}
                      />
                      <div
                        className="h-[1.5px] flex-1"
                        style={{ backgroundColor: 'var(--accent)' }}
                      />
                    </div>
                  )}

                  {/* Timed Events */}
                  {events.map(({ task, startMin, endMin, col, totalCols }) => {
                    const topPct = (startMin / TOTAL_MINUTES) * 100;
                    const heightPct = Math.max(
                      3.2,
                      ((endMin - startMin) / TOTAL_MINUTES) * 100
                    );
                    const widthPct = 100 / totalCols;
                    const leftPct = col * widthPct;
                    const swatch = (PALETTES[task.palette] ?? PALETTES.sage)
                      .swatch;
                    const isBeingDragged = eventDrag?.task.id === task.id;
                    const linkedDone = Boolean(
                      task.trackerId &&
                        (data.entries[entryKey(task.trackerId, dateStr)]?.value ??
                          0) > 0
                    );
                    const isDone = task.trackerId
                      ? task.completed || linkedDone
                      : task.completed;
                    const timeLabel = `${minutesToTime(startMin)}–${minutesToTime(
                      endMin >= TOTAL_MINUTES ? TOTAL_MINUTES - 1 : endMin
                    )}`;

                    return (
                      <div
                        key={task.id}
                        onMouseDown={(e) => {
                          if (e.button !== 0) return;
                          e.stopPropagation();
                          const pointerMin = clientYToMinutes(e.clientY);
                          setEventDrag({
                            kind: 'move',
                            task,
                            initialDate: task.date,
                            currentDate: task.date,
                            initialStartMin: startMin,
                            initialEndMin: endMin,
                            grabOffsetMin: Math.max(0, pointerMin - startMin),
                            currentStartMin: startMin,
                            currentEndMin: endMin,
                            moved: false
                          });
                        }}
                        title={`${task.title} (${timeLabel})`}
                        className={`group absolute rounded-md px-1.5 py-0.5 border-l-[3px] transition-shadow overflow-hidden flex items-start justify-between gap-1 cursor-grab active:cursor-grabbing ${
                          isBeingDragged
                            ? 'z-30 shadow-lg ring-1 ring-[var(--accent)]'
                            : 'z-10 hover:brightness-95'
                        }`}
                        style={{
                          top: `${topPct}%`,
                          height: `${heightPct}%`,
                          minHeight: '20px',
                          left: `calc(${leftPct}% + 2px)`,
                          width: `calc(${widthPct}% - 4px)`,
                          backgroundColor: isDone
                            ? `${swatch}1d`
                            : `${swatch}33`,
                          borderLeftColor: swatch,
                          opacity: isDone ? 0.68 : 1
                        }}
                      >
                        {/* Top Resize Handle */}
                        <div
                          onMouseDown={(e) => {
                            if (e.button !== 0) return;
                            e.stopPropagation();
                            setEventDrag({
                              kind: 'resize-top',
                              task,
                              initialDate: task.date,
                              currentDate: task.date,
                              initialStartMin: startMin,
                              initialEndMin: endMin,
                              grabOffsetMin: 0,
                              currentStartMin: startMin,
                              currentEndMin: endMin,
                              moved: false
                            });
                          }}
                          className="absolute inset-x-0 top-0 h-1.5 cursor-ns-resize hover:bg-black/15 dark:hover:bg-white/20"
                        />

                        <div className="min-w-0 flex-1 pointer-events-none leading-tight">
                          <div className="flex items-center gap-1 min-w-0">
                            {task.trackerId ? (
                              <Star
                                className="w-2.5 h-2.5 shrink-0"
                                style={{ color: swatch }}
                                fill={isDone ? swatch : 'none'}
                              />
                            ) : (
                              <span
                                className="w-1.5 h-1.5 rounded-[1px] rotate-45 shrink-0"
                                style={{ backgroundColor: swatch }}
                              />
                            )}
                            <span
                              className={`text-[10px] font-bold truncate ${
                                isDone ? 'line-through' : ''
                              }`}
                            >
                              {task.title}
                            </span>
                          </div>
                          {endMin - startMin >= 60 && (
                            <div
                              className="text-[9px] tabular-num truncate"
                              style={{ color: 'var(--text-secondary)' }}
                            >
                              {timeLabel}
                            </div>
                          )}
                        </div>

                        <button
                          type="button"
                          onMouseDown={(e) => e.stopPropagation()}
                          onClick={(e) => {
                            e.stopPropagation();
                            onToggleDayTask(task);
                          }}
                          className="relative z-20 w-3.5 h-3.5 rounded border flex items-center justify-center shrink-0 transition-transform hover:scale-110"
                          style={{
                            backgroundColor: isDone ? swatch : 'var(--bg-surface)',
                            borderColor: swatch,
                            color: isDone ? '#ffffff' : 'transparent'
                          }}
                          title={t('dayTask.completed')}
                        >
                          <Check className="w-2 h-2" />
                        </button>

                        {/* Bottom Resize Handle */}
                        <div
                          onMouseDown={(e) => {
                            if (e.button !== 0) return;
                            e.stopPropagation();
                            setEventDrag({
                              kind: 'resize-bottom',
                              task,
                              initialDate: task.date,
                              currentDate: task.date,
                              initialStartMin: startMin,
                              initialEndMin: endMin,
                              grabOffsetMin: 0,
                              currentStartMin: startMin,
                              currentEndMin: endMin,
                              moved: false
                            });
                          }}
                          className="absolute inset-x-0 bottom-0 h-1.5 cursor-ns-resize hover:bg-black/15 dark:hover:bg-white/20"
                        />
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
