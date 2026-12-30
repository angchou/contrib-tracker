import { addDays, indexDayTasksByDate } from './aggregations';
import { isDateInBreak } from './holidays';
import type {
  AppData,
  CompletedWorkLog,
  DayTask,
  FocusSessionRecord
} from './types';

export type BurnoutTier = 'balanced' | 'heavy' | 'overload';

export type WorkloadReasonCode =
  | 'daily_overload'
  | 'heavy_week'
  | 'long_stretch'
  | 'late_night'
  | 'no_rest_days'
  | 'planned_recovery';

export interface WorkloadReason {
  code: WorkloadReasonCode;
  severity: 'info' | 'warn' | 'high' | 'relief';
  params: Record<string, string | number>;
}

export interface TimeInterval {
  start: number; // minutes from 00:00 (0..1440)
  end: number; // minutes from 00:00 (0..1440+)
}

export interface DayWorkload {
  date: string;
  shortLabel: string;
  mergedMinutes: number;
  rawBlockCount: number;
  allDayCount: number;
  maxContinuousMinutes: number;
  lateNightMinutes: number;
  isBreakDay: boolean;
  isToday: boolean;
}

export interface BurnoutReport {
  score: number; // 0..100
  tier: BurnoutTier;
  dailyLimitHours: number;
  todayMinutes: number;
  weekTotalMinutes: number;
  heavyDaysCount: number;
  consecutiveActiveDays: number;
  maxContinuousTodayMinutes: number;
  lateNightRecentMinutes: number;
  hasPlannedBreakSoon: boolean;
  heaviestDay: DayWorkload | null;
  last7Days: DayWorkload[];
  reasons: WorkloadReason[];
}

const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function parseHhmmToMinutes(raw?: string): number | null {
  if (!raw || !TIME_RE.test(raw)) return null;
  const [h, m] = raw.split(':').map(Number);
  return h * 60 + m;
}

/**
 * Merges overlapping or adjacent time intervals so overlapping tasks are never double-counted.
 * Example: [09:00..11:00] + [10:00..12:00] => [09:00..12:00] (180 mins, NOT 240 mins).
 */
export function mergeTimeIntervals(intervals: TimeInterval[]): TimeInterval[] {
  if (intervals.length === 0) return [];
  const valid = intervals
    .filter((iv) => Number.isFinite(iv.start) && Number.isFinite(iv.end) && iv.end > iv.start)
    .sort((a, b) => a.start - b.start || a.end - b.end);
  if (valid.length === 0) return [];

  const merged: TimeInterval[] = [{ start: valid[0].start, end: valid[0].end }];
  for (let i = 1; i < valid.length; i++) {
    const cur = valid[i];
    const last = merged[merged.length - 1];
    if (cur.start <= last.end) {
      last.end = Math.max(last.end, cur.end);
    } else {
      merged.push({ start: cur.start, end: cur.end });
    }
  }
  return merged;
}

/**
 * Computes the longest unbroken working chain where gaps between blocks are < `resetGapMinutes` (default 15m).
 */
export function computeMaxContinuousStretch(
  mergedIntervals: TimeInterval[],
  resetGapMinutes = 15
): number {
  if (mergedIntervals.length === 0) return 0;
  let best = 0;
  let chainStart = mergedIntervals[0].start;
  let chainEnd = mergedIntervals[0].end;

  for (let i = 1; i < mergedIntervals.length; i++) {
    const iv = mergedIntervals[i];
    if (iv.start - chainEnd < resetGapMinutes) {
      chainEnd = Math.max(chainEnd, iv.end);
    } else {
      best = Math.max(best, chainEnd - chainStart);
      chainStart = iv.start;
      chainEnd = iv.end;
    }
  }
  best = Math.max(best, chainEnd - chainStart);
  return best;
}

/**
 * Computes minutes of a merged interval that intrude into late-night sleep hours:
 * [00:00..05:00) (0..300) OR [22:30..24:00+] (1350..1440+).
 */
function computeLateNightOverlap(mergedIntervals: TimeInterval[]): number {
  let late = 0;
  for (const iv of mergedIntervals) {
    // Early morning [0, 300)
    const earlyOverlap = Math.max(0, Math.min(iv.end, 300) - Math.max(iv.start, 0));
    // Late evening [1350, +inf)
    const nightOverlap = Math.max(0, iv.end - Math.max(iv.start, 1350));
    late += earlyOverlap + nightOverlap;
  }
  return late;
}

/**
 * Computes exact workload metrics for a single date from its DayTasks & optional FocusSessions.
 */
