export type Language = 'vi' | 'en';
export type ThemeMode = 'light' | 'dark' | 'system';
export type TrackerMode = 'count' | 'boolean';
export type ViewMode = 'day' | 'week' | 'month';
export type ActivePage = 'dashboard' | 'today' | 'calendar' | 'tracker' | 'settings';
export type WeekStart = 1 | 0; // 1 = Monday, 0 = Sunday
export type PaletteId =
  | 'sage'
  | 'sky'
  | 'lavender'
  | 'peach'
  | 'blush'
  | 'mint'
  | 'teal'
  | 'indigo'
  | 'amber'
  | 'coral'
  | 'slate'
  | 'green'
  | 'blue'
  | 'purple'
  | 'orange'
  | 'rose';
export type ZoomLevel = 100 | 125 | 150;
export type StorageMode = 'userData' | 'portable';
export type AiProvider = 'gemini' | 'openai-compatible';

export interface AiSettings {
  provider: AiProvider;
  baseUrl: string;
  model: string;
}

export interface AiScheduleTime {
  allDay: boolean;
  startTime?: string;
  endTime?: string;
  repeat?: boolean;
  repeatUntil?: string;
}

export type AiPlannedAction =
  | {
      type: 'create_tracker';
      tempId?: string;
      name: string;
      description?: string;
      mode: TrackerMode;
      activeDays: number[];
      startDate: string;
      endDate?: string | null;
      unit?: string;
      palette: PaletteId;
      weeklyTarget: number | null;
      monthlyTarget: number | null;
      scheduleTime?: AiScheduleTime;
    }
  | {
      type: 'update_tracker';
      trackerId: string;
      trackerName?: string;
      patch: {
        name?: string;
        description?: string;
        mode?: TrackerMode;
        activeDays?: number[];
        startDate?: string;
        endDate?: string | null;
        unit?: string;
        palette?: PaletteId;
        weeklyTarget?: number | null;
        monthlyTarget?: number | null;
      };
    }
  | {
      type: 'create_day_task';
      date: string;
      title: string;
      trackerId?: string;
      allDay: boolean;
      startTime?: string;
      endTime?: string;
      note?: string;
      palette: PaletteId;
      repeatOnTrackerDays?: boolean;
      repeatUntil?: string;
      skipExistingDates?: boolean;
    }
  | {
      type: 'update_day_task';
      taskId?: string;
      date?: string;
      title?: string;
      trackerId?: string;
      matchedIds: string[];
      matchedCount: number;
      patch: {
        date?: string;
        title?: string;
        allDay?: boolean;
        startTime?: string;
        endTime?: string;
        note?: string;
        completed?: boolean;
        palette?: PaletteId;
      };
    }
  | {
      type: 'delete_day_task';
      taskId?: string;
      date?: string;
      from?: string;
      to?: string;
      title?: string;
      trackerId?: string;
      matchedIds: string[];
      matchedCount: number;
    }
  | {
      type: 'create_break';
      name: string;
      from: string;
      to: string;
      trackerIds: string[] | 'all';
      note?: string;
    }
  | {
      type: 'update_break';
      breakId: string;
      breakName?: string;
      patch: {
        name?: string;
        from?: string;
        to?: string;
        trackerIds?: string[] | 'all';
        addTrackerIds?: string[];
        removeTrackerIds?: string[];
        note?: string;
      };
    }
  | {
      type: 'delete_break';
      breakId: string;
      breakName?: string;
    }
  | {
      type: 'log_entry';
      trackerId: string;
      trackerName?: string;
      date: string;
      value: number;
      note?: string;
    }
  | {
      type: 'delete_entry';
      trackerId: string;
      trackerName?: string;
      date: string;
    }
  | {
      type: 'reorder_trackers';
      orderedIds: string[];
      orderedNames?: string[];
    }
  | {
      type: 'update_profile';
      patch: {
        displayName?: string;
        bio?: string;
        accentColor?: PaletteId;
      };
    }
  | {
      type: 'end_tracker';
      trackerId: string;
      trackerName?: string;
      endDate: string;
    }
  | {
      type: 'resume_tracker';
      trackerId: string;
      trackerName?: string;
      resumeDate: string;
      newEndDate?: string | null;
    }
  | {
      type: 'duplicate_tracker';
      sourceTrackerId: string;
      sourceTrackerName?: string;
      newName: string;
      startDate: string;
      endDate?: string | null;
      palette?: PaletteId;
    }
  | {
      type: 'batch_log_entries';
      entries: Array<{
        trackerId: string;
        trackerName?: string;
        date: string;
        value: number;
        note?: string;
      }>;
    }
  | {
      type: 'bulk_shift_tasks';
      from?: string;
      to?: string;
      trackerId?: string;
      title?: string;
      shiftDays?: number;
      shiftMinutes?: number;
      matchedIds: string[];
      matchedCount: number;
    }
  | {
      type: 'clear_completed_tasks';
      from?: string;
      to?: string;
      matchedIds: string[];
      matchedCount: number;
    }
  | {
      type: 'navigate_app';
      page: ActivePage;
      selectedDate?: string;
      trackerId?: string;
      label?: string;
    }
  | {
      type: 'update_settings';
      patch: {
        language?: Language;
        theme?: ThemeMode;
        zoom?: ZoomLevel;
        weekStart?: WeekStart;
        showCalendarDots?: boolean;
        defaultView?: ViewMode;
        reminderEnabled?: boolean;
        reminderTime?: string;
        reminderDaysOfWeek?: number[];
        reminderOnlyIfIncomplete?: boolean;
        reminderMinimizeToTray?: boolean;
      };
    };

