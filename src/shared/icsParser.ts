import { addDays, formatLocalDate, getTodayString, parseLocalDate } from './aggregations';
import type { DayTask, ParsedIcsEvent } from './types';

const MAX_OCCURRENCES_PER_EVENT = 120;
const DEFAULT_HORIZON_DAYS = 90;
const MAX_NOTE_LENGTH = 500;

const BYDAY_MAP: Record<string, number> = {
  SU: 0,
  MO: 1,
  TU: 2,
  WE: 3,
  TH: 4,
  FR: 5,
  SA: 6
};

interface RawProperty {
  name: string;
  params: Record<string, string>;
  value: string;
}

function unfoldIcsLines(content: string): string[] {
  const normalized = content.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const rawLines = normalized.split('\n');
  const lines: string[] = [];

  for (const line of rawLines) {
    if ((line.startsWith(' ') || line.startsWith('\t')) && lines.length > 0) {
      lines[lines.length - 1] += line.slice(1);
    } else if (line.length > 0) {
      lines.push(line);
    }
  }
  return lines;
}

function parseProperty(line: string): RawProperty | null {
  let colonIdx = -1;
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') inQuotes = !inQuotes;
    else if (ch === ':' && !inQuotes) {
      colonIdx = i;
      break;
    }
  }
  if (colonIdx === -1) return null;

  const head = line.slice(0, colonIdx);
  const value = line.slice(colonIdx + 1);
  const parts = head.split(';');
  const name = parts[0].toUpperCase().trim();
  const params: Record<string, string> = {};

  for (let i = 1; i < parts.length; i++) {
    const eqIdx = parts[i].indexOf('=');
    if (eqIdx === -1) continue;
    const k = parts[i].slice(0, eqIdx).toUpperCase().trim();
    const v = parts[i].slice(eqIdx + 1).replace(/^"|"$/g, '').trim();
    params[k] = v;
  }

  return { name, params, value };
}

function unescapeIcsText(raw: string): string {
  return raw
    .replace(/\\n/gi, '\n')
    .replace(/\\,/g, ',')
    .replace(/\\;/g, ';')
    .replace(/\\\\/g, '\\')
    .trim();
}

function formatTime(h: number, m: number): string {
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

interface ParsedDateTime {
  date: string; // 'YYYY-MM-DD'
  time?: string; // 'HH:mm'
  allDay: boolean;
  isUtc: boolean;
  jsDate: Date;
}

function parseIcsDateTime(prop: RawProperty): ParsedDateTime | null {
  const val = prop.value.trim();
  const isDateOnly =
    prop.params.VALUE?.toUpperCase() === 'DATE' || /^\d{8}$/.test(val);

  if (isDateOnly) {
    const match = val.match(/^(\d{4})(\d{2})(\d{2})/);
    if (!match) return null;
    const y = Number(match[1]);
    const mo = Number(match[2]);
    const d = Number(match[3]);
    const dateStr = `${match[1]}-${match[2]}-${match[3]}`;
    return {
      date: dateStr,
      allDay: true,
      isUtc: false,
      jsDate: new Date(y, mo - 1, d, 0, 0, 0)
    };
  }

  const dtMatch = val.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})?(Z)?$/i);
  if (!dtMatch) return null;

  const y = Number(dtMatch[1]);
  const mo = Number(dtMatch[2]);
  const d = Number(dtMatch[3]);
  const h = Number(dtMatch[4]);
  const mi = Number(dtMatch[5]);
  const s = Number(dtMatch[6] ?? '0');
  const isUtc = Boolean(dtMatch[7]);

  if (isUtc) {
    const utcDate = new Date(Date.UTC(y, mo - 1, d, h, mi, s));
    return {
      date: formatLocalDate(utcDate),
      time: formatTime(utcDate.getHours(), utcDate.getMinutes()),
      allDay: false,
      isUtc: true,
      jsDate: utcDate
    };
  }

  const localDate = new Date(y, mo - 1, d, h, mi, s);
  return {
    date: `${dtMatch[1]}-${dtMatch[2]}-${dtMatch[3]}`,
    time: formatTime(h, mi),
    allDay: false,
    isUtc: false,
    jsDate: localDate
  };
}

function parseRRule(raw: string): Record<string, string> {
  const map: Record<string, string> = {};
  for (const part of raw.split(';')) {
    const eq = part.indexOf('=');
    if (eq === -1) continue;
    map[part.slice(0, eq).toUpperCase().trim()] = part
      .slice(eq + 1)
      .toUpperCase()
      .trim();
  }
  return map;
}

