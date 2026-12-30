import fs from 'fs';
import path from 'path';
import {
  addDays,
  computeTrackerDateBounds,
  getTodayString,
  isTrackerActiveOnDate,
  isTrackerDueOnDate
} from '../shared/aggregations';
import { getBreakSegments, getSegmentTrackerIds } from '../shared/holidays';
import { PALETTE_IDS } from '../shared/palettes';
import {
  createStarterTemplatePacks,
  MAX_IMPORTED_PACK_ITEMS,
  sanitizeStoredTemplateItem
} from '../shared/trackerTemplates';
import { entryKey } from '../shared/types';
import type {
  AppData,
  AppSettings,
  BreakPeriod,
  BreakSegment,
  CompletedWorkLog,
  ContributionEntry,
  CustomHoliday,
  DayTask,
  FocusSessionRecord,
  Language,
  StorageMode,
  StoredTemplateItem,
  StoredTemplatePack,
  Tracker,
  TrackerSegment,
  UserProfile
} from '../shared/types';
import {
  createDefaultAppData,
  DATE_RE,
  sanitizeActiveDays,
  sanitizeOptionalTarget,
  sanitizeThresholds,
  TIME_RE,
  validateAndNormalizeAppData
} from '../shared/validation';

export interface StoreOptions {
  userDataDir: string;
  portableDir?: string | null;
  defaultLanguage?: Language;
}

export class LocalJsonStore {
  private userDataDir: string;
  private portableDir: string | null;
  private data: AppData;
  private activeDir: string;
  private defaultLanguage: Language;
  private lastBackupDate: string | null = null;

  constructor(options: StoreOptions) {
    this.userDataDir = options.userDataDir;
    this.portableDir = options.portableDir ?? null;
    this.defaultLanguage = options.defaultLanguage ?? 'en';
    this.activeDir = this.resolveInitialDir();
    this.data = this.load();
  }

  private resolveInitialDir(): string {
    if (this.portableDir) {
      const portableData = path.join(this.portableDir, 'data.json');
      const portableFlag = path.join(this.portableDir, 'portable.flag');
      if (
        fs.existsSync(portableData) ||
        fs.existsSync(portableFlag) ||
        Boolean(process.env.PORTABLE_EXECUTABLE_DIR) ||
        Boolean(process.env.APPIMAGE)
      ) {
        return this.portableDir;
      }
    }
    return this.userDataDir;
  }

  public getDataDir(): string {
    return this.activeDir;
  }

  public getDataFilePath(): string {
    return path.join(this.activeDir, 'data.json');
  }

  public isPortableDetected(): boolean {
    return Boolean(this.portableDir && this.activeDir === this.portableDir);
  }

  public getPortableDir(): string | null {
    return this.portableDir;
  }

  private ensureDir(dir: string): void {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }

  private load(): AppData {
    this.ensureDir(this.activeDir);
    const filePath = this.getDataFilePath();
    if (!fs.existsSync(filePath)) {
      const fresh = createDefaultAppData(this.defaultLanguage);
      if (this.portableDir && this.activeDir === this.portableDir) {
        fresh.settings.storageMode = 'portable';
      }
      this.writeAtomic(filePath, fresh);
      return fresh;
    }

    try {
      const rawText = fs.readFileSync(filePath, 'utf-8');
      const parsed = JSON.parse(rawText);
      const checked = validateAndNormalizeAppData(parsed);
      if (checked.valid && checked.data) {
        checked.data.settings.storageMode =
          this.portableDir && this.activeDir === this.portableDir
            ? 'portable'
            : 'userData';
        return checked.data;
      }
    } catch {
      // Fall through to backup corrupt file and reinitialize
    }

    // Backup unreadable file before creating fresh one
    try {
      const corruptPath = path.join(
        this.activeDir,
        `data.corrupt-${Date.now()}.json`
      );
      fs.copyFileSync(filePath, corruptPath);
    } catch {
      // Ignore backup error
    }

    const fresh = createDefaultAppData(this.defaultLanguage);
    this.writeAtomic(filePath, fresh);
    return fresh;
  }

  private writeAtomic(filePath: string, payload: AppData): void {
    const dir = path.dirname(filePath);
    this.ensureDir(dir);
    const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
    const largeDataset = Object.keys(payload.entries).length > 1000;
    const serialized = largeDataset
      ? JSON.stringify(payload)
      : JSON.stringify(payload, null, 2);
    fs.writeFileSync(tmpPath, serialized, 'utf-8');
    fs.renameSync(tmpPath, filePath);
  }

  private createDailyBackup(): void {
    try {
      const today = getTodayString();
      if (this.lastBackupDate === today) return;
      const backupsDir = path.join(this.activeDir, 'backups');
      this.ensureDir(backupsDir);
      const backupFile = path.join(backupsDir, `data-${today}.json`);
      if (!fs.existsSync(backupFile)) {
        fs.writeFileSync(backupFile, JSON.stringify(this.data, null, 2), 'utf-8');
      }

      // Keep only the 5 most recent daily backups
      const files = fs
        .readdirSync(backupsDir)
        .filter((f) => f.startsWith('data-') && f.endsWith('.json'))
        .sort()
        .reverse();
      for (const oldFile of files.slice(5)) {
        fs.unlinkSync(path.join(backupsDir, oldFile));
      }
      this.lastBackupDate = today;
    } catch {
      // Non-fatal backup error
    }
  }