export interface AiChatTurn {
  role: 'user' | 'assistant';
  text: string;
}

export interface AiPromptContext {
  activePage: ActivePage;
  selectedDate: string;
  activeTrackerId?: string;
  skillId?: string;
  recentMessages?: AiChatTurn[];
}

export interface AiPlanResult {
  summary: string;
  clarification?: string;
  actions: AiPlannedAction[];
  warnings: string[];
}

export interface UserProfile {
  displayName: string;
  handle: string;
  bio: string;
  avatarType: 'initials' | 'icon' | 'image';
  avatarIcon: string;
  avatarEmoji?: string;
  avatarImageData?: string;
  accentColor: PaletteId;
}

export interface ReminderSettings {
  enabled: boolean;
  time: string; // 'HH:mm'
  daysOfWeek: number[]; // 0 (Sun) .. 6 (Sat)
  onlyIfIncomplete: boolean;
  minimizeToTray: boolean;
  lastNotifiedDate?: string;
}

export interface Thresholds {
  l1: number;
  l2: number;
  l3: number;
  l4: number;
}

export interface DateRange {
  from: string; // 'YYYY-MM-DD' inclusive
  to: string; // 'YYYY-MM-DD' inclusive
  breakId?: string; // Set when synced from an independent BreakPeriod
}

