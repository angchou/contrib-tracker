import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, describe, expect, it } from 'vitest';
import { buildRichAiContext } from '../src/main/aiContext';
import { LocalJsonStore } from '../src/main/store';
import { matchSlashSkill } from '../src/shared/aiSkills';

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'contrib-tracker-aictx-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('buildRichAiContext', () => {
  it('builds rich context with stats, compressed schedules, 14-day agenda, recent entries, and profile/settings', () => {
    const store = new LocalJsonStore({ userDataDir: makeTempDir() });
    store.updateProfile({
      displayName: 'Ciigan',
      bio: 'Focus on SQL and fitness'
    });
    const d1 = store.createTracker({
      name: 'SQL Study',
      description: 'Daily SQL practice',
      mode: 'boolean',
      activeDays: [0, 1, 2, 3, 4, 5, 6],
      startDate: '2026-12-01',
      endDate: null,
      unit: '',
      palette: 'sky',
      thresholds: { l1: 1, l2: 2, l3: 3, l4: 4 },
      weeklyTarget: 5,
      monthlyTarget: null
    });
    const sql = d1.trackers[0];

    const d2 = store.createTracker({
      name: 'Old Sprint',
      description: '',
      mode: 'boolean',
      activeDays: [1, 2, 3, 4, 5],
      startDate: '2026-11-01',
      endDate: '2026-12-10',
      unit: '',
      palette: 'peach',
      thresholds: { l1: 1, l2: 2, l3: 3, l4: 4 },
      weeklyTarget: null,
      monthlyTarget: null
    });
    const oldSprint = d2.trackers.find((t) => t.name === 'Old Sprint')!;

    // Logs: 2 days streak including today (2026-12-25) + 1 old log outside 14d window
    store.upsertEntry({
      trackerId: sql.id,
      date: '2026-12-24',
      value: 1,
      note: 'JOINs'
    });
    store.upsertEntry({
      trackerId: sql.id,
      date: '2026-12-25',
      value: 1,
      note: 'Window functions'
    });
    store.upsertEntry({
      trackerId: sql.id,
      date: '2026-12-02',
      value: 1,
      note: 'Too old for 14d'
    });

    // Repeated Tracker Time blocks + standalone task
    store.upsertDayTasksBatch([
      {
        date: '2026-12-25',
        title: 'SQL Study',
        trackerId: sql.id,
        allDay: false,
        startTime: '20:00',
        endTime: '21:00',
        completed: true,
        palette: 'sky'
      },
      {
        date: '2026-12-26',
        title: 'SQL Study',
        trackerId: sql.id,
        allDay: false,
        startTime: '20:00',
        endTime: '21:00',
        completed: false,
        palette: 'sky'
      },
      {
        date: '2026-12-25',
        title: 'Buy groceries',
        allDay: false,
        startTime: '17:00',
        endTime: '18:00',
        note: 'Milk and eggs',
        completed: false,
        palette: 'sage'
      }
    ]);

    store.createBreak({
      name: 'New Year',
      from: '2026-12-31',
      to: '2027-01-01',
      trackerIds: [sql.id]
    });

    const ctx = buildRichAiContext(store.getData(), '2026-12-25', {
      activePage: 'today',
      selectedDate: '2026-12-25',
      activeTrackerId: sql.id
    });

    expect(ctx.profile.displayName).toBe('Ciigan');
    expect(ctx.profile.bio).toBe('Focus on SQL and fitness');
    expect(ctx.focusedTracker).toEqual({ id: sql.id, name: 'SQL Study' });

    const sqlSummary = ctx.trackers.find((t) => t.id === sql.id)!;
    expect(sqlSummary.ended).toBe(false);
    expect(sqlSummary.dueToday).toBe(true);
    expect(sqlSummary.loggedToday).toBe(true);
    expect(sqlSummary.todayNote).toBe('Window functions');
    expect(sqlSummary.stats.currentStreak).toBe(2);

    const oldSummary = ctx.trackers.find((t) => t.id === oldSprint.id)!;
    expect(oldSummary.ended).toBe(true);

    // Compressed schedules group the 2 identical 20:00-21:00 blocks into 1 entry
    expect(ctx.compressedTrackerSchedules).toHaveLength(1);
    expect(ctx.compressedTrackerSchedules[0]).toMatchObject({
      trackerId: sql.id,
      timeSlot: '20:00-21:00',
      count: 2,
      firstDate: '2026-12-25',
      lastDate: '2026-12-26'
    });

    // 14-day agenda
    expect(ctx.agenda14Days).toHaveLength(14);
    expect(ctx.agenda14Days[0].date).toBe('2026-12-25');
    expect(ctx.agenda14Days[0].tasks).toHaveLength(2);
    expect(
      ctx.agenda14Days[0].tasks.find((t) => t.title === 'Buy groceries')?.note
    ).toBe('Milk and eggs');
    // Day 3 (2026-12-27) has SQL due without a time block
    expect(ctx.agenda14Days[2].unscheduledDueTrackers).toContain('SQL Study');
    // Break on 2026-12-31
    expect(
      ctx.agenda14Days.find((d) => d.date === '2026-12-31')?.breaks
    ).toEqual(['New Year']);

    // Recent entries only include 14-day window (2026-12-25 & 2026-12-24, excluding 2026-12-02)
    expect(ctx.recentEntries14Days).toHaveLength(2);
    expect(ctx.recentEntries14Days[0].date).toBe('2026-12-25');
    expect(ctx.breaks[0].trackerNames).toEqual(['SQL Study']);

    // healthSummary checks
    expect(ctx.healthSummary.endedTrackers).toEqual([
      { id: oldSprint.id, name: 'Old Sprint', endDate: '2026-12-10' }
    ]);
    const sqlWeek = ctx.healthSummary.weekStats.find((w) => w.trackerId === sql.id);
    expect(sqlWeek?.loggedLast7Days).toBe(2);
    expect(sqlWeek?.dueLast7Days).toBe(7);
  });

  it('detects time conflicts, overdue standalone tasks, expiring trackers, and parses slash skills', () => {
    const store = new LocalJsonStore({ userDataDir: makeTempDir() });
    store.createTracker({
      name: 'Exam Prep',
      description: '',
      mode: 'boolean',
      activeDays: [1, 2, 3, 4, 5],
      startDate: '2026-12-01',
      endDate: '2027-01-02', // expiring within 14 days of 2026-12-25
      unit: '',
      palette: 'lavender',
      thresholds: { l1: 1, l2: 2, l3: 3, l4: 4 },
      weeklyTarget: null,
      monthlyTarget: null
    });

    store.upsertDayTasksBatch([
      {
        date: '2026-12-26',
        title: 'Meeting A',
        allDay: false,
        startTime: '10:00',
        endTime: '11:30',
        completed: false,
        palette: 'sky'
      },
      {
        date: '2026-12-26',
        title: 'Meeting B',
        allDay: false,
        startTime: '11:00',
        endTime: '12:00',
        completed: false,
        palette: 'peach'
      },
      {
        date: '2026-12-20',
        title: 'Overdue Task',
        allDay: true,
        completed: false,
        palette: 'sage'
      }
    ]);

    const ctx = buildRichAiContext(store.getData(), '2026-12-25');
    expect(ctx.healthSummary.timeConflicts).toHaveLength(1);
    expect(ctx.healthSummary.timeConflicts[0].date).toBe('2026-12-26');
    expect(ctx.healthSummary.overdueStandaloneTasks).toHaveLength(1);
    expect(ctx.healthSummary.overdueStandaloneTasks[0].title).toBe('Overdue Task');
    expect(ctx.healthSummary.expiringSoonTrackers).toHaveLength(1);
    expect(ctx.healthSummary.expiringSoonTrackers[0].name).toBe('Exam Prep');

    const matched = matchSlashSkill('/check-conflicts ưu tiên buổi sáng');
    expect(matched?.skill.id).toBe('check-conflicts');
    expect(matched?.restPrompt).toBe('ưu tiên buổi sáng');
  });
});
