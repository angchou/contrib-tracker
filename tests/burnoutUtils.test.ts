import { describe, expect, it } from 'vitest';
import { addDays } from '../src/shared/aggregations';
import {
  analyzeBurnoutRisk,
  computeDayWorkload,
  computeMaxContinuousStretch,
  formatHoursCompact,
  mergeTimeIntervals
} from '../src/shared/burnoutUtils';
import type { DayTask } from '../src/shared/types';
import { createDefaultAppData } from '../src/shared/validation';

function makeTask(partial: Partial<DayTask>): DayTask {
  return {
    id: `t-${Math.random().toString(36).slice(2, 6)}`,
    date: '2026-12-30',
    title: 'Block',
    allDay: false,
    completed: false,
    palette: 'cobalt',
    createdAt: '2026-12-30T00:00:00.000Z',
    updatedAt: '2026-12-30T00:00:00.000Z',
    ...partial
  };
}

describe('burnoutUtils', () => {
  it('merges overlapping and adjacent time intervals without double counting', () => {
    const merged = mergeTimeIntervals([
      { start: 540, end: 660 }, // 09:00-11:00
      { start: 600, end: 720 }, // 10:00-12:00 (overlaps)
      { start: 720, end: 780 }, // 12:00-13:00 (adjacent)
      { start: 840, end: 900 }  // 14:00-15:00 (separate)
    ]);
    expect(merged).toEqual([
      { start: 540, end: 780 },
      { start: 840, end: 900 }
    ]);
    // 09:00-13:00 = 240m, 14:00-15:00 = 60m -> total 300m (5h)
    const workload = computeDayWorkload('2026-12-30', [
      makeTask({ startTime: '09:00', endTime: '11:00' }),
      makeTask({ startTime: '10:00', endTime: '12:00' }),
      makeTask({ startTime: '12:00', endTime: '13:00' }),
      makeTask({ startTime: '14:00', endTime: '15:00' })
    ]);
    expect(workload.mergedMinutes).toBe(300);
    expect(formatHoursCompact(workload.mergedMinutes)).toBe('5h');
  });

  it('detects unbroken continuous stretches when gaps are < 15m vs >= 15m', () => {
    // 10m gap -> counts as one continuous 190m stretch
    const unbroken = computeMaxContinuousStretch([
      { start: 540, end: 630 }, // 90m
      { start: 640, end: 730 }  // 90m (10m gap)
    ]);
    expect(unbroken).toBe(190);

    // 20m gap -> resets stretch, max is 90m
    const broken = computeMaxContinuousStretch([
      { start: 540, end: 630 },
      { start: 650, end: 740 }
    ]);
    expect(broken).toBe(90);
  });

  it('detects late-night intrusion, sustained overload, and no-rest streaks accurately', () => {
    const today = '2026-12-30';
    const data = createDefaultAppData('en');
    // 14 consecutive active days + heavy timed blocks + late-night study
    for (let i = 0; i < 14; i++) {
      const d = addDays(today, -i);
      data.entries[`tr-1:${d}`] = {
        trackerId: 'tr-1',
        date: d,
        value: 1,
        updatedAt: '2026-12-30T00:00:00.000Z'
      };
    }
    for (let i = 0; i < 5; i++) {
      const d = addDays(today, -i);
      data.dayTasks.push(
        makeTask({ date: d, startTime: '08:00', endTime: '13:00' }), // 5h unbroken
        makeTask({ date: d, startTime: '14:00', endTime: '18:30' })  // +4.5h = 9.5h
      );
    }
    data.dayTasks.push(
      makeTask({ date: today, startTime: '22:30', endTime: '23:55' }) // 85m late-night
    );

    const report = analyzeBurnoutRisk(data, today, 8);
    expect(report.tier).toBe('overload');
    expect(report.score).toBeGreaterThanOrEqual(65);
    expect(report.consecutiveActiveDays).toBe(14);
    expect(report.lateNightRecentMinutes).toBeGreaterThanOrEqual(85);
    const codes = report.reasons.map((r) => r.code);
    expect(codes).toContain('daily_overload');
    expect(codes).toContain('heavy_week');
    expect(codes).toContain('long_stretch');
    expect(codes).toContain('late_night');
    expect(codes).toContain('no_rest_days');
  });

  it('applies -10 recovery credit when an upcoming BreakPeriod is planned within 3 days', () => {
    const today = '2026-12-30';
    const data = createDefaultAppData('en');
    data.dayTasks.push(
      makeTask({ date: today, startTime: '08:00', endTime: '13:00' }),
      makeTask({ date: today, startTime: '14:00', endTime: '18:00' })
    );
    const withoutBreak = analyzeBurnoutRisk(data, today, 8);

    data.breaks.push({
      id: 'b-1',
      name: 'New Year Rest',
      from: addDays(today, 2),
      to: addDays(today, 4),
      trackerIds: [],
      createdAt: '2026-12-30T00:00:00.000Z',
      updatedAt: '2026-12-30T00:00:00.000Z'
    });
    const withBreak = analyzeBurnoutRisk(data, today, 8);

    expect(withBreak.hasPlannedBreakSoon).toBe(true);
    expect(withBreak.score).toBe(Math.max(0, withoutBreak.score - 10));
    expect(withBreak.reasons.some((r) => r.code === 'planned_recovery')).toBe(true);
  });

  it('keeps normal light schedules in balanced tier with low score', () => {
    const today = '2026-12-30';
    const data = createDefaultAppData('en');
    data.dayTasks.push(
      makeTask({ date: today, startTime: '09:00', endTime: '11:00' }),
      makeTask({ date: today, startTime: '14:00', endTime: '16:00' })
    );
    const report = analyzeBurnoutRisk(data, today, 8);
    expect(report.tier).toBe('balanced');
    expect(report.score).toBeLessThan(35);
    expect(report.reasons).toHaveLength(0);
  });

  it('includes completedWorkLogs in daily merged hours without double-counting overlaps', () => {
    const today = '2026-12-30';
    const data = createDefaultAppData('en');
    // 5h already finished & deleted from dayTasks -> stored in completedWorkLogs
    data.completedWorkLogs = [
      {
        id: 'wlog-1',
        date: today,
        startTime: '08:00',
        endTime: '13:00',
        allDay: false,
        completedAt: '2026-12-30T13:00:00.000Z'
      }
    ];
    // 4h remaining (with 1h overlap from 12:00..13:00 -> merged total = 8h, NOT 9h)
    data.dayTasks.push(
      makeTask({ date: today, startTime: '12:00', endTime: '16:00' })
    );

    const report = analyzeBurnoutRisk(data, today, 8);
    expect(report.todayMinutes).toBe(480); // 08:00..16:00 merged = 8h
  });
});
