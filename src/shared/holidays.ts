import { addDays, getTrackerActiveSegments } from './aggregations';
import type {
  BreakPeriod,
  BreakSegment,
  CustomHoliday,
  Language,
  Tracker
} from './types';

export interface InternationalHolidayDef {
  id: string;
  monthDay: string; // 'MM-DD'
  name: Record<Language, string>;
}

export interface DisplayHoliday {
  id: string;
  name: string;
  date: string; // 'YYYY-MM-DD'
  kind: 'international' | 'custom';
  annual?: boolean;
  note?: string;
}

export const INTERNATIONAL_HOLIDAYS: InternationalHolidayDef[] = [
  { id: 'intl-01-01', monthDay: '01-01', name: { vi: 'Tết Dương lịch', en: "New Year's Day" } },
  { id: 'intl-02-14', monthDay: '02-14', name: { vi: 'Lễ Tình nhân', en: "Valentine's Day" } },
  { id: 'intl-03-08', monthDay: '03-08', name: { vi: 'Quốc tế Phụ nữ', en: "Women's Day" } },
  { id: 'intl-05-01', monthDay: '05-01', name: { vi: 'Quốc tế Lao động', en: "Workers' Day" } },
  { id: 'intl-06-01', monthDay: '06-01', name: { vi: 'Quốc tế Thiếu nhi', en: "Children's Day" } },
  { id: 'intl-10-31', monthDay: '10-31', name: { vi: 'Halloween', en: 'Halloween' } },
  { id: 'intl-12-24', monthDay: '12-24', name: { vi: 'Đêm Giáng sinh', en: 'Christmas Eve' } },
  { id: 'intl-12-25', monthDay: '12-25', name: { vi: 'Lễ Giáng sinh', en: 'Christmas Day' } },
  { id: 'intl-12-31', monthDay: '12-31', name: { vi: 'Giao thừa', en: "New Year's Eve" } }
];

/**
 * Returns the normalized date segments for a BreakPeriod.
 * Backward-compatible with legacy breaks that only store `from` and `to`.
 */
export function getBreakSegments(bp: BreakPeriod): BreakSegment[] {
  if (bp.segments && bp.segments.length > 0) {
    return bp.segments;
  }
  return [{ from: bp.from, to: bp.to }];
}

/**
 * Returns the effective affected trackerIds for a specific BreakSegment.
 * Falls back to parent BreakPeriod.trackerIds when not overridden per-range.
 */
export function getSegmentTrackerIds(bp: BreakPeriod, seg: BreakSegment): string[] {
  if (Array.isArray(seg.trackerIds)) {
    return seg.trackerIds;
  }
  return bp.trackerIds ?? [];
}

export type BreakSegmentStatus = 'ongoing' | 'upcoming' | 'past';

/**
 * Selects the most relevant segment for Edit Break Period summary:
 * 1) Currently ongoing (`from <= today <= to`)
 * 2) Soonest upcoming (`from > today`, min `from`)
 * 3) Most recent past (`to < today`, max `to`)
 */
export function getNextUpcomingBreakSegment(
  segments: BreakSegment[],
  today: string
): { segment: BreakSegment; status: BreakSegmentStatus } | null {
  if (segments.length === 0) return null;
  const ongoing = segments
    .filter((s) => s.from <= today && s.to >= today)
    .sort((a, b) => a.from.localeCompare(b.from));
  if (ongoing.length > 0) {
    return { segment: ongoing[0], status: 'ongoing' };
  }
  const upcoming = segments
    .filter((s) => s.from > today)
    .sort((a, b) => a.from.localeCompare(b.from));
  if (upcoming.length > 0) {
    return { segment: upcoming[0], status: 'upcoming' };
  }
  const past = [...segments].sort((a, b) => b.to.localeCompare(a.to));
  return { segment: past[0], status: 'past' };
}

/**
 * Returns true if a non-archived tracker has at least one active segment overlapping `[from, to]`.
 * Trackers that start after `to` or ended before `from` are excluded.
 */
export function trackerOverlapsDateRange(
  tracker: Tracker,
  from: string,
  to: string
): boolean {
  if (tracker.archived || !from || !to || from > to) return false;
  const activeSegs = getTrackerActiveSegments(tracker);
  return activeSegs.some((seg) => {
    const segFrom = seg.from;
    const segTo = seg.to; // null = ongoing
    return segFrom <= to && (segTo === null || segTo >= from);
  });
}

/**
 * Returns true if `dateStr` falls inside ANY segment of the BreakPeriod.
 */
export function isDateInBreak(bp: BreakPeriod, dateStr: string): boolean {
  const segs = getBreakSegments(bp);
  for (const seg of segs) {
    if (dateStr >= seg.from && dateStr <= seg.to) return true;
  }
  return false;
}

/**
 * Returns display-only holidays (built-in international + user custom) on `dateStr`.
 * Holidays NEVER affect tracker schedules or BreakPeriods.
 */
export function getHolidaysOnDate(
  dateStr: string,
  customHolidays: CustomHoliday[] | undefined,
  showInternational: boolean,
  lang: Language
): DisplayHoliday[] {
  const result: DisplayHoliday[] = [];
  const mmdd = dateStr.slice(5, 10);

  if (showInternational) {
    for (const def of INTERNATIONAL_HOLIDAYS) {
      if (def.monthDay === mmdd) {
        result.push({
          id: `${def.id}-${dateStr.slice(0, 4)}`,
          name: def.name[lang] ?? def.name.en,
          date: dateStr,
          kind: 'international',
          annual: true
        });
      }
    }
  }

  for (const ch of customHolidays ?? []) {
    const matches = ch.annual ? ch.date.slice(5, 10) === mmdd : ch.date === dateStr;
    if (matches) {
      result.push({
        id: ch.id,
        name: ch.name,
        date: dateStr,
        kind: 'custom',
        annual: ch.annual,
        note: ch.note
      });
    }
  }

  return result;
}

export function getHolidaysInRange(
  from: string,
  to: string,
  customHolidays: CustomHoliday[] | undefined,
  showInternational: boolean,
  lang: Language
): DisplayHoliday[] {
  if (!from || !to || to < from) return [];
  const out: DisplayHoliday[] = [];
  let cursor = from;
  for (let i = 0; i < 400 && cursor <= to; i++) {
    out.push(...getHolidaysOnDate(cursor, customHolidays, showInternational, lang));
    cursor = addDays(cursor, 1);
  }
  return out;
}