export function computeDayWorkload(
  date: string,
  tasksOnDate: DayTask[],
  focusSessionsOnDate: FocusSessionRecord[] = [],
  isBreakDay = false,
  isToday = false,
  completedLogsOnDate: CompletedWorkLog[] = []
): DayWorkload {
  const rawIntervals: TimeInterval[] = [];
  let allDayCount = 0;

  const collectBlock = (block: {
    allDay: boolean;
    startTime?: string;
    endTime?: string;
  }) => {
    if (block.allDay || !block.startTime) {
      allDayCount += 1;
      return;
    }
    const start = parseHhmmToMinutes(block.startTime);
    if (start === null) {
      allDayCount += 1;
      return;
    }
    const parsedEnd = parseHhmmToMinutes(block.endTime);
    // Support overnight tasks (e.g., 23:00 -> 00:30) or default 30m when endTime omitted
    const end =
      parsedEnd === null
        ? Math.min(1440, start + 30)
        : parsedEnd > start
          ? parsedEnd
          : parsedEnd + 1440;
    rawIntervals.push({ start, end });
  };

  for (const task of tasksOnDate) {
    collectBlock(task);
  }
  for (const log of completedLogsOnDate) {
    collectBlock(log);
  }

  const merged = mergeTimeIntervals(rawIntervals);
  const mergedMinutes = merged.reduce((sum, iv) => sum + (iv.end - iv.start), 0);
  let maxContinuousMinutes = computeMaxContinuousStretch(merged, 15);
  let lateNightMinutes = computeLateNightOverlap(merged);

  // Factor in real Focus Sessions on this date (long uninterrupted focus & late-night focus)
  for (const fs of focusSessionsOnDate) {
    const mins = Math.round(fs.durationSeconds / 60);
    if (mins > maxContinuousMinutes) {
      maxContinuousMinutes = mins;
    }
    const ended = new Date(fs.endedAt);
    if (!Number.isNaN(ended.getTime())) {
      const endLocalMin = ended.getHours() * 60 + ended.getMinutes();
      if (endLocalMin >= 1380 || endLocalMin < 300) {
        lateNightMinutes += Math.min(mins, 90);
      }
    }
  }

  return {
    date,
    shortLabel: date.slice(8),
    mergedMinutes,
    rawBlockCount: rawIntervals.length,
    allDayCount,
    maxContinuousMinutes,
    lateNightMinutes,
    isBreakDay,
    isToday
  };
}

/**
 * Formats minutes as compact hours (e.g. `0h`, `1.5h`, `8h`).
 */
export function formatHoursCompact(minutes: number): string {
  const hrs = Math.round((Math.max(0, minutes) / 60) * 10) / 10;
  return Number.isInteger(hrs) ? `${hrs}h` : `${hrs.toFixed(1)}h`;
}

/**
 * 5-signal Smart Workload & Anti-Burnout risk analysis (0..100).
 * Pure, deterministic, and transparent — every elevated score includes exact human-readable reasons.
 */
