import { getAggregatedLevel, getCombinedDayLevel, getContributionLevel } from './levels';
import type { ContributionLevel } from './levels';
import { entryKey } from './types';
import type {
  ContributionEntry,
  Tracker,
  TrackerSegment,
  WeekStart
} from './types';

export function formatLocalDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseLocalDate(dateStr: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function getTodayString(now: Date = new Date()): string {
  return formatLocalDate(now);
}

export function addDays(dateStr: string, delta: number): string {
  const d = parseLocalDate(dateStr);
  d.setDate(d.getDate() + delta);
  return formatLocalDate(d);
}

export function startOfWeek(date: Date, weekStart: WeekStart): Date {
  const result = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const day = result.getDay(); // 0..6
  const diff = (day - weekStart + 7) % 7;
  result.setDate(result.getDate() - diff);
  return result;
}

export function endOfWeek(date: Date, weekStart: WeekStart): Date {
  const start = startOfWeek(date, weekStart);
  start.setDate(start.getDate() + 6);
  return start;
}

/**
 * Returns explicit active date segments for a Tracker.
 * Backward-compatible: if `activeSegments` is not set, derives segments from
 * `startDate`, `endDate`, and legacy manual (non-break) `pausedRanges`.
 */
export function getTrackerActiveSegments(tracker: Tracker): TrackerSegment[] {
  if (tracker.activeSegments && tracker.activeSegments.length > 0) {
    return tracker.activeSegments;
  }
  const start = tracker.startDate;
  const end = tracker.endDate ?? null;
  const manualGaps = (tracker.pausedRanges ?? [])
    .filter((r) => !r.breakId && r.from <= r.to)
    .sort((a, b) => a.from.localeCompare(b.from));

  if (manualGaps.length === 0) {
    return [{ from: start, to: end }];
  }

  const segs: TrackerSegment[] = [];
  let cursor = start;
  for (const gap of manualGaps) {
    if (gap.to < cursor) continue;
    if (end && gap.from > end) break;
    if (gap.from > cursor) {
      const segEnd = addDays(gap.from, -1);
      segs.push({ from: cursor, to: end && segEnd > end ? end : segEnd });
    }
    cursor = addDays(gap.to, 1);
  }
  if (!end || cursor <= end) {
    segs.push({ from: cursor, to: end });
  }
  return segs.length > 0 ? segs : [{ from: start, to: end }];
}

export function computeTrackerDateBounds(segments: TrackerSegment[]): {
  startDate: string;
  endDate: string | null;
} {
  const sorted = [...segments].sort((a, b) => a.from.localeCompare(b.from));
  const startDate = sorted[0].from;
  if (sorted.some((s) => s.to === null)) {
    return { startDate, endDate: null };
  }
  const maxTo = sorted.reduce(
    (acc, s) => (s.to && s.to > acc ? s.to : acc),
    sorted[0].to!
  );
  return { startDate, endDate: maxTo };
}

export function closeTrackerOnDate(
  tracker: Tracker,
  endDate: string
): Tracker {
  const segs = getTrackerActiveSegments(tracker).map((s) => ({ ...s }));
  const nextSegs: TrackerSegment[] = [];
  for (const seg of segs) {
    if (seg.to === null) {
      if (endDate >= seg.from) {
        nextSegs.push({ ...seg, to: endDate });
      } else {
        // Closing before a future open segment started -> drop the unstarted open segment
        continue;
      }
    } else if (seg.to > endDate && seg.from <= endDate) {
      nextSegs.push({ ...seg, to: endDate });
    } else if (seg.from <= endDate) {
      nextSegs.push(seg);
    }
  }
  const finalSegs =
    nextSegs.length > 0 ? nextSegs : [{ from: tracker.startDate, to: endDate }];
  const bounds = computeTrackerDateBounds(finalSegs);
  return {
    ...tracker,
    activeSegments: finalSegs,
    startDate: bounds.startDate,
    endDate: bounds.endDate
  };
}

export function resumeTrackerOnDate(
  tracker: Tracker,
  resumeDate: string,
  newEndDate: string | null = null
): Tracker {
  const existingSegs = getTrackerActiveSegments(tracker).map((s) => ({ ...s }));
  const alreadyOpen = existingSegs.some((s) => s.to === null);
  const nextSegs: TrackerSegment[] = alreadyOpen
    ? existingSegs
    : [...existingSegs, { from: resumeDate, to: newEndDate }];
  const sorted = nextSegs.sort((a, b) => a.from.localeCompare(b.from));
  const bounds = computeTrackerDateBounds(sorted);
  return {
    ...tracker,
    activeSegments: sorted,
    startDate: bounds.startDate,
    endDate: bounds.endDate
  };
}

export function isTrackerEnded(
  tracker: Tracker,
  todayStr: string = getTodayString()
): boolean {
  const segs = getTrackerActiveSegments(tracker);
  if (segs.some((s) => s.to === null)) return false;
  const { endDate } = computeTrackerDateBounds(segs);
  return Boolean(endDate && endDate < todayStr);
}

export function isTrackerActiveOnDate(tracker: Tracker, dateStr: string): boolean {
  const segs = getTrackerActiveSegments(tracker);
  const inAnySeg = segs.some(
    (s) => dateStr >= s.from && (s.to === null || dateStr <= s.to)
  );
  if (!inAnySeg) return false;
  if (tracker.pausedRanges && tracker.pausedRanges.length > 0) {
    for (const r of tracker.pausedRanges) {
      if (dateStr >= r.from && dateStr <= r.to) return false;
    }
  }
  return true;
}

export function isTrackerDueOnDate(tracker: Tracker, dateStr: string): boolean {
  if (!isTrackerActiveOnDate(tracker, dateStr)) return false;
  const days =
    tracker.activeDays && tracker.activeDays.length > 0
      ? tracker.activeDays
      : [0, 1, 2, 3, 4, 5, 6];
  return days.includes(parseLocalDate(dateStr).getDay());
}

export const MAX_ONGOING_REPEAT_DAYS = 64;
export const MAX_BOUNDED_REPEAT_DAYS = 1825;

export interface TrackerRepeatBounds {
  minDate: string;
  maxDate: string;
  isBounded: boolean;
}

export function getTrackerRepeatBounds(
  tracker: Tracker,
  startDate: string
): TrackerRepeatBounds {
  const minDate =
    tracker.startDate && startDate < tracker.startDate
      ? tracker.startDate
      : startDate;
  if (tracker.endDate) {
    const hardCap = addDays(minDate, MAX_BOUNDED_REPEAT_DAYS);
    const maxDate = tracker.endDate > hardCap ? hardCap : tracker.endDate;
    return { minDate, maxDate, isBounded: true };
  }
  return {
    minDate,
    maxDate: addDays(minDate, MAX_ONGOING_REPEAT_DAYS),
    isBounded: false
  };
}

export function getTrackerRepeatDates(
  tracker: Tracker,
  startDate: string,
  untilDate?: string
): string[] {
  const { minDate, maxDate } = getTrackerRepeatBounds(tracker, startDate);
  if (maxDate < minDate) return [];
  let endBound = untilDate && untilDate >= minDate ? untilDate : maxDate;
  if (endBound > maxDate) endBound = maxDate;

  const dates: string[] = [];
  let cursor = minDate;
  for (let i = 0; i <= MAX_BOUNDED_REPEAT_DAYS && cursor <= endBound; i++) {
    if (isTrackerDueOnDate(tracker, cursor)) {
      dates.push(cursor);
    }
    cursor = addDays(cursor, 1);
  }
  return dates;
}

const entryIndexCache = new WeakMap<
  Record<string, ContributionEntry>,
  Map<string, Map<string, ContributionEntry>>
>();

/**
 * Builds (and caches via WeakMap) a TrackerId -> (Date -> Entry) index in O(E).
 * Eliminates repeated O(T * E) Object.entries() scans over multi-year datasets.
 */
export function indexEntriesByTracker(
  entries: Record<string, ContributionEntry>
): Map<string, Map<string, ContributionEntry>> {
  const cached = entryIndexCache.get(entries);
  if (cached) return cached;
  const byTracker = new Map<string, Map<string, ContributionEntry>>();
  for (const entry of Object.values(entries)) {
    if (!entry || !entry.trackerId) continue;
    let tMap = byTracker.get(entry.trackerId);
    if (!tMap) {
      tMap = new Map<string, ContributionEntry>();
      byTracker.set(entry.trackerId, tMap);
    }
    tMap.set(entry.date, entry);
  }
  entryIndexCache.set(entries, byTracker);
  return byTracker;
}

export function getEntriesForTracker(
  entries: Record<string, ContributionEntry>,
  trackerId: string
): Map<string, ContributionEntry> {
  return indexEntriesByTracker(entries).get(trackerId) ?? new Map<string, ContributionEntry>();
}

const dayTaskDateCache = new WeakMap<
  readonly { date: string }[],
  Map<string, unknown[]>
>();

export function indexDayTasksByDate<T extends { date: string }>(
  dayTasks: readonly T[]
): Map<string, T[]> {
  const cached = dayTaskDateCache.get(dayTasks);
  if (cached) return cached as Map<string, T[]>;
  const map = new Map<string, T[]>();
  for (const dt of dayTasks) {
    const arr = map.get(dt.date);
    if (arr) arr.push(dt);
    else map.set(dt.date, [dt]);
  }
  dayTaskDateCache.set(dayTasks, map as Map<string, unknown[]>);
  return map;
}

export interface DayCell {
  date: string;
  inYear: boolean;
  value: number;
  level: ContributionLevel;
  note?: string;
}

export interface MonthLabel {
  month: number; // 0..11
  weekIndex: number;
}

export interface DayMatrix {
  weeks: DayCell[][]; // weeks[col][row 0..6]
  monthLabels: MonthLabel[];
}

export function buildDayMatrix(
  year: number,
  weekStart: WeekStart,
  entries: Record<string, ContributionEntry>,
  tracker: Tracker
): DayMatrix {
  const jan1 = new Date(year, 0, 1);
  const dec31 = new Date(year, 11, 31);
  const gridStart = startOfWeek(jan1, weekStart);

  const dec31WeekStart = startOfWeek(dec31, weekStart);
  const gridEnd = new Date(dec31WeekStart);
  gridEnd.setDate(gridEnd.getDate() + 6);

  const trackerMap = getEntriesForTracker(entries, tracker.id);
  const weeks: DayCell[][] = [];
  const monthLabels: MonthLabel[] = [];
  const seenMonths = new Set<number>();

  const cursor = new Date(gridStart);
  let weekIdx = 0;

  while (cursor <= gridEnd) {
    const col: DayCell[] = [];
    for (let row = 0; row < 7; row++) {
      const dateStr = formatLocalDate(cursor);
      const inYear = cursor.getFullYear() === year;
      const entry = trackerMap.get(dateStr);
      const value = entry?.value ?? 0;
      const level = inYear
        ? getContributionLevel(value, tracker.mode, tracker.thresholds)
        : 0;

      if (inYear && !seenMonths.has(cursor.getMonth())) {
        seenMonths.add(cursor.getMonth());
        monthLabels.push({ month: cursor.getMonth(), weekIndex: weekIdx });
      }

      col.push({
        date: dateStr,
        inYear,
        value,
        level,
        note: entry?.note
      });

      cursor.setDate(cursor.getDate() + 1);
    }
    weeks.push(col);
    weekIdx++;
  }

  return { weeks, monthLabels };
}

export interface CombinedDayCell {
  date: string;
  inYear: boolean;
  completedTrackers: number;
  totalTrackers: number;
  totalValue: number;
  level: ContributionLevel;
  trackerIds: string[];
}

export interface CombinedDayMatrix {
  weeks: CombinedDayCell[][];
  monthLabels: MonthLabel[];
}

export function buildCombinedDayMatrix(
  year: number,
  weekStart: WeekStart,
  entries: Record<string, ContributionEntry>,
  trackers: Tracker[],
  completedTrackerDates?: ReadonlySet<string>
): CombinedDayMatrix {
  const activeTrackers = trackers.filter((t) => !t.archived);
  const jan1 = new Date(year, 0, 1);
  const dec31 = new Date(year, 11, 31);
  const gridStart = startOfWeek(jan1, weekStart);
  const dec31WeekStart = startOfWeek(dec31, weekStart);
  const gridEnd = new Date(dec31WeekStart);
  gridEnd.setDate(gridEnd.getDate() + 6);

  const byTracker = indexEntriesByTracker(entries);
  const weeks: CombinedDayCell[][] = [];
  const monthLabels: MonthLabel[] = [];
  const seenMonths = new Set<number>();

  const cursor = new Date(gridStart);
  let weekIdx = 0;

  while (cursor <= gridEnd) {
    const col: CombinedDayCell[] = [];
    for (let row = 0; row < 7; row++) {
      const dateStr = formatLocalDate(cursor);
      const inYear = cursor.getFullYear() === year;
      let completedTrackers = 0;
      let dueTrackersCount = 0;
      let totalValue = 0;
      const trackerIds: string[] = [];

      if (inYear) {
        if (!seenMonths.has(cursor.getMonth())) {
          seenMonths.add(cursor.getMonth());
          monthLabels.push({ month: cursor.getMonth(), weekIndex: weekIdx });
        }

        for (const t of activeTrackers) {
          if (!isTrackerDueOnDate(t, dateStr)) continue;
          dueTrackersCount++;
          const entry = byTracker.get(t.id)?.get(dateStr);
          const taskCompleted = Boolean(
            completedTrackerDates && completedTrackerDates.has(entryKey(t.id, dateStr))
          );
          if ((entry && entry.value > 0) || taskCompleted) {
            completedTrackers++;
            totalValue += t.mode === 'boolean' ? 1 : (entry?.value ?? 1);
            trackerIds.push(t.id);
          }
        }
      }

      col.push({
        date: dateStr,
        inYear,
        completedTrackers,
        totalTrackers: dueTrackersCount,
        totalValue,
        level: inYear ? getCombinedDayLevel(completedTrackers, dueTrackersCount) : 0,
        trackerIds
      });

      cursor.setDate(cursor.getDate() + 1);
    }
    weeks.push(col);
    weekIdx++;
  }

  return { weeks, monthLabels };
}

export interface WeekSummary {
  weekNumber: number; // 1-based index within year view
  startDate: string;
  endDate: string;
  total: number;
  activeDays: number;
  scheduledDays: number;
  target: number | null;
  percent: number | null;
  level: ContributionLevel;
  days: DayCell[];
}

export function buildWeekSummaries(
  year: number,
  weekStart: WeekStart,
  entries: Record<string, ContributionEntry>,
  tracker: Tracker
): WeekSummary[] {
  const matrix = buildDayMatrix(year, weekStart, entries, tracker);
  return matrix.weeks.map((days, idx) => {
    let total = 0;
    let activeDays = 0;
    let scheduledDays = 0;
    for (const d of days) {
      if (!d.inYear) continue;
      if (isTrackerDueOnDate(tracker, d.date)) {
        scheduledDays++;
      }
      if (d.value > 0) {
        activeDays++;
        total += tracker.mode === 'boolean' ? 1 : d.value;
      }
    }
    const explicitTarget =
      tracker.weeklyTarget && tracker.weeklyTarget > 0
        ? tracker.weeklyTarget
        : null;
    const effectiveTarget =
      explicitTarget ?? (tracker.mode === 'boolean' && scheduledDays > 0 ? scheduledDays : null);
    const percent = effectiveTarget
      ? Math.min(100, Math.round((total / effectiveTarget) * 100))
      : null;
    const level: ContributionLevel = effectiveTarget
      ? getAggregatedLevel(total, effectiveTarget)
      : total > 0
        ? getContributionLevel(total, tracker.mode, tracker.thresholds)
        : 0;
    return {
      weekNumber: idx + 1,
      startDate: days[0].date,
      endDate: days[6].date,
      total,
      activeDays,
      scheduledDays,
      target: explicitTarget,
      percent,
      level,
      days
    };
  });
}

export interface MonthSummary {
  month: number; // 0..11
  year: number;
  total: number;
  activeDays: number;
  scheduledDays: number;
  daysInMonth: number;
  target: number | null;
  percent: number | null;
  level: ContributionLevel;
}

export function buildMonthSummaries(
  year: number,
  entries: Record<string, ContributionEntry>,
  tracker: Tracker
): MonthSummary[] {
  const trackerMap = getEntriesForTracker(entries, tracker.id);
  const summaries: MonthSummary[] = [];

  for (let m = 0; m < 12; m++) {
    const daysInMonth = new Date(year, m + 1, 0).getDate();
    let total = 0;
    let activeDays = 0;
    let scheduledDays = 0;
    for (let day = 1; day <= daysInMonth; day++) {
      const dateStr = `${year}-${String(m + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      if (isTrackerDueOnDate(tracker, dateStr)) {
        scheduledDays++;
      }
      const entry = trackerMap.get(dateStr);
      if (entry && entry.value > 0) {
        activeDays++;
        total += tracker.mode === 'boolean' ? 1 : entry.value;
      }
    }
    const explicitTarget =
      tracker.monthlyTarget && tracker.monthlyTarget > 0
        ? tracker.monthlyTarget
        : null;
    const effectiveTarget =
      explicitTarget ?? (tracker.mode === 'boolean' && scheduledDays > 0 ? scheduledDays : null);
    const percent = effectiveTarget
      ? Math.min(100, Math.round((total / effectiveTarget) * 100))
      : null;
    const level: ContributionLevel = effectiveTarget
      ? getAggregatedLevel(total, effectiveTarget)
      : total > 0
        ? getContributionLevel(total, tracker.mode, tracker.thresholds)
        : 0;
    summaries.push({
      month: m,
      year,
      total,
      activeDays,
      scheduledDays,
      daysInMonth,
      target: explicitTarget,
      percent,
      level
    });
  }

  return summaries;
}

export interface CalendarCell {
  date: string;
  dayOfMonth: number;
  inMonth: boolean;
  isToday: boolean;
}

export function buildMonthCalendarGrid(
  year: number,
  month: number,
  weekStart: WeekStart,
  todayStr: string = getTodayString()
): CalendarCell[] {
  const firstDay = new Date(year, month, 1);
  const lastDay = new Date(year, month + 1, 0);
  const start = startOfWeek(firstDay, weekStart);
  const endWeekStart = startOfWeek(lastDay, weekStart);
  const end = new Date(endWeekStart);
  end.setDate(end.getDate() + 6);

  const cells: CalendarCell[] = [];
  const cursor = new Date(start);
  while (cursor <= end) {
    const dateStr = formatLocalDate(cursor);
    cells.push({
      date: dateStr,
      dayOfMonth: cursor.getDate(),
      inMonth: cursor.getMonth() === month && cursor.getFullYear() === year,
      isToday: dateStr === todayStr
    });
    cursor.setDate(cursor.getDate() + 1);
  }
  return cells;
}

export interface TrackerStats {
  yearTotal: number;
  allTimeTotal: number;
  yearActiveDays: number;
  elapsedScheduledDays: number;
  currentStreak: number;
  longestStreak: number;
  averagePerActiveDay: number;
  yearCompletionRate: number;
  todayValue: number;
}

export function calculateTrackerStats(
  entries: Record<string, ContributionEntry>,
  tracker: Tracker,
  year: number,
  todayStr: string = getTodayString()
): TrackerStats {
  const trackerMap = getEntriesForTracker(entries, tracker.id);
  const activeDates: string[] = [];
  let yearTotal = 0;
  let allTimeTotal = 0;
  let yearActiveDays = 0;

  for (const [dateStr, entry] of trackerMap.entries()) {
    if (entry.value <= 0) continue;
    const val = tracker.mode === 'boolean' ? 1 : entry.value;
    allTimeTotal += val;
    activeDates.push(dateStr);
    if (dateStr.startsWith(`${year}-`)) {
      yearTotal += val;
      yearActiveDays++;
    }
  }

  activeDates.sort();
  const activeSet = new Set(activeDates);

  // Longest streak across scheduled days (unscheduled days do not break the streak)
  let longestStreak = 0;
  if (activeDates.length > 0) {
    let run = 0;
    let cursor = activeDates[0];
    const lastDate = activeDates[activeDates.length - 1];
    while (cursor <= lastDate) {
      if (activeSet.has(cursor)) {
        run++;
        if (run > longestStreak) longestStreak = run;
      } else if (isTrackerDueOnDate(tracker, cursor)) {
        run = 0;
      }
      cursor = addDays(cursor, 1);
    }
  }

  // Current streak (keeps streak alive if today isn't logged yet; skips unscheduled days)
  let currentStreak = 0;
  let checkDate = todayStr;
  if (!activeSet.has(checkDate)) {
    checkDate = addDays(checkDate, -1);
  }
  let guard = 0;
  while (guard < 3660) {
    guard++;
    if (activeSet.has(checkDate)) {
      currentStreak++;
      checkDate = addDays(checkDate, -1);
    } else if (!isTrackerDueOnDate(tracker, checkDate)) {
      checkDate = addDays(checkDate, -1);
    } else {
      break;
    }
  }

  const todayEntry = trackerMap.get(todayStr);
  const todayValue = todayEntry?.value ?? 0;

  const currentYear = parseLocalDate(todayStr).getFullYear();
  let startOfRange = `${year}-01-01`;
  if (tracker.startDate && tracker.startDate > startOfRange) {
    startOfRange = tracker.startDate;
  }
  let endOfRange = year === currentYear ? todayStr : `${year}-12-31`;
  if (tracker.endDate && tracker.endDate < endOfRange) {
    endOfRange = tracker.endDate;
  }
  let elapsedScheduledDays = 0;
  let iter = startOfRange;
  while (iter <= endOfRange) {
    if (isTrackerDueOnDate(tracker, iter)) {
      elapsedScheduledDays++;
    }
    iter = addDays(iter, 1);
  }

  return {
    yearTotal,
    allTimeTotal,
    yearActiveDays,
    elapsedScheduledDays,
    currentStreak,
    longestStreak,
    averagePerActiveDay:
      yearActiveDays > 0 ? Math.round((yearTotal / yearActiveDays) * 10) / 10 : 0,
    yearCompletionRate:
      elapsedScheduledDays > 0
        ? Math.min(100, Math.round((yearActiveDays / elapsedScheduledDays) * 100))
        : 0,
    todayValue
  };
}

export interface GlobalStats {
  todayCompleted: number;
  activeTrackersCount: number;
  yearActiveDays: number;
  bestStreak: number;
  bestStreakTrackerName: string;
  totalContributionsYear: number;
}

export function calculateGlobalStats(
  entries: Record<string, ContributionEntry>,
  trackers: Tracker[],
  year: number,
  todayStr: string = getTodayString()
): GlobalStats {
  const active = trackers.filter((t) => !t.archived);
  let todayCompleted = 0;
  let bestStreak = 0;
  let bestStreakTrackerName = '';
  let totalContributionsYear = 0;
  const yearActiveDaySet = new Set<string>();

  for (const tracker of active) {
    const todayEntry = entries[entryKey(tracker.id, todayStr)];
    if (todayEntry && todayEntry.value > 0) {
      todayCompleted++;
    }
    const st = calculateTrackerStats(entries, tracker, year, todayStr);
    totalContributionsYear += st.yearTotal;
    if (st.longestStreak > bestStreak) {
      bestStreak = st.longestStreak;
      bestStreakTrackerName = tracker.name;
    }

    const map = getEntriesForTracker(entries, tracker.id);
    for (const [d, entry] of map.entries()) {
      if (entry.value > 0 && d.startsWith(`${year}-`)) {
        yearActiveDaySet.add(d);
      }
    }
  }

  return {
    todayCompleted,
    activeTrackersCount: active.length,
    yearActiveDays: yearActiveDaySet.size,
    bestStreak,
    bestStreakTrackerName,
    totalContributionsYear
  };
}
