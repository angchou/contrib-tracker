import {
  computeTrackerDateBounds,
  isTrackerDueOnDate
} from './aggregations';
import { PALETTE_IDS } from './palettes';
import { normalizeCombo, VALID_SHORTCUT_IDS } from './shortcuts';
import {
  createStarterTemplatePacks,
  MAX_IMPORTED_PACK_ITEMS,
  sanitizeStoredTemplateItem
} from './trackerTemplates';
import { entryKey } from './types';
import type {
  AiSettings,
  AppData,
  AppSettings,
  BreakPeriod,
  BreakSegment,
  BuiltinChimeId,
  CompletedWorkLog,
  ContributionEntry,
  CustomHoliday,
  DayTask,
  FocusSessionRecord,
  Language,
  NotificationSoundMode,
  NotificationSoundSettings,
  PaletteId,
  ReminderSettings,
  StarterTemplatePackId,
  StoredTemplateItem,
  StoredTemplatePack,
  Tracker,
  TrackerSegment,
  UserProfile,
  ZoomLevel
} from './types';

export const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
export const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
export const ALL_WEEKDAYS = [1, 2, 3, 4, 5, 6, 0];

function normalizeShortcutsMap(raw: unknown): Record<string, string> | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!VALID_SHORTCUT_IDS.has(k) || typeof v !== 'string') continue;
    const trimmed = v.trim();
    if (trimmed === '') {
      out[k] = '';
    } else {
      const norm = normalizeCombo(trimmed);
      if (norm) out[k] = norm;
    }
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

export function getLocalTodayString(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function sanitizeActiveDays(
  raw: unknown,
  legacyCadence?: unknown,
  weekStart: 0 | 1 = 1
): number[] {
  if (Array.isArray(raw)) {
    const clean = Array.from(
      new Set(
        raw
          .map(Number)
          .filter((d) => Number.isInteger(d) && d >= 0 && d <= 6)
      )
    );
    if (clean.length > 0) return clean;
  }
  if (legacyCadence === 'weekly') {
    return [weekStart === 1 ? 0 : 6];
  }
  return [...ALL_WEEKDAYS];
}

export function createDefaultProfile(lang: Language): UserProfile {
  return {
    displayName: lang === 'vi' ? 'Người dùng' : 'Creator',
    handle: '@local',
    bio:
      lang === 'vi'
        ? 'Xây dựng thói quen bền bỉ mỗi ngày.'
        : 'Building consistent habits every single day.',
    avatarType: 'initials',
    avatarIcon: 'rocket',
    accentColor: 'sage'
  };
}

export function createDefaultSoundSettings(): NotificationSoundSettings {
  return {
    mode: 'chime',
    chimeId: 'bell',
    volume: 0.75,
    loop: false,
    voiceChimeBefore: true,
    voiceRate: 1
  };
}

export function createDefaultReminder(): ReminderSettings {
  return {
    enabled: false,
    time: '20:00',
    daysOfWeek: [1, 2, 3, 4, 5, 6, 0],
    onlyIfIncomplete: true,
    minimizeToTray: true,
    taskNotificationsEnabled: true,
    defaultTaskLeadMinutes: 0,
    sound: createDefaultSoundSettings()
  };
}

export function createDefaultAiSettings(): AiSettings {
  return {
    provider: 'gemini',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    model: 'gemini-3.5-flash-lite'
  };
}

export function createDefaultTracker(lang: Language): Tracker {
  return {
    id: 'example-task',
    name: lang === 'vi' ? 'Công việc mẫu' : 'Example Task',
    description:
      lang === 'vi'
        ? 'Công việc mẫu để theo dõi hằng ngày — bạn có thể chỉnh sửa hoặc xoá.'
        : 'Sample daily tracker — feel free to edit, customize, or delete it.',
    mode: 'count',
    activeDays: [...ALL_WEEKDAYS],
    startDate: getLocalTodayString(),
    endDate: null,
    unit: lang === 'vi' ? 'việc' : 'tasks',
    palette: 'sage',
    thresholds: { l1: 1, l2: 3, l3: 5, l4: 8 },
    weeklyTarget: 15,
    monthlyTarget: 60,
    createdAt: new Date().toISOString()
  };
}

export function createDefaultAppData(lang: Language = 'en'): AppData {
  return {
    schemaVersion: 1,
    profile: createDefaultProfile(lang),
    settings: {
      language: lang,
      theme: 'dark',
      zoom: 100,
      showCalendarDots: true,
      showInternationalHolidays: true,
      weekStart: 1,
      activePage: 'dashboard',
      activeTrackerId: '',
      defaultView: 'day',
      storageMode: 'userData',
      onboardingCompleted: false,
      tutorialCompleted: false,
      burnoutIndicatorEnabled: true,
      dailyWorkloadLimitHours: 8,
      reminder: createDefaultReminder(),
      ai: createDefaultAiSettings()
    },
    trackers: [],
    entries: {},
    dayTasks: [],
    breaks: [],
    customHolidays: [],
    focusSessions: [],
    completedWorkLogs: [],
    templatePacks: createStarterTemplatePacks(lang)
  };
}

function isPaletteId(v: unknown): v is PaletteId {
  return typeof v === 'string' && PALETTE_IDS.includes(v as PaletteId);
}

export function sanitizeOptionalTarget(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === '') return null;
  const num = Math.round(Number(raw));
  if (!Number.isFinite(num) || num <= 0) return null;
  return num;
}