function parseUntilDate(rawUntil?: string): string | null {
  if (!rawUntil) return null;
  const dateOnly = rawUntil.match(/^(\d{4})(\d{2})(\d{2})$/);
  if (dateOnly) {
    return `${dateOnly[1]}-${dateOnly[2]}-${dateOnly[3]}`;
  }
  const dtMatch = rawUntil.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})?(Z)?$/i);
  if (!dtMatch) return null;
  if (dtMatch[7]) {
    const d = new Date(
      Date.UTC(
        Number(dtMatch[1]),
        Number(dtMatch[2]) - 1,
        Number(dtMatch[3]),
        Number(dtMatch[4]),
        Number(dtMatch[5]),
        Number(dtMatch[6] ?? '0')
      )
    );
    return formatLocalDate(d);
  }
  return `${dtMatch[1]}-${dtMatch[2]}-${dtMatch[3]}`;
}

function diffDays(fromStr: string, toStr: string): number {
  const a = parseLocalDate(fromStr);
  const b = parseLocalDate(toStr);
  return Math.round((b.getTime() - a.getTime()) / (24 * 60 * 60 * 1000));
}

function expandOccurrenceDates(
  startDate: string,
  rruleRaw: string | undefined,
  horizonEnd: string
): string[] {
  if (!rruleRaw) return [startDate];

  const rule = parseRRule(rruleRaw);
  const freq = rule.FREQ;
  if (freq !== 'DAILY' && freq !== 'WEEKLY' && freq !== 'MONTHLY') {
    return [startDate];
  }

  const interval = Math.max(1, Number.parseInt(rule.INTERVAL ?? '1', 10) || 1);
  const countLimit = rule.COUNT
    ? Math.min(
        MAX_OCCURRENCES_PER_EVENT,
        Math.max(1, Number.parseInt(rule.COUNT, 10) || 1)
      )
    : MAX_OCCURRENCES_PER_EVENT;
  const untilDate = parseUntilDate(rule.UNTIL);
  const effectiveEnd =
    untilDate && untilDate < horizonEnd ? untilDate : horizonEnd;

  if (effectiveEnd < startDate) {
    return [startDate];
  }

  const results: string[] = [];

  if (freq === 'DAILY') {
    let cursor = startDate;
    while (cursor <= effectiveEnd && results.length < countLimit) {
      results.push(cursor);
      cursor = addDays(cursor, interval);
    }
    return results.length > 0 ? results : [startDate];
  }

  if (freq === 'WEEKLY') {
    const startDt = parseLocalDate(startDate);
    const byDays = rule.BYDAY
      ? rule.BYDAY.split(',')
          .map((token) => {
            const code = token.slice(-2);
            return BYDAY_MAP[code];
          })
          .filter((n): n is number => n !== undefined)
      : [startDt.getDay()];
    const uniqueDays = Array.from(new Set(byDays)).sort((a, b) => a - b);

    // Anchor to Sunday of the startDate week
    const startWeekSun = addDays(startDate, -startDt.getDay());
    let weekOffset = 0;
    let safety = 0;
    while (results.length < countLimit && safety < 200) {
      safety++;
      const weekBase = addDays(startWeekSun, weekOffset * 7);
      if (weekBase > effectiveEnd) break;
      for (const wd of uniqueDays) {
        const candidate = addDays(weekBase, wd);
        if (candidate < startDate) continue;
        if (candidate > effectiveEnd) break;
        results.push(candidate);
        if (results.length >= countLimit) break;
      }
      weekOffset += interval;
    }
    return results.length > 0 ? results : [startDate];
  }

  // MONTHLY (same day-of-month, skipping months that lack that day)
  const startDt = parseLocalDate(startDate);
  const targetDay = startDt.getDate();
  let y = startDt.getFullYear();
  let m = startDt.getMonth();
  let safety = 0;
  while (results.length < countLimit && safety < 120) {
    safety++;
    const daysInMonth = new Date(y, m + 1, 0).getDate();
    if (targetDay <= daysInMonth) {
      const candidate = formatLocalDate(new Date(y, m, targetDay));
      if (candidate > effectiveEnd) break;
      if (candidate >= startDate) {
        results.push(candidate);
      }
    }
    const nextMonthTotal = m + interval;
    y += Math.floor(nextMonthTotal / 12);
    m = nextMonthTotal % 12;
  }

  return results.length > 0 ? results : [startDate];
}

export interface ParseIcsOptions {
  todayStr?: string;
  horizonDays?: number;
  existingDayTasks?: DayTask[];
}