export function analyzeBurnoutRisk(
  data: AppData,
  today: string,
  overrideLimitHours?: number
): BurnoutReport {
  const rawLimit = overrideLimitHours ?? data.settings.dailyWorkloadLimitHours ?? 8;
  const dailyLimitHours = Math.max(4, Math.min(14, Math.round(rawLimit)));
  const dailyLimitMinutes = dailyLimitHours * 60;

  const tasksByDate = indexDayTasksByDate(data.dayTasks ?? []);
  const logsByDate = new Map<string, CompletedWorkLog[]>();
  for (const wl of data.completedWorkLogs ?? []) {
    const list = logsByDate.get(wl.date) ?? [];
    list.push(wl);
    logsByDate.set(wl.date, list);
  }
  const focusByDate = new Map<string, FocusSessionRecord[]>();
  for (const fs of data.focusSessions ?? []) {
    const list = focusByDate.get(fs.date) ?? [];
    list.push(fs);
    focusByDate.set(fs.date, list);
  }

  const breaks = data.breaks ?? [];
  const isBreakOnDate = (d: string) => breaks.some((bp) => isDateInBreak(bp, d));

  // Build 7-day rolling window ending today
  const last7Days: DayWorkload[] = [];
  for (let i = 6; i >= 0; i--) {
    const d = addDays(today, -i);
    last7Days.push(
      computeDayWorkload(
        d,
        tasksByDate.get(d) ?? [],
        focusByDate.get(d) ?? [],
        isBreakOnDate(d),
        i === 0,
        logsByDate.get(d) ?? []
      )
    );
  }

  const todayLoad = last7Days[last7Days.length - 1];
  const weekTotalMinutes = last7Days.reduce((s, d) => s + d.mergedMinutes, 0);
  const heavyDaysCount = last7Days.filter(
    (d) => d.mergedMinutes >= dailyLimitMinutes
  ).length;
  const heaviestDay =
    [...last7Days]
      .filter((d) => d.mergedMinutes > 0)
      .sort((a, b) => b.mergedMinutes - a.mergedMinutes)[0] ?? null;

  const reasons: WorkloadReason[] = [];
  let score = 0;

  // Signal 1 (0..30 pts): Daily Scheduled Load (today or peak day in rolling 7d)
  const peakMinutes = Math.max(todayLoad.mergedMinutes, heaviestDay?.mergedMinutes ?? 0);
  const dailyRatio = peakMinutes / dailyLimitMinutes;
  if (dailyRatio >= 0.85) {
    const dailyPts =
      dailyRatio < 1
        ? Math.round(((dailyRatio - 0.85) / 0.15) * 12)
        : Math.min(30, Math.round(14 + (dailyRatio - 1) * 45));
    score += dailyPts;
    if (dailyRatio >= 1) {
      reasons.push({
        code: 'daily_overload',
        severity: dailyRatio >= 1.25 ? 'high' : 'warn',
        params: {
          hours: formatHoursCompact(peakMinutes),
          limit: `${dailyLimitHours}h`
        }
      });
    }
  }

  // Signal 2 (0..25 pts): Sustained 7-Day Overload & Multiple Heavy Days
  const weeklyCapMinutes = dailyLimitMinutes * 5;
  const weekRatio = weekTotalMinutes / weeklyCapMinutes;
  let weekPts = 0;
  if (weekRatio > 0.85) {
    weekPts += Math.min(15, Math.round((weekRatio - 0.85) * 40));
  }
  if (heavyDaysCount >= 2) {
    weekPts += Math.min(10, (heavyDaysCount - 1) * 4);
  }
  weekPts = Math.min(25, weekPts);
  score += weekPts;
  if (weekPts >= 8) {
    reasons.push({
      code: 'heavy_week',
      severity: weekPts >= 16 ? 'high' : 'warn',
      params: {
        hours: formatHoursCompact(weekTotalMinutes),
        days: heavyDaysCount
      }
    });
  }

  // Signal 3 (0..15 pts): Longest Continuous Unbroken Stretch (>= 3h without 15m break)
  const maxStretchRecent = Math.max(
    todayLoad.maxContinuousMinutes,
    ...last7Days.slice(-3).map((d) => d.maxContinuousMinutes)
  );
  if (maxStretchRecent >= 180) {
    const stretchPts = Math.min(
      15,
      Math.round(6 + ((maxStretchRecent - 180) / 120) * 9)
    );
    score += stretchPts;
    reasons.push({
      code: 'long_stretch',
      severity: maxStretchRecent >= 270 ? 'high' : 'warn',
      params: { hours: formatHoursCompact(maxStretchRecent) }
    });
  }

  // Signal 4 (0..15 pts): Late-Night Work Intrusion (22:30–05:00 over past 3 days)
  const lateNightRecentMinutes = last7Days
    .slice(-3)
    .reduce((sum, d) => sum + d.lateNightMinutes, 0);
  if (lateNightRecentMinutes >= 30) {
    const latePts = Math.min(
      15,
      Math.round(5 + ((lateNightRecentMinutes - 30) / 120) * 10)
    );
    score += latePts;
    reasons.push({
      code: 'late_night',
      severity: lateNightRecentMinutes >= 90 ? 'high' : 'warn',
      params: { minutes: lateNightRecentMinutes }
    });
  }

  // Signal 5 (0..15 pts): Consecutive Active Days Without a Rest Day or Break (up to 21d)
  const activeDatesWithEntry = new Set<string>();
  for (const entry of Object.values(data.entries)) {
    if (entry.value > 0) activeDatesWithEntry.add(entry.date);
  }
  let consecutiveActiveDays = 0;
  for (let i = 0; i < 21; i++) {
    const d = addDays(today, -i);
    if (isBreakOnDate(d)) break;
    const dayTasks = tasksByDate.get(d) ?? [];
    const dayLoad = computeDayWorkload(d, dayTasks, focusByDate.get(d) ?? []);
    const hasWork =
      activeDatesWithEntry.has(d) ||
      dayLoad.mergedMinutes >= 30 ||
      dayTasks.some((t) => t.completed);
    if (hasWork) {
      consecutiveActiveDays += 1;
    } else {
      break;
    }
  }
  if (consecutiveActiveDays >= 10) {
    const restPts = Math.min(
      15,
      Math.round(6 + ((consecutiveActiveDays - 10) / 4) * 9)
    );
    score += restPts;
    reasons.push({
      code: 'no_rest_days',
      severity: consecutiveActiveDays >= 14 ? 'high' : 'warn',
      params: { days: consecutiveActiveDays }
    });
  }

  // Recovery Credit (-10 pts): Active or upcoming BreakPeriod within the next 3 days
  const hasPlannedBreakSoon = [0, 1, 2, 3].some((delta) =>
    isBreakOnDate(addDays(today, delta))
  );
  if (hasPlannedBreakSoon && score > 0) {
    score = Math.max(0, score - 10);
    reasons.push({
      code: 'planned_recovery',
      severity: 'relief',
      params: {}
    });
  }

  const finalScore = Math.max(0, Math.min(100, Math.round(score)));
  const tier: BurnoutTier =
    finalScore >= 65 ? 'overload' : finalScore >= 35 ? 'heavy' : 'balanced';

  return {
    score: finalScore,
    tier,
    dailyLimitHours,
    todayMinutes: todayLoad.mergedMinutes,
    weekTotalMinutes,
    heavyDaysCount,
    consecutiveActiveDays,
    maxContinuousTodayMinutes: todayLoad.maxContinuousMinutes,
    lateNightRecentMinutes,
    hasPlannedBreakSoon,
    heaviestDay,
    last7Days,
    reasons
  };
}