export function sanitizeThresholds(raw: unknown): {
  l1: number;
  l2: number;
  l3: number;
  l4: number;
} {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const l1 = Math.max(1, Math.round(Number(obj.l1) || 1));
  const l2 = Math.max(l1 + 1, Math.round(Number(obj.l2) || l1 + 2));
  const l3 = Math.max(l2 + 1, Math.round(Number(obj.l3) || l2 + 2));
  const l4 = Math.max(l3 + 1, Math.round(Number(obj.l4) || l3 + 3));
  return { l1, l2, l3, l4 };
}

export function validateAndNormalizeAppData(raw: unknown): {
  valid: boolean;
  data?: AppData;
  error?: string;
} {
  if (!raw || typeof raw !== 'object') {
    return { valid: false, error: 'Invalid JSON root object' };
  }

  const obj = raw as Record<string, unknown>;
  if (!Array.isArray(obj.trackers)) {
    return { valid: false, error: 'Missing trackers array' };
  }
  if (!obj.entries || typeof obj.entries !== 'object') {
    return { valid: false, error: 'Missing entries map' };
  }

  const rawSettings = (obj.settings && typeof obj.settings === 'object'
    ? obj.settings
    : {}) as Record<string, unknown>;

  const lang: Language = rawSettings.language === 'vi' ? 'vi' : 'en';
  const normalizedWeekStart: 0 | 1 = rawSettings.weekStart === 0 ? 0 : 1;
  const defaults = createDefaultAppData(lang);

  const trackers: Tracker[] = [];
  const seenIds = new Set<string>();
  for (const item of obj.trackers) {
    if (!item || typeof item !== 'object') continue;
    const t = item as Record<string, unknown>;
    const id = typeof t.id === 'string' && t.id.trim() ? t.id.trim() : '';
    const name = typeof t.name === 'string' && t.name.trim() ? t.name.trim() : '';
    if (!id || !name || seenIds.has(id)) continue;
    seenIds.add(id);

    const createdAt =
      typeof t.createdAt === 'string' ? t.createdAt : new Date().toISOString();
    const createdDateFallback = DATE_RE.test(createdAt.slice(0, 10))
      ? createdAt.slice(0, 10)
      : getLocalTodayString();
    const startDate =
      typeof t.startDate === 'string' && DATE_RE.test(t.startDate)
        ? t.startDate
        : createdDateFallback;
    const endDate =
      typeof t.endDate === 'string' &&
      DATE_RE.test(t.endDate) &&
      t.endDate >= startDate
        ? t.endDate
        : null;
    const pausedRanges = Array.isArray(t.pausedRanges)
      ? t.pausedRanges
          .filter((r): r is Record<string, unknown> => Boolean(r && typeof r === 'object'))
          .map((r) => ({
            from: typeof r.from === 'string' ? r.from : '',
            to: typeof r.to === 'string' ? r.to : '',
            ...(typeof r.breakId === 'string' && r.breakId.trim()
              ? { breakId: r.breakId.trim() }
              : {})
          }))
          .filter(
            (r) => DATE_RE.test(r.from) && DATE_RE.test(r.to) && r.from <= r.to
          )
      : [];

    const rawActiveSegments = Array.isArray(t.activeSegments)
      ? t.activeSegments
          .filter((s): s is Record<string, unknown> => Boolean(s && typeof s === 'object'))
          .map((s) => ({
            from: typeof s.from === 'string' && DATE_RE.test(s.from) ? s.from : '',
            to:
              s.to === null || s.to === undefined || s.to === ''
                ? null
                : typeof s.to === 'string' && DATE_RE.test(s.to)
                  ? s.to
                  : null,
            ...(typeof s.label === 'string' && s.label.trim()
              ? { label: s.label.trim() }
              : {})
          }))
          .filter((s) => s.from && (s.to === null || s.to >= s.from))
          .sort((a, b) => a.from.localeCompare(b.from))
      : [];

    const activeSegments: TrackerSegment[] | undefined =
      rawActiveSegments.length > 0 ? rawActiveSegments : undefined;
    const syncedBounds = activeSegments
      ? computeTrackerDateBounds(activeSegments)
      : { startDate, endDate };

    trackers.push({
      id,
      name,
      description: typeof t.description === 'string' ? t.description : '',
      mode: t.mode === 'boolean' ? 'boolean' : 'count',
      activeDays: sanitizeActiveDays(t.activeDays, t.cadence, normalizedWeekStart),
      startDate: syncedBounds.startDate,
      endDate: syncedBounds.endDate,
      ...(activeSegments ? { activeSegments } : {}),
      pausedRanges,
      unit: typeof t.unit === 'string' ? t.unit : '',
      palette: isPaletteId(t.palette) ? t.palette : 'sage',
      thresholds: sanitizeThresholds(t.thresholds),
      weeklyTarget:
        t.weeklyTarget === undefined
          ? 5
          : sanitizeOptionalTarget(t.weeklyTarget),
      monthlyTarget:
        t.monthlyTarget === undefined
          ? 20
          : sanitizeOptionalTarget(t.monthlyTarget),
      archived: Boolean(t.archived),
      createdAt
    });
  }

  const entries: Record<string, ContributionEntry> = {};
  for (const [, val] of Object.entries(obj.entries as Record<string, unknown>)) {
    if (!val || typeof val !== 'object') continue;
    const e = val as Record<string, unknown>;
    if (
      typeof e.trackerId !== 'string' ||
      typeof e.date !== 'string' ||
      !DATE_RE.test(e.date)
    ) {
      continue;
    }
    const numVal = Number(e.value);
    if (!Number.isFinite(numVal) || numVal < 0) continue;
    const key = `${e.trackerId}:${e.date}`;
    entries[key] = {
      trackerId: e.trackerId,
      date: e.date,
      value: numVal,
      note: typeof e.note === 'string' ? e.note : undefined,
      updatedAt:
        typeof e.updatedAt === 'string' ? e.updatedAt : new Date().toISOString()
    };
  }

  const rawProfile = (obj.profile && typeof obj.profile === 'object'
    ? obj.profile
    : {}) as Record<string, unknown>;

  const profile: UserProfile = {
    displayName:
      typeof rawProfile.displayName === 'string' && rawProfile.displayName.trim()
        ? rawProfile.displayName.trim()
        : defaults.profile.displayName,
    handle:
      typeof rawProfile.handle === 'string' && rawProfile.handle.trim()
        ? rawProfile.handle.trim()
        : defaults.profile.handle,
    bio:
      typeof rawProfile.bio === 'string'
        ? rawProfile.bio
        : defaults.profile.bio,
    avatarType:
      rawProfile.avatarType === 'icon' || rawProfile.avatarType === 'emoji'
        ? 'icon'
        : rawProfile.avatarType === 'image'
          ? 'image'
          : 'initials',
    avatarIcon:
      typeof rawProfile.avatarIcon === 'string' && rawProfile.avatarIcon.trim()
        ? rawProfile.avatarIcon.trim()
        : 'rocket',
    avatarImageData:
      typeof rawProfile.avatarImageData === 'string' &&
      rawProfile.avatarImageData.startsWith('data:image/')
        ? rawProfile.avatarImageData
        : undefined,
    accentColor: isPaletteId(rawProfile.accentColor)
      ? rawProfile.accentColor
      : 'sage'
  };

  const rawReminder = (rawSettings.reminder && typeof rawSettings.reminder === 'object'
    ? rawSettings.reminder
    : {}) as Record<string, unknown>;

  const daysOfWeek = Array.isArray(rawReminder.daysOfWeek)
    ? rawReminder.daysOfWeek
        .map(Number)
        .filter((d) => Number.isInteger(d) && d >= 0 && d <= 6)
    : [1, 2, 3, 4, 5, 6, 0];

  const rawSound = (rawReminder.sound && typeof rawReminder.sound === 'object'
    ? rawReminder.sound
    : {}) as Record<string, unknown>;
  const validSoundModes: NotificationSoundMode[] = ['silent', 'chime', 'custom', 'voice'];
  const validChimes: BuiltinChimeId[] = ['bell', 'chime', 'marimba', 'ping', 'mlem'];
  const soundMode: NotificationSoundMode = validSoundModes.includes(
    rawSound.mode as NotificationSoundMode
  )
    ? (rawSound.mode as NotificationSoundMode)
    : 'chime';
  const chimeId: BuiltinChimeId = validChimes.includes(
    rawSound.chimeId as BuiltinChimeId
  )
    ? (rawSound.chimeId as BuiltinChimeId)
    : 'bell';
  const rawVol = Number(rawSound.volume);
  const rawRate = Number(rawSound.voiceRate);
  const sound: NotificationSoundSettings = {
    mode: soundMode,
    chimeId,
    customFilePath:
      typeof rawSound.customFilePath === 'string' && rawSound.customFilePath.trim()
        ? rawSound.customFilePath.trim()
        : undefined,
    customFileName:
      typeof rawSound.customFileName === 'string' && rawSound.customFileName.trim()
        ? rawSound.customFileName.trim()
        : undefined,
    volume: Number.isFinite(rawVol) ? Math.min(1, Math.max(0, rawVol)) : 0.75,
    loop: Boolean(rawSound.loop),
    voiceChimeBefore:
      rawSound.voiceChimeBefore === undefined
        ? true
        : Boolean(rawSound.voiceChimeBefore),
    voiceRate: Number.isFinite(rawRate) ? Math.min(1.4, Math.max(0.7, rawRate)) : 1,
    completionSoundEnabled:
      rawSound.completionSoundEnabled === undefined
        ? true
        : Boolean(rawSound.completionSoundEnabled)
  };
  const rawLead = Number(rawReminder.defaultTaskLeadMinutes);
  const defaultTaskLeadMinutes = [0, 5, 10, 15, 30].includes(rawLead) ? rawLead : 0;

  const reminder: ReminderSettings = {
    enabled: Boolean(rawReminder.enabled),
    time:
      typeof rawReminder.time === 'string' && TIME_RE.test(rawReminder.time)
        ? rawReminder.time
        : '20:00',
    daysOfWeek: daysOfWeek.length > 0 ? Array.from(new Set(daysOfWeek)) : [1, 2, 3, 4, 5, 6, 0],
    onlyIfIncomplete:
      rawReminder.onlyIfIncomplete === undefined
        ? true
        : Boolean(rawReminder.onlyIfIncomplete),
    minimizeToTray:
      rawReminder.minimizeToTray === undefined
        ? true
        : Boolean(rawReminder.minimizeToTray),
    lastNotifiedDate:
      typeof rawReminder.lastNotifiedDate === 'string' &&
      DATE_RE.test(rawReminder.lastNotifiedDate)
        ? rawReminder.lastNotifiedDate
        : undefined,
    taskNotificationsEnabled:
      rawReminder.taskNotificationsEnabled === undefined
        ? true
        : Boolean(rawReminder.taskNotificationsEnabled),
    defaultTaskLeadMinutes,
    sound
  };

  const activeTrackerId =
    typeof rawSettings.activeTrackerId === 'string' &&
    trackers.some((t) => t.id === rawSettings.activeTrackerId)
      ? rawSettings.activeTrackerId
      : trackers[0]?.id ?? '';

  const zoom: ZoomLevel =
    rawSettings.zoom === 125 || rawSettings.zoom === 150 ? rawSettings.zoom : 100;

  const rawAi = (rawSettings.ai && typeof rawSettings.ai === 'object'
    ? rawSettings.ai
    : {}) as Record<string, unknown>;
  const aiProvider =
    rawAi.provider === 'openai-compatible' ? 'openai-compatible' : 'gemini';
  const defaultAi = createDefaultAiSettings();
  const ai: AiSettings = {
    provider: aiProvider,
    baseUrl:
      typeof rawAi.baseUrl === 'string' && rawAi.baseUrl.trim()
        ? rawAi.baseUrl.trim()
        : aiProvider === 'openai-compatible'
          ? 'http://localhost:11434/v1'
          : defaultAi.baseUrl,
    model:
      typeof rawAi.model === 'string' &&
      rawAi.model.trim() &&
      rawAi.model.trim() !== 'gemini-2.5-flash'
        ? rawAi.model.trim()
        : aiProvider === 'openai-compatible'
          ? 'llama3.2'
          : defaultAi.model
  };

  const settings: AppSettings = {
    language: lang,
    theme:
      rawSettings.theme === 'light' ||
      rawSettings.theme === 'dark' ||
      rawSettings.theme === 'system'
        ? rawSettings.theme
        : 'dark',
    zoom,
    showCalendarDots:
      rawSettings.showCalendarDots === undefined
        ? true
        : Boolean(rawSettings.showCalendarDots),
    showInternationalHolidays:
      rawSettings.showInternationalHolidays === undefined
        ? true
        : Boolean(rawSettings.showInternationalHolidays),
    weekStart: rawSettings.weekStart === 0 ? 0 : 1,
    activePage:
      rawSettings.activePage === 'today' ||
      rawSettings.activePage === 'calendar' ||
      rawSettings.activePage === 'tracker' ||
      rawSettings.activePage === 'settings'
        ? rawSettings.activePage
        : 'dashboard',
    activeTrackerId,
    defaultView:
      rawSettings.defaultView === 'week' || rawSettings.defaultView === 'month'
        ? rawSettings.defaultView
        : 'day',
    storageMode: rawSettings.storageMode === 'portable' ? 'portable' : 'userData',
    onboardingCompleted:
      rawSettings.onboardingCompleted === undefined
        ? true
        : Boolean(rawSettings.onboardingCompleted),
    tutorialCompleted:
      rawSettings.tutorialCompleted === undefined
        ? rawSettings.onboardingCompleted === undefined
          ? true
          : Boolean(rawSettings.onboardingCompleted)
        : Boolean(rawSettings.tutorialCompleted),
    reduceMotion: Boolean(rawSettings.reduceMotion),
    tetrisOverlapLayout:
      rawSettings.tetrisOverlapLayout === undefined
        ? true
        : Boolean(rawSettings.tetrisOverlapLayout),
    burnoutIndicatorEnabled:
      rawSettings.burnoutIndicatorEnabled === undefined
        ? true
        : Boolean(rawSettings.burnoutIndicatorEnabled),
    dailyWorkloadLimitHours: (() => {
      const n = Math.round(Number(rawSettings.dailyWorkloadLimitHours));
      return Number.isFinite(n) && n >= 4 && n <= 14 ? n : 8;
    })(),
    reminder,
    ai,
    shortcuts: normalizeShortcutsMap(rawSettings.shortcuts)
  };

  const trackerById = new Map(trackers.map((t) => [t.id, t]));

  // Normalize independent BreakPeriods & sync break-sourced pausedRanges onto trackers
  const breaks: BreakPeriod[] = [];
  if (Array.isArray(obj.breaks)) {
    const seenBreakIds = new Set<string>();
    for (const rawBreak of obj.breaks) {
      if (!rawBreak || typeof rawBreak !== 'object') continue;
      const bp = rawBreak as Record<string, unknown>;
      const id = typeof bp.id === 'string' && bp.id.trim() ? bp.id.trim() : '';
      const name =
        typeof bp.name === 'string' && bp.name.trim() ? bp.name.trim() : '';
      const from =
        typeof bp.from === 'string' && DATE_RE.test(bp.from) ? bp.from : '';
      const to =
        typeof bp.to === 'string' && DATE_RE.test(bp.to) ? bp.to : '';
      const rawSegments = Array.isArray(bp.segments)
        ? bp.segments
            .filter((s): s is Record<string, unknown> => Boolean(s && typeof s === 'object'))
            .map((s) => {
              const segTrackerIds = Array.isArray(s.trackerIds)
                ? Array.from(
                    new Set(
                      s.trackerIds.filter(
                        (tid): tid is string =>
                          typeof tid === 'string' && trackerById.has(tid)
                      )
                    )
                  )
                : undefined;
              return {
                from: typeof s.from === 'string' && DATE_RE.test(s.from) ? s.from : '',
                to: typeof s.to === 'string' && DATE_RE.test(s.to) ? s.to : '',
                ...(typeof s.label === 'string' && s.label.trim()
                  ? { label: s.label.trim() }
                  : {}),
                ...(segTrackerIds !== undefined ? { trackerIds: segTrackerIds } : {})
              };
            })
            .filter((s) => s.from && s.to && s.from <= s.to)
            .sort((a, b) => a.from.localeCompare(b.from))
        : [];

      const segments: BreakSegment[] =
        rawSegments.length > 0
          ? rawSegments
          : from && to && from <= to
            ? [{ from, to }]
            : [];

      if (!id || !name || segments.length === 0 || seenBreakIds.has(id)) {
        continue;
      }
      seenBreakIds.add(id);
      const minFrom = segments.reduce(
        (acc, s) => (s.from < acc ? s.from : acc),
        segments[0].from
      );
      const maxTo = segments.reduce(
        (acc, s) => (s.to > acc ? s.to : acc),
        segments[0].to
      );
      const trackerIds = Array.isArray(bp.trackerIds)
        ? Array.from(
            new Set(
              bp.trackerIds.filter(
                (tid): tid is string =>
                  typeof tid === 'string' && trackerById.has(tid)
              )
            )
          )
        : [];
      breaks.push({
        id,
        name,
        from: minFrom,
        to: maxTo,
        segments,
        trackerIds,
        note:
          typeof bp.note === 'string' && bp.note.trim()
            ? bp.note.trim()
            : undefined,
        createdAt:
          typeof bp.createdAt === 'string'
            ? bp.createdAt
            : new Date().toISOString(),
        updatedAt:
          typeof bp.updatedAt === 'string'
            ? bp.updatedAt
            : new Date().toISOString()
      });
    }
  }

  for (const tr of trackers) {
    const manualRanges = (tr.pausedRanges ?? []).filter((r) => !r.breakId);
    const breakRanges = breaks.flatMap((bp) =>
      (bp.segments && bp.segments.length > 0
        ? bp.segments
        : [{ from: bp.from, to: bp.to }]
      )
        .filter((seg) =>
          (Array.isArray(seg.trackerIds) ? seg.trackerIds : bp.trackerIds).includes(
            tr.id
          )
        )
        .map((seg) => ({ from: seg.from, to: seg.to, breakId: bp.id }))
    );
    tr.pausedRanges = [...manualRanges, ...breakRanges];
  }

  const customHolidays: CustomHoliday[] = [];
  if (Array.isArray(obj.customHolidays)) {
    const seenHolIds = new Set<string>();
    for (const rawHol of obj.customHolidays) {
      if (!rawHol || typeof rawHol !== 'object') continue;
      const h = rawHol as Record<string, unknown>;
      const id = typeof h.id === 'string' && h.id.trim() ? h.id.trim() : '';
      const name = typeof h.name === 'string' && h.name.trim() ? h.name.trim() : '';
      const date = typeof h.date === 'string' && DATE_RE.test(h.date) ? h.date : '';
      if (!id || !name || !date || seenHolIds.has(id)) continue;
      seenHolIds.add(id);
      customHolidays.push({
        id,
        name,
        date,
        annual: Boolean(h.annual),
        note: typeof h.note === 'string' && h.note.trim() ? h.note.trim() : undefined,
        createdAt:
          typeof h.createdAt === 'string' ? h.createdAt : new Date().toISOString(),
        updatedAt:
          typeof h.updatedAt === 'string' ? h.updatedAt : new Date().toISOString()
      });
    }
  }

  const dayTasks: DayTask[] = [];
  const trackerDateIndex = new Map<string, number>();
  if (Array.isArray(obj.dayTasks)) {
    const seenTaskIds = new Set<string>();
    for (const rawTask of obj.dayTasks) {
      if (!rawTask || typeof rawTask !== 'object') continue;
      const dt = rawTask as Record<string, unknown>;
      const id = typeof dt.id === 'string' && dt.id.trim() ? dt.id.trim() : '';
      const title =
        typeof dt.title === 'string' && dt.title.trim() ? dt.title.trim() : '';
      const date =
        typeof dt.date === 'string' && DATE_RE.test(dt.date) ? dt.date : '';
      if (!id || !title || !date || seenTaskIds.has(id)) continue;
      const rawTrackerId =
        typeof dt.trackerId === 'string' && dt.trackerId.trim()
          ? dt.trackerId.trim()
          : undefined;
      const completed = Boolean(dt.completed);
      if (rawTrackerId) {
        const linkedTracker = trackerById.get(rawTrackerId);
        if (!linkedTracker) continue;
        const hasLoggedEntry =
          (entries[entryKey(rawTrackerId, date)]?.value ?? 0) > 0;
        if (
          !completed &&
          !hasLoggedEntry &&
          !isTrackerDueOnDate(linkedTracker, date)
        ) {
          continue;
        }
      }
      seenTaskIds.add(id);

      const startTime =
        typeof dt.startTime === 'string' && TIME_RE.test(dt.startTime)
          ? dt.startTime
          : undefined;
      const endTime =
        typeof dt.endTime === 'string' && TIME_RE.test(dt.endTime)
          ? dt.endTime
          : undefined;
      const previousStartTime =
        typeof dt.previousStartTime === 'string' && TIME_RE.test(dt.previousStartTime)
          ? dt.previousStartTime
          : undefined;
      const previousEndTime =
        typeof dt.previousEndTime === 'string' && TIME_RE.test(dt.previousEndTime)
          ? dt.previousEndTime
          : undefined;
      const allDay = dt.allDay === true || (!startTime && !endTime);
      const taskLead = Number(dt.notifyLeadMinutes);
      const validTaskSoundModes: NotificationSoundMode[] = ['silent', 'chime', 'custom', 'voice'];
      const normalizedTask: DayTask = {
        id,
        date,
        title,
        trackerId: rawTrackerId,
        note:
          typeof dt.note === 'string' && dt.note.trim()
            ? dt.note.trim()
            : undefined,
        startTime: allDay ? undefined : startTime,
        endTime: allDay ? undefined : endTime,
        previousStartTime: allDay ? previousStartTime : undefined,
        previousEndTime: allDay ? previousEndTime : undefined,
        allDay,
        completed,
        palette: isPaletteId(dt.palette) ? dt.palette : 'sage',
        notifyEnabled:
          dt.notifyEnabled === undefined ? undefined : Boolean(dt.notifyEnabled),
        notifyLeadMinutes:
          dt.notifyLeadMinutes !== undefined && [0, 5, 10, 15, 30].includes(taskLead)
            ? taskLead
            : undefined,
        notifySoundMode: validTaskSoundModes.includes(
          dt.notifySoundMode as NotificationSoundMode
        )
          ? (dt.notifySoundMode as NotificationSoundMode)
          : undefined,
        createdAt:
          typeof dt.createdAt === 'string'
            ? dt.createdAt
            : new Date().toISOString(),
        updatedAt:
          typeof dt.updatedAt === 'string'
            ? dt.updatedAt
            : new Date().toISOString()
      };

      if (rawTrackerId) {
        const tdKey = `${rawTrackerId}:${date}`;
        const existingIdx = trackerDateIndex.get(tdKey);
        if (existingIdx !== undefined) {
          if (normalizedTask.updatedAt >= dayTasks[existingIdx].updatedAt) {
            dayTasks[existingIdx] = normalizedTask;
          }
          continue;
        }
        trackerDateIndex.set(tdKey, dayTasks.length);
      }

      dayTasks.push(normalizedTask);
    }
  }

  const focusSessions: FocusSessionRecord[] = [];
  if (Array.isArray(obj.focusSessions)) {
    const seenFocusIds = new Set<string>();
    for (const rawSession of obj.focusSessions) {
      if (!rawSession || typeof rawSession !== 'object') continue;
      const fs = rawSession as Record<string, unknown>;
      const id = typeof fs.id === 'string' && fs.id.trim() ? fs.id.trim() : '';
      const date = typeof fs.date === 'string' && DATE_RE.test(fs.date) ? fs.date : '';
      const durationSeconds = Math.round(Number(fs.durationSeconds));
      const kind =
        fs.kind === 'task' || fs.kind === 'tracker' || fs.kind === 'free'
          ? fs.kind
          : 'free';
      if (
        !id ||
        seenFocusIds.has(id) ||
        !date ||
        !Number.isFinite(durationSeconds) ||
        durationSeconds <= 0
      ) {
        continue;
      }
      seenFocusIds.add(id);
      const endedAt =
        typeof fs.endedAt === 'string' && fs.endedAt.trim()
          ? fs.endedAt
          : new Date().toISOString();
      const startedAt =
        typeof fs.startedAt === 'string' && fs.startedAt.trim()
          ? fs.startedAt
          : endedAt;
      focusSessions.push({
        id,
        date,
        startedAt,
        endedAt,
        durationSeconds,
        kind,
        title: typeof fs.title === 'string' ? fs.title.trim() : '',
        taskId:
          typeof fs.taskId === 'string' && fs.taskId.trim()
            ? fs.taskId.trim()
            : undefined,
        trackerId:
          typeof fs.trackerId === 'string' && fs.trackerId.trim()
            ? fs.trackerId.trim()
            : undefined,
        palette: isPaletteId(fs.palette) ? fs.palette : 'sage'
      });
    }
  }

  const validStarterIds: StarterTemplatePackId[] = [
    'student',
    'work',
    'wellness',
    'sprint'
  ];
  let templatePacks: StoredTemplatePack[];
  if (obj.templatePacks === undefined) {
    templatePacks = createStarterTemplatePacks(lang);
  } else if (Array.isArray(obj.templatePacks)) {
    templatePacks = [];
    const seenPackIds = new Set<string>();
    for (const rawPack of obj.templatePacks) {
      if (!rawPack || typeof rawPack !== 'object') continue;
      const pk = rawPack as Record<string, unknown>;
      const id = typeof pk.id === 'string' && pk.id.trim() ? pk.id.trim() : '';
      const name = typeof pk.name === 'string' && pk.name.trim() ? pk.name.trim() : '';
      if (!id || !name || seenPackIds.has(id)) continue;
      if (!Array.isArray(pk.items)) continue;
      const items: StoredTemplateItem[] = [];
      for (const rawItem of pk.items.slice(0, MAX_IMPORTED_PACK_ITEMS)) {
        const clean = sanitizeStoredTemplateItem(rawItem);
        if (clean) items.push(clean);
      }
      if (items.length === 0) continue;
      seenPackIds.add(id);
      const author =
        typeof pk.author === 'string' && pk.author.trim()
          ? pk.author.trim()
          : undefined;
      const starterId = validStarterIds.includes(
        pk.starterId as StarterTemplatePackId
      )
        ? (pk.starterId as StarterTemplatePackId)
        : undefined;
      templatePacks.push({
        id,
        name,
        ...(author ? { author } : {}),
        accent: isPaletteId(pk.accent) ? pk.accent : items[0]?.palette ?? 'sage',
        ...(starterId ? { starterId } : {}),
        items,
        createdAt:
          typeof pk.createdAt === 'string' && pk.createdAt.trim()
            ? pk.createdAt
            : new Date().toISOString()
      });
    }
  } else {
    templatePacks = createStarterTemplatePacks(lang);
  }

  const completedWorkLogs: CompletedWorkLog[] = [];
  if (Array.isArray(obj.completedWorkLogs)) {
    const seenLogIds = new Set<string>();
    for (const rawLog of obj.completedWorkLogs) {
      if (!rawLog || typeof rawLog !== 'object') continue;
      const wl = rawLog as Record<string, unknown>;
      const id = typeof wl.id === 'string' && wl.id.trim() ? wl.id.trim() : '';
      const date = typeof wl.date === 'string' && DATE_RE.test(wl.date) ? wl.date : '';
      if (!id || !date || seenLogIds.has(id)) continue;
      seenLogIds.add(id);
      const startTime =
        typeof wl.startTime === 'string' && TIME_RE.test(wl.startTime)
          ? wl.startTime
          : undefined;
      const endTime =
        typeof wl.endTime === 'string' && TIME_RE.test(wl.endTime)
          ? wl.endTime
          : undefined;
      const allDay = wl.allDay === true || (!startTime && !endTime);
      completedWorkLogs.push({
        id,
        date,
        startTime: allDay ? undefined : startTime,
        endTime: allDay ? undefined : endTime,
        allDay,
        trackerId:
          typeof wl.trackerId === 'string' && wl.trackerId.trim()
            ? wl.trackerId.trim()
            : undefined,
        completedAt:
          typeof wl.completedAt === 'string' && wl.completedAt.trim()
            ? wl.completedAt
            : new Date().toISOString()
      });
    }
  }

  return {
    valid: true,
    data: {
      schemaVersion: 1,
      profile,
      settings,
      trackers,
      entries,
      dayTasks,
      breaks,
      customHolidays,
      focusSessions,
      completedWorkLogs,
      templatePacks
    }
  };
}
