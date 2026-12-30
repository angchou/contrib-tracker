import { describe, expect, it } from 'vitest';
import {
  calculateFocusSummary,
  computeTaskDefaultMinutes,
  formatFocusClock,
  formatFocusClockFull,
  formatFocusDurationLabel,
  formatFocusHoursShort,
  hmsToSeconds,
  splitSecondsToHms
} from '../src/shared/focusUtils';
import type { DayTask, FocusSessionRecord } from '../src/shared/types';

function makeTask(partial: Partial<DayTask>): DayTask {
  return {
    id: 't-1',
    date: '2026-12-29',
    title: 'Deep Work',
    allDay: false,
    completed: false,
    palette: 'cobalt',
    createdAt: '2026-12-29T00:00:00.000Z',
    updatedAt: '2026-12-29T00:00:00.000Z',
    ...partial
  };
}

describe('focusUtils', () => {
  it('computes default countdown minutes from scheduled task duration or falls back to 25m', () => {
    expect(computeTaskDefaultMinutes(undefined)).toBe(25);
    expect(computeTaskDefaultMinutes(makeTask({ allDay: true }))).toBe(25);
    expect(
      computeTaskDefaultMinutes(makeTask({ startTime: '09:00', endTime: '10:30' }))
    ).toBe(90);
    expect(
      computeTaskDefaultMinutes(makeTask({ startTime: '09:00', endTime: '09:02' }))
    ).toBe(5); // minimum 5m clamp
    expect(
      computeTaskDefaultMinutes(makeTask({ startTime: '08:00', endTime: '20:00' }))
    ).toBe(480); // maximum 480m clamp
  });

  it('formats focus clock accurately for minutes and hours', () => {
    expect(formatFocusClock(0)).toBe('00:00');
    expect(formatFocusClock(65)).toBe('01:05');
    expect(formatFocusClock(1500)).toBe('25:00');
    expect(formatFocusClock(3661)).toBe('1:01:01');
    expect(formatFocusClock(-10)).toBe('00:00');
  });

  it('formats full HH:MM:SS clock and converts H:M:S cleanly', () => {
    expect(formatFocusClockFull(0)).toBe('00:00:00');
    expect(formatFocusClockFull(65)).toBe('00:01:05');
    expect(formatFocusClockFull(1500)).toBe('00:25:00');
    expect(formatFocusClockFull(3661)).toBe('01:01:01');

    expect(splitSecondsToHms(3661)).toEqual({ hours: 1, minutes: 1, seconds: 1 });
    expect(hmsToSeconds(1, 25, 30)).toBe(5130);
    expect(hmsToSeconds(99, 99, 99)).toBe(23 * 3600 + 59 * 60 + 59);
  });

  it('formats localized elapsed focus duration labels', () => {
    expect(formatFocusDurationLabel(45, 'vi')).toBe('45s');
    expect(formatFocusDurationLabel(1500, 'vi')).toBe('25p');
    expect(formatFocusDurationLabel(1518, 'en')).toBe('25m 18s');
    expect(formatFocusDurationLabel(5400, 'en')).toBe('1h 30m');
  });

  it('formats compact focus hours/minutes for KPI pills', () => {
    expect(formatFocusHoursShort(0, 'en')).toBe('0m');
    expect(formatFocusHoursShort(59, 'vi')).toBe('0p');
    expect(formatFocusHoursShort(1500, 'en')).toBe('25m');
    expect(formatFocusHoursShort(5400, 'vi')).toBe('1g 30p');
    expect(formatFocusHoursShort(7200, 'en')).toBe('2h');
  });

  it('calculates today, 7-day, 14-day buckets, and top targets accurately', () => {
    const sessions: FocusSessionRecord[] = [
      {
        id: 'f1',
        date: '2026-12-30',
        startedAt: '2026-12-30T08:00:00.000Z',
        endedAt: '2026-12-30T08:30:00.000Z',
        durationSeconds: 1800,
        kind: 'task',
        title: 'Algorithms Study',
        taskId: 'dt-1',
        palette: 'cobalt'
      },
      {
        id: 'f2',
        date: '2026-12-30',
        startedAt: '2026-12-30T10:00:00.000Z',
        endedAt: '2026-12-30T10:20:00.000Z',
        durationSeconds: 1200,
        kind: 'free',
        title: '',
        palette: 'sage'
      },
      {
        id: 'f3',
        date: '2026-12-26',
        startedAt: '2026-12-26T09:00:00.000Z',
        endedAt: '2026-12-26T10:00:00.000Z',
        durationSeconds: 3600,
        kind: 'tracker',
        title: 'Deep Work',
        trackerId: 'tr-1',
        palette: 'emerald'
      },
      {
        id: 'f4',
        date: '2026-12-10', // older than 14 days
        startedAt: '2026-12-10T09:00:00.000Z',
        endedAt: '2026-12-10T09:30:00.000Z',
        durationSeconds: 1800,
        kind: 'free',
        title: '',
        palette: 'sage'
      }
    ];

    const summary = calculateFocusSummary(sessions, '2026-12-30');
    expect(summary.todaySeconds).toBe(3000);
    expect(summary.sessionCountToday).toBe(2);
    expect(summary.weekSeconds).toBe(6600);
    expect(summary.sessionCountWeek).toBe(3);
    expect(summary.totalSeconds).toBe(8400);
    expect(summary.last14Days).toHaveLength(14);
    expect(summary.last14Days[13]).toMatchObject({
      date: '2026-12-30',
      seconds: 3000,
      sessions: 2,
      isToday: true
    });
    expect(summary.topTargets[0]).toMatchObject({
      key: 'tr:tr-1',
      seconds: 3600,
      sessions: 1
    });
  });
});
