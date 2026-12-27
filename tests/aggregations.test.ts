import { describe, expect, it } from 'vitest';
import {
  buildCombinedDayMatrix,
  buildDayMatrix,
  buildMonthCalendarGrid,
  buildMonthSummaries,
  buildWeekSummaries,
  calculateGlobalStats,
  calculateTrackerStats,
  formatLocalDate,
  getTrackerRepeatBounds,
  getTrackerRepeatDates,
  isTrackerDueOnDate
} from '../src/shared/aggregations';
import { entryKey } from '../src/shared/types';
import type { ContributionEntry, Tracker } from '../src/shared/types';

const countTracker: Tracker = {
  id: 'work-a',
  name: 'Example Task',
  mode: 'count',
  activeDays: [1, 2, 3, 4, 5, 6, 0],
  startDate: '2026-01-01',
  endDate: null,
  unit: 'tasks',
  palette: 'green',
  thresholds: { l1: 1, l2: 3, l3: 5, l4: 8 },
  weeklyTarget: 10,
  monthlyTarget: 40,
  createdAt: '2026-01-01T00:00:00.000Z'
};

const boolTracker: Tracker = {
  id: 'habit-b',
  name: 'Workout',
  mode: 'boolean',
  activeDays: [1, 2, 3, 4, 5, 6, 0],
  startDate: '2026-01-01',
  endDate: null,
  palette: 'blue',
  thresholds: { l1: 1, l2: 2, l3: 3, l4: 4 },
  weeklyTarget: 5,
  monthlyTarget: 20,
  createdAt: '2026-01-01T00:00:00.000Z'
};

const mwfTracker: Tracker = {
  id: 'mwf-workout',
  name: 'MWF Workout',
  mode: 'boolean',
  activeDays: [1, 3, 5],
  startDate: '2026-01-01',
  endDate: null,
  palette: 'lavender',
  thresholds: { l1: 1, l2: 2, l3: 3, l4: 4 },
  weeklyTarget: null,
  monthlyTarget: null,
  createdAt: '2026-01-01T00:00:00.000Z'
};