export interface BreakPeriod {
  id: string;
  name: string;
  from: string; // 'YYYY-MM-DD' inclusive
  to: string; // 'YYYY-MM-DD' inclusive
  trackerIds: string[]; // Selected trackers affected by this break
  note?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Tracker {
  id: string;
  name: string;
  description?: string;
  mode: TrackerMode;
  activeDays: number[]; // 0 (Sun) .. 6 (Sat)
  startDate: string; // Required local 'YYYY-MM-DD'
  endDate?: string | null; // Optional local 'YYYY-MM-DD' (null = ongoing)
  pausedRanges?: DateRange[]; // Gaps created when resuming after an endDate
  unit?: string;
  palette: PaletteId;
  thresholds: Thresholds;
  weeklyTarget: number | null;
  monthlyTarget: number | null;
  archived?: boolean;
  createdAt: string;
}

export interface ContributionEntry {
  trackerId: string;
  date: string; // Local 'YYYY-MM-DD'
  value: number;
  note?: string;
  updatedAt: string;
}

export interface DayTask {
  id: string;
  date: string; // Local 'YYYY-MM-DD'
  title: string;
  trackerId?: string; // When dragged from a tracker ("Tracker Time" -> merged Star shape)
  note?: string;
  startTime?: string; // 'HH:mm'
  endTime?: string; // 'HH:mm'
  allDay: boolean;
  completed: boolean;
  palette: PaletteId;
  createdAt: string;
  updatedAt: string;
}

export interface AppSettings {
  language: Language;
  theme: ThemeMode;
  zoom: ZoomLevel;
  showCalendarDots: boolean;
  weekStart: WeekStart;
  activePage: ActivePage;
  activeTrackerId: string;
  defaultView: ViewMode;
  storageMode: StorageMode;
  onboardingCompleted: boolean;
  reminder: ReminderSettings;
  ai: AiSettings;
}

export interface AppData {
  schemaVersion: 1;
  profile: UserProfile;
  settings: AppSettings;
  trackers: Tracker[];
  entries: Record<string, ContributionEntry>; // `${trackerId}:${date}`
  dayTasks: DayTask[];
  breaks: BreakPeriod[];
}

export interface AppRuntimeInfo {
  version: string;
  platform: NodeJS.Platform;
  dataFilePath: string;
  dataDirPath: string;
  isPortableDetected: boolean;
  portableDir: string | null;
}

export interface ParsedIcsEvent {
  uid: string;
  date: string; // 'YYYY-MM-DD'
  title: string;
  note?: string;
  allDay: boolean;
  startTime?: string; // 'HH:mm'
  endTime?: string; // 'HH:mm'
  isDuplicate?: boolean;
}

export interface IcsImportPayload {
  fileName: string;
  events: ParsedIcsEvent[];
  totalFound: number;
}

export interface UpdateStatus {
  state:
    | 'idle'
    | 'checking'
    | 'available'
    | 'downloading'
    | 'downloaded'
    | 'up-to-date'
    | 'error';
  currentVersion: string;
  latestVersion?: string;
  progress?: number;
  message?: string;
}

export interface ActionResult<T = void> {
  ok: boolean;
  canceled?: boolean;
  error?: string;
  data?: T;
}

export interface ElectronApi {
  getData: () => Promise<AppData>;
  getAppInfo: () => Promise<AppRuntimeInfo>;
  updateProfile: (partial: Partial<UserProfile>) => Promise<AppData>;
  updateSettings: (partial: Partial<AppSettings>) => Promise<AppData>;
  createTracker: (input: Omit<Tracker, 'id' | 'createdAt'>) => Promise<AppData>;
  updateTracker: (tracker: Tracker) => Promise<AppData>;
  deleteTracker: (trackerId: string) => Promise<AppData>;
  reorderTrackers: (orderedIds: string[]) => Promise<AppData>;
  upsertEntry: (input: {
    trackerId: string;
    date: string;
    value: number;
    note?: string;
  }) => Promise<AppData>;
  deleteEntry: (trackerId: string, date: string) => Promise<AppData>;
  createDayTask: (
    input: Omit<DayTask, 'id' | 'createdAt' | 'updatedAt'>
  ) => Promise<AppData>;
  upsertDayTasksBatch: (
    inputs: Array<Omit<DayTask, 'id' | 'createdAt' | 'updatedAt'>>
  ) => Promise<AppData>;
  updateDayTask: (task: DayTask) => Promise<AppData>;
  deleteDayTask: (taskId: string) => Promise<AppData>;
  deleteDayTasksBatch: (taskIds: string[]) => Promise<AppData>;
  createBreak: (
    input: Omit<BreakPeriod, 'id' | 'createdAt' | 'updatedAt'>
  ) => Promise<AppData>;
  updateBreak: (bp: BreakPeriod) => Promise<AppData>;
  deleteBreak: (breakId: string) => Promise<AppData>;
  getAiKeyStatus: () => Promise<{ hasKey: boolean; encrypted: boolean }>;
  setAiApiKey: (apiKey: string) => Promise<ActionResult<{ hasKey: boolean; encrypted: boolean }>>;
  aiTestConnection: () => Promise<ActionResult<string>>;
  aiPlan: (
    prompt: string,
    context?: AiPromptContext
  ) => Promise<ActionResult<AiPlanResult>>;
  aiApplyPlan: (actions: AiPlannedAction[]) => Promise<ActionResult<AppData>>;
  aiUndoLastApply: () => Promise<ActionResult<AppData>>;
  pickAvatarImage: () => Promise<ActionResult<string>>;
  exportJson: () => Promise<ActionResult<string>>;
  importJson: (mode: 'merge' | 'replace') => Promise<ActionResult<AppData>>;
  exportCsv: (trackerId: string | 'all') => Promise<ActionResult<string>>;
  pickIcsFile: () => Promise<ActionResult<IcsImportPayload>>;
  openDataFolder: () => Promise<ActionResult>;
  getUpdateStatus: () => Promise<UpdateStatus>;
  checkForUpdates: () => Promise<UpdateStatus>;
  installUpdate: () => Promise<void>;
  openReleasesPage: () => Promise<void>;
  onUpdateStatus: (callback: (status: UpdateStatus) => void) => () => void;
  onDataChanged: (callback: (data: AppData) => void) => () => void;
}

export function entryKey(trackerId: string, date: string): string {
  return `${trackerId}:${date}`;
}
