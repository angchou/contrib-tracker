import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, describe, expect, it } from 'vitest';
import { applyAiActionsToStore } from '../src/main/aiApply';
import { LocalJsonStore } from '../src/main/store';
import { isTrackerDueOnDate } from '../src/shared/aggregations';
import {
  computeActionImpactWarnings,
  extractJsonFromText,
  sanitizeAiPlan
} from '../src/shared/aiActions';

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'contrib-tracker-ai-test-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('AI Configuration Actions', () => {
  it('extracts JSON from raw text and fenced markdown blocks', () => {
    expect(extractJsonFromText('{"summary":"ok","actions":[]}')).toEqual({
      summary: 'ok',
      actions: []
    });
    expect(
      extractJsonFromText(
        'Here is your plan:\n```json\n{"summary":"fenced","actions":[]}\n```'
      )
    ).toEqual({ summary: 'fenced', actions: [] });
  });

  it('sanitizes invalid fields safely and rejects non-existent update_tracker targets', () => {
    const store = new LocalJsonStore({ userDataDir: makeTempDir() });
    const data = store.getData();

    const plan = sanitizeAiPlan(
      {
        summary: 'Mixed plan',
        actions: [
          {
            type: 'create_tracker',
            tempId: 'gym-temp',
            name: 'Gym',
            mode: 'boolean',
            activeDays: [1, 3, 5],
            startDate: '2026-12-28',
            endDate: '2026-12-01', // invalid (< startDate) -> null + warning
            palette: 'neon-invalid' // invalid -> fallback sage
          },
          {
            type: 'update_tracker',
            trackerId: 'does-not-exist',
            patch: { name: 'Ghost' }
          },
          {
            type: 'update_settings',
            patch: { language: 'vi', zoom: 125, reminderTime: '20:30' }
          }
        ]
      },
      data,
      '2026-12-25'
    );

    expect(plan.actions).toHaveLength(2);
    expect(plan.warnings.length).toBeGreaterThanOrEqual(2);
    const created = plan.actions[0];
    expect(created.type).toBe('create_tracker');
    if (created.type === 'create_tracker') {
      expect(created.endDate).toBeNull();
      expect(created.palette).toBe('sage');
    }
  });

  it('applies create_tracker with repeated scheduleTime, then create_break auto-prunes overlapping Tracker Time', () => {
    const store = new LocalJsonStore({ userDataDir: makeTempDir() });
    const initial = store.getData();

    const plan = sanitizeAiPlan(
      JSON.stringify({
        summary: 'Create Gym MWF + Holiday Break',
        actions: [
          {
            type: 'create_tracker',
            tempId: 't-gym',
            name: 'Gym',
            mode: 'boolean',
            activeDays: [1, 3, 5], // Mon, Wed, Fri
            startDate: '2026-12-28', // Mon
            endDate: '2027-01-08', // Fri (6 MWF days: 12-28, 12-30, 01-01, 01-04, 01-06, 01-08)
            palette: 'lavender',
            scheduleTime: {
              allDay: false,
              startTime: '18:00',
              endTime: '19:30',
              repeat: true
            }
          },
          {
            type: 'create_break',
            name: 'New Year Break',
            from: '2026-12-31',
            to: '2027-01-02', // covers Fri 2027-01-01
            trackerIds: ['t-gym']
          },
          {
            type: 'create_day_task',
            date: '2026-12-26',
            title: 'Buy gym shoes',
            allDay: false,
            startTime: '10:00',
            endTime: '11:00',
            palette: 'sky'
          }
        ]
      }),
      initial,
      '2026-12-25'
    );

    const after = applyAiActionsToStore(store, plan.actions);
    const gym = after.trackers.find((t) => t.name === 'Gym');
    expect(gym).toBeTruthy();
    expect(after.breaks).toHaveLength(1);
    expect(after.breaks[0].trackerIds).toEqual([gym!.id]);

    // 6 MWF dates minus 2027-01-01 (pruned by break) = 5 gym Tracker Time blocks
    const gymDates = after.dayTasks
      .filter((dt) => dt.trackerId === gym!.id)
      .map((dt) => dt.date)
      .sort();
    expect(gymDates).toEqual([
      '2026-12-28',
      '2026-12-30',
      '2027-01-04',
      '2027-01-06',
      '2027-01-08'
    ]);

    // Standalone day task was created too
    expect(
      after.dayTasks.some(
        (dt) => dt.title === 'Buy gym shoes' && dt.date === '2026-12-26'
      )
    ).toBe(true);
  });

  it('preserves clarification, computes dry-run impact warnings, and supports 1-click snapshot restore', () => {
    const store = new LocalJsonStore({ userDataDir: makeTempDir() });
    const created = store.createTracker({
      name: 'Gym',
      description: '',
      mode: 'boolean',
      activeDays: [1, 2, 3, 4, 5], // Mon..Fri
      startDate: '2026-12-28',
      endDate: '2027-01-01',
      unit: '',
      palette: 'lavender',
      thresholds: { l1: 1, l2: 2, l3: 3, l4: 4 },
      weeklyTarget: null,
      monthlyTarget: null
    });
    const gym = created.trackers.find((t) => t.name === 'Gym')!;
    store.upsertDayTasksBatch([
      {
        date: '2026-12-28', // Mon
        title: 'Gym',
        trackerId: gym.id,
        allDay: false,
        startTime: '18:00',
        endTime: '19:00',
        completed: false,
        palette: 'lavender'
      },
      {
        date: '2026-12-31', // Thu (uncompleted -> would be removed if narrowed to Mon-Wed)
        title: 'Gym',
        trackerId: gym.id,
        allDay: false,
        startTime: '18:00',
        endTime: '19:00',
        completed: false,
        palette: 'lavender'
      },
      {
        date: '2027-01-01', // Fri (completed -> must NOT be counted as removed)
        title: 'Gym',
        trackerId: gym.id,
        allDay: false,
        startTime: '18:00',
        endTime: '19:00',
        completed: true,
        palette: 'lavender'
      }
    ]);

    // 1. Clarification preserved when actions is empty
    const clarify = sanitizeAiPlan(
      {
        summary: '',
        clarification: 'Bạn muốn đổi sang mấy giờ?',
        actions: []
      },
      store.getData(),
      '2026-12-25'
    );
    expect(clarify.clarification).toBe('Bạn muốn đổi sang mấy giờ?');
    expect(clarify.actions).toHaveLength(0);

    // 2. Impact warning counts ONLY uncompleted affected Tracker Time (Thu 12-31)
    const beforeSnapshot = store.getData();
    const narrowPlan = sanitizeAiPlan(
      {
        summary: 'Narrow Gym to Mon-Wed',
        actions: [
          {
            type: 'update_tracker',
            trackerId: gym.id,
            patch: { activeDays: [1, 2, 3] }
          }
        ]
      },
      beforeSnapshot,
      '2026-12-25'
    );
    const impact = computeActionImpactWarnings(narrowPlan.actions, beforeSnapshot);
    expect(impact.totalRemovedCount).toBe(1);

    // 3. Apply and then restoreSnapshot (Undo) brings Thu 12-31 right back
    const afterApply = applyAiActionsToStore(store, narrowPlan.actions);
    expect(afterApply.dayTasks).toHaveLength(2);

    const afterUndo = store.restoreSnapshot(beforeSnapshot);
    expect(afterUndo.dayTasks).toHaveLength(3);
    expect(
      afterUndo.trackers.find((t) => t.id === gym.id)?.activeDays
    ).toEqual([1, 2, 3, 4, 5]);
  });

  it('prevents generating duplicate trackers, duplicate standalone tasks, identical Tracker Time slots, and break-day tasks', () => {
    const store = new LocalJsonStore({ userDataDir: makeTempDir() });
    const created = store.createTracker({
      name: 'SQL Study',
      description: '',
      mode: 'boolean',
      activeDays: [1, 2, 3, 4, 5],
      startDate: '2026-12-28',
      endDate: null,
      unit: '',
      palette: 'sky',
      thresholds: { l1: 1, l2: 2, l3: 3, l4: 4 },
      weeklyTarget: null,
      monthlyTarget: null
    });
    const sql = created.trackers.find((t) => t.name === 'SQL Study')!;
    store.createDayTask({
      date: '2026-12-28',
      title: 'SQL Study',
      trackerId: sql.id,
      allDay: false,
      startTime: '19:00',
      endTime: '20:00',
      completed: false,
      palette: 'sky'
    });
    store.createDayTask({
      date: '2026-12-28',
      title: 'Dentist',
      allDay: false,
      startTime: '09:00',
      endTime: '10:00',
      completed: false,
      palette: 'sage'
    });
    store.createBreak({
      name: 'Exam Break',
      from: '2026-12-30',
      to: '2026-12-30',
      trackerIds: [sql.id]
    });

    const plan = sanitizeAiPlan(
      {
        summary: 'Test dedup',
        actions: [
          // Duplicate tracker name -> skipped
          {
            type: 'create_tracker',
            name: 'sql study',
            mode: 'boolean',
            activeDays: [1, 2, 3, 4, 5],
            startDate: '2026-12-28',
            palette: 'sky'
          },
          // Duplicate standalone task vs existing -> skipped
          {
            type: 'create_day_task',
            date: '2026-12-28',
            title: 'dentist',
            allDay: false,
            startTime: '11:00',
            endTime: '12:00',
            palette: 'sage'
          },
          // New standalone task + duplicate inside same batch -> keep only 1
          {
            type: 'create_day_task',
            date: '2026-12-29',
            title: 'Read book',
            allDay: false,
            startTime: '21:00',
            endTime: '22:00',
            palette: 'peach'
          },
          {
            type: 'create_day_task',
            date: '2026-12-29',
            title: 'Read book',
            allDay: false,
            startTime: '21:00',
            endTime: '22:00',
            palette: 'peach'
          },
          // Exact same Tracker Time slot -> skipped
          {
            type: 'create_day_task',
            date: '2026-12-28',
            title: 'SQL Study',
            trackerId: sql.id,
            allDay: false,
            startTime: '19:00',
            endTime: '20:00',
            palette: 'sky',
            repeatOnTrackerDays: false
          },
          // Same day Tracker Time on a break day -> skipped
          {
            type: 'create_day_task',
            date: '2026-12-30',
            title: 'SQL Study',
            trackerId: sql.id,
            allDay: false,
            startTime: '19:00',
            endTime: '20:00',
            palette: 'sky',
            repeatOnTrackerDays: false
          },
          // Moving existing Tracker Time to a DIFFERENT time -> allowed
          {
            type: 'create_day_task',
            date: '2026-12-28',
            title: 'SQL Study',
            trackerId: sql.id,
            allDay: false,
            startTime: '20:30',
            endTime: '21:30',
            palette: 'sky',
            repeatOnTrackerDays: false
          }
        ]
      },
      store.getData(),
      '2026-12-25'
    );

    expect(plan.actions).toHaveLength(2);
    expect(plan.warnings).toHaveLength(5);
    expect(plan.actions[0].type).toBe('create_day_task');
    expect(plan.actions[1].type).toBe('create_day_task');
    if (plan.actions[1].type === 'create_day_task') {
      expect(plan.actions[1].startTime).toBe('20:30');
    }
  });

  it('supports update_day_task, delete_break, log_entry, delete_entry, reorder_trackers, update_profile, and skipExistingDates', () => {
    const store = new LocalJsonStore({ userDataDir: makeTempDir() });
    const d1 = store.createTracker({
      name: 'SQL Study',
      description: '',
      mode: 'boolean',
      activeDays: [1, 2, 3, 4, 5],
      startDate: '2026-12-28',
      endDate: '2027-01-01',
      unit: '',
      palette: 'sky',
      thresholds: { l1: 1, l2: 2, l3: 3, l4: 4 },
      weeklyTarget: null,
      monthlyTarget: null
    });
    const sql = d1.trackers[0];
    const d2 = store.createTracker({
      name: 'Reading',
      description: '',
      mode: 'count',
      activeDays: [0, 1, 2, 3, 4, 5, 6],
      startDate: '2026-12-01',
      endDate: null,
      unit: 'pages',
      palette: 'peach',
      thresholds: { l1: 5, l2: 15, l3: 30, l4: 50 },
      weeklyTarget: null,
      monthlyTarget: null
    });
    const reading = d2.trackers.find((t) => t.name === 'Reading')!;

    // Existing custom time on 2026-12-28 + standalone task + break
    store.createDayTask({
      date: '2026-12-28',
      title: 'SQL Study',
      trackerId: sql.id,
      allDay: false,
      startTime: '09:00',
      endTime: '10:00',
      completed: false,
      palette: 'sky'
    });
    const withStandalone = store.createDayTask({
      date: '2026-12-26',
      title: 'Team Sync',
      allDay: false,
      startTime: '14:00',
      endTime: '15:00',
      completed: false,
      palette: 'sage'
    });
    const syncTask = withStandalone.dayTasks.find((t) => t.title === 'Team Sync')!;
    const withBreak = store.createBreak({
      name: 'Temp Break',
      from: '2027-01-05',
      to: '2027-01-06',
      trackerIds: [reading.id]
    });
    const tempBreak = withBreak.breaks[0];
    store.upsertEntry({
      trackerId: reading.id,
      date: '2026-12-24',
      value: 10
    });

    const plan = sanitizeAiPlan(
      {
        summary: 'Apply expanded actions',
        actions: [
          // Repeat Tracker Time with default skipExistingDates=true -> keeps 09:00 on 12-28!
          {
            type: 'create_day_task',
            date: '2026-12-28',
            title: 'SQL Study',
            trackerId: sql.id,
            allDay: false,
            startTime: '20:00',
            endTime: '21:00',
            palette: 'sky',
            repeatOnTrackerDays: true
          },
          // Update standalone task time & mark completed
          {
            type: 'update_day_task',
            taskId: syncTask.id,
            patch: { startTime: '16:00', endTime: '17:00', completed: true }
          },
          // Delete break
          {
            type: 'delete_break',
            breakId: tempBreak.id
          },
          // Log entry for count tracker
          {
            type: 'log_entry',
            trackerId: reading.id,
            date: '2026-12-25',
            value: 25,
            note: 'Chapter 3'
          },
          // Delete entry on 2026-12-24
          {
            type: 'delete_entry',
            trackerId: reading.id,
            date: '2026-12-24'
          },
          // Reorder trackers: Reading first
          {
            type: 'reorder_trackers',
            orderedIds: [reading.id, sql.id]
          },
          // Update profile
          {
            type: 'update_profile',
            patch: { displayName: 'New Name', bio: 'Keep shipping', accentColor: 'lavender' }
          },
          // Extended settings
          {
            type: 'update_settings',
            patch: {
              showCalendarDots: false,
              defaultView: 'week',
              reminderDaysOfWeek: [1, 3, 5],
              reminderOnlyIfIncomplete: false
            }
          }
        ]
      },
      store.getData(),
      '2026-12-25'
    );

    expect(plan.actions).toHaveLength(8);
    const after = applyAiActionsToStore(store, plan.actions);

    // 12-28 kept custom 09:00, while 12-29..01-01 got 20:00
    const dec28 = after.dayTasks.find(
      (t) => t.trackerId === sql.id && t.date === '2026-12-28'
    );
    const dec29 = after.dayTasks.find(
      (t) => t.trackerId === sql.id && t.date === '2026-12-29'
    );
    expect(dec28?.startTime).toBe('09:00');
    expect(dec29?.startTime).toBe('20:00');

    // Standalone task updated
    const updatedSync = after.dayTasks.find((t) => t.id === syncTask.id);
    expect(updatedSync?.startTime).toBe('16:00');
    expect(updatedSync?.completed).toBe(true);

    // Break deleted
    expect(after.breaks).toHaveLength(0);

    // Entries logged & deleted
    expect(after.entries[`${reading.id}:2026-12-25`]?.value).toBe(25);
    expect(after.entries[`${reading.id}:2026-12-25`]?.note).toBe('Chapter 3');
    expect(after.entries[`${reading.id}:2026-12-24`]).toBeUndefined();

    // Trackers reordered
    expect(after.trackers.map((t) => t.id)).toEqual([reading.id, sql.id]);

    // Profile & extended settings updated
    expect(after.profile.displayName).toBe('New Name');
    expect(after.profile.bio).toBe('Keep shipping');
    expect(after.profile.accentColor).toBe('lavender');
    expect(after.settings.showCalendarDots).toBe(false);
    expect(after.settings.defaultView).toBe('week');
    expect(after.settings.reminder.daysOfWeek).toEqual([1, 3, 5]);
    expect(after.settings.reminder.onlyIfIncomplete).toBe(false);
  });

  it('supports end_tracker, resume_tracker (preserving gap), duplicate_tracker, batch_log_entries, bulk_shift_tasks, clear_completed_tasks, and navigate_app', () => {
    const store = new LocalJsonStore({ userDataDir: makeTempDir() });
    const d1 = store.createTracker({
      name: 'SQL Study',
      description: 'Core SQL',
      mode: 'boolean',
      activeDays: [1, 2, 3, 4, 5],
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
      name: 'Gym',
      description: '',
      mode: 'boolean',
      activeDays: [1, 3, 5],
      startDate: '2026-12-01',
      endDate: '2026-12-16', // ended on Dec 16
      unit: '',
      palette: 'lavender',
      thresholds: { l1: 1, l2: 2, l3: 3, l4: 4 },
      weeklyTarget: 3,
      monthlyTarget: null
    });
    const gym = d2.trackers.find((t) => t.name === 'Gym')!;

    store.upsertDayTasksBatch([
      // Completed standalone -> SHOULD be removed by clear_completed_tasks
      {
        date: '2026-12-20',
        title: 'Done One-Off',
        allDay: true,
        completed: true,
        palette: 'sage'
      },
      // Completed Tracker Time -> must NEVER be removed by clear_completed_tasks
      {
        date: '2026-12-21',
        title: 'SQL Study',
        trackerId: sql.id,
        allDay: false,
        startTime: '19:00',
        endTime: '20:00',
        completed: true,
        palette: 'sky'
      },
      // Uncompleted task to bulk shift (+1 day, +60 min)
      {
        date: '2026-12-26',
        title: 'Call Mentor',
        allDay: false,
        startTime: '14:00',
        endTime: '15:00',
        completed: false,
        palette: 'peach'
      }
    ]);

    const plan = sanitizeAiPlan(
      {
        summary: 'Test 7 new system actions',
        actions: [
          {
            type: 'end_tracker',
            trackerId: sql.id,
            endDate: '2026-12-25'
          },
          {
            type: 'resume_tracker',
            trackerId: gym.id,
            resumeDate: '2026-12-25',
            newEndDate: null
          },
          {
            type: 'duplicate_tracker',
            sourceTrackerId: sql.id,
            newName: 'SQL Advanced',
            startDate: '2026-12-26',
            palette: 'indigo'
          },
          {
            type: 'batch_log_entries',
            entries: [
              { trackerId: sql.id, date: '2026-12-24', value: 1 },
              { trackerId: sql.id, date: '2026-12-25', value: 1, note: 'Done' }
            ]
          },
          {
            type: 'bulk_shift_tasks',
            from: '2026-12-26',
            to: '2026-12-26',
            title: 'Call Mentor',
            shiftDays: 1,
            shiftMinutes: 60
          },
          {
            type: 'clear_completed_tasks',
            from: '2026-12-01',
            to: '2026-12-25'
          },
          {
            type: 'navigate_app',
            page: 'today',
            selectedDate: '2026-12-28'
          }
        ]
      },
      store.getData(),
      '2026-12-25'
    );

    expect(plan.actions).toHaveLength(7);
    const after = applyAiActionsToStore(store, plan.actions);

    // 1. end_tracker
    expect(after.trackers.find((t) => t.id === sql.id)?.endDate).toBe('2026-12-25');

    // 2. resume_tracker appends a new open activeSegment and keeps Dec 17..Dec 24 inactive
    const resumedGym = after.trackers.find((t) => t.id === gym.id)!;
    expect(resumedGym.endDate).toBeNull();
    expect(resumedGym.activeSegments).toEqual([
      { from: '2026-12-01', to: '2026-12-16' },
      { from: '2026-12-25', to: null }
    ]);
    expect(isTrackerDueOnDate(resumedGym, '2026-12-18')).toBe(false);
    expect(isTrackerDueOnDate(resumedGym, '2026-12-25')).toBe(true);

    // Re-ending the resumed tracker closes ONLY the new segment — preserves BOTH rounds!
    const reEndPlan = sanitizeAiPlan(
      {
        summary: 'End Gym again on Dec 30',
        actions: [{ type: 'end_tracker', trackerId: gym.id, endDate: '2026-12-30' }]
      },
      after,
      '2026-12-30'
    );
    const afterReEnd = applyAiActionsToStore(store, reEndPlan.actions);
    const reEndedGym = afterReEnd.trackers.find((t) => t.id === gym.id)!;
    expect(reEndedGym.endDate).toBe('2026-12-30');
    expect(reEndedGym.activeSegments).toEqual([
      { from: '2026-12-01', to: '2026-12-16' },
      { from: '2026-12-25', to: '2026-12-30' }
    ]);

    // 3. duplicate_tracker
    const dup = after.trackers.find((t) => t.name === 'SQL Advanced');
    expect(dup).toBeTruthy();
    expect(dup?.palette).toBe('indigo');
    expect(dup?.weeklyTarget).toBe(5);

    // 4. batch_log_entries
    expect(after.entries[`${sql.id}:2026-12-24`]?.value).toBe(1);
    expect(after.entries[`${sql.id}:2026-12-25`]?.note).toBe('Done');

    // 5. bulk_shift_tasks
    const shifted = after.dayTasks.find((t) => t.title === 'Call Mentor');
    expect(shifted?.date).toBe('2026-12-27');
    expect(shifted?.startTime).toBe('15:00');
    expect(shifted?.endTime).toBe('16:00');

    // 6. clear_completed_tasks removed standalone completed task, KEPT completed Tracker Time
    expect(after.dayTasks.some((t) => t.title === 'Done One-Off')).toBe(false);
    expect(
      after.dayTasks.some((t) => t.trackerId === sql.id && t.date === '2026-12-21')
    ).toBe(true);
  });

  it('delete_day_task on tracker-linked tasks also adds pausedRanges so Overall Calendar hides those dates', () => {
    const store = new LocalJsonStore({ userDataDir: makeTempDir() });
    const d1 = store.createTracker({
      name: 'SQL Study',
      description: '',
      mode: 'boolean',
      activeDays: [0, 1, 2, 3, 4, 5, 6],
      startDate: '2026-12-26',
      endDate: null,
      unit: '',
      palette: 'sky',
      thresholds: { l1: 1, l2: 2, l3: 3, l4: 4 },
      weeklyTarget: null,
      monthlyTarget: null
    });
    const sql = d1.trackers[0];

    store.upsertDayTasksBatch([
      {
        date: '2026-12-30',
        title: 'SQL Study',
        trackerId: sql.id,
        allDay: false,
        startTime: '20:00',
        endTime: '21:30',
        completed: false,
        palette: 'sky'
      },
      {
        date: '2027-01-04',
        title: 'SQL Study',
        trackerId: sql.id,
        allDay: false,
        startTime: '20:00',
        endTime: '21:30',
        completed: false,
        palette: 'sky'
      },
      {
        date: '2027-01-05',
        title: 'SQL Study',
        trackerId: sql.id,
        allDay: false,
        startTime: '20:00',
        endTime: '21:30',
        completed: false,
        palette: 'sky'
      }
    ]);

    const plan = sanitizeAiPlan(
      {
        summary: 'Delete SQL on Dec 30 and Jan 4-5',
        actions: [
          {
            type: 'delete_day_task',
            date: '2026-12-30',
            trackerId: sql.id
          },
          {
            type: 'delete_day_task',
            from: '2027-01-04',
            to: '2027-01-05',
            trackerId: sql.id
          }
        ]
      },
      store.getData(),
      '2026-12-26'
    );

    const after = applyAiActionsToStore(store, plan.actions);
    const updatedSql = after.trackers.find((t) => t.id === sql.id)!;

    expect(after.dayTasks).toHaveLength(0);
    expect(isTrackerDueOnDate(updatedSql, '2026-12-30')).toBe(false);
    expect(isTrackerDueOnDate(updatedSql, '2027-01-04')).toBe(false);
    expect(isTrackerDueOnDate(updatedSql, '2027-01-05')).toBe(false);
    expect(isTrackerDueOnDate(updatedSql, '2026-12-31')).toBe(true);
    // Adjacent Jan 4 & Jan 5 merged cleanly into a single range
    expect(updatedSql.pausedRanges).toEqual([
      { from: '2026-12-30', to: '2026-12-30' },
      { from: '2027-01-04', to: '2027-01-05' }
    ]);
  });
});