describe('aggregations', () => {
  it('formats local dates without UTC drift', () => {
    const d = new Date(2026, 11, 25, 0, 5, 0);
    expect(formatLocalDate(d)).toBe('2026-12-25');
  });

  it('builds a full 2026 day matrix with 12 month labels', () => {
    const entries: Record<string, ContributionEntry> = {
      [entryKey('work-a', '2026-01-01')]: {
        trackerId: 'work-a',
        date: '2026-01-01',
        value: 8,
        updatedAt: '2026-01-01T10:00:00Z'
      }
    };

    const matrix = buildDayMatrix(2026, 1, entries, countTracker);
    expect(matrix.monthLabels).toHaveLength(12);
    expect(matrix.weeks.length).toBeGreaterThanOrEqual(52);

    const jan1 = matrix.weeks.flat().find((c) => c.date === '2026-01-01');
    expect(jan1?.value).toBe(8);
    expect(jan1?.level).toBe(4);
  });

  it('aggregates weekly and monthly summaries consistently', () => {
    const entries: Record<string, ContributionEntry> = {
      [entryKey('work-a', '2026-03-02')]: {
        trackerId: 'work-a',
        date: '2026-03-02',
        value: 4,
        updatedAt: '2026-03-02T10:00:00Z'
      },
      [entryKey('work-a', '2026-03-03')]: {
        trackerId: 'work-a',
        date: '2026-03-03',
        value: 6,
        updatedAt: '2026-03-03T10:00:00Z'
      }
    };

    const weeks = buildWeekSummaries(2026, 1, entries, countTracker);
    const totalFromWeeks = weeks.reduce((s, w) => s + w.total, 0);
    expect(totalFromWeeks).toBe(10);

    const months = buildMonthSummaries(2026, entries, countTracker);
    expect(months[2].total).toBe(10); // March (index 2)
    expect(months[2].activeDays).toBe(2);
  });

  it('calculates currentStreak (keeping alive via yesterday) and longestStreak', () => {
    const entries: Record<string, ContributionEntry> = {};
    for (const d of [
      '2026-05-01',
      '2026-05-02',
      '2026-05-03',
      '2026-05-04',
      '2026-05-10',
      '2026-05-11'
    ]) {
      entries[entryKey('habit-b', d)] = {
        trackerId: 'habit-b',
        date: d,
        value: 1,
        updatedAt: `${d}T12:00:00Z`
      };
    }

    // Today is 2026-05-12 (not logged yet), yesterday 05-11 & 05-10 logged -> streak 2
    const stats = calculateTrackerStats(entries, boolTracker, 2026, '2026-05-12');
    expect(stats.longestStreak).toBe(4);
    expect(stats.currentStreak).toBe(2);
    expect(stats.yearTotal).toBe(6);
  });

  it('builds combined heatmap, global stats, and month calendar grid', () => {
    const entries: Record<string, ContributionEntry> = {
      [entryKey('work-a', '2026-12-25')]: {
        trackerId: 'work-a',
        date: '2026-12-25',
        value: 5,
        updatedAt: '2026-12-25T10:00:00Z'
      },
      [entryKey('habit-b', '2026-12-25')]: {
        trackerId: 'habit-b',
        date: '2026-12-25',
        value: 1,
        updatedAt: '2026-12-25T10:00:00Z'
      }
    };

    const combined = buildCombinedDayMatrix(
      2026,
      1,
      entries,
      [countTracker, boolTracker]
    );
    const xmas = combined.weeks.flat().find((c) => c.date === '2026-12-25');
    expect(xmas?.completedTrackers).toBe(2);
    expect(xmas?.level).toBe(4);

    const global = calculateGlobalStats(
      entries,
      [countTracker, boolTracker],
      2026,
      '2026-12-25'
    );
    expect(global.todayCompleted).toBe(2);
    expect(global.yearActiveDays).toBe(1);
    expect(global.totalContributionsYear).toBe(6);

    const grid = buildMonthCalendarGrid(2026, 11, 1, '2026-12-25');
    expect(grid.length % 7).toBe(0);
    expect(grid.some((c) => c.date === '2026-12-25' && c.isToday)).toBe(true);
  });

  it('handles custom activeDays scheduling, streaks skipping unscheduled days, and null targets', () => {
    // 2026-06-01 = Mon (1), 06-02 = Tue (2), 06-03 = Wed (3), 06-05 = Fri (5)
    expect(isTrackerDueOnDate(mwfTracker, '2026-06-01')).toBe(true);
    expect(isTrackerDueOnDate(mwfTracker, '2026-06-02')).toBe(false);
    expect(isTrackerDueOnDate(mwfTracker, '2026-06-03')).toBe(true);

    const entries: Record<string, ContributionEntry> = {
      [entryKey('mwf-workout', '2026-06-01')]: {
        trackerId: 'mwf-workout',
        date: '2026-06-01',
        value: 1,
        updatedAt: '2026-06-01T20:00:00Z'
      },
      [entryKey('mwf-workout', '2026-06-03')]: {
        trackerId: 'mwf-workout',
        date: '2026-06-03',
        value: 1,
        updatedAt: '2026-06-03T20:00:00Z'
      },
      [entryKey('mwf-workout', '2026-06-05')]: {
        trackerId: 'mwf-workout',
        date: '2026-06-05',
        value: 1,
        updatedAt: '2026-06-05T20:00:00Z'
      }
    };

    // Unscheduled Tue & Thu do not break the streak -> streak = 3
    const stats = calculateTrackerStats(entries, mwfTracker, 2026, '2026-06-06');
    expect(stats.currentStreak).toBe(3);
    expect(stats.longestStreak).toBe(3);

    const weeks = buildWeekSummaries(2026, 1, entries, mwfTracker);
    expect(weeks[0].target).toBeNull();
    // Boolean trackers without explicit target evaluate % against committed scheduledDays
    expect(weeks[0].scheduledDays).toBeGreaterThan(0);
    expect(weeks[0].percent).toBe(0);

    const months = buildMonthSummaries(2026, entries, mwfTracker);
    expect(months[5].target).toBeNull();
    expect(months[5].scheduledDays).toBe(13); // 13 Mon/Wed/Fri in June 2026
    expect(months[5].percent).toBe(Math.round((3 / 13) * 100));
    expect(months[5].total).toBe(3);

    // Bounded startDate & endDate should exclude dates outside the range
    const bounded: Tracker = {
      ...mwfTracker,
      startDate: '2026-06-03',
      endDate: '2026-06-05'
    };
    expect(isTrackerDueOnDate(bounded, '2026-06-01')).toBe(false);
    expect(isTrackerDueOnDate(bounded, '2026-06-03')).toBe(true);
    expect(isTrackerDueOnDate(bounded, '2026-06-05')).toBe(true);
    expect(isTrackerDueOnDate(bounded, '2026-06-08')).toBe(false);

    // Resumed tracker with paused gap (11..16 active, 17..24 paused, 25.. active)
    const resumed: Tracker = {
      ...countTracker,
      startDate: '2026-12-11',
      endDate: null,
      pausedRanges: [{ from: '2026-12-17', to: '2026-12-24' }]
    };
    expect(isTrackerDueOnDate(resumed, '2026-12-11')).toBe(true);
    expect(isTrackerDueOnDate(resumed, '2026-12-16')).toBe(true);
    expect(isTrackerDueOnDate(resumed, '2026-12-17')).toBe(false);
    expect(isTrackerDueOnDate(resumed, '2026-12-24')).toBe(false);
    expect(isTrackerDueOnDate(resumed, '2026-12-25')).toBe(true);
  });

  it('computes repeat bounds: up to endDate when bounded (>64d allowed), or max 64 days when ongoing', () => {
    const bounded100d: Tracker = {
      ...countTracker,
      startDate: '2026-01-01',
      endDate: '2026-04-10', // 99 days after Jan 1
      pausedRanges: [{ from: '2026-02-01', to: '2026-02-05' }]
    };
    const boundsBounded = getTrackerRepeatBounds(bounded100d, '2026-01-01');
    expect(boundsBounded.isBounded).toBe(true);
    expect(boundsBounded.maxDate).toBe('2026-04-10');

    const boundedDates = getTrackerRepeatDates(bounded100d, '2026-01-01');
    expect(boundedDates[0]).toBe('2026-01-01');
    expect(boundedDates[boundedDates.length - 1]).toBe('2026-04-10');
    expect(boundedDates).not.toContain('2026-02-01');
    expect(boundedDates).not.toContain('2026-02-05');
    expect(boundedDates.length).toBe(100 - 5);

    const ongoing: Tracker = {
      ...countTracker,
      startDate: '2026-01-01',
      endDate: null
    };
    const boundsOngoing = getTrackerRepeatBounds(ongoing, '2026-01-01');
    expect(boundsOngoing.isBounded).toBe(false);
    expect(boundsOngoing.maxDate).toBe('2026-03-06'); // Jan 1 + 64 days

    // Even if untilDate is far in the future, ongoing caps at 64 days
    const ongoingDates = getTrackerRepeatDates(ongoing, '2026-01-01', '2026-12-31');
    expect(ongoingDates[ongoingDates.length - 1]).toBe('2026-03-06');
    expect(ongoingDates.length).toBe(65); // inclusive of Jan 1..Mar 6
  });

  it('evaluates committed activeDays (e.g. Mon-Thu 4/4 = 100%) instead of 7 days/week', () => {
    const monThuTracker: Tracker = {
      ...boolTracker,
      id: 'mon-thu',
      name: 'Mon-Thu Study',
      activeDays: [1, 2, 3, 4], // Mon, Tue, Wed, Thu
      startDate: '2026-06-01', // Monday
      endDate: null,
      weeklyTarget: null,
      monthlyTarget: null
    };
    const entries: Record<string, ContributionEntry> = {};
    for (const d of ['2026-06-01', '2026-06-02', '2026-06-03', '2026-06-04']) {
      entries[entryKey('mon-thu', d)] = {
        trackerId: 'mon-thu',
        date: d,
        value: 1,
        updatedAt: `${d}T12:00:00Z`
      };
    }

    const weeks = buildWeekSummaries(2026, 1, entries, monThuTracker);
    const juneWeek = weeks.find((w) => w.startDate === '2026-06-01')!;
    expect(juneWeek.scheduledDays).toBe(4);
    expect(juneWeek.activeDays).toBe(4);
    expect(juneWeek.percent).toBe(100);
    expect(juneWeek.level).toBe(4);

    // By Sunday 2026-06-07, only 4 scheduled days elapsed and all 4 are done -> 100%
    const stats = calculateTrackerStats(entries, monThuTracker, 2026, '2026-06-07');
    expect(stats.elapsedScheduledDays).toBe(4);
    expect(stats.yearCompletionRate).toBe(100);
  });

  it('counts only scheduled trackers per day in buildCombinedDayMatrix', () => {
    // 2026-06-01 is Mon (both mwfTracker & countTracker due)
    // 2026-06-02 is Tue (only countTracker due; mwfTracker NOT due)
    const entries: Record<string, ContributionEntry> = {
      [entryKey('work-a', '2026-06-02')]: {
        trackerId: 'work-a',
        date: '2026-06-02',
        value: 2,
        updatedAt: '2026-06-02T10:00:00Z'
      }
    };
    const completedTasks = new Set<string>([entryKey('mwf-workout', '2026-06-01')]);

    const combined = buildCombinedDayMatrix(
      2026,
      1,
      entries,
      [countTracker, mwfTracker],
      completedTasks
    );
    const mon = combined.weeks.flat().find((c) => c.date === '2026-06-01')!;
    const tue = combined.weeks.flat().find((c) => c.date === '2026-06-02')!;

    expect(mon.totalTrackers).toBe(2);
    expect(mon.completedTrackers).toBe(1);

    // On Tuesday, only work-a is scheduled, and it's done -> 1/1 -> level 4
    expect(tue.totalTrackers).toBe(1);
    expect(tue.completedTrackers).toBe(1);
    expect(tue.level).toBe(4);
  });

  it('stays fast on 3-year scale datasets (15 trackers x 1095 days)', () => {
    const trackers: Tracker[] = Array.from({ length: 15 }, (_, i) => ({
      ...boolTracker,
      id: `tr-${i}`,
      name: `Tracker ${i}`,
      startDate: '2024-01-01',
      activeDays: i % 2 === 0 ? [1, 2, 3, 4, 5] : [0, 1, 2, 3, 4, 5, 6]
    }));

    const entries: Record<string, ContributionEntry> = {};
    const start = new Date(2024, 0, 1);
    for (let dayOffset = 0; dayOffset < 1095; dayOffset++) {
      const d = new Date(start);
      d.setDate(start.getDate() + dayOffset);
      const dateStr = formatLocalDate(d);
      for (let t = 0; t < trackers.length; t++) {
        if ((dayOffset + t) % 3 !== 0) {
          entries[entryKey(trackers[t].id, dateStr)] = {
            trackerId: trackers[t].id,
            date: dateStr,
            value: 1,
            updatedAt: `${dateStr}T12:00:00Z`
          };
        }
      }
    }

    const t0 = performance.now();
    const matrix = buildCombinedDayMatrix(2026, 1, entries, trackers);
    const stats = calculateGlobalStats(entries, trackers, 2026, '2026-12-27');
    const elapsedMs = performance.now() - t0;

    expect(matrix.weeks.length).toBeGreaterThanOrEqual(52);
    expect(stats.yearActiveDays).toBeGreaterThan(200);
    expect(elapsedMs).toBeLessThan(500);
  });
});
