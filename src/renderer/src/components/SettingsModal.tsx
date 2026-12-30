import React, { useEffect, useState } from 'react';
import {
  Archive,
  Bell,
  CalendarDays,
  CalendarOff,
  CalendarPlus,
  Check,
  Compass,
  Download,
  ExternalLink,
  Eye,
  FolderOpen,
  HardDrive,
  Keyboard,
  KeyRound,
  Loader2,
  MousePointerClick,
  Palette,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Sliders,
  Sparkles,
  Trash2,
  Upload,
  Volume2,
  X,
  Zap
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { ToggleSwitch } from './ui/ToggleSwitch';
import { getTodayString, isTrackerEnded } from '../../../shared/aggregations';
import { PALETTES } from '../../../shared/palettes';
import {
  DEFAULT_SHORTCUTS,
  eventToShortcutCombo,
  findShortcutConflict,
  FIXED_INTERACTIONS,
  formatShortcutLabel,
  getEffectiveShortcut
} from '../../../shared/shortcuts';
import type { ShortcutCategory, ShortcutId } from '../../../shared/shortcuts';
import type {
  AiProvider,
  AppRuntimeInfo,
  AppSettings,
  BreakPeriod,
  BuiltinChimeId,
  CustomHoliday,
  Language,
  NotificationSoundMode,
  NotificationSoundSettings,
  ThemeMode,
  Tracker,
  UpdateStatus,
  WeekStart,
  ZoomLevel
} from '../../../shared/types';
import { createDefaultSoundSettings } from '../../../shared/validation';
import { playMlemSound, playNotificationSound, stopNotificationSound } from '../utils/notificationSound';
import { DeleteTrackerConfirmModal } from './DeleteTrackerConfirmModal';
import { DatePicker } from './ui/DatePicker';
import { TimePicker } from './ui/TimePicker';

interface SettingsModalProps {
  settings: AppSettings;
  trackers: Tracker[];
  breaks: BreakPeriod[];
  customHolidays: CustomHoliday[];
  appInfo: AppRuntimeInfo | null;
  initialTab?: SettingsTab;
  onClose: () => void;
  onUpdateSettings: (partial: Partial<AppSettings>) => Promise<void>;
  onChangeTheme?: (
    theme: ThemeMode,
    event?: React.MouseEvent<HTMLButtonElement>
  ) => void;
  onResumeTracker: (tracker: Tracker) => Promise<void>;
  onViewTracker: (trackerId: string) => void;
  onDeleteTracker: (trackerId: string) => Promise<void>;
  onAddBreak: () => void;
  onEditBreak: (bp: BreakPeriod) => void;
  onDeleteBreak: (breakId: string) => Promise<void>;
  onCreateCustomHoliday: (
    input: Omit<CustomHoliday, 'id' | 'createdAt' | 'updatedAt'>
  ) => Promise<void>;
  onDeleteCustomHoliday: (holidayId: string) => Promise<void>;
  onImportIcs: () => Promise<void>;
  onDataImported: () => Promise<void>;
  onStartTutorial?: () => void;
}

export type SettingsTab = 'general' | 'ai' | 'breaks' | 'ended' | 'reminder' | 'storage' | 'shortcuts';

export const SettingsModal: React.FC<SettingsModalProps> = ({
  settings,
  trackers,
  breaks,
  customHolidays,
  appInfo,
  initialTab = 'general',
  onClose,
  onUpdateSettings,
  onChangeTheme,
  onResumeTracker,
  onViewTracker,
  onDeleteTracker,
  onAddBreak,
  onEditBreak,
  onDeleteBreak,
  onCreateCustomHoliday,
  onDeleteCustomHoliday,
  onImportIcs,
  onDataImported,
  onStartTutorial
}) => {
  const { t } = useTranslation();
  const [tab, setTab] = useState<SettingsTab>(initialTab);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Tracker | null>(null);
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [aiKeyStatus, setAiKeyStatus] = useState<{
    hasKey: boolean;
    encrypted: boolean;
  }>({ hasKey: false, encrypted: false });
  const [aiTesting, setAiTesting] = useState(false);
  const [aiTestMsg, setAiTestMsg] = useState<{ ok: boolean; text: string } | null>(
    null
  );
  const [updateStatus, setUpdateStatus] = useState<UpdateStatus>({
    state: 'idle',
    currentVersion: appInfo?.version ?? '1.0.0'
  });
  const [holName, setHolName] = useState('');
  const [holDate, setHolDate] = useState(() => getTodayString());
  const [holAnnual, setHolAnnual] = useState(true);
  const [recordingId, setRecordingId] = useState<ShortcutId | null>(null);
  const [shortcutSearch, setShortcutSearch] = useState('');
  const [shortcutConflict, setShortcutConflict] = useState<{
    id: ShortcutId;
    combo: string;
    conflictWith: ShortcutId;
  } | null>(null);
  const isMac = appInfo?.platform === 'darwin';
  const customShortcuts = (settings.shortcuts ?? {}) as Partial<
    Record<ShortcutId, string>
  >;
  const today = getTodayString();
  const endedTrackers = trackers.filter((tr) => isTrackerEnded(tr, today));

  useEffect(() => {
    window.api
      .getUpdateStatus?.()
      .then((s) => setUpdateStatus(s))
      .catch(() => {});
    return window.api.onUpdateStatus?.((s) => setUpdateStatus(s));
  }, []);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    window.api.getAiKeyStatus().then(setAiKeyStatus).catch(() => {});
  }, []);

  useEffect(() => {
    if (!recordingId) {
      delete document.body.dataset.recordingShortcut;
      return;
    }
    document.body.dataset.recordingShortcut = 'true';
    const onCapture = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === 'Escape') {
        setRecordingId(null);
        setShortcutConflict(null);
        return;
      }
      const combo = eventToShortcutCombo(e);
      if (!combo) return;

      const conflict = findShortcutConflict(recordingId, combo, customShortcuts);
      if (conflict) {
        setShortcutConflict({ id: recordingId, combo, conflictWith: conflict });
        setRecordingId(null);
        return;
      }
      const next: Record<string, string> = { ...(settings.shortcuts ?? {}) };
      const def = DEFAULT_SHORTCUTS.find((s) => s.id === recordingId);
      if (def && def.defaultCombo === combo) {
        delete next[recordingId];
      } else {
        next[recordingId] = combo;
      }
      setShortcutConflict(null);
      setRecordingId(null);
      onUpdateSettings({ shortcuts: next });
    };
    window.addEventListener('keydown', onCapture, true);
    return () => {
      window.removeEventListener('keydown', onCapture, true);
      delete document.body.dataset.recordingShortcut;
    };
  }, [recordingId, customShortcuts, settings.shortcuts, onUpdateSettings]);

  const handleApplyConflictOverride = () => {
    if (!shortcutConflict) return;
    const next: Record<string, string> = { ...(settings.shortcuts ?? {}) };
    next[shortcutConflict.conflictWith] = '';
    const def = DEFAULT_SHORTCUTS.find((s) => s.id === shortcutConflict.id);
    if (def && def.defaultCombo === shortcutConflict.combo) {
      delete next[shortcutConflict.id];
    } else {
      next[shortcutConflict.id] = shortcutConflict.combo;
    }
    setShortcutConflict(null);
    onUpdateSettings({ shortcuts: next });
  };

  const handleDisableShortcut = (id: ShortcutId) => {
    setShortcutConflict(null);
    const next: Record<string, string> = { ...(settings.shortcuts ?? {}), [id]: '' };
    onUpdateSettings({ shortcuts: next });
  };

  const handleResetShortcut = (id: ShortcutId) => {
    setShortcutConflict(null);
    const next: Record<string, string> = { ...(settings.shortcuts ?? {}) };
    delete next[id];
    onUpdateSettings({ shortcuts: next });
  };

  const handleResetAllShortcuts = () => {
    setShortcutConflict(null);
    setRecordingId(null);
    onUpdateSettings({ shortcuts: {} });
  };

  const handleSwitchAiProvider = (provider: AiProvider) => {
    setAiTestMsg(null);
    onUpdateSettings({
      ai: {
        provider,
        baseUrl:
          provider === 'gemini'
            ? 'https://generativelanguage.googleapis.com/v1beta'
            : 'http://localhost:11434/v1',
        model: provider === 'gemini' ? 'gemini-3.5-flash-lite' : 'llama3.2'
      }
    });
  };

  const handleSaveApiKey = async () => {
    const res = await window.api.setAiApiKey(apiKeyInput);
    if (res.ok && res.data) {
      setAiKeyStatus(res.data);
      setApiKeyInput('');
      setAiTestMsg(null);
    }
  };

  const handleClearApiKey = async () => {
    const res = await window.api.setAiApiKey('');
    if (res.ok && res.data) {
      setAiKeyStatus(res.data);
      setApiKeyInput('');
      setAiTestMsg(null);
    }
  };

  const handleTestAiConnection = async () => {
    setAiTesting(true);
    setAiTestMsg(null);
    try {
      const res = await window.api.aiTestConnection();
      setAiTestMsg({
        ok: res.ok,
        text: res.ok ? t('ai.testSuccess') : res.error || 'Connection failed'
      });
    } finally {
      setAiTesting(false);
    }
  };

  const weekdaysSunFirst = t('weekdaysShortSunFirst', {
    returnObjects: true
  }) as string[];

  const toggleReminderDay = (dayIdx: number) => {
    const current = settings.reminder.daysOfWeek;
    const exists = current.includes(dayIdx);
    const next = exists
      ? current.filter((d) => d !== dayIdx)
      : [...current, dayIdx];
    if (next.length === 0) return;
    onUpdateSettings({
      reminder: { ...settings.reminder, daysOfWeek: next }
    });
  };

  const handleExportJson = async () => {
    const res = await window.api.exportJson();
    if (res.canceled) return;
    setStatusMsg(
      res.ok
        ? t('settings.exportSuccess', { path: res.data })
        : t('settings.actionError', { error: res.error })
    );
  };

  const handleImportJson = async (mode: 'merge' | 'replace') => {
    if (mode === 'replace' && !window.confirm(t('settings.confirmReplace'))) {
      return;
    }
    const res = await window.api.importJson(mode);
    if (res.canceled) return;
    if (res.ok) {
      await onDataImported();
      setStatusMsg(t('settings.importSuccess'));
    } else {
      setStatusMsg(t('settings.actionError', { error: res.error }));
    }
  };

  const handleExportCsv = async () => {
    const res = await window.api.exportCsv('all');
    if (res.canceled) return;
    setStatusMsg(
      res.ok
        ? t('settings.exportSuccess', { path: res.data })
        : t('settings.actionError', { error: res.error })
    );
  };

  return (
    <div className="w-full pr-14 flex flex-col flex-1 min-h-0 gap-4 overflow-hidden">
      {/* Page Header */}
      <div className="flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2.5">
          <h1 className="font-display font-bold ui-page-title">{t('settings.title')}</h1>
          <span
            className="ui-meta font-semibold px-2 py-0.5 rounded-full elevated-box tabular-num"
            style={{ color: 'var(--text-muted)' }}
          >
            v{updateStatus.currentVersion || appInfo?.version || '1.0.0'}
          </span>
        </div>
      </div>

      {/* Two-column Settings Workspace (zero CLS across tabs) */}
      <div className="surface-card rounded-2xl flex-1 min-h-0 flex overflow-hidden animate-card-in">
        {/* Left Vertical Tabs */}
        <aside
          className="w-52 shrink-0 border-r p-3 space-y-1 overflow-y-auto"
          style={{
            borderColor: 'var(--border-subtle)',
            backgroundColor: 'var(--bg-elevated)'
          }}
        >
          {[
            { id: 'general' as const, label: t('settings.tabGeneral'), icon: Sliders },
            { id: 'ai' as const, label: t('settings.tabAi'), icon: Sparkles },
            {
              id: 'breaks' as const,
              label:
                breaks.length > 0
                  ? `${t('settings.tabBreaks')} (${breaks.length})`
                  : t('settings.tabBreaks'),
              icon: CalendarOff
            },
            {
              id: 'ended' as const,
              label:
                endedTrackers.length > 0
                  ? `${t('settings.tabEnded')} (${endedTrackers.length})`
                  : t('settings.tabEnded'),
              icon: Archive
            },
            { id: 'reminder' as const, label: t('settings.tabReminder'), icon: Bell },
            { id: 'shortcuts' as const, label: t('settings.tabShortcuts'), icon: Keyboard },
            { id: 'storage' as const, label: t('settings.tabStorage'), icon: HardDrive }
          ].map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl ui-body font-semibold text-left transition-all ${
                  active
                    ? 'accent-soft-badge border border-[var(--accent-border)]'
                    : 'border border-transparent hover:bg-[var(--bg-hover)]'
                }`}
                style={!active ? { color: 'var(--text-secondary)' } : undefined}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </aside>

        {/* Right Content Panel */}
        <div className="flex-1 min-w-0 overflow-y-auto p-6">
          <div key={tab} className="space-y-5 animate-tab-in">
          {tab === 'general' && (
            <>
              <div className="ui-subcard elevated-box space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="ui-card-title font-semibold">
                      {t('settings.updatesTitle')}
                    </div>
                    <div
                      className="ui-meta tabular-num"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      v{updateStatus.currentVersion || appInfo?.version || '1.0.0'}
                      {updateStatus.latestVersion &&
                      updateStatus.latestVersion !== updateStatus.currentVersion
                        ? ` → v${updateStatus.latestVersion}`
                        : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {updateStatus.state === 'downloaded' ? (
                      <button
                        type="button"
                        onClick={() => window.api.installUpdate?.()}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg ui-label font-semibold accent-btn"
                      >
                        <Download className="w-3.5 h-3.5" />
                        {t('settings.updateInstall')}
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={
                          updateStatus.state === 'checking' ||
                          updateStatus.state === 'downloading'
                        }
                        onClick={() => window.api.checkForUpdates?.()}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg ui-label font-semibold surface-card hover:bg-[var(--bg-hover)] disabled:opacity-50"
                      >
                        <RefreshCw
                          className={`w-3.5 h-3.5 ${
                            updateStatus.state === 'checking' ? 'animate-spin' : ''
                          }`}
                        />
                        {updateStatus.state === 'checking'
                          ? t('settings.updateChecking')
                          : t('settings.updateCheck')}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => window.api.openReleasesPage?.()}
                      className="p-1.5 rounded-lg surface-card hover:bg-[var(--bg-hover)]"
                      title="GitHub Releases"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                {updateStatus.state === 'up-to-date' && (
                  <div className="ui-meta text-emerald-500">
                    {updateStatus.message || t('settings.updateUpToDate')}
                  </div>
                )}
                {updateStatus.state === 'downloading' && (
                  <div className="ui-meta" style={{ color: 'var(--accent)' }}>
                    {t('settings.updateDownloading', {
                      percent: updateStatus.progress ?? 0
                    })}
                  </div>
                )}
                {updateStatus.state === 'downloaded' && (
                  <div className="ui-meta text-emerald-500">
                    {t('settings.updateReady')}
                  </div>
                )}
                {updateStatus.state === 'error' && updateStatus.message && (
                  <div className="ui-meta text-rose-500 break-words">
                    {updateStatus.message}
                  </div>
                )}
              </div>

              {onStartTutorial && (
                <div className="p-3.5 rounded-2xl elevated-box flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="icon-chip !w-8 !h-8 shrink-0">
                      <Compass className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <div className="ui-card-title font-semibold truncate">
                        {t('tutorial.settingsTitle')}
                      </div>
                      <div
                        className="ui-meta truncate"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        {t('tutorial.settingsDesc')}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={onStartTutorial}
                    className="ui-press px-3 py-1.5 rounded-xl ui-label font-semibold accent-btn shrink-0"
                  >
                    {t('tutorial.startTour')}
                  </button>
                </div>
              )}

              <div className="space-y-2">
                <label className="ui-card-title font-semibold block">
                  {t('settings.language')}
                </label>
                <div className="grid grid-cols-2 gap-2.5">
                  {([
                    { id: 'vi' as Language, label: t('settings.languageVi') },
                    { id: 'en' as Language, label: t('settings.languageEn') }
                  ]).map((lang) => (
                    <button
                      key={lang.id}
                      onClick={() => onUpdateSettings({ language: lang.id })}
                      className={`py-2 rounded-xl ui-label font-semibold border transition-colors ${
                        settings.language === lang.id
                          ? 'accent-soft-badge border-[var(--accent)]'
                          : 'elevated-box hover:bg-[var(--bg-hover)]'
                      }`}
                    >
                      {lang.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <label className="ui-card-title font-semibold block">
                  {t('settings.theme')}
                </label>
                <div className="grid grid-cols-3 gap-2.5">
                  {([
                    { id: 'light' as ThemeMode, label: t('settings.themeLight') },
                    { id: 'dark' as ThemeMode, label: t('settings.themeDark') },
                    { id: 'system' as ThemeMode, label: t('settings.themeSystem') }
                  ]).map((th) => (
                    <button
                      key={th.id}
                      onClick={(e) => {
                        if (onChangeTheme) {
                          onChangeTheme(th.id, e);
                        } else {
                          onUpdateSettings({ theme: th.id });
                        }
                      }}
                      className={`py-2 rounded-xl ui-label font-semibold border transition-colors ${
                        settings.theme === th.id
                          ? 'accent-soft-badge border-[var(--accent)]'
                          : 'elevated-box hover:bg-[var(--bg-hover)]'
                      }`}
                    >
                      {th.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <label className="ui-card-title font-semibold block">
                  {t('settings.zoom')}
                </label>
                <div className="grid grid-cols-3 gap-2.5">
                  {([100, 125, 150] as ZoomLevel[]).map((z) => (
                    <button
                      key={z}
                      onClick={() => onUpdateSettings({ zoom: z })}
                      className={`py-2 rounded-xl ui-label tabular-num font-semibold border transition-all ${
                        (settings.zoom ?? 100) === z
                          ? 'accent-soft-badge border-[var(--accent)]'
                          : 'elevated-box hover:bg-[var(--bg-hover)]'
                      }`}
                    >
                      {z}%
                    </button>
                  ))}
                </div>
                <p className="ui-meta" style={{ color: 'var(--text-muted)' }}>
                  {t('settings.zoomDesc')}
                </p>
              </div>

              <div className="space-y-2">
                <label className="ui-card-title font-semibold block">
                  {t('settings.weekStart')}
                </label>
                <div className="grid grid-cols-2 gap-2.5">
                  {([
                    { id: 1 as WeekStart, label: t('settings.monday') },
                    { id: 0 as WeekStart, label: t('settings.sunday') }
                  ]).map((ws) => (
                    <button
                      key={ws.id}
                      onClick={() => onUpdateSettings({ weekStart: ws.id })}
                      className={`py-2 rounded-xl ui-label font-semibold border transition-colors ${
                        settings.weekStart === ws.id
                          ? 'accent-soft-badge border-[var(--accent)]'
                          : 'elevated-box hover:bg-[var(--bg-hover)]'
                      }`}
                    >
                      {ws.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <label className="ui-card-title font-semibold block">
                  {t('settings.motion')}
                </label>
                <div className="grid grid-cols-2 gap-2.5">
                  {([
                    { value: false, label: t('settings.motionFull') },
                    { value: true, label: t('settings.motionReduced') }
                  ] as const).map((opt) => (
                    <button
                      key={String(opt.value)}
                      type="button"
                      onClick={() => onUpdateSettings({ reduceMotion: opt.value })}
                      className={`ui-press py-2 px-3 rounded-xl ui-label font-semibold border transition-colors ${
                        Boolean(settings.reduceMotion) === opt.value
                          ? 'accent-soft-badge border-[var(--accent)]'
                          : 'elevated-box hover:bg-[var(--bg-hover)]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                <p className="ui-meta" style={{ color: 'var(--text-muted)' }}>
                  {t('settings.motionHint')}
                </p>
              </div>

              <div
                onClick={() =>
                  onUpdateSettings({
                    tetrisOverlapLayout: !(settings.tetrisOverlapLayout !== false)
                  })
                }
                className="flex items-start justify-between gap-4 p-4 rounded-2xl elevated-box cursor-pointer"
              >
                <div>
                  <div className="ui-card-title font-semibold">
                    {t('settings.tetrisOverlap')}
                  </div>
                  <div
                    className="ui-label mt-0.5"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    {t('settings.tetrisOverlapDesc')}
                  </div>
                </div>
                <div className="mt-0.5">
                  <ToggleSwitch
                    checked={settings.tetrisOverlapLayout !== false}
                    onChange={(checked) =>
                      onUpdateSettings({ tetrisOverlapLayout: checked })
                    }
                    ariaLabel={t('settings.tetrisOverlap')}
                  />
                </div>
              </div>

              {/* Smart Workload / Anti-Burnout Indicator */}
              <div className="p-4 rounded-2xl elevated-box space-y-3">
                <div
                  onClick={() =>
                    onUpdateSettings({
                      burnoutIndicatorEnabled: !(
                        settings.burnoutIndicatorEnabled !== false
                      )
                    })
                  }
                  className="flex items-start justify-between gap-4 cursor-pointer"
                >
                  <div>
                    <div className="ui-card-title font-semibold">
                      {t('workload.settingsTitle')}
                    </div>
                    <div
                      className="ui-label mt-0.5"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      {t('workload.settingsDesc')}
                    </div>
                  </div>
                  <div className="mt-0.5">
                    <ToggleSwitch
                      checked={settings.burnoutIndicatorEnabled !== false}
                      onChange={(checked) =>
                        onUpdateSettings({ burnoutIndicatorEnabled: checked })
                      }
                      ariaLabel={t('workload.settingsTitle')}
                    />
                  </div>
                </div>

                {settings.burnoutIndicatorEnabled !== false && (
                  <div className="space-y-1.5 pt-2 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
                    <div className="ui-meta font-semibold" style={{ color: 'var(--text-secondary)' }}>
                      {t('workload.dailyLimitLabel')}
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      {([
                        { hours: 7, label: t('workload.presetStudent') },
                        { hours: 8, label: t('workload.presetBalanced') },
                        { hours: 10, label: t('workload.presetSprint') }
                      ] as const).map((preset) => {
                        const active = (settings.dailyWorkloadLimitHours ?? 8) === preset.hours;
                        return (
                          <button
                            key={preset.hours}
                            type="button"
                            onClick={() =>
                              onUpdateSettings({
                                dailyWorkloadLimitHours: preset.hours
                              })
                            }
                            className={`py-2 px-2.5 rounded-xl ui-meta font-semibold border transition-colors ${
                              active
                                ? 'accent-soft-badge border-[var(--accent)]'
                                : 'surface-card hover:bg-[var(--bg-hover)]'
                            }`}
                          >
                            {preset.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </>
          )}

          {tab === 'ai' && (
            <div className="space-y-4">
              <div className="space-y-2">
                <label className="ui-card-title font-semibold block">
                  {t('ai.provider')}
                </label>
                <div className="grid grid-cols-2 gap-2.5">
                  {([
                    { id: 'gemini' as AiProvider, label: t('ai.providerGemini') },
                    {
                      id: 'openai-compatible' as AiProvider,
                      label: t('ai.providerOpenAi')
                    }
                  ]).map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => handleSwitchAiProvider(p.id)}
                      className={`py-2 px-3 rounded-xl ui-label font-semibold border transition-colors ${
                        (settings.ai?.provider ?? 'gemini') === p.id
                          ? 'accent-soft-badge border-[var(--accent)]'
                          : 'elevated-box hover:bg-[var(--bg-hover)]'
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="ui-card-title font-semibold flex items-center gap-1.5">
                    <KeyRound className="w-3.5 h-3.5" />
                    {t('ai.apiKey')}
                  </label>
                  {aiKeyStatus.hasKey ? (
                    <span className="ui-meta font-semibold inline-flex items-center gap-1 text-emerald-500">
                      <Check className="w-3 h-3" />
                      {t('ai.apiKeySaved')}
                    </span>
                  ) : (
                    (settings.ai?.provider ?? 'gemini') === 'openai-compatible' && (
                      <span
                        className="ui-meta"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        {t('ai.apiKeyOptional')}
                      </span>
                    )
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="password"
                    value={apiKeyInput}
                    onChange={(e) => setApiKeyInput(e.target.value)}
                    placeholder={
                      aiKeyStatus.hasKey ? '••••••••••••••••' : t('ai.apiKeyPlaceholder')
                    }
                    className="flex-1 px-3 py-2 rounded-xl ui-label elevated-box focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={!apiKeyInput.trim()}
                    onClick={handleSaveApiKey}
                    className="px-3.5 py-2 rounded-xl ui-label font-semibold accent-btn disabled:opacity-45"
                  >
                    {t('ai.saveKey')}
                  </button>
                  {aiKeyStatus.hasKey && (
                    <button
                      type="button"
                      onClick={handleClearApiKey}
                      className="px-3 py-2 rounded-xl ui-label font-semibold text-rose-500 hover:bg-rose-500/10"
                    >
                      {t('ai.clearKey')}
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="ui-card-title font-semibold block">
                    {t('ai.model')}
                  </label>
                  <input
                    value={settings.ai?.model ?? 'gemini-3.5-flash-lite'}
                    onChange={(e) =>
                      onUpdateSettings({
                        ai: { ...settings.ai, model: e.target.value }
                      })
                    }
                    placeholder="gemini-3.5-flash-lite"
                    className="w-full px-3 py-2 rounded-xl ui-label elevated-box focus:outline-none"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="ui-card-title font-semibold block">
                    {t('ai.baseUrl')}
                  </label>
                  <input
                    value={settings.ai?.baseUrl ?? ''}
                    onChange={(e) =>
                      onUpdateSettings({
                        ai: { ...settings.ai, baseUrl: e.target.value }
                      })
                    }
                    placeholder="https://generativelanguage.googleapis.com/v1beta"
                    className="w-full px-3 py-2 rounded-xl ui-label elevated-box focus:outline-none"
                  />
                </div>
              </div>

              <div className="pt-1 flex items-center gap-3">
                <button
                  type="button"
                  disabled={aiTesting}
                  onClick={handleTestAiConnection}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl ui-label font-semibold elevated-box hover:bg-[var(--bg-hover)] disabled:opacity-50"
                >
                  {aiTesting ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                  )}
                  {aiTesting ? t('ai.testing') : t('ai.testConnection')}
                </button>

                {aiTestMsg && (
                  <span
                    className={`text-xs font-medium truncate ${
                      aiTestMsg.ok ? 'text-emerald-500' : 'text-rose-500'
                    }`}
                  >
                    {aiTestMsg.text}
                  </span>
                )}
              </div>
            </div>
          )}

          {tab === 'breaks' && (
            <div className="space-y-3">
              <div className="flex items-start justify-between gap-3">
                <p className="ui-label" style={{ color: 'var(--text-secondary)' }}>
                  {t('breaks.desc')}
                </p>
                <button
                  type="button"
                  onClick={onAddBreak}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl ui-label font-semibold accent-btn shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  {t('breaks.addBreak')}
                </button>
              </div>

              {breaks.length === 0 ? (
                <div
                  className="p-8 rounded-2xl elevated-box text-center ui-label"
                  style={{ color: 'var(--text-muted)' }}
                >
                  {t('breaks.empty')}
                </div>
              ) : (
                <div className="space-y-2">
                  {[...breaks]
                    .sort((a, b) => b.from.localeCompare(a.from))
                    .map((bp) => {
                      const affected = trackers.filter((tr) =>
                        bp.trackerIds.includes(tr.id)
                      );
                      return (
                        <div
                          key={bp.id}
                          className="ui-subcard elevated-box flex items-center justify-between gap-3"
                        >
                          <div className="min-w-0 space-y-1.5">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="ui-card-title font-semibold truncate">
                                {bp.name}
                              </span>
                            </div>

                            {affected.length > 0 && (
                              <div className="flex flex-wrap items-center gap-1.5">
                                {affected.map((tr) => {
                                  const sw = (
                                    PALETTES[tr.palette] ?? PALETTES.sage
                                  ).swatch;
                                  return (
                                    <span
                                      key={tr.id}
                                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md ui-meta surface-card"
                                    >
                                      <span
                                        className="w-2 h-2 rounded-full shrink-0"
                                        style={{ backgroundColor: sw }}
                                      />
                                      <span className="truncate max-w-[140px]">
                                        {tr.name}
                                      </span>
                                    </span>
                                  );
                                })}
                              </div>
                            )}

                            {bp.note && (
                              <p
                                className="ui-meta"
                                style={{ color: 'var(--text-muted)' }}
                              >
                                {bp.note}
                              </p>
                            )}
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => onEditBreak(bp)}
                              className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)]"
                              title={t('common.edit')}
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteBreak(bp.id)}
                              className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-500/10"
                              title={t('common.delete')}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                </div>
              )}

              {/* Display-Only Holidays (International + Custom — NOT BreakPeriods) */}
              <div
                className="pt-4 mt-4 border-t space-y-3"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                <div>
                  <div className="ui-card-title font-semibold flex items-center gap-1.5">
                    <Sparkles className="w-4 h-4 text-purple-400" />
                    {t('holidays.title')}
                  </div>
                  <p className="ui-meta mt-0.5" style={{ color: 'var(--text-muted)' }}>
                    {t('holidays.subtitle')}
                  </p>
                </div>

                <div
                  onClick={() =>
                    onUpdateSettings({
                      showInternationalHolidays: !(settings.showInternationalHolidays ?? true)
                    })
                  }
                  className="flex items-center justify-between gap-3 ui-subcard elevated-box cursor-pointer"
                >
                  <span className="ui-label font-medium">
                    {t('holidays.showInternational')}
                  </span>
                  <ToggleSwitch
                    checked={settings.showInternationalHolidays ?? true}
                    onChange={(checked) =>
                      onUpdateSettings({
                        showInternationalHolidays: checked
                      })
                    }
                    ariaLabel={t('holidays.showInternational')}
                  />
                </div>

                <div className="ui-subcard elevated-box space-y-2.5">
                  <div className="ui-label font-semibold">
                    {t('holidays.customTitle')}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={holName}
                      onChange={(e) => setHolName(e.target.value)}
                      placeholder={t('holidays.namePlaceholder')}
                      className="flex-1 min-w-[160px] px-3 py-2 rounded-xl ui-label surface-card focus:outline-none"
                    />
                    <DatePicker
                      variant="surface"
                      value={holDate}
                      onChange={(val) => {
                        if (val) setHolDate(val);
                      }}
                    />
                    <div
                      onClick={() => setHolAnnual((v) => !v)}
                      className="inline-flex items-center gap-2 ui-meta cursor-pointer px-2"
                    >
                      <ToggleSwitch
                        size="sm"
                        checked={holAnnual}
                        onChange={setHolAnnual}
                        ariaLabel={t('holidays.annual')}
                      />
                      <span>{t('holidays.annual')}</span>
                    </div>
                    <button
                      type="button"
                      disabled={!holName.trim() || !holDate}
                      onClick={async () => {
                        if (!holName.trim() || !holDate) return;
                        await onCreateCustomHoliday({
                          name: holName.trim(),
                          date: holDate,
                          annual: holAnnual
                        });
                        setHolName('');
                      }}
                      className="inline-flex items-center gap-1 px-3 py-2 rounded-xl ui-label font-semibold accent-btn disabled:opacity-45"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      {t('holidays.add')}
                    </button>
                  </div>

                  {customHolidays.length === 0 ? (
                    <div
                      className="ui-meta py-2 text-center"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      {t('holidays.empty')}
                    </div>
                  ) : (
                    <div className="space-y-1.5 pt-1">
                      {[...customHolidays]
                        .sort((a, b) => a.date.localeCompare(b.date))
                        .map((hol) => (
                          <div
                            key={hol.id}
                            className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl surface-card"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <Sparkles className="w-3.5 h-3.5 text-purple-400 shrink-0" />
                              <span className="ui-label font-semibold truncate">
                                {hol.name}
                              </span>
                              <span
                                className="ui-meta tabular-num"
                                style={{ color: 'var(--text-muted)' }}
                              >
                                {hol.annual ? hol.date.slice(5) : hol.date}
                                {hol.annual ? ` (${t('holidays.annual')})` : ''}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => onDeleteCustomHoliday(hol.id)}
                              className="p-1 rounded-lg text-rose-500 hover:bg-rose-500/10 shrink-0"
                              title={t('common.delete')}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {tab === 'ended' && (
            <div className="space-y-3">
              <p className="ui-label" style={{ color: 'var(--text-secondary)' }}>
                {t('settings.endedDesc')}
              </p>

              {endedTrackers.length === 0 ? (
                <div
                  className="p-8 rounded-2xl elevated-box text-center ui-label"
                  style={{ color: 'var(--text-muted)' }}
                >
                  {t('settings.endedEmpty')}
                </div>
              ) : (
                <div className="space-y-2">
                  {endedTrackers.map((tr) => {
                    const swatch = (PALETTES[tr.palette] ?? PALETTES.sage).swatch;
                    const canDelete = true;
                    return (
                      <div
                        key={tr.id}
                        className="ui-subcard elevated-box flex items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: swatch }}
                          />
                          <div className="min-w-0">
                            <div className="ui-card-title font-semibold truncate">
                              {tr.name}
                            </div>
                            <div
                              className="ui-meta tabular-num"
                              style={{ color: 'var(--text-muted)' }}
                            >
                              {tr.startDate} → {tr.endDate}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              onViewTracker(tr.id);
                              onClose();
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg ui-label font-semibold surface-card hover:bg-[var(--bg-hover)]"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            {t('settings.viewTracker')}
                          </button>
                          <button
                            type="button"
                            onClick={() => onResumeTracker(tr)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg ui-label font-semibold accent-soft-badge hover:brightness-105"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            {t('settings.resumeTracker')}
                          </button>
                          <button
                            type="button"
                            disabled={!canDelete}
                            onClick={() => {
                              if (!canDelete) return;
                              setDeleteTarget(tr);
                            }}
                            className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-500/10 disabled:opacity-35"
                            title={
                              canDelete
                                ? t('common.permanentDeleteButton')
                                : t('common.cannotDeleteLast')
                            }
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {tab === 'reminder' && (
            <>
              <div
                onClick={() =>
                  onUpdateSettings({
                    reminder: {
                      ...settings.reminder,
                      minimizeToTray: !settings.reminder.minimizeToTray
                    }
                  })
                }
                className="flex items-start justify-between gap-4 p-4 rounded-2xl elevated-box cursor-pointer"
              >
                <div>
                  <div className="ui-card-title font-semibold">
                    {t('settings.minimizeToTray')}
                  </div>
                  <div className="ui-label mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                    {t('settings.minimizeToTrayDesc')}
                  </div>
                </div>
                <div className="mt-0.5">
                  <ToggleSwitch
                    checked={settings.reminder.minimizeToTray}
                    onChange={(checked) =>
                      onUpdateSettings({
                        reminder: {
                          ...settings.reminder,
                          minimizeToTray: checked
                        }
                      })
                    }
                    ariaLabel={t('settings.minimizeToTray')}
                  />
                </div>
              </div>

              <div
                onClick={() =>
                  onUpdateSettings({
                    reminder: {
                      ...settings.reminder,
                      enabled: !settings.reminder.enabled
                    }
                  })
                }
                className="flex items-center justify-between gap-4 p-4 rounded-2xl elevated-box cursor-pointer"
              >
                <div className="ui-card-title font-semibold">
                  {t('settings.reminderEnabled')}
                </div>
                <ToggleSwitch
                  checked={settings.reminder.enabled}
                  onChange={(checked) =>
                    onUpdateSettings({
                      reminder: {
                        ...settings.reminder,
                        enabled: checked
                      }
                    })
                  }
                  ariaLabel={t('settings.reminderEnabled')}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="ui-card-title font-semibold block">
                    {t('settings.reminderTime')}
                  </label>
                  <TimePicker
                    value={settings.reminder.time}
                    onChange={(time) =>
                      onUpdateSettings({
                        reminder: {
                          ...settings.reminder,
                          time,
                          lastNotifiedDate: undefined
                        }
                      })
                    }
                    className="w-full"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="ui-card-title font-semibold block">
                    {t('settings.reminderDays')}
                  </label>
                  <div className="flex gap-1">
                    {weekdaysSunFirst.map((label, idx) => {
                      const active = settings.reminder.daysOfWeek.includes(idx);
                      return (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => toggleReminderDay(idx)}
                          className={`flex-1 py-2 rounded-lg ui-label font-semibold border ${
                            active
                              ? 'accent-btn border-transparent'
                              : 'elevated-box'
                          }`}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div
                onClick={() =>
                  onUpdateSettings({
                    reminder: {
                      ...settings.reminder,
                      onlyIfIncomplete: !settings.reminder.onlyIfIncomplete
                    }
                  })
                }
                className="flex items-center justify-between gap-4 p-3.5 rounded-xl elevated-box cursor-pointer"
              >
                <span className="ui-label font-medium">
                  {t('settings.onlyIfIncomplete')}
                </span>
                <ToggleSwitch
                  checked={settings.reminder.onlyIfIncomplete}
                  onChange={(checked) =>
                    onUpdateSettings({
                      reminder: {
                        ...settings.reminder,
                        onlyIfIncomplete: checked
                      }
                    })
                  }
                  ariaLabel={t('settings.onlyIfIncomplete')}
                />
              </div>

              {/* Day Task Notifications & Custom Sound */}
              {(() => {
                const sound: NotificationSoundSettings = {
                  ...createDefaultSoundSettings(),
                  ...(settings.reminder.sound ?? {})
                };
                const updateSound = (partial: Partial<NotificationSoundSettings>) =>
                  onUpdateSettings({
                    reminder: {
                      ...settings.reminder,
                      sound: { ...sound, ...partial }
                    }
                  });
                const handlePickAudio = async () => {
                  const res = await window.api.pickCustomSoundFile();
                  if (res.canceled) return;
                  if (res.ok && res.data) {
                    if (sound.customFilePath && sound.customFilePath !== res.data.filePath) {
                      window.api.clearCustomSoundFile(sound.customFilePath).catch(() => {});
                    }
                    updateSound({
                      mode: 'custom',
                      customFilePath: res.data.filePath,
                      customFileName: res.data.fileName
                    });
                  } else if (res.error) {
                    setStatusMsg(res.error);
                  }
                };
                const handleClearAudio = async () => {
                  if (sound.customFilePath) {
                    await window.api.clearCustomSoundFile(sound.customFilePath);
                  }
                  updateSound({
                    customFilePath: undefined,
                    customFileName: undefined,
                    mode: sound.mode === 'custom' ? 'chime' : sound.mode
                  });
                };

                return (
                  <div className="rounded-2xl p-4 elevated-box space-y-4">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2">
                        <Volume2 className="w-4 h-4" style={{ color: 'var(--accent)' }} />
                        <div>
                          <div className="ui-card-title font-bold">
                            {t('notifications.sectionTitle')}
                          </div>
                          <div className="ui-meta" style={{ color: 'var(--text-muted)' }}>
                            {t('notifications.sectionDesc')}
                          </div>
                        </div>
                      </div>
                      <ToggleSwitch
                        checked={settings.reminder.taskNotificationsEnabled !== false}
                        onChange={(checked) =>
                          onUpdateSettings({
                            reminder: {
                              ...settings.reminder,
                              taskNotificationsEnabled: checked
                            }
                          })
                        }
                        ariaLabel={t('notifications.sectionTitle')}
                      />
                    </div>

                    {/* Default lead time */}
                    <div className="space-y-1.5">
                      <label className="ui-label font-semibold block">
                        {t('notifications.defaultLeadTime')}
                      </label>
                      <div className="grid grid-cols-5 gap-1.5">
                        {[0, 5, 10, 15, 30].map((min) => {
                          const active = (settings.reminder.defaultTaskLeadMinutes ?? 0) === min;
                          return (
                            <button
                              key={min}
                              type="button"
                              onClick={() =>
                                onUpdateSettings({
                                  reminder: {
                                    ...settings.reminder,
                                    defaultTaskLeadMinutes: min
                                  }
                                })
                              }
                              className={`ui-press py-1.5 px-2 rounded-xl ui-meta font-semibold border tabular-num ${
                                active
                                  ? 'accent-soft-badge border-[var(--accent)]'
                                  : 'surface-card hover:bg-[var(--bg-hover)]'
                              }`}
                            >
                              {min === 0
                                ? t('notifications.atTime')
                                : t('notifications.minutesBefore', { minutes: min })}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Sound Mode */}
                    <div className="space-y-1.5">
                      <label className="ui-label font-semibold block">
                        {t('notifications.soundMode')}
                      </label>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                        {(['chime', 'custom', 'voice', 'silent'] as NotificationSoundMode[]).map(
                          (m) => (
                            <button
                              key={m}
                              type="button"
                              onClick={() => updateSound({ mode: m })}
                              className={`ui-press py-2 px-2.5 rounded-xl ui-label font-semibold border ${
                                sound.mode === m
                                  ? 'accent-soft-badge border-[var(--accent)]'
                                  : 'surface-card hover:bg-[var(--bg-hover)]'
                              }`}
                            >
                              {t(`notifications.modes.${m}`)}
                            </button>
                          )
                        )}
                      </div>
                    </div>

                    {/* Mode-specific controls */}
                    {sound.mode === 'chime' && (
                      <div className="space-y-1.5">
                        <label className="ui-label font-semibold block">
                          {t('notifications.chimeStyle')}
                        </label>
                        <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
                          {(['bell', 'chime', 'marimba', 'ping', 'mlem'] as BuiltinChimeId[]).map(
                            (cid) => (
                              <button
                                key={cid}
                                type="button"
                                onClick={() => {
                                  updateSound({ chimeId: cid });
                                  playNotificationSound({
                                    sound: { ...sound, mode: 'chime', chimeId: cid },
                                    speechText: '',
                                    lang: settings.language,
                                    isPreview: true
                                  });
                                }}
                                className={`ui-press py-1.5 px-2.5 rounded-xl ui-meta font-semibold border ${
                                  sound.chimeId === cid
                                    ? 'accent-soft-badge border-[var(--accent)]'
                                    : 'surface-card hover:bg-[var(--bg-hover)]'
                                }`}
                              >
                                {t(`notifications.chimes.${cid}`)}
                              </button>
                            )
                          )}
                        </div>
                      </div>
                    )}

                    {sound.mode === 'custom' && (
                      <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl surface-card">
                        <div className="min-w-0">
                          <div className="ui-label font-semibold truncate">
                            {sound.customFileName || t('notifications.noAudioFile')}
                          </div>
                          <div className="ui-meta" style={{ color: 'var(--text-muted)' }}>
                            MP3, WAV, OGG, M4A (≤ 15MB)
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={handlePickAudio}
                            className="ui-press inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl ui-meta font-semibold accent-btn"
                          >
                            <Upload className="w-3.5 h-3.5" />
                            {t('notifications.chooseFile')}
                          </button>
                          {sound.customFilePath && (
                            <button
                              type="button"
                              onClick={handleClearAudio}
                              className="p-1.5 rounded-xl hover:bg-rose-500/10 text-rose-500"
                              title={t('common.delete')}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    )}

                    {sound.mode === 'voice' && (
                      <div className="space-y-2.5 p-3 rounded-xl surface-card">
                        <div
                          onClick={() =>
                            updateSound({ voiceChimeBefore: !sound.voiceChimeBefore })
                          }
                          className="flex items-center justify-between gap-3 cursor-pointer"
                        >
                          <span className="ui-label font-medium">
                            {t('notifications.voiceChimeBefore')}
                          </span>
                          <ToggleSwitch
                            size="sm"
                            checked={sound.voiceChimeBefore}
                            onChange={(checked) =>
                              updateSound({ voiceChimeBefore: checked })
                            }
                            ariaLabel={t('notifications.voiceChimeBefore')}
                          />
                        </div>
                        <div className="flex items-center justify-between gap-3">
                          <span className="ui-meta font-semibold" style={{ color: 'var(--text-muted)' }}>
                            {t('notifications.voiceRate')} ({sound.voiceRate.toFixed(1)}x)
                          </span>
                          <input
                            type="range"
                            min={0.8}
                            max={1.3}
                            step={0.1}
                            value={sound.voiceRate}
                            onChange={(e) =>
                              updateSound({ voiceRate: Number(e.target.value) })
                            }
                            className="w-36 accent-[var(--accent)]"
                          />
                        </div>
                      </div>
                    )}

                    {/* Completion "Mlem!" SFX toggle */}
                    <div
                      onClick={() => {
                        const next = sound.completionSoundEnabled === false;
                        updateSound({ completionSoundEnabled: next });
                        if (next) playMlemSound(sound.volume);
                      }}
                      className="flex items-center justify-between gap-3 p-3 rounded-xl surface-card cursor-pointer"
                    >
                      <div>
                        <div className="ui-label font-semibold">
                          {t('notifications.completionSoundTitle')}
                        </div>
                        <div className="ui-meta" style={{ color: 'var(--text-muted)' }}>
                          {t('notifications.completionSoundDesc')}
                        </div>
                      </div>
                      <ToggleSwitch
                        size="sm"
                        checked={sound.completionSoundEnabled !== false}
                        onChange={(checked) => {
                          updateSound({ completionSoundEnabled: checked });
                          if (checked) playMlemSound(sound.volume);
                        }}
                        ariaLabel={t('notifications.completionSoundTitle')}
                      />
                    </div>

                    {sound.mode !== 'silent' && (
                      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                        <div className="flex items-center gap-2.5">
                          <span className="ui-meta font-semibold" style={{ color: 'var(--text-muted)' }}>
                            {t('notifications.volume')} ({Math.round(sound.volume * 100)}%)
                          </span>
                          <input
                            type="range"
                            min={0}
                            max={1}
                            step={0.05}
                            value={sound.volume}
                            onChange={(e) =>
                              updateSound({ volume: Number(e.target.value) })
                            }
                            className="w-28 accent-[var(--accent)]"
                          />
                        </div>

                        <div className="flex items-center gap-2.5">
                          <div
                            onClick={() => updateSound({ loop: !sound.loop })}
                            className="inline-flex items-center gap-2 ui-meta font-medium cursor-pointer"
                          >
                            <ToggleSwitch
                              size="sm"
                              checked={sound.loop}
                              onChange={(checked) => updateSound({ loop: checked })}
                              ariaLabel={t('notifications.loopSound')}
                            />
                            <span>{t('notifications.loopSound')}</span>
                          </div>

                          <button
                            type="button"
                            onClick={() =>
                              playNotificationSound({
                                sound,
                                speechText: t('notifications.sampleSpeech'),
                                lang: settings.language,
                                isPreview: true
                              })
                            }
                            className="ui-press inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl ui-meta font-semibold accent-soft-badge border border-[var(--accent-border)]"
                          >
                            <Play className="w-3 h-3" />
                            {t('notifications.testSound')}
                          </button>
                          <button
                            type="button"
                            onClick={stopNotificationSound}
                            className="ui-press px-2.5 py-1.5 rounded-xl ui-meta font-semibold surface-card hover:bg-[var(--bg-hover)]"
                          >
                            {t('notifications.stop')}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}
            </>
          )}

          {tab === 'storage' && (
            <>
              {appInfo && (
                <div className="ui-subcard elevated-box space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="ui-card-title font-semibold">
                      {t('settings.yourDataTitle')}
                    </div>
                    {appInfo.isPortableDetected && (
                      <span className="ui-meta font-semibold px-2 py-0.5 rounded-full accent-soft-badge">
                        {t('settings.portableBadge')}
                      </span>
                    )}
                  </div>
                  <p className="ui-label leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                    {t('settings.yourDataDesc')}
                  </p>
                  <div
                    className="ui-meta break-all select-all"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    {appInfo.dataFilePath}
                  </div>
                  <button
                    onClick={() => window.api.openDataFolder()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg ui-label font-semibold surface-card hover:bg-[var(--bg-hover)]"
                  >
                    <FolderOpen className="w-3.5 h-3.5" />
                    {t('settings.openFolder')}
                  </button>
                </div>
              )}

              <div className="space-y-2.5">
                <div className="ui-card-title font-semibold">
                  {t('settings.backupTitle')}
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    onClick={handleExportJson}
                    className="flex items-center justify-center gap-2 py-2 px-3 rounded-xl ui-label font-semibold elevated-box hover:bg-[var(--bg-hover)]"
                  >
                    <Download className="w-3.5 h-3.5" />
                    {t('settings.exportJson')}
                  </button>
                  <button
                    onClick={handleExportCsv}
                    className="flex items-center justify-center gap-2 py-2 px-3 rounded-xl ui-label font-semibold elevated-box hover:bg-[var(--bg-hover)]"
                  >
                    <Download className="w-3.5 h-3.5" />
                    {t('settings.exportCsv')}
                  </button>
                  <button
                    onClick={() => handleImportJson('merge')}
                    className="flex items-center justify-center gap-2 py-2 px-3 rounded-xl ui-label font-semibold elevated-box hover:bg-[var(--bg-hover)]"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    {t('settings.importMerge')}
                  </button>
                  <button
                    onClick={() => handleImportJson('replace')}
                    className="flex items-center justify-center gap-2 py-2 px-3 rounded-xl ui-label font-semibold elevated-box hover:bg-[var(--bg-hover)] text-rose-500"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    {t('settings.importReplace')}
                  </button>
                </div>

                <button
                  type="button"
                  onClick={onImportIcs}
                  className="w-full flex items-center justify-center gap-2 py-2 px-3 rounded-xl ui-label font-semibold accent-soft-badge border border-[var(--accent-border)] hover:brightness-105 transition-all"
                >
                  <CalendarPlus className="w-3.5 h-3.5" />
                  {t('ics.settingsButton')}
                </button>
              </div>
            </>
          )}

          {tab === 'shortcuts' && (() => {
            const categoryMeta: Record<
              ShortcutCategory,
              { icon: React.ComponentType<{ className?: string }>; tint: string }
            > = {
              navigation: { icon: Compass, tint: '#60a5fa' },
              calendar: { icon: CalendarDays, tint: '#34d399' },
              actions: { icon: Zap, tint: '#f59e0b' },
              appearance: { icon: Palette, tint: '#a78bfa' }
            };
            const customizedCount = Object.keys(customShortcuts).length;
            const q = shortcutSearch.trim().toLowerCase();

            const renderKeycap = (label: string, key: string) => (
              <kbd
                key={key}
                className="inline-flex items-center justify-center min-w-[24px] h-[22px] px-1.5 rounded-md ui-meta font-mono font-bold leading-none select-none"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  color: 'var(--text-primary)',
                  border: 'var(--border-w) solid var(--border-subtle)',
                  boxShadow: '0 1.5px 0 var(--border-subtle)'
                }}
              >
                {label}
              </kbd>
            );

            return (
              <div className="space-y-4">
                {/* Header & Toolbar */}
                <div className="rounded-2xl p-4 elevated-box flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
                      style={{
                        backgroundColor: 'var(--accent-soft)',
                        color: 'var(--accent)',
                        border: 'var(--border-w) solid var(--accent-border)'
                      }}
                    >
                      <Keyboard className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <div className="ui-card-title font-bold">
                          {t('shortcuts.title')}
                        </div>
                        <span
                          className="ui-meta font-semibold px-2 py-0.5 rounded-full tabular-num"
                          style={{
                            backgroundColor: 'var(--bg-surface)',
                            color: 'var(--text-muted)',
                            border: 'var(--border-w) solid var(--border-subtle)'
                          }}
                        >
                          {DEFAULT_SHORTCUTS.length}
                        </span>
                        {customizedCount > 0 && (
                          <span className="ui-meta font-semibold px-2 py-0.5 rounded-full accent-soft-badge tabular-num">
                            {customizedCount}
                          </span>
                        )}
                      </div>
                      <p className="ui-meta mt-0.5 truncate" style={{ color: 'var(--text-muted)' }}>
                        {t('shortcuts.subtitle')}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <div className="relative">
                      <Search
                        className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                        style={{ color: 'var(--text-muted)' }}
                      />
                      <input
                        type="text"
                        value={shortcutSearch}
                        onChange={(e) => setShortcutSearch(e.target.value)}
                        placeholder={t('shortcuts.searchPlaceholder')}
                        className="pl-8 pr-7 py-1.5 rounded-xl ui-label surface-card outline-none focus:ring-1 focus:ring-[var(--accent)] w-48 transition-all"
                      />
                      {shortcutSearch && (
                        <button
                          type="button"
                          onClick={() => setShortcutSearch('')}
                          className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 rounded hover:bg-[var(--bg-hover)]"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          <X className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={handleResetAllShortcuts}
                      disabled={customizedCount === 0}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl ui-label font-semibold surface-card hover:bg-[var(--bg-hover)] disabled:opacity-40 transition-all"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      {t('shortcuts.resetAll')}
                    </button>
                  </div>
                </div>

                {/* 2-Column Category Grid */}
                <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 items-start">
                  {(['navigation', 'calendar', 'actions', 'appearance'] as ShortcutCategory[]).map(
                    (category) => {
                      const items = DEFAULT_SHORTCUTS.filter((def) => {
                        if (def.category !== category) return false;
                        if (!q) return true;
                        const name = t(`shortcuts.items.${def.id}.name`).toLowerCase();
                        const desc = t(`shortcuts.items.${def.id}.desc`).toLowerCase();
                        const combo = getEffectiveShortcut(def.id, customShortcuts).toLowerCase();
                        return name.includes(q) || desc.includes(q) || combo.includes(q);
                      });
                      if (items.length === 0) return null;

                      const CatIcon = categoryMeta[category].icon;
                      const catTint = categoryMeta[category].tint;

                      return (
                        <div
                          key={category}
                          className="rounded-2xl p-4 elevated-box space-y-2.5"
                        >
                          <div className="flex items-center justify-between gap-2 pb-1">
                            <div className="flex items-center gap-2">
                              <span
                                className="w-6 h-6 rounded-lg flex items-center justify-center shrink-0"
                                style={{
                                  backgroundColor: `${catTint}1f`,
                                  color: catTint
                                }}
                              >
                                <CatIcon className="w-3.5 h-3.5" />
                              </span>
                              <span className="ui-card-title font-bold">
                                {t(`shortcuts.categories.${category}`)}
                              </span>
                            </div>
                            <span
                              className="ui-meta font-semibold tabular-num"
                              style={{ color: 'var(--text-muted)' }}
                            >
                              {items.length}
                            </span>
                          </div>

                          <div className="space-y-1.5">
                            {items.map((def) => {
                              const effective = getEffectiveShortcut(def.id, customShortcuts);
                              const isCustomized = Object.prototype.hasOwnProperty.call(
                                customShortcuts,
                                def.id
                              );
                              const isRecording = recordingId === def.id;
                              const keys = effective
                                ? formatShortcutLabel(effective, isMac ? 'mac' : 'other')
                                : [];
                              const conflictForRow =
                                shortcutConflict && shortcutConflict.id === def.id
                                  ? shortcutConflict
                                  : null;

                              return (
                                <div
                                  key={def.id}
                                  className="group rounded-xl px-3 py-2.5 transition-colors surface-card hover:bg-[var(--bg-hover)] space-y-2"
                                  style={{
                                    border: isRecording
                                      ? 'var(--border-w) solid var(--accent)'
                                      : 'var(--border-w) solid var(--border-subtle)',
                                    boxShadow: isRecording
                                      ? '0 0 0 2px var(--accent-soft)'
                                      : undefined
                                  }}
                                >
                                  <div className="flex items-center justify-between gap-3">
                                    <div className="min-w-0">
                                      <div className="flex items-center gap-1.5 min-w-0">
                                        <span className="ui-label font-semibold truncate">
                                          {t(`shortcuts.items.${def.id}.name`)}
                                        </span>
                                        {isCustomized && (
                                          <span
                                            className="w-1.5 h-1.5 rounded-full shrink-0"
                                            style={{ backgroundColor: 'var(--accent)' }}
                                          />
                                        )}
                                      </div>
                                      <div
                                        className="ui-meta truncate mt-0.5"
                                        style={{ color: 'var(--text-muted)' }}
                                      >
                                        {t(`shortcuts.items.${def.id}.desc`)}
                                      </div>
                                    </div>

                                    <div className="flex items-center gap-1 shrink-0">
                                      {isCustomized && (
                                        <button
                                          type="button"
                                          onClick={() => handleResetShortcut(def.id)}
                                          className="p-1.5 rounded-lg hover:bg-[var(--bg-elevated)] transition-colors"
                                          style={{ color: 'var(--accent)' }}
                                          title={t('shortcuts.resetOne')}
                                        >
                                          <RotateCcw className="w-3 h-3" />
                                        </button>
                                      )}

                                      {effective && (
                                        <button
                                          type="button"
                                          onClick={() => handleDisableShortcut(def.id)}
                                          className="p-1.5 rounded-lg opacity-0 group-hover:opacity-100 focus:opacity-100 hover:bg-[var(--bg-elevated)] transition-all"
                                          style={{ color: 'var(--text-muted)' }}
                                          title={t('shortcuts.clear')}
                                        >
                                          <X className="w-3 h-3" />
                                        </button>
                                      )}

                                      <button
                                        type="button"
                                        onClick={() => {
                                          setShortcutConflict(null);
                                          setRecordingId(isRecording ? null : def.id);
                                        }}
                                        className={`px-2 py-1 rounded-lg transition-all flex items-center gap-1 ${
                                          isRecording
                                            ? 'accent-soft-badge animate-pulse'
                                            : 'hover:brightness-105'
                                        }`}
                                        title={t('shortcuts.clickToEdit')}
                                      >
                                        {isRecording ? (
                                          <span className="ui-meta font-semibold px-1">
                                            {t('shortcuts.pressKeys')}
                                          </span>
                                        ) : keys.length > 0 ? (
                                          keys.map((k, idx) => (
                                            <React.Fragment key={`${def.id}-${idx}`}>
                                              {idx > 0 && (
                                                <span
                                                  className="ui-meta font-semibold opacity-50"
                                                  style={{ color: 'var(--text-muted)' }}
                                                >
                                                  +
                                                </span>
                                              )}
                                              {renderKeycap(k, `${def.id}-k-${idx}`)}
                                            </React.Fragment>
                                          ))
                                        ) : (
                                          <span
                                            className="ui-meta italic px-1.5 py-0.5 rounded-md"
                                            style={{
                                              color: 'var(--text-muted)',
                                              border: 'var(--border-w) dashed var(--border-subtle)'
                                            }}
                                          >
                                            {t('shortcuts.disabled')}
                                          </span>
                                        )}
                                      </button>
                                    </div>
                                  </div>

                                  {conflictForRow && (
                                    <div
                                      className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg ui-meta"
                                      style={{
                                        backgroundColor: 'rgba(245, 158, 11, 0.12)',
                                        border: 'var(--border-w) solid rgba(245, 158, 11, 0.35)',
                                        color: 'var(--text-primary)'
                                      }}
                                    >
                                      <span>
                                        {t('shortcuts.conflictWarning', {
                                          combo: formatShortcutLabel(
                                            conflictForRow.combo,
                                            isMac ? 'mac' : 'other'
                                          ).join(' + '),
                                          other: t(
                                            `shortcuts.items.${conflictForRow.conflictWith}.name`
                                          )
                                        })}
                                      </span>
                                      <div className="flex items-center gap-1.5">
                                        <button
                                          type="button"
                                          onClick={handleApplyConflictOverride}
                                          className="px-2 py-1 rounded-md ui-meta font-semibold bg-amber-500 text-white hover:brightness-105"
                                        >
                                          {t('shortcuts.override')}
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => setShortcutConflict(null)}
                                          className="px-2 py-1 rounded-md ui-meta font-semibold elevated-box hover:bg-[var(--bg-hover)]"
                                        >
                                          {t('common.cancel')}
                                        </button>
                                      </div>
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      );
                    }
                  )}
                </div>

                {/* Fixed interactions reference */}
                <div className="rounded-2xl p-4 elevated-box space-y-3">
                  <div className="flex items-center gap-2">
                    <span
                      className="w-6 h-6 rounded-lg flex items-center justify-center shrink-0"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        color: 'var(--text-muted)',
                        border: 'var(--border-w) solid var(--border-subtle)'
                      }}
                    >
                      <MousePointerClick className="w-3.5 h-3.5" />
                    </span>
                    <span className="ui-card-title font-bold">
                      {t('shortcuts.fixedTitle')}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {FIXED_INTERACTIONS.map((item) => {
                      const keys = isMac ? item.keysMac : item.keysWin;
                      return (
                        <div
                          key={item.id}
                          className="rounded-xl px-3 py-2.5 surface-card flex items-center justify-between gap-3"
                          style={{ border: 'var(--border-w) solid var(--border-subtle)' }}
                        >
                          <div className="min-w-0">
                            <div className="ui-label font-semibold truncate">
                              {t(`shortcuts.fixed.${item.id}.name`)}
                            </div>
                            <div
                              className="ui-meta mt-0.5 line-clamp-2"
                              style={{ color: 'var(--text-muted)' }}
                            >
                              {t(`shortcuts.fixed.${item.id}.desc`)}
                            </div>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            {keys.map((k, idx) => (
                              <React.Fragment key={`${item.id}-${idx}`}>
                                {idx > 0 && (
                                  <span
                                    className="ui-meta font-semibold opacity-50"
                                    style={{ color: 'var(--text-muted)' }}
                                  >
                                    +
                                  </span>
                                )}
                                {renderKeycap(k, `${item.id}-k-${idx}`)}
                              </React.Fragment>
                            ))}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            );
          })()}

          {statusMsg && (
            <div className="p-3 rounded-xl text-xs font-medium accent-soft-badge animate-toast-in">
              {statusMsg}
            </div>
          )}
          </div>
        </div>
      </div>

      {deleteTarget && (
        <DeleteTrackerConfirmModal
          trackerName={deleteTarget.name}
          onCancel={() => setDeleteTarget(null)}
          onConfirm={async () => {
            await onDeleteTracker(deleteTarget.id);
          }}
        />
      )}
    </div>
  );
};
