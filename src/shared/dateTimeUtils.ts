export interface DateParts {
  year: number;
  month: number; // 1..12
  day: number; // 1..31
}

export interface TimeParts {
  hour: number; // 0..23
  minute: number; // 0..59
}

export function pad2(n: number): string {
  return String(Math.max(0, Math.floor(n))).padStart(2, '0');
}

export function getDaysInMonth(year: number, month: number): number {
  const safeMonth = Math.min(12, Math.max(1, Math.floor(month)));
  return new Date(year, safeMonth, 0).getDate();
}

export function parseDateParts(iso: string): DateParts | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12) return null;
  const maxDay = getDaysInMonth(year, month);
  if (day < 1 || day > maxDay) return null;
  return { year, month, day };
}

export function formatDateIso(year: number, month: number, day: number): string {
  const safeMonth = Math.min(12, Math.max(1, Math.floor(month)));
  const maxDay = getDaysInMonth(year, safeMonth);
  const safeDay = Math.min(maxDay, Math.max(1, Math.floor(day)));
  return `${String(year).padStart(4, '0')}-${pad2(safeMonth)}-${pad2(safeDay)}`;
}

export function formatDateDisplay(iso: string): string {
  const parts = parseDateParts(iso);
  if (!parts) return '';
  return `${pad2(parts.day)}/${pad2(parts.month)}/${parts.year}`;
}

export function clampDateString(iso: string, min?: string, max?: string): string {
  let out = iso;
  if (min && parseDateParts(min) && out < min) out = min;
  if (max && parseDateParts(max) && out > max) out = max;
  return out;
}

export function shiftDateString(
  iso: string,
  deltaDays: number,
  min?: string,
  max?: string
): string {
  const parts = parseDateParts(iso);
  if (!parts) return iso;
  const d = new Date(parts.year, parts.month - 1, parts.day + deltaDays);
  const next = formatDateIso(d.getFullYear(), d.getMonth() + 1, d.getDate());
  return clampDateString(next, min, max);
}

export function shiftDateByMonths(
  iso: string,
  deltaMonths: number,
  min?: string,
  max?: string
): string {
  const parts = parseDateParts(iso);
  if (!parts) return iso;
  const totalMonths = parts.year * 12 + (parts.month - 1) + deltaMonths;
  const nextYear = Math.floor(totalMonths / 12);
  const nextMonth = ((totalMonths % 12) + 12) % 12 + 1;
  const next = formatDateIso(nextYear, nextMonth, parts.day);
  return clampDateString(next, min, max);
}

export function parseTimeParts(hhmm: string): TimeParts {
  const match = /^(\d{1,2}):(\d{1,2})$/.exec(hhmm.trim());
  if (!match) return { hour: 9, minute: 0 };
  const hour = Math.min(23, Math.max(0, Number(match[1])));
  const minute = Math.min(59, Math.max(0, Number(match[2])));
  return { hour, minute };
}

export function formatTimeHHmm(hour: number, minute: number): string {
  const h = ((Math.floor(hour) % 24) + 24) % 24;
  const m = ((Math.floor(minute) % 60) + 60) % 60;
  return `${pad2(h)}:${pad2(m)}`;
}

export function shiftTimeString(hhmm: string, deltaMinutes: number): string {
  const { hour, minute } = parseTimeParts(hhmm);
  const total = (((hour * 60 + minute + deltaMinutes) % 1440) + 1440) % 1440;
  return formatTimeHHmm(Math.floor(total / 60), total % 60);
}

/**
 * Circularly steps across an array of options (wrapping max -> min and min -> max),
 * skipping disabled items. Returns the next enabled index, or -1 if none enabled.
 */
export function stepCircularIndex<T extends { disabled?: boolean }>(
  options: readonly T[],
  currentIndex: number,
  direction: -1 | 1
): number {
  const len = options.length;
  if (len === 0) return -1;
  const start = currentIndex >= 0 && currentIndex < len ? currentIndex : 0;
  for (let step = 1; step <= len; step++) {
    const candidate = (((start + direction * step) % len) + len) % len;
    if (!options[candidate].disabled) {
      return candidate;
    }
  }
  return -1;
}