  private persist(): AppData {
    this.writeAtomic(this.getDataFilePath(), this.data);
    this.createDailyBackup();
    return this.getData();
  }

  public getData(): AppData {
    return structuredClone(this.data);
  }

  public restoreSnapshot(snapshot: AppData): AppData {
    this.data = structuredClone(snapshot);
    return this.persist();
  }

  public updateProfile(partial: Partial<UserProfile>): AppData {
    this.data.profile = {
      ...this.data.profile,
      ...partial
    };
    return this.persist();
  }

  public updateSettings(partial: Partial<AppSettings>): AppData {
    const prevStorage = this.data.settings.storageMode;
    this.data.settings = {
      ...this.data.settings,
      ...partial,
      reminder: partial.reminder
        ? { ...this.data.settings.reminder, ...partial.reminder }
        : this.data.settings.reminder,
      ai: partial.ai
        ? { ...this.data.settings.ai, ...partial.ai }
        : this.data.settings.ai,
      shortcuts:
        partial.shortcuts !== undefined
          ? { ...partial.shortcuts }
          : this.data.settings.shortcuts
    };

    if (
      partial.storageMode &&
      partial.storageMode !== prevStorage &&
      this.portableDir
    ) {
      this.switchStorageMode(partial.storageMode);
    }

    return this.persist();
  }

  private switchStorageMode(mode: StorageMode): void {
    if (!this.portableDir) return;
    const flagPath = path.join(this.portableDir, 'portable.flag');
    if (mode === 'portable') {
      this.ensureDir(this.portableDir);
      fs.writeFileSync(flagPath, 'portable=true\n', 'utf-8');
      this.activeDir = this.portableDir;
    } else {
      if (fs.existsSync(flagPath)) {
        try {
          fs.unlinkSync(flagPath);
        } catch {
          // Ignore
        }
      }
      this.activeDir = this.userDataDir;
    }
  }

  private normalizeTrackerSegments(
    raw: TrackerSegment[] | undefined,
    fallbackStart: string,
    fallbackEnd: string | null
  ): TrackerSegment[] {
    const valid = (raw ?? [])
      .filter(
        (s) =>
          DATE_RE.test(s.from) &&
          (s.to === null || (DATE_RE.test(s.to) && s.to >= s.from))
      )
      .map((s) => ({
        from: s.from,
        to: s.to,
        ...(s.label?.trim() ? { label: s.label.trim() } : {})
      }))
      .sort((a, b) => a.from.localeCompare(b.from));
    if (valid.length > 0) return valid;
    return [{ from: fallbackStart, to: fallbackEnd }];
  }

