import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, describe, expect, it } from 'vitest';
import { applyAiActionsToStore } from '../src/main/aiApply';
import { LocalJsonStore } from '../src/main/store';
import { isTrackerDueOnDate } from '../src/shared/aggregations';
import {
  computeActionImpactWarnings,
  sanitizeAiPlan
} from '../src/shared/aiActions';
import {
  getHolidaysOnDate,
  getNextUpcomingBreakSegment,
  getSegmentTrackerIds,
  isDateInBreak,
  trackerOverlapsDateRange
} from '../src/shared/holidays';

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'contrib-tracker-hol-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('Multi-Segment Breaks & Holidays', () => {
  it('evaluates multi-segment breaks accurately and keeps gap days active in store', () => {
    const store = new LocalJsonStore({ userDataDir: makeTempDir() });
    const created = store.createTracker({
      name: 'SQL Study',
      description: '',
      mode: 'boolean',
      activeDays: [0, 1, 2, 3, 4, 5, 6],
      startDate: '2027-01-01',
      endDate: '2027-01-12',
      unit: '',
      palette: 'sky',
      thresholds: { l1: 1, l2: 2, l3: 3, l4: 4 },
      weeklyTarget: null,
      monthlyTarget: null
    });
    const sql = created.trackers[0];

    // Add Tracker Time on Jan 2 (in seg 1), Jan 4 (GAP between seg 1 & 2), Jan 7 (in seg 2)
    store.upsertDayTasksBatch([
      {
        date: '2027-01-02',
        title: 'SQL Study',
        trackerId: sql.id,
        allDay: false,
        startTime: '20:00',
        endTime: '21:00',
        completed: false,
        palette: 'sky'
      },
      {
        date: '2027-01-04',
        title: 'SQL Study',
        trackerId: sql.id,
        allDay: false,
        startTime: '20:00',
        endTime: '21:00',
        completed: false,
        palette: 'sky'
      },
      {
        date: '2027-01-07',
        title: 'SQL Study',
        trackerId: sql.id,
        allDay: false,
        startTime: '20:00',
        endTime: '21:00',
        completed: false,
        palette: 'sky'
      }
    ]);

    const after = store.createBreak({
      name: 'Tet Break',
      from: '2027-01-01',
      to: '2027-01-10',
      segments: [
        { from: '2027-01-01', to: '2027-01-03', label: 'Part 1' },
        { from: '2027-01-06', to: '2027-01-10', label: 'Part 2' }
      ],
      trackerIds: [sql.id]
    });

    const bp = after.breaks[0];
    const updatedSql = after.trackers[0];

    expect(isDateInBreak(bp, '2027-01-02')).toBe(true);
    expect(isDateInBreak(bp, '2027-01-04')).toBe(false);
    expect(isDateInBreak(bp, '2027-01-07')).toBe(true);

    expect(isTrackerDueOnDate(updatedSql, '2027-01-02')).toBe(false);
    expect(isTrackerDueOnDate(updatedSql, '2027-01-04')).toBe(true);
    expect(isTrackerDueOnDate(updatedSql, '2027-01-07')).toBe(false);

    // Only Jan 4 Tracker Time survives!
    expect(after.dayTasks.map((t) => t.date)).toEqual(['2027-01-04']);
  });

  it('returns international and custom holidays without affecting trackers', () => {
    const custom = [
      {
        id: 'hol-1',
        name: 'My Anniversary',
        date: '2025-08-15',
        annual: true,
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z'
      },
      {
        id: 'hol-2',
        name: 'Graduation Day',
        date: '2026-12-25',
        annual: false,
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z'
      }
    ];

    // Dec 25, 2026 has both Christmas Day (international) + Graduation Day (custom)
    const dec25 = getHolidaysOnDate('2026-12-25', custom, true, 'en');
    expect(dec25.map((h) => h.name)).toEqual(['Christmas Day', 'Graduation Day']);

    // Turning off international hides Christmas Day, keeps custom
    const dec25NoIntl = getHolidaysOnDate('2026-12-25', custom, false, 'en');
    expect(dec25NoIntl.map((h) => h.name)).toEqual(['Graduation Day']);

    // Annual custom holiday repeats in 2027
    const aug15 = getHolidaysOnDate('2027-08-15', custom, true, 'vi');
    expect(aug15.map((h) => h.name)).toEqual(['My Anniversary']);
  });

  it('supports AI multi-segment create_break, accurate impact count, and create_holiday / delete_holiday', () => {
    const store = new LocalJsonStore({ userDataDir: makeTempDir() });
    const created = store.createTracker({
      name: 'Reading',
      description: '',
      mode: 'boolean',
      activeDays: [0, 1, 2, 3, 4, 5, 6],
      startDate: '2027-01-01',
      endDate: null,
      unit: '',
      palette: 'peach',
      thresholds: { l1: 1, l2: 2, l3: 3, l4: 4 },
      weeklyTarget: null,
      monthlyTarget: null
    });
    const reading = created.trackers[0];

    store.upsertDayTasksBatch([
      {
        date: '2027-01-02',
        title: 'Reading',
        trackerId: reading.id,
        allDay: false,
        startTime: '21:00',
        endTime: '22:00',
        completed: false,
        palette: 'peach'
      },
      {
        date: '2027-01-05', // gap day -> should NOT be counted in impact warning
        title: 'Reading',
        trackerId: reading.id,
        allDay: false,
        startTime: '21:00',
        endTime: '22:00',
        completed: false,
        palette: 'peach'
      }
    ]);

    const plan = sanitizeAiPlan(
      {
        summary: 'Multi-segment break + custom holiday',
        actions: [
          {
            type: 'create_break',
            name: 'Split Holiday',
            segments: [
              { from: '2027-01-01', to: '2027-01-03' },
              { from: '2027-01-07', to: '2027-01-09' }
            ],
            trackerIds: [reading.id]
          },
          {
            type: 'create_holiday',
            name: 'Company Founding Day',
            date: '2027-03-15',
            annual: true
          }
        ]
      },
      store.getData(),
      '2026-12-26'
    );

    expect(plan.actions).toHaveLength(2);
    // Impact warning counts ONLY Jan 2 (not Jan 5 gap day!)
    expect(computeActionImpactWarnings(plan.actions, store.getData()).totalRemovedCount).toBe(1);

    const after = applyAiActionsToStore(store, plan.actions);
    expect(after.breaks[0].segments).toHaveLength(2);
    expect(after.dayTasks.map((t) => t.date)).toEqual(['2027-01-05']);
    expect(after.customHolidays).toHaveLength(1);
    expect(after.customHolidays[0].name).toBe('Company Founding Day');

    // Delete custom holiday via AI
    const delPlan = sanitizeAiPlan(
      {
        summary: 'Delete holiday',
        actions: [
          {
            type: 'delete_holiday',
            holidayName: 'Company Founding Day'
          }
        ]
      },
      after,
      '2026-12-26'
    );
    const afterDel = applyAiActionsToStore(store, delPlan.actions);
    expect(afterDel.customHolidays).toHaveLength(0);
  });

  it('picks ongoing or soonest upcoming segment and syncs per-segment affected trackers', () => {
    // 1. Upcoming segment prioritization
    const segs = [
      { from: '2026-01-01', to: '2026-01-05' },
      { from: '2026-12-28', to: '2026-12-30' },
      { from: '2027-02-01', to: '2027-02-05' }
    ];
    expect(getNextUpcomingBreakSegment(segs, '2026-12-26')).toEqual({
      segment: segs[1],
      status: 'upcoming'
    });
    expect(getNextUpcomingBreakSegment(segs, '2026-12-29')).toEqual({
      segment: segs[1],
      status: 'ongoing'
    });
    expect(getNextUpcomingBreakSegment(segs, '2027-06-01')).toEqual({
      segment: segs[2],
      status: 'past'
    });

    // 2. Per-segment trackerIds & overlap filter
    const store = new LocalJsonStore({ userDataDir: makeTempDir() });
    store.createTracker({
      name: 'Tracker A',
      description: '',
      mode: 'boolean',
      activeDays: [0, 1, 2, 3, 4, 5, 6],
      startDate: '2026-12-01',
      endDate: '2026-12-20',
      unit: '',
      palette: 'sky',
      thresholds: { l1: 1, l2: 2, l3: 3, l4: 4 },
      weeklyTarget: null,
      monthlyTarget: null
    });
    store.createTracker({
      name: 'Tracker B',
      description: '',
      mode: 'boolean',
      activeDays: [0, 1, 2, 3, 4, 5, 6],
      startDate: '2026-12-15',
      endDate: null,
      unit: '',
      palette: 'sage',
      thresholds: { l1: 1, l2: 2, l3: 3, l4: 4 },
      weeklyTarget: null,
      monthlyTarget: null
    });
    const [trA, trB] = store.getData().trackers;

    expect(trackerOverlapsDateRange(trA, '2026-12-21', '2026-12-30')).toBe(false);
    expect(trackerOverlapsDateRange(trB, '2026-12-21', '2026-12-30')).toBe(true);
    expect(trackerOverlapsDateRange(trB, '2026-12-01', '2026-12-10')).toBe(false);

    const next = store.createBreak({
      name: 'Custom Split Break',
      from: '2026-12-10',
      to: '2026-12-28',
      segments: [
        { from: '2026-12-10', to: '2026-12-12', trackerIds: [trA.id] },
        { from: '2026-12-25', to: '2026-12-28', trackerIds: [trB.id] }
      ],
      trackerIds: [trA.id, trB.id]
    });
    const bp = next.breaks[0];
    expect(getSegmentTrackerIds(bp, bp.segments![0])).toEqual([trA.id]);
    expect(getSegmentTrackerIds(bp, bp.segments![1])).toEqual([trB.id]);

    const afterA = next.trackers.find((t) => t.id === trA.id)!;
    const afterB = next.trackers.find((t) => t.id === trB.id)!;
    expect(afterA.pausedRanges).toEqual([
      { from: '2026-12-10', to: '2026-12-12', breakId: bp.id }
    ]);
    expect(afterB.pausedRanges).toEqual([
      { from: '2026-12-25', to: '2026-12-28', breakId: bp.id }
    ]);
  });
});
