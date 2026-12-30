import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, describe, expect, it } from 'vitest';
import { LocalJsonStore } from '../src/main/store';
import { isTrackerActiveOnDate } from '../src/shared/aggregations';

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'contrib-tracker-test-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('LocalJsonStore', () => {
  it('initializes default data, persists atomically, and creates daily backup', () => {
    const userDir = makeTempDir();
    const store = new LocalJsonStore({ userDataDir: userDir, defaultLanguage: 'vi' });

    const initial = store.getData();
    expect(initial.trackers).toHaveLength(0);
    expect(initial.profile.displayName).toBeTruthy();

    const created = store.createTracker({
      name: 'First Habit',
      description: '',
      mode: 'count',
      activeDays: [0, 1, 2, 3, 4, 5, 6],
      startDate: '2026-12-25',
      endDate: null,
      unit: 'tasks',
      palette: 'sage',
      thresholds: { l1: 1, l2: 3, l3: 5, l4: 8 },
      weeklyTarget: null,
      monthlyTarget: null
    });
    const trackerId = created.trackers[0].id;

    store.upsertEntry({
      trackerId,
      date: '2026-12-25',
      value: 5,
      note: 'Hoàn thành sprint'
    });

    // Reload from disk to verify durability
    const reloaded = new LocalJsonStore({ userDataDir: userDir });
    const key = `${trackerId}:2026-12-25`;
    expect(reloaded.getData().entries[key]?.value).toBe(5);
    expect(reloaded.getData().entries[key]?.note).toBe('Hoàn thành sprint');

    const backupDir = path.join(userDir, 'backups');
    expect(fs.existsSync(backupDir)).toBe(true);
    expect(fs.readdirSync(backupDir).length).toBeGreaterThanOrEqual(1);
  });

  it('switches to portable storage directory cleanly', () => {
    const userDir = makeTempDir();
    const portableDir = makeTempDir();
    const store = new LocalJsonStore({
      userDataDir: userDir,
      portableDir
    });

    expect(store.isPortableDetected()).toBe(false);
    store.updateSettings({ storageMode: 'portable' });
    expect(store.isPortableDetected()).toBe(true);
    expect(fs.existsSync(path.join(portableDir, 'data.json'))).toBe(true);
    expect(fs.existsSync(path.join(portableDir, 'portable.flag'))).toBe(true);

    // Subsequent startup detects portable.flag automatically
    const reopened = new LocalJsonStore({ userDataDir: userDir, portableDir });
    expect(reopened.isPortableDetected()).toBe(true);
  });

  it('rejects invalid JSON on import without corrupting current data', () => {
    const userDir = makeTempDir();
    const store = new LocalJsonStore({ userDataDir: userDir });
    store.createTracker({
      name: 'Keep Me',
      description: '',
      mode: 'boolean',
      activeDays: [0, 1, 2, 3, 4, 5, 6],
      startDate: '2026-12-25',
      endDate: null,
      unit: '',
      palette: 'sage',
      thresholds: { l1: 1, l2: 2, l3: 3, l4: 4 },
      weeklyTarget: null,
      monthlyTarget: null
    });
    const res = store.importData({ invalid: true }, 'replace');
    expect(res.ok).toBe(false);
    expect(store.getData().trackers).toHaveLength(1);
  });

  it('defaults to English, empty trackers, sage palette, and 100% zoom, and persists zoom updates', () => {
    const userDir = makeTempDir();
    const store = new LocalJsonStore({ userDataDir: userDir });
    const initial = store.getData();

    expect(initial.settings.language).toBe('en');
    expect(initial.settings.zoom).toBe(100);
    expect(initial.settings.onboardingCompleted).toBe(false);
    expect(initial.profile.accentColor).toBe('sage');
    expect(initial.trackers).toHaveLength(0);

    store.updateSettings({ zoom: 125 });
    const reloaded = new LocalJsonStore({ userDataDir: userDir });
    expect(reloaded.getData().settings.zoom).toBe(125);

    reloaded.updateSettings({ zoom: 150 });
    const reloaded2 = new LocalJsonStore({ userDataDir: userDir });
    expect(reloaded2.getData().settings.zoom).toBe(150);
  });

  it('supports custom activeDays with optional null targets and migrates legacy weekly cadence & emoji avatar', () => {
    const userDir = makeTempDir();
    const store = new LocalJsonStore({ userDataDir: userDir });

    const next = store.createTracker({
      name: 'MWF Gym',
      description: 'Three days a week',
      mode: 'boolean',
      activeDays: [1, 3, 5],
      startDate: '2026-06-01',
      endDate: '2026-05-01', // invalid (< startDate) -> normalized to null
      unit: '',
      palette: 'lavender',
      thresholds: { l1: 1, l2: 2, l3: 3, l4: 4 },
      weeklyTarget: null,
      monthlyTarget: null
    });

    const created = next.trackers.find((t) => t.name === 'MWF Gym');
    expect(created?.activeDays).toEqual([1, 3, 5]);
    expect(created?.startDate).toBe('2026-06-01');
    expect(created?.endDate).toBeNull();
    expect(created?.weeklyTarget).toBeNull();
    expect(created?.monthlyTarget).toBeNull();

    const imported = store.importData(
      {
        schemaVersion: 1,
        profile: {
          displayName: 'Legacy User',
          handle: '@legacy',
          bio: '',
          avatarType: 'emoji',
          avatarEmoji: '🚀',
          accentColor: 'sage'
        },
        settings: { language: 'en', weekStart: 1 },
        trackers: [
          {
            id: 'legacy-weekly',
            name: 'Legacy Weekly',
            mode: 'boolean',
            cadence: 'weekly',
            palette: 'sage',
            thresholds: { l1: 1, l2: 2, l3: 3, l4: 4 },
            weeklyTarget: null,
            monthlyTarget: null
          }
        ],
        entries: {}
      },
      'replace'
    );
    expect(imported.ok).toBe(true);
    expect(imported.data?.profile.avatarType).toBe('icon');
    expect(imported.data?.profile.avatarIcon).toBe('rocket');
    expect(imported.data?.trackers[0].activeDays).toEqual([0]);
  });

  it('creates, updates, persists, and deletes one-off dayTasks with allDay fallback', () => {
    const userDir = makeTempDir();
    const store = new LocalJsonStore({ userDataDir: userDir });

    const afterAdd1 = store.createDayTask({
      date: '2026-12-25',
      title: 'Submit report',
      allDay: false,
      startTime: '09:00',
      endTime: '10:30',
      completed: false,
      palette: 'sky'
    });
    const afterAdd2 = store.createDayTask({
      date: '2026-12-25',
      title: 'Buy groceries',
      allDay: false, // no startTime/endTime -> automatically allDay: true
      completed: false,
      palette: 'peach'
    });

    expect(afterAdd1.dayTasks).toHaveLength(1);
    expect(afterAdd2.dayTasks).toHaveLength(2);
    const timed = afterAdd2.dayTasks[0];
    const allDayTask = afterAdd2.dayTasks[1];
    expect(timed.allDay).toBe(false);
    expect(timed.startTime).toBe('09:00');
    expect(timed.endTime).toBe('10:30');
    expect(allDayTask.allDay).toBe(true);

    store.updateDayTask({ ...timed, completed: true });
    const reloaded = new LocalJsonStore({ userDataDir: userDir });
    expect(reloaded.getData().dayTasks.find((t) => t.id === timed.id)?.completed).toBe(true);

    reloaded.deleteDayTask(allDayTask.id);
    expect(reloaded.getData().dayTasks).toHaveLength(1);
  });

  it('enforces Tracker Time active range, prevents duplicates, prunes on endDate shorten, and cascades on deleteTracker', () => {
    const userDir = makeTempDir();
    const store = new LocalJsonStore({ userDataDir: userDir });

    const withBounded = store.createTracker({
      name: 'Bounded Study',
      description: '',
      mode: 'boolean',
      activeDays: [0, 1, 2, 3, 4, 5, 6],
      startDate: '2026-06-10',
      endDate: '2026-06-20',
      pausedRanges: [{ from: '2026-06-14', to: '2026-06-15' }],
      unit: '',
      palette: 'sky',
      thresholds: { l1: 1, l2: 2, l3: 3, l4: 4 },
      weeklyTarget: null,
      monthlyTarget: null
    });
    const tr = withBounded.trackers.find((t) => t.name === 'Bounded Study')!;

    // Reject before startDate, after endDate, inside pausedRange, or unknown trackerId
    store.createDayTask({
      date: '2026-06-09',
      title: tr.name,
      trackerId: tr.id,
      allDay: false,
      startTime: '09:00',
      endTime: '10:00',
      completed: false,
      palette: tr.palette
    });
    store.createDayTask({
      date: '2026-06-21',
      title: tr.name,
      trackerId: tr.id,
      allDay: false,
      startTime: '09:00',
      endTime: '10:00',
      completed: false,
      palette: tr.palette
    });
    store.createDayTask({
      date: '2026-06-14',
      title: tr.name,
      trackerId: tr.id,
      allDay: false,
      startTime: '09:00',
      endTime: '10:00',
      completed: false,
      palette: tr.palette
    });
    store.createDayTask({
      date: '2026-06-12',
      title: 'Ghost',
      trackerId: 'non-existent',
      allDay: true,
      completed: false,
      palette: 'sage'
    });
    expect(store.getData().dayTasks).toHaveLength(0);

    // Valid dates create cleanly; duplicate (trackerId, date) updates in place
    store.createDayTask({
      date: '2026-06-12',
      title: tr.name,
      trackerId: tr.id,
      allDay: false,
      startTime: '09:00',
      endTime: '10:00',
      completed: false,
      palette: tr.palette
    });
    store.createDayTask({
      date: '2026-06-12',
      title: tr.name,
      trackerId: tr.id,
      allDay: false,
      startTime: '14:00',
      endTime: '15:00',
      completed: false,
      palette: tr.palette
    });
    expect(store.getData().dayTasks).toHaveLength(1);
    expect(store.getData().dayTasks[0].startTime).toBe('14:00');

    // Add two later tasks: one completed (should survive shorten), one uncompleted (should be pruned)
    store.createDayTask({
      date: '2026-06-18',
      title: tr.name,
      trackerId: tr.id,
      allDay: true,
      completed: true,
      palette: tr.palette
    });
    store.createDayTask({
      date: '2026-06-19',
      title: tr.name,
      trackerId: tr.id,
      allDay: true,
      completed: false,
      palette: tr.palette
    });
    expect(store.getData().dayTasks).toHaveLength(3);

    // Shorten endDate to 2026-06-16 -> uncompleted 06-19 is pruned, completed 06-18 is kept
    store.updateTracker({ ...tr, endDate: '2026-06-16' });
    const datesAfterShorten = store
      .getData()
      .dayTasks.map((dt) => dt.date)
      .sort();
    expect(datesAfterShorten).toEqual(['2026-06-12', '2026-06-18']);

    // Permanent delete removes tracker, entries, and all linked dayTasks
    store.upsertEntry({ trackerId: tr.id, date: '2026-06-12', value: 1 });
    store.deleteTracker(tr.id);
    const afterDelete = store.getData();
    expect(afterDelete.trackers.some((t) => t.id === tr.id)).toBe(false);
    expect(afterDelete.dayTasks.some((dt) => dt.trackerId === tr.id)).toBe(false);
    expect(Object.keys(afterDelete.entries).some((k) => k.startsWith(`${tr.id}:`))).toBe(false);
  });

  it('manages independent breaks, syncs pausedRanges, auto-prunes uncompleted Tracker Time, and cleans up cleanly', () => {
    const userDir = makeTempDir();
    const store = new LocalJsonStore({ userDataDir: userDir });

    const d1 = store.createTracker({
      name: 'SQL Practice',
      description: '',
      mode: 'boolean',
      activeDays: [0, 1, 2, 3, 4, 5, 6],
      startDate: '2026-07-01',
      endDate: null,
      pausedRanges: [{ from: '2026-07-02', to: '2026-07-03' }], // manual resume gap
      unit: '',
      palette: 'lavender',
      thresholds: { l1: 1, l2: 2, l3: 3, l4: 4 },
      weeklyTarget: null,
      monthlyTarget: null
    });
    const d2 = store.createTracker({
      name: 'Reading',
      description: '',
      mode: 'boolean',
      activeDays: [0, 1, 2, 3, 4, 5, 6],
      startDate: '2026-07-01',
      endDate: null,
      unit: '',
      palette: 'mint',
      thresholds: { l1: 1, l2: 2, l3: 3, l4: 4 },
      weeklyTarget: null,
      monthlyTarget: null
    });
    const sqlTr = d1.trackers.find((t) => t.name === 'SQL Practice')!;
    const readTr = d2.trackers.find((t) => t.name === 'Reading')!;

    // Add Tracker Time blocks on July 10 (uncompleted), July 11 (completed) for SQL, and July 10 for Reading
    store.createDayTask({
      date: '2026-07-10',
      title: sqlTr.name,
      trackerId: sqlTr.id,
      allDay: false,
      startTime: '09:00',
      endTime: '10:00',
      completed: false,
      palette: sqlTr.palette
    });
    store.createDayTask({
      date: '2026-07-11',
      title: sqlTr.name,
      trackerId: sqlTr.id,
      allDay: false,
      startTime: '09:00',
      endTime: '10:00',
      completed: true,
      palette: sqlTr.palette
    });
    store.createDayTask({
      date: '2026-07-10',
      title: readTr.name,
      trackerId: readTr.id,
      allDay: true,
      completed: false,
      palette: readTr.palette
    });

    // Create a break affecting ONLY SQL Practice (July 10..12)
    const afterBreak = store.createBreak({
      name: 'Summer Trip',
      from: '2026-07-10',
      to: '2026-07-12',
      trackerIds: [sqlTr.id]
    });
    const bp = afterBreak.breaks[0];
    expect(bp).toBeTruthy();

    const updatedSql = afterBreak.trackers.find((t) => t.id === sqlTr.id)!;
    const updatedRead = afterBreak.trackers.find((t) => t.id === readTr.id)!;
    expect(isTrackerActiveOnDate(updatedSql, '2026-07-10')).toBe(false);
    expect(isTrackerActiveOnDate(updatedSql, '2026-07-02')).toBe(false); // manual gap preserved
    expect(isTrackerActiveOnDate(updatedRead, '2026-07-10')).toBe(true);

    // Uncompleted SQL Tracker Time on July 10 was auto-removed; completed July 11 and Reading July 10 remain
    const remainingKeys = afterBreak.dayTasks
      .map((dt) => `${dt.trackerId}:${dt.date}`)
      .sort();
    expect(remainingKeys).toEqual(
      [`${sqlTr.id}:2026-07-11`, `${readTr.id}:2026-07-10`].sort()
    );

    // Update break to include Reading -> Reading July 10 uncompleted Tracker Time is pruned too
    const afterExpand = store.updateBreak({
      ...bp,
      trackerIds: [sqlTr.id, readTr.id]
    });
    expect(afterExpand.dayTasks.some((dt) => dt.trackerId === readTr.id)).toBe(false);

    // Deleting a tracker removes it from break.trackerIds without deleting the break
    const afterDeleteRead = store.deleteTracker(readTr.id);
    expect(afterDeleteRead.breaks[0].trackerIds).toEqual([sqlTr.id]);

    // Deleting the break removes break-sourced pausedRanges while preserving manual resume gap
    const afterDeleteBreak = store.deleteBreak(bp.id);
    const finalSql = afterDeleteBreak.trackers.find((t) => t.id === sqlTr.id)!;
    expect(isTrackerActiveOnDate(finalSql, '2026-07-10')).toBe(true);
    expect(isTrackerActiveOnDate(finalSql, '2026-07-02')).toBe(false);
  });

  it('auto-deletes uncompleted Tracker Time on removed weekdays when activeDays is narrowed (keeps completed)', () => {
    const userDir = makeTempDir();
    const store = new LocalJsonStore({ userDataDir: userDir });

    const created = store.createTracker({
      name: 'Work Routine',
      description: '',
      mode: 'boolean',
      activeDays: [1, 2, 3, 4, 5, 6, 0], // all week
      startDate: '2026-08-03', // Mon 2026-08-03 .. Sun 2026-08-09
      endDate: '2026-08-09',
      unit: '',
      palette: 'sage',
      thresholds: { l1: 1, l2: 2, l3: 3, l4: 4 },
      weeklyTarget: null,
      monthlyTarget: null
    });
    const tr = created.trackers.find((t) => t.name === 'Work Routine')!;

    // Populate Tracker Time for Mon..Sun; mark Fri (2026-08-07) completed
    const weekDates = [
      '2026-08-03', // Mon
      '2026-08-04', // Tue
      '2026-08-05', // Wed
      '2026-08-06', // Thu
      '2026-08-07', // Fri (completed)
      '2026-08-08', // Sat
      '2026-08-09' // Sun
    ];
    for (const d of weekDates) {
      store.createDayTask({
        date: d,
        title: tr.name,
        trackerId: tr.id,
        allDay: false,
        startTime: '08:00',
        endTime: '17:00',
        completed: d === '2026-08-07',
        palette: tr.palette
      });
    }

    // Narrow activeDays to Mon-Wed ([1, 2, 3])
    const afterNarrow = store.updateTracker({ ...tr, activeDays: [1, 2, 3] });
    const remaining = afterNarrow.dayTasks.map((dt) => ({
      date: dt.date,
      trackerId: dt.trackerId
    }));
    // Thu, Sat, Sun are completely deleted (NOT converted to standalone Day Tasks); Mon-Wed + completed Fri stay
    expect(remaining).toEqual([
      { date: '2026-08-03', trackerId: tr.id },
      { date: '2026-08-04', trackerId: tr.id },
      { date: '2026-08-05', trackerId: tr.id },
      { date: '2026-08-07', trackerId: tr.id }
    ]);
  });

  it('batches DayTask upserts and deletes atomically with deduplication and active-range checks', () => {
    const userDir = makeTempDir();
    const store = new LocalJsonStore({ userDataDir: userDir });
    const created = store.createTracker({
      name: 'Batch Study',
      description: '',
      mode: 'boolean',
      activeDays: [1, 2, 3, 4, 5, 6, 0],
      startDate: '2026-09-01',
      endDate: '2026-09-05',
      unit: '',
      palette: 'sky',
      thresholds: { l1: 1, l2: 2, l3: 3, l4: 4 },
      weeklyTarget: null,
      monthlyTarget: null
    });
    const tr = created.trackers.find((t) => t.name === 'Batch Study')!;

    const afterBatch = store.upsertDayTasksBatch([
      {
        date: '2026-09-01',
        title: tr.name,
        trackerId: tr.id,
        allDay: false,
        startTime: '08:00',
        endTime: '09:00',
        completed: true,
        palette: tr.palette
      },
      {
        // duplicate on same date -> updates time while preserving completed: true
        date: '2026-09-01',
        title: tr.name,
        trackerId: tr.id,
        allDay: false,
        startTime: '10:00',
        endTime: '11:00',
        completed: false,
        palette: tr.palette
      },
      {
        date: '2026-09-02',
        title: tr.name,
        trackerId: tr.id,
        allDay: true,
        completed: false,
        palette: tr.palette
      },
      {
        // out of range (> endDate) -> rejected
        date: '2026-09-10',
        title: tr.name,
        trackerId: tr.id,
        allDay: true,
        completed: false,
        palette: tr.palette
      }
    ]);

    expect(afterBatch.dayTasks).toHaveLength(2);
    const sep1 = afterBatch.dayTasks.find((dt) => dt.date === '2026-09-01')!;
    expect(sep1.startTime).toBe('10:00');
    expect(sep1.completed).toBe(true);

    const afterDeleteBatch = store.deleteDayTasksBatch(
      afterBatch.dayTasks.map((dt) => dt.id)
    );
    expect(afterDeleteBatch.dayTasks).toHaveLength(0);
  });

  it('persists previousStartTime/previousEndTime when moving a task to All Day and restoring it', () => {
    const userDir = makeTempDir();
    const store = new LocalJsonStore({ userDataDir: userDir });

    const created = store.createDayTask({
      date: '2026-12-26',
      title: 'Deep Work',
      allDay: false,
      startTime: '09:00',
      endTime: '11:30',
      completed: false,
      palette: 'cobalt'
    });
    const task = created.dayTasks[0];
    expect(task.startTime).toBe('09:00');
    expect(task.endTime).toBe('11:30');

    // Move to All Day while saving previous slot
    store.updateDayTask({
      ...task,
      allDay: true,
      startTime: undefined,
      endTime: undefined,
      previousStartTime: task.startTime,
      previousEndTime: task.endTime
    });

    const reloaded = new LocalJsonStore({ userDataDir: userDir });
    const allDayTask = reloaded.getData().dayTasks[0];
    expect(allDayTask.allDay).toBe(true);
    expect(allDayTask.startTime).toBeUndefined();
    expect(allDayTask.previousStartTime).toBe('09:00');
    expect(allDayTask.previousEndTime).toBe('11:30');

    // Restore previous time slot
    reloaded.updateDayTask({
      ...allDayTask,
      allDay: false,
      startTime: allDayTask.previousStartTime,
      endTime: allDayTask.previousEndTime,
      previousStartTime: undefined,
      previousEndTime: undefined
    });

    const restored = new LocalJsonStore({ userDataDir: userDir }).getData().dayTasks[0];
    expect(restored.allDay).toBe(false);
    expect(restored.startTime).toBe('09:00');
    expect(restored.endTime).toBe('11:30');
    expect(restored.previousStartTime).toBeUndefined();
  });

  it('persists, deletes, and merges focusSessions across reloads', () => {
    const userDir = makeTempDir();
    const store = new LocalJsonStore({ userDataDir: userDir });

    const afterCreate = store.createFocusSession({
      date: '2026-12-30',
      startedAt: '2026-12-30T09:00:00.000Z',
      endedAt: '2026-12-30T09:25:00.000Z',
      durationSeconds: 1500,
      kind: 'free',
      title: '',
      palette: 'sage'
    });
    expect(afterCreate.focusSessions).toHaveLength(1);
    const createdId = afterCreate.focusSessions[0].id;

    // Reload from disk and verify persistence
    const reloaded = new LocalJsonStore({ userDataDir: userDir });
    expect(reloaded.getData().focusSessions).toHaveLength(1);
    expect(reloaded.getData().focusSessions[0].durationSeconds).toBe(1500);

    // Delete session and verify removal
    const afterDelete = reloaded.deleteFocusSession(createdId);
    expect(afterDelete.focusSessions).toHaveLength(0);
  });

  it('seeds 4 starter template packs, persists custom packs and deletions across reloads', () => {
    const userDir = makeTempDir();
    const store = new LocalJsonStore({ userDataDir: userDir });

    // Fresh store starts with 4 starter packs
    const initialPacks = store.getData().templatePacks;
    expect(initialPacks).toHaveLength(4);

    // Delete all 4 starter packs -> persists empty array across reload (never silently re-seeded)
    for (const pack of initialPacks) {
      store.deleteTemplatePack(pack.id);
    }
    expect(store.getData().templatePacks).toHaveLength(0);

    const reloadedEmpty = new LocalJsonStore({ userDataDir: userDir });
    expect(reloadedEmpty.getData().templatePacks).toHaveLength(0);

    // Create a custom/imported pack and verify persistence
    const afterCreate = reloadedEmpty.createTemplatePack({
      name: 'IELTS Sprint',
      author: 'Ciigan',
      accent: 'cobalt',
      items: [
        {
          name: 'Listening Practice',
          mode: 'count',
          activeDays: [1, 2, 3, 4, 5],
          unit: 'mins',
          palette: 'cobalt',
          thresholds: { l1: 15, l2: 30, l3: 45, l4: 60 },
          weeklyTarget: 180,
          monthlyTarget: 720
        }
      ]
    });
    expect(afterCreate.templatePacks).toHaveLength(1);
    expect(afterCreate.templatePacks[0].name).toBe('IELTS Sprint');
    expect(afterCreate.templatePacks[0].author).toBe('Ciigan');

    // Restore starter packs -> brings back 4 starters without removing or duplicating custom pack
    const afterRestore = reloadedEmpty.restoreStarterTemplatePacks();
    expect(afterRestore.templatePacks).toHaveLength(5);
    expect(afterRestore.templatePacks.some((p) => p.name === 'IELTS Sprint')).toBe(true);

    // Legacy data.json without templatePacks migrates cleanly to 4 starter packs
    const legacyDir = makeTempDir();
    const legacyStore = new LocalJsonStore({ userDataDir: legacyDir });
    const rawJson = JSON.parse(fs.readFileSync(legacyStore.getDataFilePath(), 'utf-8'));
    delete rawJson.templatePacks;
    fs.writeFileSync(legacyStore.getDataFilePath(), JSON.stringify(rawJson, null, 2), 'utf-8');

    const migrated = new LocalJsonStore({ userDataDir: legacyDir });
    expect(migrated.getData().templatePacks).toHaveLength(4);
  });

  it('persists and deletes completedWorkLogs across reloads', () => {
    const userDir = makeTempDir();
    const store = new LocalJsonStore({ userDataDir: userDir });

    const afterCreate = store.createCompletedWorkLog({
      date: '2026-12-30',
      startTime: '09:00',
      endTime: '12:00',
      allDay: false
    });
    expect(afterCreate.completedWorkLogs).toHaveLength(1);
    const logId = afterCreate.completedWorkLogs![0].id;

    const reloaded = new LocalJsonStore({ userDataDir: userDir });
    expect(reloaded.getData().completedWorkLogs).toHaveLength(1);
    expect(reloaded.getData().completedWorkLogs![0].startTime).toBe('09:00');

    const afterDelete = reloaded.deleteCompletedWorkLog(logId);
    expect(afterDelete.completedWorkLogs).toHaveLength(0);
  });
});
