import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowRight,
  Bell,
  BellOff,
  CalendarOff,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Pencil,
  Plus,
  Sparkles,
  Star,
  Trash2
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
import { getHolidaysOnDate, isDateInBreak } from '../../../shared/holidays';
import { PALETTES } from '../../../shared/palettes';
import { entryKey } from '../../../shared/types';
import type { AppData, DayTask, Tracker } from '../../../shared/types';
import { DatePicker } from './ui/DatePicker';

interface TodayTimelineViewProps {
  data: AppData;
  selectedDate: string;
  highlightedDate?: string | null;
  onClearHighlight?: () => void;
  onChangeDate: (date: string) => void;
  onAddDayTask: (date: string, startTime?: string, endTime?: string) => void;
  onEditDayTask: (task: DayTask) => void;
  onToggleDayTask: (task: DayTask) => Promise<void>;
  onCreateDayTask: (
    input: Omit<DayTask, 'id' | 'createdAt' | 'updatedAt'>
  ) => Promise<void>;
  onUpdateDayTask: (task: DayTask) => Promise<void>;
  onDeleteDayTask?: (taskId: string) => Promise<void>;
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
const SNAP_OPTIONS = [5, 10, 15, 20, 30, 45, 60] as const;
const DEFAULT_SNAP_INDEX = 4; // 30 minutes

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

function snapToStep(
  totalMin: number,
  step: number,
  mode: 'floor' | 'round' = 'floor'
): number {
  const snapped =
    mode === 'floor'
      ? Math.floor(totalMin / step) * step
      : Math.round(totalMin / step) * step;
  return Math.max(0, Math.min(TOTAL_MINUTES, snapped));
}

function formatSnapUnit(minutes: number, isVi: boolean): string {
  if (minutes === 60) return isVi ? '1 giờ' : '1 hour';
  return isVi ? `${minutes}p` : `${minutes}m`;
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
  highlightedDate,
  onClearHighlight,
  onChangeDate,
  onAddDayTask,
  onEditDayTask,
  onToggleDayTask,
  onCreateDayTask,
  onUpdateDayTask,
  onDeleteDayTask
}) => {
  const { t, i18n } = useTranslation();
  const [contextMenu, setContextMenu] = useState<{
    task: DayTask;
    x: number;
    y: number;
  } | null>(null);
  const contextMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!contextMenu) return;
    const onDown = (e: MouseEvent) => {
      if (contextMenuRef.current?.contains(e.target as Node)) return;
      setContextMenu(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setContextMenu(null);
      }
    };
    const onScroll = () => setContextMenu(null);
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    window.addEventListener('scroll', onScroll, true);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, [contextMenu]);

  const openTaskContextMenu = (e: React.MouseEvent, task: DayTask) => {
    e.preventDefault();
    e.stopPropagation();
    const menuW = 210;
    const menuH = 240;
    const margin = 8;
    const x = Math.min(Math.max(margin, e.clientX), window.innerWidth - menuW - margin);
    const y = Math.min(Math.max(margin, e.clientY), window.innerHeight - menuH - margin);
    setContextMenu({ task, x, y });
  };
  const today = getTodayString();
  const [nowMinutes, setNowMinutes] = useState<number>(() => {
    const d = new Date();
    return d.getHours() * 60 + d.getMinutes();
  });

  const weekGridRef = useRef<HTMLDivElement | null>(null);
  const scheduleContainerRef = useRef<HTMLDivElement | null>(null);
  const [snapIndex, setSnapIndex] = useState<number>(DEFAULT_SNAP_INDEX);
  const [snapHudVisible, setSnapHudVisible] = useState(false);
  const [snapHudPos, setSnapHudPos] = useState<{ x: number; y: number }>({
    x: 0,
    y: 0
  });
  const snapHudTimerRef = useRef<number | null>(null);
  const snapMinutes = SNAP_OPTIONS[snapIndex];
  const snapMinutesRef = useRef<number>(snapMinutes);
  snapMinutesRef.current = snapMinutes;
  const isVi = data.settings.language === 'vi';
  const [activeHighlight, setActiveHighlight] = useState<string | null>(null);
  const [settledHighlight, setSettledHighlight] = useState<string | null>(null);

  useEffect(() => {
    if (!highlightedDate) return;
    setActiveHighlight(highlightedDate);
    setSettledHighlight(null);
    const id = window.setTimeout(() => {
      setActiveHighlight(null);
      setSettledHighlight(highlightedDate);
      onClearHighlight?.();
    }, 2250);
    return () => window.clearTimeout(id);
  }, [highlightedDate]);

  const snapTo30 = (totalMin: number, mode: 'floor' | 'round' = 'floor') =>
    snapToStep(totalMin, snapMinutesRef.current, mode);

  useEffect(() => {
    const el = scheduleContainerRef.current;
    if (!el) return;
    const handleWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const dir = e.deltaY < 0 ? 1 : -1;
      setSnapIndex((prev) =>
        Math.max(0, Math.min(SNAP_OPTIONS.length - 1, prev + dir))
      );
      const hudW = 190;
      const hudH = 88;
      setSnapHudPos({
        x: Math.min(window.innerWidth - hudW - 12, Math.max(12, e.clientX + 16)),
        y: Math.min(window.innerHeight - hudH - 12, Math.max(12, e.clientY + 16))
      });
      setSnapHudVisible(true);
      if (snapHudTimerRef.current) {
        window.clearTimeout(snapHudTimerRef.current);
      }
      snapHudTimerRef.current = window.setTimeout(() => {
        setSnapHudVisible(false);
      }, 1200);
    };
    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => {
      el.removeEventListener('wheel', handleWheel);
      if (snapHudTimerRef.current) {
        window.clearTimeout(snapHudTimerRef.current);
      }
    };
  }, []);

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
      const step = snapMinutesRef.current;
      setDragSelection((prev) => {
        if (!prev) return null;
        let startMin = Math.min(prev.anchorMin, prev.currentMin);
        let endMin = Math.max(prev.anchorMin, prev.currentMin);
        if (endMin - startMin < step) {
          endMin = Math.min(TOTAL_MINUTES, startMin + step);
          if (endMin - startMin < step) {
            startMin = Math.max(0, TOTAL_MINUTES - step);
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
          const step = snapMinutesRef.current;
          const nextStart = Math.max(
            0,
            Math.min(prev.initialEndMin - step, snapTo30(pointerMin, 'round'))
          );
          return {
            ...prev,
            currentStartMin: nextStart,
            moved: prev.moved || nextStart !== prev.initialStartMin
          };
        }
        const step = snapMinutesRef.current;
        const nextEnd = Math.max(
          prev.initialStartMin + step,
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
    if (endMin - startMin < snapMinutes) {
      endMin = Math.min(TOTAL_MINUTES, startMin + snapMinutes);
      if (endMin - startMin < snapMinutes) {
        startMin = Math.max(0, TOTAL_MINUTES - snapMinutes);
      }
    }
    return {
      date: dragSelection.date,
      startMin,
      endMin,
      label: `${minutesToTime(startMin)}–${minutesToTime(endMin >= TOTAL_MINUTES ? TOTAL_MINUTES - 1 : endMin)}`
    };
  }, [dragSelection, snapMinutes]);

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
        (data.breaks ?? []).filter((bp) => isDateInBreak(bp, d))
      );
    }
    return map;
  }, [data.breaks, weekDays]);

  const holidaysByDate = useMemo(() => {
    const map = new Map<string, ReturnType<typeof getHolidaysOnDate>>();
    const showIntl = data.settings.showInternationalHolidays ?? true;
    for (const d of weekDays) {
      map.set(
        d,
        getHolidaysOnDate(d, data.customHolidays, showIntl, data.settings.language)
      );
    }
    return map;
  }, [
    weekDays,
    data.customHolidays,
    data.settings.showInternationalHolidays,
    data.settings.language
  ]);

  const hasAnyAllDayOrBreak = useMemo(() => {
    for (const d of weekDays) {
      if ((allDayByDate.get(d)?.length ?? 0) > 0) return true;
      if ((breaksByDate.get(d)?.length ?? 0) > 0) return true;
      if ((holidaysByDate.get(d)?.length ?? 0) > 0) return true;
    }
    return false;
  }, [weekDays, allDayByDate, breaksByDate, holidaysByDate]);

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
    <div
      ref={scheduleContainerRef}
      className="relative space-y-3 w-full pr-14 flex flex-col flex-1 min-h-0 overflow-hidden"
    >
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

          <DatePicker
            size="sm"
            value={selectedDate}
            onChange={(val) => {
              if (val) onChangeDate(val);
            }}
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
      <div className="surface-card rounded-none overflow-hidden flex flex-col flex-1 min-h-0 animate-card-in">
        {/* 7-Day Column Headers */}
        <div
          className="flex border-b shrink-0"
          style={{
            borderColor: 'var(--border-subtle)',
            backgroundColor: 'var(--bg-elevated)'
          }}
        >
          <div className="w-16 shrink-0" />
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
                  className="relative py-2 px-1 flex flex-col items-center gap-0.5 border-l transition-colors hover:bg-[var(--bg-hover)]"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    backgroundColor: isToday ? 'var(--accent-soft)' : undefined
                  }}
                >
                  {activeHighlight === dateStr && (
                    <div
                      key={`hl-hdr-${dateStr}`}
                      className="pointer-events-none absolute inset-0 z-20 animate-target-fade border-b-0"
                    />
                  )}
                  {activeHighlight !== dateStr && settledHighlight === dateStr && (
                    <div className="pointer-events-none absolute inset-0 z-20 target-column-settled border-b-0" />
                  )}
                  <span
                    className="ui-meta font-semibold uppercase tracking-wider"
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
            className="w-16 shrink-0 flex items-center justify-center whitespace-nowrap ui-micro font-semibold uppercase"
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
              const dayHolidays = holidaysByDate.get(dateStr) ?? [];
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
                  {dayHolidays.map((hol) => (
                    <div
                      key={hol.id}
                      className="flex items-center gap-1 px-1.5 py-0.5 rounded ui-meta font-semibold truncate"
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

                  {dayBreaks.map((bp) => (
                    <div
                      key={bp.id}
                      className="flex items-center gap-1 px-1.5 py-0.5 rounded ui-meta font-semibold truncate"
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
                        onContextMenu={(e) => openTaskContextMenu(e, task)}
                        className="flex items-center justify-between gap-1 px-1.5 py-0.5 rounded ui-meta font-semibold cursor-pointer border-l-2 hover:brightness-95"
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
        <div className="flex-1 min-h-0 overflow-hidden flex py-1.5">
          {/* Left Time Axis */}
          <div className="w-16 shrink-0 relative select-none h-full">
            {HOURS.map((hour) => (
              <div
                key={hour}
                className="absolute right-2 ui-micro tabular-num font-medium -translate-y-1/2"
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
                      currentMin: Math.min(TOTAL_MINUTES, startSnapped + snapMinutes)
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
                        className="absolute inset-x-0 h-0 z-10 pointer-events-none flex items-center"
                        style={{ top: `${(colHoverMin / TOTAL_MINUTES) * 100}%` }}
                      >
                        <span
                          className="ml-1 ui-micro tabular-num font-semibold px-1 rounded border leading-tight"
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

                  {/* Target highlight overlay when jumping from Overall Calendar (Shift + Click) */}
                  {activeHighlight === dateStr && (
                    <div
                      key={`hl-col-${dateStr}`}
                      className="pointer-events-none absolute inset-0 z-40 animate-target-fade border-t-0"
                    />
                  )}
                  {activeHighlight !== dateStr && settledHighlight === dateStr && (
                    <div className="pointer-events-none absolute inset-0 z-20 target-column-settled border-t-0" />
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
                      <span className="ui-meta font-bold tabular-num truncate">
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
                      <span className="ui-meta font-bold tabular-num truncate">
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
                        onContextMenu={(e) => openTaskContextMenu(e, task)}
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
                              className={`ui-meta font-bold truncate ${
                                isDone ? 'line-through' : ''
                              }`}
                            >
                              {task.title}
                            </span>
                          </div>
                          {endMin - startMin >= 60 && (
                            <div
                              className="ui-micro tabular-num truncate"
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

      {/* Smooth Rotating Snap-Unit Dial HUD (follows bottom-right of cursor) */}
      <div
        className={`pointer-events-none fixed z-50 transition-opacity duration-200 ease-out ${
          snapHudVisible
            ? 'opacity-100 scale-100'
            : 'opacity-0 scale-90'
        }`}
        style={{
          left: snapHudPos.x,
          top: snapHudPos.y,
          transitionProperty: 'opacity, transform, left, top',
          transitionDuration: '180ms'
        }}
      >
        <div
          className="surface-card rounded-2xl px-4 py-3 flex items-center gap-3.5 shadow-2xl"
          style={{
            borderColor: 'var(--accent-border)',
            backdropFilter: 'blur(12px)'
          }}
        >
          {/* Rotating radial dial */}
          <div className="relative w-14 h-14 shrink-0 flex items-center justify-center">
            <svg
              viewBox="0 0 64 64"
              className="w-14 h-14 transition-transform duration-300 ease-out"
              style={{
                transform: `rotate(${(snapIndex / (SNAP_OPTIONS.length - 1)) * 240 - 120}deg)`
              }}
            >
              <circle
                cx="32"
                cy="32"
                r="26"
                fill="none"
                stroke="var(--border-strong)"
                strokeWidth="2.5"
                strokeDasharray="3 5"
              />
              <circle
                cx="32"
                cy="32"
                r="19"
                fill="var(--accent-soft)"
                stroke="var(--accent)"
                strokeWidth="1.5"
              />
              <line
                x1="32"
                y1="32"
                x2="32"
                y2="11"
                stroke="var(--accent)"
                strokeWidth="2.5"
                strokeLinecap="round"
              />
              <circle cx="32" cy="32" r="3.5" fill="var(--accent)" />
            </svg>
          </div>

          {/* Rolling vertical wheel strip */}
          <div className="flex flex-col min-w-[78px]">
            <span
              className="ui-micro uppercase tracking-wider font-semibold"
              style={{ color: 'var(--text-muted)' }}
            >
              Ctrl + Wheel
            </span>
            <div className="relative h-7 overflow-hidden">
              <div
                className="transition-transform duration-200 ease-out"
                style={{
                  transform: `translateY(${-snapIndex * 28}px)`
                }}
              >
                {SNAP_OPTIONS.map((opt) => (
                  <div
                    key={opt}
                    className="h-7 flex items-center font-display font-bold text-lg tabular-num leading-none"
                    style={{
                      color:
                        opt === snapMinutes
                          ? 'var(--accent)'
                          : 'var(--text-muted)'
                    }}
                  >
                    {formatSnapUnit(opt, isVi)}
                  </div>
                ))}
              </div>
            </div>
            <div className="flex items-center gap-1 mt-1">
              {SNAP_OPTIONS.map((opt, idx) => (
                <span
                  key={opt}
                  className="h-1 rounded-full transition-all duration-200"
                  style={{
                    width: idx === snapIndex ? '14px' : '5px',
                    backgroundColor:
                      idx === snapIndex
                        ? 'var(--accent)'
                        : 'var(--border-strong)'
                  }}
                />
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Right-click context menu for Day Tasks & Tracker Time */}
      {contextMenu &&
        (() => {
          const task = contextMenu.task;
          const notifyOn =
            task.notifyEnabled !== undefined
              ? task.notifyEnabled
              : data.settings.reminder.taskNotificationsEnabled !== false;
          const swatch = (PALETTES[task.palette] ?? PALETTES.sage).swatch;

          return createPortal(
            <div
              ref={contextMenuRef}
              onClick={(e) => e.stopPropagation()}
              onContextMenu={(e) => e.preventDefault()}
              className="fixed z-[130] w-[210px] surface-card rounded-xl p-1.5 shadow-2xl animate-popover-in space-y-0.5"
              style={{
                top: contextMenu.y,
                left: contextMenu.x,
                border: 'var(--border-w) solid var(--border-subtle)'
              }}
            >
              <div
                className="px-2.5 py-1.5 mb-0.5 border-b flex items-center gap-2 min-w-0"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: swatch }}
                />
                <span className="ui-meta font-bold truncate">{task.title}</span>
              </div>

              <button
                type="button"
                onClick={async () => {
                  setContextMenu(null);
                  await onToggleDayTask(task);
                }}
                className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg ui-label font-medium hover:bg-[var(--bg-hover)] text-left transition-colors"
              >
                <Check className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                <span>
                  {task.completed
                    ? t('schedule.markIncomplete')
                    : t('schedule.markDone')}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setContextMenu(null);
                  onEditDayTask(task);
                }}
                className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg ui-label font-medium hover:bg-[var(--bg-hover)] text-left transition-colors"
              >
                <Pencil className="w-3.5 h-3.5" style={{ color: 'var(--text-muted)' }} />
                <span>{t('common.edit')}</span>
              </button>

              {!task.allDay && (
                <button
                  type="button"
                  onClick={async () => {
                    setContextMenu(null);
                    await onUpdateDayTask({
                      ...task,
                      notifyEnabled: !notifyOn
                    });
                  }}
                  className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg ui-label font-medium hover:bg-[var(--bg-hover)] text-left transition-colors"
                >
                  {notifyOn ? (
                    <BellOff className="w-3.5 h-3.5" style={{ color: 'var(--text-muted)' }} />
                  ) : (
                    <Bell className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                  )}
                  <span>
                    {notifyOn
                      ? t('schedule.muteTaskNotify')
                      : t('schedule.unmuteTaskNotify')}
                  </span>
                </button>
              )}

              {!task.allDay && (
                <button
                  type="button"
                  onClick={async () => {
                    setContextMenu(null);
                    await onUpdateDayTask({
                      ...task,
                      allDay: true,
                      startTime: undefined,
                      endTime: undefined
                    });
                  }}
                  className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg ui-label font-medium hover:bg-[var(--bg-hover)] text-left transition-colors"
                >
                  <Copy className="w-3.5 h-3.5" style={{ color: 'var(--text-muted)' }} />
                  <span>{t('schedule.moveToAllDay')}</span>
                </button>
              )}

              {!task.trackerId && (
                <button
                  type="button"
                  onClick={async () => {
                    setContextMenu(null);
                    await onCreateDayTask({
                      date: addDays(task.date, 1),
                      title: task.title,
                      note: task.note,
                      startTime: task.startTime,
                      endTime: task.endTime,
                      allDay: task.allDay,
                      completed: false,
                      palette: task.palette,
                      notifyEnabled: task.notifyEnabled,
                      notifyLeadMinutes: task.notifyLeadMinutes,
                      notifySoundMode: task.notifySoundMode
                    });
                  }}
                  className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg ui-label font-medium hover:bg-[var(--bg-hover)] text-left transition-colors"
                >
                  <ArrowRight className="w-3.5 h-3.5" style={{ color: 'var(--text-muted)' }} />
                  <span>{t('schedule.duplicateNextDay')}</span>
                </button>
              )}

              {onDeleteDayTask && (
                <>
                  <div
                    className="my-1 border-t"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      setContextMenu(null);
                      await onDeleteDayTask(task.id);
                    }}
                    className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg ui-label font-medium text-rose-500 hover:bg-rose-500/10 text-left transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{t('common.delete')}</span>
                  </button>
                </>
              )}
            </div>,
            document.body
          );
        })()}
    </div>
  );
};