export function parseIcsContent(
  content: string,
  options: ParseIcsOptions = {}
): ParsedIcsEvent[] {
  const todayStr = options.todayStr ?? getTodayString();
  const horizonDays = options.horizonDays ?? DEFAULT_HORIZON_DAYS;
  const lines = unfoldIcsLines(content);

  const existingKeys = new Set<string>();
  for (const dt of options.existingDayTasks ?? []) {
    existingKeys.add(
      `${dt.date}|${dt.title.trim().toLowerCase()}|${dt.allDay ? 'ALLDAY' : dt.startTime ?? ''}`
    );
  }

  const events: ParsedIcsEvent[] = [];
  let inEvent = false;
  let props: RawProperty[] = [];

  const flushEvent = () => {
    const getProp = (name: string) => props.find((p) => p.name === name);
    const status = getProp('STATUS')?.value.toUpperCase();
    if (status === 'CANCELLED') return;

    const dtStartProp = getProp('DTSTART');
    if (!dtStartProp) return;
    const startParsed = parseIcsDateTime(dtStartProp);
    if (!startParsed) return;

    const dtEndProp = getProp('DTEND');
    const endParsed = dtEndProp ? parseIcsDateTime(dtEndProp) : null;

    const titleRaw = getProp('SUMMARY')?.value;
    const title = titleRaw ? unescapeIcsText(titleRaw) : 'Untitled Event';
    const uid = getProp('UID')?.value.trim() || `${startParsed.date}-${title}`;

    const descRaw = getProp('DESCRIPTION')?.value;
    const locRaw = getProp('LOCATION')?.value;
    const noteParts: string[] = [];
    if (locRaw) {
      const loc = unescapeIcsText(locRaw);
      if (loc) noteParts.push(loc);
    }
    if (descRaw) {
      const desc = unescapeIcsText(descRaw);
      if (desc) noteParts.push(desc);
    }
    const combinedNote =
      noteParts.length > 0
        ? noteParts.join('\n').slice(0, MAX_NOTE_LENGTH)
        : undefined;

    const rruleRaw = getProp('RRULE')?.value;
    const baseHorizon =
      startParsed.date > todayStr ? startParsed.date : todayStr;
    const horizonEnd = addDays(baseHorizon, horizonDays);

    if (startParsed.allDay) {
      // Multi-day all-day events in iCalendar have exclusive DTEND
      let spanDays = 1;
      if (endParsed && endParsed.date > startParsed.date) {
        spanDays = Math.min(31, Math.max(1, diffDays(startParsed.date, endParsed.date)));
      }
      const occDates = expandOccurrenceDates(
        startParsed.date,
        rruleRaw,
        horizonEnd
      );
      for (const occ of occDates) {
        for (let dOffset = 0; dOffset < spanDays; dOffset++) {
          const date = addDays(occ, dOffset);
          const dedupKey = `${date}|${title.toLowerCase()}|ALLDAY`;
          events.push({
            uid: `${uid}:${date}`,
            date,
            title,
            note: combinedNote,
            allDay: true,
            isDuplicate: existingKeys.has(dedupKey)
          });
        }
      }
      return;
    }

    // Timed event
    const startTime = startParsed.time;
    let endTime = endParsed && !endParsed.allDay ? endParsed.time : undefined;
    if (endParsed && endParsed.date > startParsed.date && startTime) {
      // Clamp cross-midnight event to end of start day so it fits cleanly on the 24h grid
      endTime = '23:59';
    } else if (startTime && endTime && endTime <= startTime) {
      endTime = undefined;
    }

    const occDates = expandOccurrenceDates(
      startParsed.date,
      rruleRaw,
      horizonEnd
    );
    for (const date of occDates) {
      const dedupKey = `${date}|${title.toLowerCase()}|${startTime ?? ''}`;
      events.push({
        uid: `${uid}:${date}`,
        date,
        title,
        note: combinedNote,
        allDay: false,
        startTime,
        endTime,
        isDuplicate: existingKeys.has(dedupKey)
      });
    }
  };

  for (const line of lines) {
    const upper = line.toUpperCase();
    if (upper === 'BEGIN:VEVENT') {
      inEvent = true;
      props = [];
      continue;
    }
    if (upper === 'END:VEVENT') {
      if (inEvent) {
        flushEvent();
      }
      inEvent = false;
      props = [];
      continue;
    }
    if (inEvent) {
      const prop = parseProperty(line);
      if (prop) props.push(prop);
    }
  }

  events.sort(
    (a, b) =>
      a.date.localeCompare(b.date) ||
      (a.startTime ?? '').localeCompare(b.startTime ?? '') ||
      a.title.localeCompare(b.title)
  );

  return events;
}
