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
  RotateCcw,
  Sparkles,
  Star,
  Target,
  Trash2
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
  addDays,
  formatLocalDate,
  getTodayString,
  indexDayTasksByDate,
  isTrackerActiveOnDate,
  isTrackerDueOnDate,
  parseLocalDate,
  startOfWeek
} from '../../../shared/aggregations';
import {
  computeDayWorkload,
  formatHoursCompact
} from '../../../shared/burnoutUtils';
import { getHolidaysOnDate, isDateInBreak } from '../../../shared/holidays';
import { PALETTES } from '../../../shared/palettes';
import {
  layoutOverlappingEvents,
  type PositionedEvent
} from '../../../shared/scheduleLayout';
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
  onFocusTask?: (task: DayTask) => void;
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
  onFocusTask,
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
    const menuW = 240;
    const menuH = 260;
    const margin = 8;
    const x = Math.min(Math.max(margin, e.clientX), window.innerWidth - menuW - margin);
    const y = Math.min(Math.max(margin, e.clientY), window.innerHeight - menuH - margin);
    setContextMenu({ task, x, y });
  };
  const [hoveredNoteTip, setHoveredNoteTip] = useState<{
    title: string;
    timeLabel: string;
    note: string;
    x: number;
    y: number;
  } | null>(null);
  const [weekSlideDir, setWeekSlideDir] = useState<'left' | 'right' | null>(null);
  const prevWeekKeyRef = useRef<string>('');
  const today = getTodayString();
  const [nowMinutes, setNowMinutes] = useState<number>(() => {
    const d = new Date();
    return d.getHours() * 60 + d.getMinutes();
  });

  const weekGridRef = useRef<HTMLDivElement | null>(null);
  const scheduleContainerRef = useRef<HTMLDivElement | null>(null);
  const [drumStep, setDrumStep] = useState<number>(DEFAULT_SNAP_INDEX);
  const snapIndex =
    ((drumStep % SNAP_OPTIONS.length) + SNAP_OPTIONS.length) %
    SNAP_OPTIONS.length;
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
  const [highlightTarget, setHighlightTarget] = useState<{
    date: string;
    phase: 'peak' | 'fading' | 'settled';
  } | null>(null);

  useEffect(() => {
    if (!highlightedDate) return;
    setHighlightTarget({ date: highlightedDate, phase: 'peak' });
    let fadeTimer = 0;
    let settleTimer = 0;
    const raf1 = window.requestAnimationFrame(() => {
      fadeTimer = window.setTimeout(() => {
        setHighlightTarget((cur) =>
          cur && cur.date === highlightedDate ? { ...cur, phase: 'fading' } : cur
        );
      }, 320);
      settleTimer = window.setTimeout(() => {
        setHighlightTarget((cur) =>
          cur && cur.date === highlightedDate ? { ...cur, phase: 'settled' } : cur
        );
        onClearHighlight?.();
      }, 1950);
    });
    return () => {
      window.cancelAnimationFrame(raf1);
      window.clearTimeout(fadeTimer);
      window.clearTimeout(settleTimer);
    };
  }, [highlightedDate]);

  const snapTo30 = (totalMin: number, mode: 'floor' | 'round' = 'floor') =>
    snapToStep(totalMin, snapMinutesRef.current, mode);

  useEffect(() => {
    const el = scheduleContainerRef.current;
    if (!el) return;
    const handleWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      // Infinite vertical circular drum step (wraps 60m <-> 5m smoothly without rewinding)
      const dir = e.deltaY < 0 ? 1 : -1;
      setDrumStep((prev) => prev + dir);
      const hudW = 72;
      const hudH = 116;
      setSnapHudPos({
        x: Math.min(window.innerWidth - hudW - 12, Math.max(12, e.clientX + 18)),
        y: Math.min(window.innerHeight - hudH - 12, Math.max(12, e.clientY + 12))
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

  const dayTasksInWeek = useMemo(() => {
    const byDate = indexDayTasksByDate(data.dayTasks ?? []);
    const out: DayTask[] = [];
    for (const d of weekDays) {
      const list = byDate.get(d);
      if (list) out.push(...list);
    }
    return out;
  }, [data.dayTasks, weekDays]);

  const weekKey = weekDays[0] ?? selectedDate;
  useEffect(() => {
    if (prevWeekKeyRef.current && prevWeekKeyRef.current !== weekKey) {
      setWeekSlideDir(weekKey > prevWeekKeyRef.current ? 'right' : 'left');
    }
    prevWeekKeyRef.current = weekKey;
  }, [weekKey]);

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
      const tetrisEnabled = data.settings.tetrisOverlapLayout !== false;
      map.set(d, layoutOverlappingEvents(items, tetrisEnabled));
    }
    return map;
  }, [dayTasksInWeek, weekDays, eventDrag, data.settings.tetrisOverlapLayout]);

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

  const isCurrentWeek = weekDays.includes(today);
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
          <div
            key={`hdr-${weekKey}`}
            className={`flex-1 grid grid-cols-7 ${
              weekSlideDir === 'right'
                ? 'animate-slide-in-right'
                : weekSlideDir === 'left'
                ? 'animate-slide-in-left'
                : ''
            }`}
          >
            {weekDays.map((dateStr, idx) => {
              const isToday = dateStr === today;
              const isSelected = dateStr === selectedDate;
              const dayNum = Number(dateStr.slice(8));
              const showLoad = data.settings.burnoutIndicatorEnabled !== false;
              const dayCapMin = (data.settings.dailyWorkloadLimitHours ?? 8) * 60;
              const dayLoad = showLoad
                ? computeDayWorkload(
                    dateStr,
                    dayTasksInWeek.filter((dt) => dt.date === dateStr),
                    [],
                    false,
                    isToday,
                    (data.completedWorkLogs ?? []).filter(
                      (wl) => wl.date === dateStr
                    )
                  )
                : null;
              const isOver = Boolean(dayLoad && dayLoad.mergedMinutes > dayCapMin * 1.15);
              const isHeavy = Boolean(
                dayLoad &&
                  !isOver &&
                  dayLoad.mergedMinutes >= dayCapMin * 0.95
              );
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
                  {highlightTarget && highlightTarget.date === dateStr && (
                    <div
                      className="pointer-events-none absolute inset-0 z-20"
                      style={{
                        borderTop:
                          highlightTarget.phase === 'peak'
                            ? '2px solid var(--accent)'
                            : '1.5px dashed var(--accent)',
                        borderLeft:
                          highlightTarget.phase === 'peak'
                            ? '2px solid var(--accent)'
                            : '1.5px dashed var(--accent)',
                        borderRight:
                          highlightTarget.phase === 'peak'
                            ? '2px solid var(--accent)'
                            : '1.5px dashed var(--accent)',
                        borderBottom: 'none',
                        backgroundColor:
                          highlightTarget.phase === 'peak'
                            ? 'var(--accent-soft)'
                            : 'transparent',
                        boxShadow:
                          highlightTarget.phase === 'peak'
                            ? 'inset 0 0 14px var(--accent-glow)'
                            : 'none',
                        opacity: highlightTarget.phase === 'peak' ? 1 : 0.8,
                        transition:
                          highlightTarget.phase === 'fading'
                            ? 'background-color 1500ms ease-out, box-shadow 1500ms ease-out, opacity 1500ms ease-out'
                            : 'none'
                      }}
                    />
                  )}
                  <span
                    className="ui-meta font-semibold uppercase tracking-wider"
                    style={{
                      color: isToday ? 'var(--accent)' : 'var(--text-muted)'
                    }}
                  >
                    {weekdayLabels[idx]}
                  </span>
                  <div className="flex items-center gap-1">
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
                    {dayLoad && dayLoad.mergedMinutes > 0 && (
                      <span
                        className="px-1.5 py-0.5 rounded-md ui-micro tabular-num font-semibold leading-none"
                        style={{
                          backgroundColor: isOver
                            ? 'rgba(244, 63, 94, 0.16)'
                            : isHeavy
                              ? 'rgba(245, 158, 11, 0.16)'
                              : 'var(--bg-elevated)',
                          color: isOver
                            ? '#f43f5e'
                            : isHeavy
                              ? '#f59e0b'
                              : 'var(--text-muted)'
                        }}
                        title={t('workload.mergedHoursTooltip', {
                          hours: formatHoursCompact(dayLoad.mergedMinutes),
                          limit: `${data.settings.dailyWorkloadLimitHours ?? 8}h`
                        })}
                      >
                        {formatHoursCompact(dayLoad.mergedMinutes)}
                      </span>
                    )}
                  </div>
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

                  {/* Target highlight overlay when jumping from Overall Calendar (Shift + Click) — Windows-safe */}
                  {highlightTarget && highlightTarget.date === dateStr && (
                    <div
                      className="pointer-events-none absolute inset-0 z-40"
                      style={{
                        borderTop: 'none',
                        borderLeft:
                          highlightTarget.phase === 'peak'
                            ? '2px solid var(--accent)'
                            : '1.5px dashed var(--accent)',
                        borderRight:
                          highlightTarget.phase === 'peak'
                            ? '2px solid var(--accent)'
                            : '1.5px dashed var(--accent)',
                        borderBottom:
                          highlightTarget.phase === 'peak'
                            ? '2px solid var(--accent)'
                            : '1.5px dashed var(--accent)',
                        backgroundColor:
                          highlightTarget.phase === 'peak'
                            ? 'var(--accent-soft)'
                            : 'transparent',
                        boxShadow:
                          highlightTarget.phase === 'peak'
                            ? 'inset 0 0 18px var(--accent-glow)'
                            : 'none',
                        opacity: highlightTarget.phase === 'peak' ? 1 : 0.8,
                        transition:
                          highlightTarget.phase === 'fading'
                            ? 'background-color 1500ms ease-out, box-shadow 1500ms ease-out, opacity 1500ms ease-out'
                            : 'none'
                      }}
                    />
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

                  {/* Timed Events (Interlocking Tetris blocks when overlapping) */}
                  {events.map((ev) => {
                    const {
                      task,
                      startMin,
                      endMin,
                      totalCols,
                      bboxLeftPct,
                      bboxWidthPct,
                      isTetris,
                      slices,
                      polygonCss,
                      labelBox,
                      topHandle,
                      bottomHandle
                    } = ev;
                    const topPct = (startMin / TOTAL_MINUTES) * 100;
                    const heightPct = Math.max(
                      3.2,
                      ((endMin - startMin) / TOTAL_MINUTES) * 100
                    );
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

                    const durationMin = endMin - startMin;
                    const labelDurationMin = isTetris
                      ? (labelBox.heightPct / 100) * durationMin
                      : durationMin;
                    const labelIsFullWidth = isTetris
                      ? (labelBox.widthPct / 100) * bboxWidthPct >= 95
                      : totalCols === 1;
                    const showInlineNote = Boolean(
                      task.note &&
                        (labelDurationMin >= 90 ||
                          (labelDurationMin >= 60 && labelIsFullWidth))
                    );
                    const needsHoverNote = Boolean(task.note && !showInlineNote);

                    const eventContent = (
                      <>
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
                          {labelDurationMin >= 45 && (
                            <div
                              className="ui-micro tabular-num truncate"
                              style={{ color: 'var(--text-secondary)' }}
                            >
                              {timeLabel}
                            </div>
                          )}
                          {showInlineNote && task.note && (
                            <div
                              className={`ui-micro italic mt-0.5 ${
                                labelDurationMin >= 110
                                  ? 'line-clamp-2'
                                  : 'truncate'
                              }`}
                              style={{
                                color: 'var(--text-secondary)',
                                opacity: 0.88
                              }}
                            >
                              {task.note}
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
                            backgroundColor: isDone
                              ? swatch
                              : 'var(--bg-surface)',
                            borderColor: swatch,
                            color: isDone ? '#ffffff' : 'transparent'
                          }}
                          title={t('dayTask.completed')}
                        >
                          <Check className="w-2 h-2" />
                        </button>
                      </>
                    );

                    return (
                      <div
                        key={task.id}
                        onContextMenu={(e) => openTaskContextMenu(e, task)}
                        onMouseEnter={(e) => {
                          if (!needsHoverNote || !task.note) return;
                          const rect = e.currentTarget.getBoundingClientRect();
                          const tipW = 256;
                          const gap = 10;
                          const margin = 12;
                          const fitsRight = rect.right + gap + tipW <= window.innerWidth - margin;
                          const x = fitsRight
                            ? rect.right + gap
                            : Math.max(margin, rect.left - tipW - gap);
                          const y = Math.min(
                            window.innerHeight - 120,
                            Math.max(margin, rect.top)
                          );
                          setHoveredNoteTip({
                            title: task.title,
                            timeLabel,
                            note: task.note,
                            x,
                            y
                          });
                        }}
                        onMouseLeave={() => {
                          if (hoveredNoteTip) setHoveredNoteTip(null);
                        }}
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
                        className={`group absolute transition-shadow overflow-hidden cursor-grab active:cursor-grabbing ${
                          isTetris
                            ? ''
                            : 'rounded-md px-1.5 py-0.5 border-l-[3px] flex items-start justify-between gap-1'
                        } ${
                          isBeingDragged
                            ? 'z-30 shadow-lg ring-1 ring-[var(--accent)]'
                            : 'z-10 hover:brightness-95'
                        }`}
                        style={{
                          top: `${topPct}%`,
                          height: `${heightPct}%`,
                          minHeight: '20px',
                          left: `calc(${bboxLeftPct}% + 2px)`,
                          width: `calc(${bboxWidthPct}% - 4px)`,
                          ...(isTetris
                            ? {
                                clipPath: polygonCss,
                                WebkitClipPath: polygonCss,
                                opacity: isDone ? 0.68 : 1
                              }
                            : {
                                backgroundColor: isDone
                                  ? `${swatch}1d`
                                  : `${swatch}33`,
                                borderLeftColor: swatch,
                                opacity: isDone ? 0.68 : 1
                              })
                        }}
                      >
                        {/* Tetris Rounded Slices (true 6px border-radius on every outer corner, zero stretching) */}
                        {isTetris && (
                          <div className="absolute inset-0 pointer-events-none">
                            {slices.map((s, sIdx) => {
                              const prev = slices[sIdx - 1];
                              const next = slices[sIdx + 1];
                              const r = '6px';
                              const tl = !prev || s.relLeftPct < prev.relLeftPct ? r : '0px';
                              const tr = !prev || s.relRightPct > prev.relRightPct ? r : '0px';
                              const bl = !next || s.relLeftPct < next.relLeftPct ? r : '0px';
                              const br = !next || s.relRightPct > next.relRightPct ? r : '0px';
                              const insetLeft = s.leftCol > 0 ? 1 : 0;
                              const insetRight = s.rightCol < totalCols ? 1 : 0;

                              return (
                                <div
                                  key={sIdx}
                                  className="absolute"
                                  style={{
                                    left: insetLeft
                                      ? `calc(${s.relLeftPct}% + ${insetLeft}px)`
                                      : `${s.relLeftPct}%`,
                                    right: insetRight
                                      ? `calc(${100 - s.relRightPct}% + ${insetRight}px)`
                                      : `${100 - s.relRightPct}%`,
                                    top: `${s.relTopPct}%`,
                                    bottom: `${100 - s.relBottomPct}%`,
                                    backgroundColor: isDone
                                      ? `${swatch}1d`
                                      : `${swatch}33`,
                                    borderLeft: `3px solid ${swatch}`,
                                    borderRadius: `${tl} ${tr} ${br} ${bl}`
                                  }}
                                />
                              );
                            })}
                          </div>
                        )}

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
                          className="absolute top-0 h-1.5 z-20 cursor-ns-resize hover:bg-black/15 dark:hover:bg-white/20"
                          style={{
                            left: `${topHandle.leftPct}%`,
                            width: `${topHandle.widthPct}%`
                          }}
                        />

                        {isTetris ? (
                          <div
                            className="absolute z-10 flex items-start justify-between gap-1 overflow-hidden pl-2 pr-1.5 py-0.5"
                            style={{
                              left: `${labelBox.leftPct}%`,
                              width: `${labelBox.widthPct}%`,
                              top: `${labelBox.topPct}%`,
                              height: `${labelBox.heightPct}%`
                            }}
                          >
                            {eventContent}
                          </div>
                        ) : (
                          eventContent
                        )}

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
                          className="absolute bottom-0 h-1.5 z-20 cursor-ns-resize hover:bg-black/15 dark:hover:bg-white/20"
                          style={{
                            left: `${bottomHandle.leftPct}%`,
                            width: `${bottomHandle.widthPct}%`
                          }}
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

      {/* 3D Vertical Rotating Drum HUD for Ctrl + Scroll (transparent front-facing cylinder) */}
      <div
        className={`pointer-events-none fixed z-50 transition-all duration-200 ease-out ${
          snapHudVisible
            ? 'opacity-100 scale-100'
            : 'opacity-0 scale-90'
        }`}
        style={{
          left: snapHudPos.x,
          top: snapHudPos.y
        }}
      >
        <div
          className="relative w-[72px] h-[116px] overflow-hidden flex items-center justify-center"
          style={{
            perspective: '220px',
            maskImage:
              'linear-gradient(to bottom, transparent 0%, black 18%, black 82%, transparent 100%)',
            WebkitMaskImage:
              'linear-gradient(to bottom, transparent 0%, black 18%, black 82%, transparent 100%)'
          }}
        >
          {/* 14-face 3D Rotating Drum (2x SNAP_OPTIONS so ±3 units stay in front hemisphere with infinite wrap) */}
          {(() => {
            const faceCount = SNAP_OPTIONS.length * 2;
            const stepDeg = 360 / faceCount;
            const activeFace = ((drumStep % faceCount) + faceCount) % faceCount;
            return (
              <div
                className="relative w-full h-6 transition-transform duration-200"
                style={{
                  transformStyle: 'preserve-3d',
                  transform: `rotateX(${drumStep * stepDeg}deg)`,
                  transitionTimingFunction: 'var(--ease-smooth)'
                }}
              >
                {Array.from({ length: faceCount }, (_, faceIdx) => {
                  const opt = SNAP_OPTIONS[faceIdx % SNAP_OPTIONS.length];
                  const faceAngle = -faceIdx * stepDeg;
                  const rawDist = Math.abs(faceIdx - activeFace);
                  const circDist = Math.min(rawDist, faceCount - rawDist);
                  const faceOpacity =
                    circDist === 0
                      ? 1
                      : circDist === 1
                      ? 0.62
                      : circDist === 2
                      ? 0.32
                      : circDist === 3
                      ? 0.14
                      : 0;
                  const faceScale =
                    circDist === 0
                      ? 1.06
                      : circDist === 1
                      ? 0.82
                      : circDist === 2
                      ? 0.64
                      : 0.5;

                  return (
                    <div
                      key={faceIdx}
                      className="absolute inset-0 flex items-center justify-center font-display font-bold tabular-num select-none"
                      style={{
                        transform: `rotateX(${faceAngle}deg) translateZ(56px) scale(${faceScale})`,
                        backfaceVisibility: 'hidden',
                        WebkitBackfaceVisibility: 'hidden',
                        opacity: faceOpacity,
                        fontSize: '0.875rem',
                        color:
                          circDist === 0
                            ? 'var(--accent)'
                            : 'var(--text-primary)',
                        textShadow:
                          circDist === 0
                            ? '0 2px 10px rgba(0,0,0,0.35)'
                            : '0 1px 6px rgba(0,0,0,0.25)',
                        transition:
                          'opacity 180ms ease, color 180ms ease'
                      }}
                    >
                      {formatSnapUnit(opt, isVi)}
                    </div>
                  );
                })}
              </div>
            );
          })()}
        </div>
      </div>

      {/* Hover note tooltip for compact scheduled task blocks */}
      {hoveredNoteTip &&
        createPortal(
          <div
            className="fixed z-[125] pointer-events-none w-64 p-2.5 rounded-xl surface-card shadow-xl animate-popover-in space-y-1"
            style={{
              left: hoveredNoteTip.x,
              top: hoveredNoteTip.y,
              border: 'var(--border-w) solid var(--border-strong)'
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="ui-label font-bold truncate">{hoveredNoteTip.title}</span>
              <span
                className="ui-micro tabular-num shrink-0"
                style={{ color: 'var(--text-muted)' }}
              >
                {hoveredNoteTip.timeLabel}
              </span>
            </div>
            <p
              className="ui-meta whitespace-pre-wrap break-words"
              style={{ color: 'var(--text-secondary)' }}
            >
              {hoveredNoteTip.note}
            </p>
          </div>,
          document.body
        )}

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
              className="fixed z-[130] w-[240px] surface-card rounded-xl p-1.5 shadow-2xl animate-popover-in space-y-0.5"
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

              {onFocusTask && (
                <button
                  type="button"
                  onClick={() => {
                    setContextMenu(null);
                    onFocusTask(task);
                  }}
                  className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg ui-label font-medium hover:bg-[var(--bg-hover)] text-left transition-colors"
                >
                  <Target className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                  <span>{t('focus.action')}</span>
                </button>
              )}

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
                      previousStartTime: task.startTime,
                      previousEndTime: task.endTime,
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

              {task.allDay && task.previousStartTime && (
                <button
                  type="button"
                  onClick={async () => {
                    setContextMenu(null);
                    await onUpdateDayTask({
                      ...task,
                      allDay: false,
                      startTime: task.previousStartTime,
                      endTime: task.previousEndTime,
                      previousStartTime: undefined,
                      previousEndTime: undefined
                    });
                  }}
                  className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg ui-label font-medium hover:bg-[var(--bg-hover)] text-left transition-colors"
                >
                  <RotateCcw className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                  <span className="truncate">
                    {t('schedule.restorePreviousTime', {
                      time: task.previousEndTime
                        ? `${task.previousStartTime}–${task.previousEndTime}`
                        : task.previousStartTime
                    })}
                  </span>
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
