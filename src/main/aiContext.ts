import {
  addDays,
  calculateTrackerStats,
  getTrackerActiveSegments,
  isTrackerDueOnDate,
  isTrackerEnded,
  parseLocalDate
} from '../shared/aggregations';
import {
  getBreakSegments,
  getHolidaysInRange,
  isDateInBreak
} from '../shared/holidays';
import { entryKey } from '../shared/types';
import type { AiPromptContext, AppData, BreakSegment } from '../shared/types';

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function truncateNote(note?: string, maxLen = 120): string | undefined {
  if (!note) return undefined;
  const trimmed = note.trim();
  if (!trimmed) return undefined;
  return trimmed.length > maxLen ? `${trimmed.slice(0, maxLen - 1)}…` : trimmed;
}

function toMinutes(hhmm?: string): number | null {
  if (!hhmm || !/^\d{2}:\d{2}$/.test(hhmm)) return null;
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

export interface RichAiContext {
  today: string;
  todayDayOfWeek: string;
  selectedDate: string;
  selectedDayOfWeek: string;
  activePage: string;
  focusedTracker: { id: string; name: string } | null;
  profile: {
    displayName: string;
    bio: string;
    accentColor: string;
  };
  settings: {
    language: string;
    theme: string;
    zoom: number;
    weekStart: number;
    defaultView: string;
    showCalendarDots: boolean;
    reminder: {
      enabled: boolean;
      time: string;
      daysOfWeek: number[];
      onlyIfIncomplete: boolean;
      minimizeToTray: boolean;
    };
  };
  trackers: Array<{
    id: string;
    name: string;
    description?: string;
    mode: string;
    unit?: string;
    activeDays: number[];
    startDate: string;
    endDate: string | null;
    activeSegments: Array<{ from: string; to: string | null; label?: string }>;
    pausedRanges?: Array<{ from: string; to: string; breakId?: string }>;
    palette: string;
    weeklyTarget: number | null;
    monthlyTarget: number | null;
    ended: boolean;
    dueToday: boolean;
    loggedToday: boolean;
    todayValue: number;
    todayNote?: string;
    stats: {
      currentStreak: number;
      longestStreak: number;
      yearCompletionRate: number;
      allTimeTotal: number;
    };
  }>;
  compressedTrackerSchedules: Array<{
    trackerId: string;
    trackerName: string;
    timeSlot: string;
    count: number;
    firstDate: string;
    lastDate: string;
    sampleDates: string[];
  }>;
  agenda14Days: Array<{
    date: string;
    day: string;
    breaks?: string[];
    tasks: Array<{
      id: string;
      title: string;
      time: string;
      trackerId?: string;
      completed: boolean;
      note?: string;
    }>;
    unscheduledDueTrackers?: string[];
  }>;
  recentEntries14Days: Array<{
    trackerId: string;
    trackerName: string;
    date: string;
    value: number;
    note?: string;
  }>;
  dayTasksLookup: Array<{
    id: string;
    date: string;
    title: string;
    trackerId?: string;
    allDay?: boolean;
    startTime?: string;
    endTime?: string;
    completed: boolean;
    note?: string;
  }>;
  breaks: Array<{
    id: string;
    name: string;
    from: string;
    to: string;
    segments: BreakSegment[];
    trackerIds: string[];
    trackerNames: string[];
    note?: string;
  }>;
  customHolidays: Array<{
    id: string;
    name: string;
    date: string;
    annual: boolean;
    note?: string;
  }>;
  holidays14Days: Array<{
    name: string;
    date: string;
    kind: 'international' | 'custom';
  }>;
  healthSummary: {
    timeConflicts: Array<{
      date: string;
      taskA: { id: string; title: string; time: string };
      taskB: { id: string; title: string; time: string };
    }>;
    overdueStandaloneTasks: Array<{
      id: string;
      date: string;
      title: string;
      time: string;
    }>;
    expiringSoonTrackers: Array<{
      id: string;
      name: string;
      endDate: string;
    }>;
    endedTrackers: Array<{
      id: string;
      name: string;
      endDate: string;
    }>;
    weekStats: Array<{
      trackerId: string;
      trackerName: string;
      loggedLast7Days: number;
      dueLast7Days: number;
    }>;
  };
}

export function buildRichAiContext(
  data: AppData,
  todayStr: string,
  context?: AiPromptContext
): RichAiContext {
  const todayDayOfWeek = DAY_NAMES[parseLocalDate(todayStr).getDay()];
  const selectedDate = context?.selectedDate || todayStr;
  const selectedDayOfWeek = DAY_NAMES[parseLocalDate(selectedDate).getDay()];
  const year = Number(todayStr.slice(0, 4)) || new Date().getFullYear();

  const nonArchivedTrackers = data.trackers.filter((t) => !t.archived);
  const trackerById = new Map(nonArchivedTrackers.map((t) => [t.id, t]));
  const activeTracker = context?.activeTrackerId
    ? trackerById.get(context.activeTrackerId) ?? null
    : null;

  const trackers = nonArchivedTrackers.map((t) => {
    const stats = calculateTrackerStats(data.entries, t, year, todayStr);
    const todayEntry = data.entries[entryKey(t.id, todayStr)];
    const dueToday = isTrackerDueOnDate(t, todayStr);
    const ended = isTrackerEnded(t, todayStr);
    return {
      id: t.id,
      name: t.name,
      ...(t.description ? { description: truncateNote(t.description, 100) } : {}),
      mode: t.mode,
      ...(t.unit ? { unit: t.unit } : {}),
      activeDays: t.activeDays,
      startDate: t.startDate,
      endDate: t.endDate ?? null,
      activeSegments: getTrackerActiveSegments(t),
      ...(t.pausedRanges && t.pausedRanges.length > 0
        ? { pausedRanges: t.pausedRanges }
        : {}),
      palette: t.palette,
      weeklyTarget: t.weeklyTarget,
      monthlyTarget: t.monthlyTarget,
      ended,
      dueToday,
      loggedToday: Boolean(todayEntry && todayEntry.value > 0),
      todayValue: todayEntry?.value ?? 0,
      ...(todayEntry?.note ? { todayNote: truncateNote(todayEntry.note, 80) } : {}),
      stats: {
        currentStreak: stats.currentStreak,
        longestStreak: stats.longestStreak,
        yearCompletionRate: Math.round(stats.yearCompletionRate * 100),
        allTimeTotal: stats.allTimeTotal
      }
    };
  });

  // Compress repeating Tracker Time blocks by (trackerId, timeSlot)
  const slotGroups = new Map<
    string,
    { trackerId: string; timeSlot: string; dates: string[] }
  >();
  for (const dt of data.dayTasks ?? []) {
    if (!dt.trackerId) continue;
    const timeSlot = dt.allDay
      ? 'all-day'
      : `${dt.startTime ?? ''}-${dt.endTime ?? ''}`;
    const key = `${dt.trackerId}::${timeSlot}`;
    const group = slotGroups.get(key) ?? {
      trackerId: dt.trackerId,
      timeSlot,
      dates: []
    };
    group.dates.push(dt.date);
    slotGroups.set(key, group);
  }

  const compressedTrackerSchedules = Array.from(slotGroups.values())
    .map((g) => {
      const sorted = Array.from(new Set(g.dates)).sort();
      return {
        trackerId: g.trackerId,
        trackerName: trackerById.get(g.trackerId)?.name ?? g.trackerId,
        timeSlot: g.timeSlot,
        count: sorted.length,
        firstDate: sorted[0],
        lastDate: sorted[sorted.length - 1],
        sampleDates: sorted.slice(0, 12)
      };
    })
    .sort((a, b) => a.trackerName.localeCompare(b.trackerName));

  // Build 14-day upcoming agenda (today..today+13)
  const tasksByDate = new Map<string, AppData['dayTasks']>();
  for (const dt of data.dayTasks ?? []) {
    const arr = tasksByDate.get(dt.date) ?? [];
    arr.push(dt);
    tasksByDate.set(dt.date, arr);
  }

  const breaksList = data.breaks ?? [];
  const agenda14Days: RichAiContext['agenda14Days'] = [];
  for (let i = 0; i < 14; i++) {
    const d = addDays(todayStr, i);
    const day = DAY_NAMES[parseLocalDate(d).getDay()];
    const dayBreaks = breaksList
      .filter((b) => isDateInBreak(b, d))
      .map((b) => b.name);
    const dayTasks = (tasksByDate.get(d) ?? []).sort((a, b) => {
      if (a.allDay !== b.allDay) return a.allDay ? -1 : 1;
      return (a.startTime ?? '').localeCompare(b.startTime ?? '');
    });
    const scheduledTrackerIds = new Set(
      dayTasks.map((t) => t.trackerId).filter(Boolean)
    );
    const unscheduledDueTrackers = nonArchivedTrackers
      .filter((t) => isTrackerDueOnDate(t, d) && !scheduledTrackerIds.has(t.id))
      .map((t) => t.name);

    agenda14Days.push({
      date: d,
      day,
      ...(dayBreaks.length > 0 ? { breaks: dayBreaks } : {}),
      tasks: dayTasks.map((dt) => ({
        id: dt.id,
        title: dt.title,
        time: dt.allDay ? 'all-day' : `${dt.startTime ?? ''}-${dt.endTime ?? ''}`,
        ...(dt.trackerId ? { trackerId: dt.trackerId } : {}),
        completed: dt.completed,
        ...(dt.note ? { note: truncateNote(dt.note, 80) } : {})
      })),
      ...(unscheduledDueTrackers.length > 0
        ? { unscheduledDueTrackers }
        : {})
    });
  }

  // Recent contribution entries (past 14 days, up to 80 newest)
  const cutoffDate = addDays(todayStr, -13);
  const recentEntries14Days = Object.values(data.entries)
    .filter((e) => e.value > 0 && e.date >= cutoffDate && e.date <= todayStr)
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 80)
    .map((e) => ({
      trackerId: e.trackerId,
      trackerName: trackerById.get(e.trackerId)?.name ?? e.trackerId,
      date: e.date,
      value: e.value,
      ...(e.note ? { note: truncateNote(e.note, 120) } : {})
    }));

  // Day tasks lookup (prioritize standalone & upcoming tasks, cap 200)
  const dayTasksLookup = [...(data.dayTasks ?? [])]
    .sort((a, b) => {
      const aUpcoming = a.date >= todayStr ? 0 : 1;
      const bUpcoming = b.date >= todayStr ? 0 : 1;
      if (aUpcoming !== bUpcoming) return aUpcoming - bUpcoming;
      const aStandalone = a.trackerId ? 1 : 0;
      const bStandalone = b.trackerId ? 1 : 0;
      if (aStandalone !== bStandalone) return aStandalone - bStandalone;
      return a.date.localeCompare(b.date);
    })
    .slice(0, 200)
    .map((dt) => ({
      id: dt.id,
      date: dt.date,
      title: dt.title,
      ...(dt.trackerId ? { trackerId: dt.trackerId } : {}),
      ...(dt.allDay
        ? { allDay: true }
        : { startTime: dt.startTime, endTime: dt.endTime }),
      completed: dt.completed,
      ...(dt.note ? { note: truncateNote(dt.note, 80) } : {})
    }));

  const breaks = breaksList.map((b) => ({
    id: b.id,
    name: b.name,
    from: b.from,
    to: b.to,
    segments: getBreakSegments(b),
    trackerIds: b.trackerIds,
    trackerNames: b.trackerIds.map((id) => trackerById.get(id)?.name ?? id),
    ...(b.note ? { note: truncateNote(b.note, 100) } : {})
  }));

  const customHolidays = (data.customHolidays ?? []).map((h) => ({
    id: h.id,
    name: h.name,
    date: h.date,
    annual: Boolean(h.annual),
    ...(h.note ? { note: truncateNote(h.note, 80) } : {})
  }));

  const holidays14Days = getHolidaysInRange(
    todayStr,
    addDays(todayStr, 13),
    data.customHolidays,
    data.settings.showInternationalHolidays ?? true,
    data.settings.language
  ).map((h) => ({ name: h.name, date: h.date, kind: h.kind }));

  // Pre-computed System Health Summary
  const timeConflicts: RichAiContext['healthSummary']['timeConflicts'] = [];
  for (let i = 0; i < 14 && timeConflicts.length < 25; i++) {
    const d = addDays(todayStr, i);
    const timed = (tasksByDate.get(d) ?? [])
      .filter((dt) => !dt.allDay && dt.startTime && dt.endTime)
      .map((dt) => ({
        dt,
        start: toMinutes(dt.startTime),
        end: toMinutes(dt.endTime)
      }))
      .filter(
        (x): x is { dt: AppData['dayTasks'][number]; start: number; end: number } =>
          x.start !== null && x.end !== null && x.end > x.start
      )
      .sort((a, b) => a.start - b.start);

    for (let a = 0; a < timed.length && timeConflicts.length < 25; a++) {
      for (let b = a + 1; b < timed.length && timeConflicts.length < 25; b++) {
        if (timed[b].start < timed[a].end) {
          timeConflicts.push({
            date: d,
            taskA: {
              id: timed[a].dt.id,
              title: timed[a].dt.title,
              time: `${timed[a].dt.startTime}-${timed[a].dt.endTime}`
            },
            taskB: {
              id: timed[b].dt.id,
              title: timed[b].dt.title,
              time: `${timed[b].dt.startTime}-${timed[b].dt.endTime}`
            }
          });
        }
      }
    }
  }

  const overdueStandaloneTasks = (data.dayTasks ?? [])
    .filter((dt) => !dt.trackerId && !dt.completed && dt.date < todayStr)
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 30)
    .map((dt) => ({
      id: dt.id,
      date: dt.date,
      title: dt.title,
      time: dt.allDay ? 'all-day' : `${dt.startTime ?? ''}-${dt.endTime ?? ''}`
    }));

  const expireHorizon = addDays(todayStr, 14);
  const expiringSoonTrackers = nonArchivedTrackers
    .filter(
      (t) =>
        t.endDate &&
        t.endDate >= todayStr &&
        t.endDate <= expireHorizon
    )
    .map((t) => ({ id: t.id, name: t.name, endDate: t.endDate! }));

  const endedTrackers = nonArchivedTrackers
    .filter((t) => isTrackerEnded(t, todayStr) && t.endDate)
    .map((t) => ({ id: t.id, name: t.name, endDate: t.endDate! }));

  const weekStats = nonArchivedTrackers
    .filter((t) => !isTrackerEnded(t, todayStr))
    .map((t) => {
      let dueLast7Days = 0;
      let loggedLast7Days = 0;
      for (let i = 0; i < 7; i++) {
        const d = addDays(todayStr, -i);
        if (isTrackerDueOnDate(t, d)) {
          dueLast7Days++;
        }
        const entry = data.entries[entryKey(t.id, d)];
        if (entry && entry.value > 0) {
          loggedLast7Days++;
        }
      }
      return {
        trackerId: t.id,
        trackerName: t.name,
        loggedLast7Days,
        dueLast7Days
      };
    });

  return {
    today: todayStr,
    todayDayOfWeek,
    selectedDate,
    selectedDayOfWeek,
    activePage: context?.activePage ?? data.settings.activePage,
    focusedTracker: activeTracker
      ? { id: activeTracker.id, name: activeTracker.name }
      : null,
    profile: {
      displayName: data.profile.displayName,
      bio: truncateNote(data.profile.bio, 180) ?? '',
      accentColor: data.profile.accentColor
    },
    settings: {
      language: data.settings.language,
      theme: data.settings.theme,
      zoom: data.settings.zoom,
      weekStart: data.settings.weekStart,
      defaultView: data.settings.defaultView,
      showCalendarDots: data.settings.showCalendarDots,
      reminder: {
        enabled: data.settings.reminder.enabled,
        time: data.settings.reminder.time,
        daysOfWeek: data.settings.reminder.daysOfWeek,
        onlyIfIncomplete: data.settings.reminder.onlyIfIncomplete,
        minimizeToTray: data.settings.reminder.minimizeToTray
      }
    },
    trackers,
    compressedTrackerSchedules,
    agenda14Days,
    recentEntries14Days,
    dayTasksLookup,
    breaks,
    customHolidays,
    holidays14Days,
    healthSummary: {
      timeConflicts,
      overdueStandaloneTasks,
      expiringSoonTrackers,
      endedTrackers,
      weekStats
    }
  };
}
