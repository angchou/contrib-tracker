import type { DayTask, PaletteId, Tracker } from './types';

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