  public createTracker(input: Omit<Tracker, 'id' | 'createdAt'>): AppData {
    const id = `trk-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    const fallbackStart =
      input.startDate && DATE_RE.test(input.startDate)
        ? input.startDate
        : getTodayString();
    const fallbackEnd =
      input.endDate && DATE_RE.test(input.endDate) && input.endDate >= fallbackStart
        ? input.endDate
        : null;
    const activeSegments = this.normalizeTrackerSegments(
      input.activeSegments,
      fallbackStart,
      fallbackEnd
    );
    const bounds = computeTrackerDateBounds(activeSegments);
    const tracker: Tracker = {
      ...input,
      id,
      name: input.name.trim() || 'Untitled',
      activeDays: sanitizeActiveDays(input.activeDays),
      startDate: bounds.startDate,
      endDate: bounds.endDate,
      activeSegments,
      thresholds: sanitizeThresholds(input.thresholds),
      weeklyTarget: sanitizeOptionalTarget(input.weeklyTarget),
      monthlyTarget: sanitizeOptionalTarget(input.monthlyTarget),
      createdAt: new Date().toISOString()
    };
    this.data.trackers.push(tracker);
    this.data.settings.activeTrackerId = tracker.id;
    return this.persist();
  }

  public updateTracker(tracker: Tracker): AppData {
    const idx = this.data.trackers.findIndex((t) => t.id === tracker.id);
    if (idx === -1) return this.getData();
    const existingTracker = this.data.trackers[idx];
    const requestedStart =
      tracker.startDate && DATE_RE.test(tracker.startDate)
        ? tracker.startDate
        : existingTracker.startDate || getTodayString();

    // Prevent moving startDate after the earliest completed contribution entry
    let earliestEntryDate: string | null = null;
    const prefix = `${tracker.id}:`;
    for (const [k, entry] of Object.entries(this.data.entries)) {
      if (k.startsWith(prefix) && entry.value > 0) {
        if (!earliestEntryDate || entry.date < earliestEntryDate) {
          earliestEntryDate = entry.date;
        }
      }
    }
    const clampedStart =
      earliestEntryDate && requestedStart > earliestEntryDate
        ? earliestEntryDate
        : requestedStart;

    const requestedEnd =
      tracker.endDate &&
      DATE_RE.test(tracker.endDate) &&
      tracker.endDate >= clampedStart
        ? tracker.endDate
        : null;

    let activeSegments: TrackerSegment[] | undefined;
    if (tracker.activeSegments && tracker.activeSegments.length > 0) {
      const segsUnchanged =
        JSON.stringify(tracker.activeSegments) ===
        JSON.stringify(existingTracker.activeSegments ?? []);
      const boundsChanged =
        tracker.startDate !== existingTracker.startDate ||
        (tracker.endDate ?? null) !== (existingTracker.endDate ?? null);

      const normalized = this.normalizeTrackerSegments(
        tracker.activeSegments,
        clampedStart,
        requestedEnd
      );
      if (segsUnchanged && boundsChanged) {
        normalized[0] = { ...normalized[0], from: clampedStart };
        const lastIdx = normalized.length - 1;
        normalized[lastIdx] = {
          ...normalized[lastIdx],
          to:
            requestedEnd && requestedEnd >= normalized[lastIdx].from
              ? requestedEnd
              : requestedEnd === null
                ? null
                : normalized[lastIdx].from
        };
      }
      if (earliestEntryDate && normalized[0].from > earliestEntryDate) {
        normalized[0] = { ...normalized[0], from: earliestEntryDate };
      }
      activeSegments = normalized;
    }

    const bounds = activeSegments
      ? computeTrackerDateBounds(activeSegments)
      : { startDate: clampedStart, endDate: requestedEnd };

    const nextTracker: Tracker = {
      ...tracker,
      name: tracker.name.trim() || existingTracker.name,
      activeDays: sanitizeActiveDays(tracker.activeDays),
      startDate: bounds.startDate,
      endDate: bounds.endDate,
      ...(activeSegments ? { activeSegments } : {}),
      thresholds: sanitizeThresholds(tracker.thresholds),
      weeklyTarget: sanitizeOptionalTarget(tracker.weeklyTarget),
      monthlyTarget: sanitizeOptionalTarget(tracker.monthlyTarget)
    };
    this.data.trackers[idx] = nextTracker;

    // Auto-delete uncompleted Tracker Time tasks that are no longer due on the tracker's schedule
    this.data.dayTasks = (this.data.dayTasks ?? []).filter((dt) => {
      if (dt.trackerId !== nextTracker.id) return true;
      if (isTrackerDueOnDate(nextTracker, dt.date)) return true;
      if (dt.completed) return true;
      const entry = this.data.entries[entryKey(nextTracker.id, dt.date)];
      return Boolean(entry && entry.value > 0);
    });

    return this.persist();
  }

  public deleteTracker(trackerId: string): AppData {
    this.data.trackers = this.data.trackers.filter((t) => t.id !== trackerId);
    for (const key of Object.keys(this.data.entries)) {
      if (key.startsWith(`${trackerId}:`)) {
        delete this.data.entries[key];
      }
    }
    this.data.dayTasks = (this.data.dayTasks ?? []).filter(
      (dt) => dt.trackerId !== trackerId
    );
    this.data.breaks = (this.data.breaks ?? []).map((bp) => ({
      ...bp,
      trackerIds: bp.trackerIds.filter((id) => id !== trackerId)
    }));
    if (this.data.settings.activeTrackerId === trackerId) {
      this.data.settings.activeTrackerId = this.data.trackers[0]?.id ?? '';
      if (
        this.data.settings.activePage === 'tracker' &&
        !this.data.settings.activeTrackerId
      ) {
        this.data.settings.activePage = 'dashboard';
      }
    }
    return this.persist();
  }

  public reorderTrackers(orderedIds: string[]): AppData {
    if (!Array.isArray(orderedIds) || orderedIds.length === 0) {
      return this.getData();
    }
    const byId = new Map(this.data.trackers.map((t) => [t.id, t]));
    const reordered: Tracker[] = [];
    for (const id of orderedIds) {
      const found = byId.get(id);
      if (found) {
        reordered.push(found);
        byId.delete(id);
      }
    }
    // Preserve any remaining trackers (e.g., ended trackers not shown in drag list)
    for (const remaining of byId.values()) {
      reordered.push(remaining);
    }
    this.data.trackers = reordered;
    return this.persist();
  }

  public upsertEntry(input: {
    trackerId: string;
    date: string;
    value: number;
    note?: string;
  }): AppData {
    if (!DATE_RE.test(input.date)) return this.getData();
    const tracker = this.data.trackers.find((t) => t.id === input.trackerId);
    if (!tracker) return this.getData();

    const key = entryKey(input.trackerId, input.date);
    const cleanVal =
      tracker.mode === 'boolean'
        ? input.value > 0
          ? 1
          : 0
        : Math.max(0, Number(input.value) || 0);
    const cleanNote = input.note?.trim() || undefined;

    if (cleanVal <= 0 && !cleanNote) {
      delete this.data.entries[key];
    } else {
      const entry: ContributionEntry = {
        trackerId: input.trackerId,
        date: input.date,
        value: cleanVal,
        note: cleanNote,
        updatedAt: new Date().toISOString()
      };
      this.data.entries[key] = entry;
    }

    return this.persist();
  }

  public deleteEntry(trackerId: string, date: string): AppData {
    const key = entryKey(trackerId, date);
    delete this.data.entries[key];
    return this.persist();
  }

  public createDayTask(
    input: Omit<DayTask, 'id' | 'createdAt' | 'updatedAt'>
  ): AppData {
    if (!DATE_RE.test(input.date) || !input.title.trim()) {
      return this.getData();
    }
    const trackerId = input.trackerId?.trim() || undefined;
    if (trackerId) {
      const tracker = this.data.trackers.find((t) => t.id === trackerId);
      if (!tracker || !isTrackerActiveOnDate(tracker, input.date)) {
        return this.getData();
      }
    }

    const startTime =
      input.startTime && TIME_RE.test(input.startTime)
        ? input.startTime
        : undefined;
    const endTime =
      input.endTime && TIME_RE.test(input.endTime) ? input.endTime : undefined;
    const previousStartTime =
      input.previousStartTime && TIME_RE.test(input.previousStartTime)
        ? input.previousStartTime
        : undefined;
    const previousEndTime =
      input.previousEndTime && TIME_RE.test(input.previousEndTime)
        ? input.previousEndTime
        : undefined;
    const allDay = input.allDay || (!startTime && !endTime);
    const now = new Date().toISOString();

    if (trackerId) {
      const existingIdx = this.data.dayTasks.findIndex(
        (t) => t.trackerId === trackerId && t.date === input.date
      );
      if (existingIdx !== -1) {
        const existing = this.data.dayTasks[existingIdx];
        this.data.dayTasks[existingIdx] = {
          ...existing,
          title: input.title.trim(),
          note: input.note?.trim() || undefined,
          startTime: allDay ? undefined : startTime,
          endTime: allDay ? undefined : endTime,
          previousStartTime: allDay ? previousStartTime : undefined,
          previousEndTime: allDay ? previousEndTime : undefined,
          allDay,
          completed: existing.completed || Boolean(input.completed),
          palette: input.palette || existing.palette,
          notifyEnabled: allDay ? undefined : input.notifyEnabled,
          notifyLeadMinutes: allDay ? undefined : input.notifyLeadMinutes,
          notifySoundMode: allDay ? undefined : input.notifySoundMode,
          updatedAt: now
        };
        return this.persist();
      }
    }

    const task: DayTask = {
      id: `task-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      date: input.date,
      title: input.title.trim(),
      trackerId,
      note: input.note?.trim() || undefined,
      startTime: allDay ? undefined : startTime,
      endTime: allDay ? undefined : endTime,
      previousStartTime: allDay ? previousStartTime : undefined,
      previousEndTime: allDay ? previousEndTime : undefined,
      allDay,
      completed: Boolean(input.completed),
      palette: input.palette || this.data.profile.accentColor || 'sage',
      notifyEnabled: allDay ? undefined : input.notifyEnabled,
      notifyLeadMinutes: allDay ? undefined : input.notifyLeadMinutes,
      notifySoundMode: allDay ? undefined : input.notifySoundMode,
      createdAt: now,
      updatedAt: now
    };
    this.data.dayTasks.push(task);
    return this.persist();
  }

  public updateDayTask(task: DayTask): AppData {
    const idx = this.data.dayTasks.findIndex((t) => t.id === task.id);
    if (idx === -1) return this.getData();
    if (!DATE_RE.test(task.date) || !task.title.trim()) return this.getData();

    const existing = this.data.dayTasks[idx];
    const nextTrackerId =
      task.trackerId !== undefined
        ? task.trackerId?.trim() || undefined
        : existing.trackerId;

    if (nextTrackerId) {
      const tracker = this.data.trackers.find((t) => t.id === nextTrackerId);
      if (!tracker) return this.getData();
      const hasCollision = this.data.dayTasks.some(
        (t) =>
          t.id !== task.id &&
          t.trackerId === nextTrackerId &&
          t.date === task.date
      );
      if (hasCollision) return this.getData();

      const keepingCompletedSameDay =
        existing.completed &&
        existing.date === task.date &&
        existing.trackerId === nextTrackerId;
      if (
        !keepingCompletedSameDay &&
        !isTrackerActiveOnDate(tracker, task.date)
      ) {
        return this.getData();
      }
    }

    const startTime =
      task.startTime && TIME_RE.test(task.startTime)
        ? task.startTime
        : undefined;
    const endTime =
      task.endTime && TIME_RE.test(task.endTime) ? task.endTime : undefined;
    const previousStartTime =
      task.previousStartTime && TIME_RE.test(task.previousStartTime)
        ? task.previousStartTime
        : undefined;
    const previousEndTime =
      task.previousEndTime && TIME_RE.test(task.previousEndTime)
        ? task.previousEndTime
        : undefined;
    const allDay = task.allDay || (!startTime && !endTime);

    this.data.dayTasks[idx] = {
      ...existing,
      date: task.date,
      title: task.title.trim(),
      trackerId: nextTrackerId,
      note: task.note?.trim() || undefined,
      startTime: allDay ? undefined : startTime,
      endTime: allDay ? undefined : endTime,
      previousStartTime: allDay ? previousStartTime : undefined,
      previousEndTime: allDay ? previousEndTime : undefined,
      allDay,
      completed: Boolean(task.completed),
      palette: task.palette || existing.palette,
      notifyEnabled: allDay ? undefined : task.notifyEnabled,
      notifyLeadMinutes: allDay ? undefined : task.notifyLeadMinutes,
      notifySoundMode: allDay ? undefined : task.notifySoundMode,
      updatedAt: new Date().toISOString()
    };
    return this.persist();
  }

  public deleteDayTask(taskId: string): AppData {
    this.data.dayTasks = this.data.dayTasks.filter((t) => t.id !== taskId);
    return this.persist();
  }

  public upsertDayTasksBatch(
    inputs: Array<Omit<DayTask, 'id' | 'createdAt' | 'updatedAt'>>
  ): AppData {
    if (!Array.isArray(inputs) || inputs.length === 0) return this.getData();
    const now = new Date().toISOString();
    let changed = false;

    for (let i = 0; i < inputs.length; i++) {
      const input = inputs[i];
      if (!DATE_RE.test(input.date) || !input.title.trim()) continue;
      const trackerId = input.trackerId?.trim() || undefined;
      if (trackerId) {
        const tracker = this.data.trackers.find((t) => t.id === trackerId);
        if (!tracker || !isTrackerActiveOnDate(tracker, input.date)) continue;
      }

      const startTime =
        input.startTime && TIME_RE.test(input.startTime)
          ? input.startTime
          : undefined;
      const endTime =
        input.endTime && TIME_RE.test(input.endTime) ? input.endTime : undefined;
      const allDay = input.allDay || (!startTime && !endTime);

      if (trackerId) {
        const existingIdx = this.data.dayTasks.findIndex(
          (t) => t.trackerId === trackerId && t.date === input.date
        );
        if (existingIdx !== -1) {
          const existing = this.data.dayTasks[existingIdx];
          this.data.dayTasks[existingIdx] = {
            ...existing,
            title: input.title.trim(),
            note: input.note?.trim() || undefined,
            startTime: allDay ? undefined : startTime,
            endTime: allDay ? undefined : endTime,
            allDay,
            completed: existing.completed || Boolean(input.completed),
            palette: input.palette || existing.palette,
            notifyEnabled: allDay ? undefined : input.notifyEnabled,
            notifyLeadMinutes: allDay ? undefined : input.notifyLeadMinutes,
            notifySoundMode: allDay ? undefined : input.notifySoundMode,
            updatedAt: now
          };
          changed = true;
          continue;
        }
      }

      this.data.dayTasks.push({
        id: `task-${Date.now().toString(36)}-${i.toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        date: input.date,
        title: input.title.trim(),
        trackerId,
        note: input.note?.trim() || undefined,
        startTime: allDay ? undefined : startTime,
        endTime: allDay ? undefined : endTime,
        allDay,
        completed: Boolean(input.completed),
        palette: input.palette || this.data.profile.accentColor || 'sage',
        notifyEnabled: allDay ? undefined : input.notifyEnabled,
        notifyLeadMinutes: allDay ? undefined : input.notifyLeadMinutes,
        notifySoundMode: allDay ? undefined : input.notifySoundMode,
        createdAt: now,
        updatedAt: now
      });
      changed = true;
    }

    return changed ? this.persist() : this.getData();
  }

  public deleteDayTasksBatch(taskIds: string[]): AppData {
    if (!Array.isArray(taskIds) || taskIds.length === 0) return this.getData();
    const dropSet = new Set(taskIds);
    const before = this.data.dayTasks.length;
    this.data.dayTasks = this.data.dayTasks.filter((t) => !dropSet.has(t.id));
    return this.data.dayTasks.length !== before
      ? this.persist()
      : this.getData();
  }

  private syncBreaksAndPruneTasks(): void {
    const validTrackerIds = new Set(this.data.trackers.map((t) => t.id));
    this.data.breaks = (this.data.breaks ?? []).map((bp) => {
      const normalizedSegs = bp.segments?.map((seg) =>
        Array.isArray(seg.trackerIds)
          ? {
              ...seg,
              trackerIds: Array.from(
                new Set(seg.trackerIds.filter((tid) => validTrackerIds.has(tid)))
              )
            }
          : seg
      );
      const baseTrackerIds = Array.from(
        new Set(bp.trackerIds.filter((tid) => validTrackerIds.has(tid)))
      );
      const hasPerSeg = Boolean(
        normalizedSegs && normalizedSegs.some((s) => Array.isArray(s.trackerIds))
      );
      const unionTrackerIds = hasPerSeg
        ? Array.from(
            new Set(
              (normalizedSegs ?? []).flatMap((s) =>
                Array.isArray(s.trackerIds) ? s.trackerIds : baseTrackerIds
              )
            )
          )
        : baseTrackerIds;
      return {
        ...bp,
        ...(normalizedSegs ? { segments: normalizedSegs } : {}),
        trackerIds: unionTrackerIds
      };
    });

    const trackerById = new Map<string, Tracker>();
    for (const tr of this.data.trackers) {
      const manualRanges = (tr.pausedRanges ?? []).filter((r) => !r.breakId);
      const breakRanges = this.data.breaks.flatMap((bp) =>
        getBreakSegments(bp)
          .filter((seg) => getSegmentTrackerIds(bp, seg).includes(tr.id))
          .map((seg) => ({
            from: seg.from,
            to: seg.to,
            breakId: bp.id
          }))
      );
      tr.pausedRanges = [...manualRanges, ...breakRanges];
      trackerById.set(tr.id, tr);
    }

    // Automatically remove uncompleted Tracker Time tasks affected by breaks / unscheduled days
    this.data.dayTasks = (this.data.dayTasks ?? []).filter((dt) => {
      if (!dt.trackerId) return true;
      const tr = trackerById.get(dt.trackerId);
      if (!tr) return false;
      if (isTrackerDueOnDate(tr, dt.date)) return true;
      if (dt.completed) return true;
      const entry = this.data.entries[entryKey(tr.id, dt.date)];
      return Boolean(entry && entry.value > 0);
    });
  }

  private normalizeBreakSegments(
    input: Pick<BreakPeriod, 'from' | 'to' | 'segments'>
  ): BreakSegment[] {
    const raw =
      input.segments && input.segments.length > 0
        ? input.segments
        : [{ from: input.from, to: input.to }];
    return raw
      .filter((s) => DATE_RE.test(s.from) && DATE_RE.test(s.to) && s.from <= s.to)
      .map((s) => ({
        from: s.from,
        to: s.to,
        ...(s.label?.trim() ? { label: s.label.trim() } : {}),
        ...(Array.isArray(s.trackerIds)
          ? { trackerIds: Array.from(new Set(s.trackerIds)) }
          : {})
      }))
      .sort((a, b) => a.from.localeCompare(b.from));
  }

  public createBreak(
    input: Omit<BreakPeriod, 'id' | 'createdAt' | 'updatedAt'>
  ): AppData {
    const segments = this.normalizeBreakSegments(input);
    if (!input.name.trim() || segments.length === 0) {
      return this.getData();
    }
    const minFrom = segments.reduce(
      (acc, s) => (s.from < acc ? s.from : acc),
      segments[0].from
    );
    const maxTo = segments.reduce(
      (acc, s) => (s.to > acc ? s.to : acc),
      segments[0].to
    );
    const validTrackerIds = new Set(this.data.trackers.map((t) => t.id));
    const trackerIds = Array.from(
      new Set((input.trackerIds ?? []).filter((id) => validTrackerIds.has(id)))
    );
    const now = new Date().toISOString();
    const bp: BreakPeriod = {
      id: `brk-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      name: input.name.trim(),
      from: minFrom,
      to: maxTo,
      segments,
      trackerIds,
      note: input.note?.trim() || undefined,
      createdAt: now,
      updatedAt: now
    };
    this.data.breaks = [...(this.data.breaks ?? []), bp];
    this.syncBreaksAndPruneTasks();
    return this.persist();
  }

  public updateBreak(bp: BreakPeriod): AppData {
    const list = this.data.breaks ?? [];
    const idx = list.findIndex((b) => b.id === bp.id);
    if (idx === -1) return this.getData();
    const segments = this.normalizeBreakSegments(bp);
    if (!bp.name.trim() || segments.length === 0) {
      return this.getData();
    }
    const minFrom = segments.reduce(
      (acc, s) => (s.from < acc ? s.from : acc),
      segments[0].from
    );
    const maxTo = segments.reduce(
      (acc, s) => (s.to > acc ? s.to : acc),
      segments[0].to
    );
    const validTrackerIds = new Set(this.data.trackers.map((t) => t.id));
    const trackerIds = Array.from(
      new Set((bp.trackerIds ?? []).filter((id) => validTrackerIds.has(id)))
    );
    list[idx] = {
      ...list[idx],
      name: bp.name.trim(),
      from: minFrom,
      to: maxTo,
      segments,
      trackerIds,
      note: bp.note?.trim() || undefined,
      updatedAt: new Date().toISOString()
    };
    this.data.breaks = list;
    this.syncBreaksAndPruneTasks();
    return this.persist();
  }

  public deleteBreak(breakId: string): AppData {
    this.data.breaks = (this.data.breaks ?? []).filter((b) => b.id !== breakId);
    this.syncBreaksAndPruneTasks();
    return this.persist();
  }

  public createCustomHoliday(
    input: Omit<CustomHoliday, 'id' | 'createdAt' | 'updatedAt'>
  ): AppData {
    if (!input.name.trim() || !DATE_RE.test(input.date)) {
      return this.getData();
    }
    const now = new Date().toISOString();
    const hol: CustomHoliday = {
      id: `hol-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      name: input.name.trim(),
      date: input.date,
      annual: Boolean(input.annual),
      note: input.note?.trim() || undefined,
      createdAt: now,
      updatedAt: now
    };
    this.data.customHolidays = [...(this.data.customHolidays ?? []), hol];
    return this.persist();
  }

  public updateCustomHoliday(hol: CustomHoliday): AppData {
    const list = this.data.customHolidays ?? [];
    const idx = list.findIndex((h) => h.id === hol.id);
    if (idx === -1 || !hol.name.trim() || !DATE_RE.test(hol.date)) {
      return this.getData();
    }
    list[idx] = {
      ...list[idx],
      name: hol.name.trim(),
      date: hol.date,
      annual: Boolean(hol.annual),
      note: hol.note?.trim() || undefined,
      updatedAt: new Date().toISOString()
    };
    this.data.customHolidays = list;
    return this.persist();
  }

  public deleteCustomHoliday(holidayId: string): AppData {
    this.data.customHolidays = (this.data.customHolidays ?? []).filter(
      (h) => h.id !== holidayId
    );
    return this.persist();
  }

  public createFocusSession(
    input: Omit<FocusSessionRecord, 'id'>
  ): AppData {
    const durationSeconds = Math.round(Number(input.durationSeconds));
    if (
      !DATE_RE.test(input.date) ||
      !Number.isFinite(durationSeconds) ||
      durationSeconds <= 0
    ) {
      return this.getData();
    }
    const now = new Date().toISOString();
    const record: FocusSessionRecord = {
      id: `focus-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      date: input.date,
      startedAt: input.startedAt || now,
      endedAt: input.endedAt || now,
      durationSeconds,
      kind: input.kind,
      title: input.title?.trim() ?? '',
      taskId: input.taskId,
      trackerId: input.trackerId,
      palette: input.palette
    };
    this.data.focusSessions = [...(this.data.focusSessions ?? []), record];
    return this.persist();
  }

  public deleteFocusSession(sessionId: string): AppData {
    this.data.focusSessions = (this.data.focusSessions ?? []).filter(
      (s) => s.id !== sessionId
    );
    return this.persist();
  }

  public createCompletedWorkLog(
    input: Omit<CompletedWorkLog, 'id' | 'completedAt'>
  ): AppData {
    if (!DATE_RE.test(input.date)) {
      return this.getData();
    }
    const startTime =
      input.startTime && TIME_RE.test(input.startTime)
        ? input.startTime
        : undefined;
    const endTime =
      input.endTime && TIME_RE.test(input.endTime) ? input.endTime : undefined;
    const allDay = Boolean(input.allDay) || (!startTime && !endTime);
    const cutoff = addDays(getTodayString(), -35);
    const kept = (this.data.completedWorkLogs ?? []).filter(
      (wl) => wl.date >= cutoff
    );
    const record: CompletedWorkLog = {
      id: `wlog-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      date: input.date,
      startTime: allDay ? undefined : startTime,
      endTime: allDay ? undefined : endTime,
      allDay,
      trackerId: input.trackerId,
      completedAt: new Date().toISOString()
    };
    this.data.completedWorkLogs = [...kept, record];
    return this.persist();
  }

  public deleteCompletedWorkLog(logId: string): AppData {
    const list = this.data.completedWorkLogs ?? [];
    const next = list.filter((wl) => wl.id !== logId);
    if (next.length === list.length) return this.getData();
    this.data.completedWorkLogs = next;
    return this.persist();
  }

  public createTemplatePack(
    input: Omit<StoredTemplatePack, 'id' | 'createdAt'>
  ): AppData {
    const name = input.name?.trim();
    if (!name || !Array.isArray(input.items) || input.items.length === 0) {
      return this.getData();
    }
    const items: StoredTemplateItem[] = [];
    for (const rawItem of input.items.slice(0, MAX_IMPORTED_PACK_ITEMS)) {
      const clean = sanitizeStoredTemplateItem(rawItem);
      if (clean) items.push(clean);
    }
    if (items.length === 0) return this.getData();

    const accent =
      input.accent && PALETTE_IDS.includes(input.accent)
        ? input.accent
        : items[0]?.palette ?? 'sage';
    const pack: StoredTemplatePack = {
      id: `pack-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      name,
      ...(input.author?.trim() ? { author: input.author.trim() } : {}),
      accent,
      items,
      createdAt: new Date().toISOString()
    };
    this.data.templatePacks = [...(this.data.templatePacks ?? []), pack];
    return this.persist();
  }

  public deleteTemplatePack(packId: string): AppData {
    const list = this.data.templatePacks ?? [];
    const next = list.filter((p) => p.id !== packId);
    if (next.length === list.length) return this.getData();
    this.data.templatePacks = next;
    return this.persist();
  }

  public restoreStarterTemplatePacks(): AppData {
    const starters = createStarterTemplatePacks(this.data.settings.language);
    const existing = this.data.templatePacks ?? [];
    const existingIds = new Set(existing.map((p) => p.id));
    const existingStarterIds = new Set(
      existing.map((p) => p.starterId).filter(Boolean)
    );
    const missing = starters.filter(
      (s) => !existingIds.has(s.id) && (!s.starterId || !existingStarterIds.has(s.starterId))
    );
    if (missing.length === 0) return this.getData();
    this.data.templatePacks = [...missing, ...existing];
    return this.persist();
  }

  public quickLogToday(trackerId: string): AppData {
    const tracker = this.data.trackers.find((t) => t.id === trackerId);
    if (!tracker) return this.getData();
    const today = getTodayString();
    const existing = this.data.entries[entryKey(trackerId, today)];
    if (tracker.mode === 'boolean') {
      const nextVal = existing && existing.value > 0 ? 0 : 1;
      return this.upsertEntry({
        trackerId,
        date: today,
        value: nextVal,
        note: existing?.note
      });
    }
    const nextVal = (existing?.value ?? 0) + 1;
    return this.upsertEntry({
      trackerId,
      date: today,
      value: nextVal,
      note: existing?.note
    });
  }

  public importData(
    raw: unknown,
    mode: 'merge' | 'replace'
  ): { ok: boolean; data?: AppData; error?: string } {
    const validated = validateAndNormalizeAppData(raw);
    if (!validated.valid || !validated.data) {
      return { ok: false, error: validated.error ?? 'Invalid data format' };
    }

    // Create a pre-import backup snapshot
    try {
      const backupsDir = path.join(this.activeDir, 'backups');
      this.ensureDir(backupsDir);
      fs.writeFileSync(
        path.join(backupsDir, `pre-import-${Date.now()}.json`),
        JSON.stringify(this.data, null, 2),
        'utf-8'
      );
    } catch {
      // Non-fatal
    }

    if (mode === 'replace') {
      this.data = validated.data;
      this.data.settings.storageMode = this.isPortableDetected()
        ? 'portable'
        : 'userData';
      return { ok: true, data: this.persist() };
    }

    // Merge trackers & entries by id/key
    const incoming = validated.data;
    const existingIds = new Set(this.data.trackers.map((t) => t.id));
    for (const tracker of incoming.trackers) {
      if (!existingIds.has(tracker.id)) {
        this.data.trackers.push(tracker);
      }
    }
    for (const [k, entry] of Object.entries(incoming.entries)) {
      const current = this.data.entries[k];
      if (!current || entry.updatedAt >= current.updatedAt) {
        this.data.entries[k] = entry;
      }
    }
    const trackerById = new Map(this.data.trackers.map((t) => [t.id, t]));
    const taskMap = new Map(this.data.dayTasks.map((t) => [t.id, t]));
    for (const task of incoming.dayTasks) {
      if (task.trackerId && !trackerById.has(task.trackerId)) continue;
      const current = taskMap.get(task.id);
      if (!current || task.updatedAt >= current.updatedAt) {
        taskMap.set(task.id, task);
      }
    }
    // Deduplicate merged dayTasks by (trackerId, date)
    const mergedTasks: DayTask[] = [];
    const seenTrackerDates = new Map<string, number>();
    for (const task of taskMap.values()) {
      if (task.trackerId) {
        const tdKey = `${task.trackerId}:${task.date}`;
        const prevIdx = seenTrackerDates.get(tdKey);
        if (prevIdx !== undefined) {
          if (task.updatedAt >= mergedTasks[prevIdx].updatedAt) {
            mergedTasks[prevIdx] = task;
          }
          continue;
        }
        seenTrackerDates.set(tdKey, mergedTasks.length);
      }
      mergedTasks.push(task);
    }
    this.data.dayTasks = mergedTasks;

    const breakMap = new Map((this.data.breaks ?? []).map((b) => [b.id, b]));
    for (const bp of incoming.breaks ?? []) {
      const current = breakMap.get(bp.id);
      if (!current || bp.updatedAt >= current.updatedAt) {
        breakMap.set(bp.id, bp);
      }
    }
    this.data.breaks = Array.from(breakMap.values());

    const focusMap = new Map(
      (this.data.focusSessions ?? []).map((s) => [s.id, s])
    );
    for (const session of incoming.focusSessions ?? []) {
      if (!focusMap.has(session.id)) {
        focusMap.set(session.id, session);
      }
    }
    this.data.focusSessions = Array.from(focusMap.values());

    const logMap = new Map(
      (this.data.completedWorkLogs ?? []).map((wl) => [wl.id, wl])
    );
    for (const wl of incoming.completedWorkLogs ?? []) {
      if (!logMap.has(wl.id)) {
        logMap.set(wl.id, wl);
      }
    }
    this.data.completedWorkLogs = Array.from(logMap.values());

    const packMap = new Map(
      (this.data.templatePacks ?? []).map((p) => [p.id, p])
    );
    for (const pack of incoming.templatePacks ?? []) {
      if (!packMap.has(pack.id)) {
        packMap.set(pack.id, pack);
      }
    }
    this.data.templatePacks = Array.from(packMap.values());

    this.syncBreaksAndPruneTasks();
    return { ok: true, data: this.persist() };
  }
}
