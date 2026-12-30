import { addDays } from './aggregations';
import type { DayTask, FocusSessionRecord, PaletteId, Tracker } from './types';

export const MIN_RECORDED_FOCUS_SECONDS = 60;

export type FocusTimerMode = 'countdown' | 'stopwatch';

export interface FocusTarget {
  kind: 'task' | 'tracker' | 'free';
  id: string;
  title: string;
  note?: string;
  palette: PaletteId;
  date: string;
  defaultMinutes: number;
  task?: DayTask;
  tracker?: Tracker;
}

const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

function parseTimeToMinutes(raw?: string): number | null {
  if (!raw || !TIME_RE.test(raw)) return null;
  const [h, m] = raw.split(':').map(Number);
  return h * 60 + m;
}

/**
 * Computes a sensible default countdown duration (in minutes) for a task:
 * - Uses scheduled duration (`endTime - startTime`) when valid (clamped 5..480 min)
 * - Falls back to 25 minutes (Pomodoro default) for All-Day tasks or standalone Trackers
 */
export function computeTaskDefaultMinutes(task?: DayTask): number {
  if (!task || task.allDay) return 25;
  const start = parseTimeToMinutes(task.startTime);
  const end = parseTimeToMinutes(task.endTime);
  if (start !== null && end !== null && end > start) {
    return Math.min(480, Math.max(5, end - start));
  }
  return 25;
}

/**
 * Formats seconds into `MM:SS` (or `H:MM:SS` when >= 1 hour).
 */
export function formatFocusClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  const mm = String(mins).padStart(2, '0');
  const ss = String(secs).padStart(2, '0');
  if (hours > 0) {
    return `${hours}:${mm}:${ss}`;
  }
  return `${mm}:${ss}`;
}

/**
 * Always formats seconds into `HH:MM:SS` (e.g. `00:25:00`, `01:05:42`) for fullscreen Focus Mode.
 */
export function formatFocusClockFull(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function splitSecondsToHms(totalSeconds: number): {
  hours: number;
  minutes: number;
  seconds: number;
} {
  const safe = Math.max(0, Math.min(23 * 3600 + 59 * 60 + 59, Math.floor(totalSeconds)));
  return {
    hours: Math.floor(safe / 3600),
    minutes: Math.floor((safe % 3600) / 60),
    seconds: safe % 60
  };
}

export function hmsToSeconds(
  hours: number,
  minutes: number,
  seconds: number
): number {
  const h = Math.max(0, Math.min(23, Math.floor(hours)));
  const m = Math.max(0, Math.min(59, Math.floor(minutes)));
  const s = Math.max(0, Math.min(59, Math.floor(seconds)));
  return h * 3600 + m * 60 + s;
}

/**
 * Formats an elapsed duration cleanly for completion summary (e.g. `24m 18s` / `24p 18g`).
 */
export function formatFocusDurationLabel(
  totalSeconds: number,
  lang: 'vi' | 'en'
): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  if (lang === 'vi') {
    if (h > 0) return m > 0 ? `${h}g ${m}p` : `${h}g`;
    if (m > 0) return s > 0 ? `${m}p ${s}s` : `${m}p`;
    return `${s}s`;
  }
  if (h > 0) return m > 0 ? `${h}h ${m}m` : `${h}h`;
  if (m > 0) return s > 0 ? `${m}m ${s}s` : `${m}m`;
  return `${s}s`;
}

/**
 * Compact focus duration for KPI pills & tooltips (e.g. `0p`, `25p`, `1g 20p` / `0m`, `25m`, `1h 20m`).
 */
export function formatFocusHoursShort(
  totalSeconds: number,
  lang: 'vi' | 'en'
): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const totalMinutes = Math.floor(safe / 60);
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  if (lang === 'vi') {
    if (h > 0) return m > 0 ? `${h}g ${m}p` : `${h}g`;
    return `${m}p`;
  }
  if (h > 0) return m > 0 ? `${h}h ${m}m` : `${h}h`;
  return `${m}m`;
}

export interface FocusDayBucket {
  date: string;
  shortLabel: string;
  seconds: number;
  sessions: number;
  isToday: boolean;
}

export interface FocusTopTarget {
  key: string;
  title: string;
  kind: FocusSessionRecord['kind'];
  palette: PaletteId;
  seconds: number;
  sessions: number;
}

export interface FocusSummary {
  todaySeconds: number;
  weekSeconds: number;
  totalSeconds: number;
  sessionCountToday: number;
  sessionCountWeek: number;
  last14Days: FocusDayBucket[];
  topTargets: FocusTopTarget[];
}

/**
 * Computes today's total, rolling 7-day total, 14-day daily chart buckets, and top 7-day targets.
 */
export function calculateFocusSummary(
  sessions: FocusSessionRecord[] | undefined,
  today: string
): FocusSummary {
  const list = sessions ?? [];
  const weekStart = addDays(today, -6);
  const range14Start = addDays(today, -13);

  let todaySeconds = 0;
  let weekSeconds = 0;
  let totalSeconds = 0;
  let sessionCountToday = 0;
  let sessionCountWeek = 0;

  const byDate = new Map<string, { seconds: number; sessions: number }>();
  const targetMap = new Map<string, FocusTopTarget>();

  for (const s of list) {
    const dur = Math.max(0, Math.floor(s.durationSeconds));
    if (dur <= 0) continue;
    totalSeconds += dur;

    if (s.date === today) {
      todaySeconds += dur;
      sessionCountToday += 1;
    }

    if (s.date >= weekStart && s.date <= today) {
      weekSeconds += dur;
      sessionCountWeek += 1;

      const key =
        s.kind === 'free'
          ? 'free'
          : s.trackerId
          ? `tr:${s.trackerId}`
          : `task:${s.title || s.taskId || s.id}`;
      const existing = targetMap.get(key);
      if (existing) {
        existing.seconds += dur;
        existing.sessions += 1;
      } else {
        targetMap.set(key, {
          key,
          title: s.title,
          kind: s.kind,
          palette: s.palette,
          seconds: dur,
          sessions: 1
        });
      }
    }

    if (s.date >= range14Start && s.date <= today) {
      const bucket = byDate.get(s.date) ?? { seconds: 0, sessions: 0 };
      bucket.seconds += dur;
      bucket.sessions += 1;
      byDate.set(s.date, bucket);
    }
  }

  const last14Days: FocusDayBucket[] = [];
  for (let i = 13; i >= 0; i--) {
    const dateStr = addDays(today, -i);
    const bucket = byDate.get(dateStr);
    last14Days.push({
      date: dateStr,
      shortLabel: dateStr.slice(8),
      seconds: bucket?.seconds ?? 0,
      sessions: bucket?.sessions ?? 0,
      isToday: i === 0
    });
  }

  const topTargets = Array.from(targetMap.values())
    .sort((a, b) => b.seconds - a.seconds)
    .slice(0, 5);

  return {
    todaySeconds,
    weekSeconds,
    totalSeconds,
    sessionCountToday,
    sessionCountWeek,
    last14Days,
    topTargets
  };
}
