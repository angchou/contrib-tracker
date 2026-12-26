import React, { useEffect, useState } from 'react';
import {
  Archive,
  Bell,
  CalendarOff,
  CalendarPlus,
  Check,
  Download,
  ExternalLink,
  Eye,
  FolderOpen,
  HardDrive,
  KeyRound,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Sliders,
  Sparkles,
  Trash2,
  Upload,
  X
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { getTodayString, isTrackerEnded } from '../../../shared/aggregations';
import { PALETTES } from '../../../shared/palettes';
import type {
  AiProvider,
  AppRuntimeInfo,
  AppSettings,
  BreakPeriod,
  Language,
  ThemeMode,
  Tracker,
  UpdateStatus,
  WeekStart,
  ZoomLevel
} from '../../../shared/types';
import { DeleteTrackerConfirmModal } from './DeleteTrackerConfirmModal';

interface SettingsModalProps {
  settings: AppSettings;
  trackers: Tracker[];
  breaks: BreakPeriod[];
  appInfo: AppRuntimeInfo | null;
  initialTab?: SettingsTab;
  onClose: () => void;
  onUpdateSettings: (partial: Partial<AppSettings>) => Promise<void>;
  onResumeTracker: (tracker: Tracker) => Promise<void>;
  onViewTracker: (trackerId: string) => void;
  onDeleteTracker: (trackerId: string) => Promise<void>;
  onAddBreak: () => void;
  onEditBreak: (bp: BreakPeriod) => void;
  onDeleteBreak: (breakId: string) => Promise<void>;
  onImportIcs: () => Promise<void>;
  onDataImported: () => Promise<void>;
}

export type SettingsTab = 'general' | 'ai' | 'breaks' | 'ended' | 'reminder' | 'storage';

export const SettingsModal: React.FC<SettingsModalProps> = ({
  settings,
  trackers,
  breaks,
  appInfo,
  initialTab = 'general',
  onClose,
  onUpdateSettings,
  onResumeTracker,
  onViewTracker,
  onDeleteTracker,
  onAddBreak,
  onEditBreak,
  onDeleteBreak,
  onImportIcs,
  onDataImported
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
          <h1 className="font-display font-bold text-2xl">{t('settings.title')}</h1>
          <span
            className="text-[11px] font-semibold px-2 py-0.5 rounded-full elevated-box tabular-num"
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
            { id: 'storage' as const, label: t('settings.tabStorage'), icon: HardDrive }
          ].map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-semibold text-left transition-all ${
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
        <div className="flex-1 min-w-0 overflow-y-auto p-6 space-y-5">
          {tab === 'general' && (
            <>
              <div className="p-4 rounded-2xl elevated-box space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-sm font-semibold">
                      {t('settings.updatesTitle')}
                    </div>
                    <div
                      className="text-[11px] tabular-num"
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
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold accent-btn"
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
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold surface-card hover:bg-[var(--bg-hover)] disabled:opacity-50"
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
                  <div className="text-[11px] text-emerald-500">
                    {updateStatus.message || t('settings.updateUpToDate')}
                  </div>
                )}
                {updateStatus.state === 'downloading' && (
                  <div className="text-[11px]" style={{ color: 'var(--accent)' }}>
                    {t('settings.updateDownloading', {
                      percent: updateStatus.progress ?? 0
                    })}
                  </div>
                )}
                {updateStatus.state === 'downloaded' && (
                  <div className="text-[11px] text-emerald-500">
                    {t('settings.updateReady')}
                  </div>
                )}
                {updateStatus.state === 'error' && updateStatus.message && (
                  <div className="text-[11px] text-rose-500 break-words">
                    {updateStatus.message}
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <label className="text-xs font-semibold block" style={{ color: 'var(--text-secondary)' }}>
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
                      className={`py-2.5 rounded-xl text-sm font-semibold border transition-colors ${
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
                <label className="text-xs font-semibold block" style={{ color: 'var(--text-secondary)' }}>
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
                      onClick={() => onUpdateSettings({ theme: th.id })}
                      className={`py-2.5 rounded-xl text-sm font-semibold border transition-colors ${
                        settings.theme === th.id
                          ? 'accent-soft-badge border-[var(--accent)]'
                          : 'elevated-box hover:bg-[var(--bg-hover)]'
                      }`}
                    >
                      {th.label}
                    </button>
                  ))}
                </div>sudo pacman -R contrib-tracker
              </div>

              <div className="space-y-2">
                <label className="text-xs font-semibold block" style={{ color: 'var(--text-secondary)' }}>
                  {t('settings.zoom')}
                </label>
                <div className="grid grid-cols-3 gap-2.5">
                  {([100, 125, 150] as ZoomLevel[]).map((z) => (
                    <button
                      key={z}
                      onClick={() => onUpdateSettings({ zoom: z })}
                      className={`py-2.5 rounded-xl text-sm tabular-num font-semibold border transition-all ${
                        (settings.zoom ?? 100) === z
                          ? 'accent-soft-badge border-[var(--accent)]'
                          : 'elevated-box hover:bg-[var(--bg-hover)]'
                      }`}
                    >
                      {z}%
                    </button>
                  ))}
                </div>
                <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  {t('settings.zoomDesc')}
                </p>
              </div>

              <div className="space-y-2">
                <label className="text-xs font-semibold block" style={{ color: 'var(--text-secondary)' }}>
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
                      className={`py-2.5 rounded-xl text-sm font-semibold border transition-colors ${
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
            </>
          )}

          {tab === 'ai' && (
            <div className="space-y-4">
              <div className="space-y-2">
                <label
                  className="text-xs font-semibold block"
                  style={{ color: 'var(--text-secondary)' }}
                >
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
                      className={`py-2.5 px-3 rounded-xl text-xs font-semibold border transition-colors ${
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
                  <label
                    className="text-xs font-semibold flex items-center gap-1.5"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    <KeyRound className="w-3.5 h-3.5" />
                    {t('ai.apiKey')}
                  </label>
                  {aiKeyStatus.hasKey ? (
                    <span className="text-[11px] font-semibold inline-flex items-center gap-1 text-emerald-500">
                      <Check className="w-3 h-3" />
                      {t('ai.apiKeySaved')}
                    </span>
                  ) : (
                    (settings.ai?.provider ?? 'gemini') === 'openai-compatible' && (
                      <span
                        className="text-[11px]"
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
                    className="flex-1 px-3 py-2 rounded-xl text-sm elevated-box focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={!apiKeyInput.trim()}
                    onClick={handleSaveApiKey}
                    className="px-3.5 py-2 rounded-xl text-xs font-semibold accent-btn disabled:opacity-45"
                  >
                    {t('ai.saveKey')}
                  </button>
                  {aiKeyStatus.hasKey && (
                    <button
                      type="button"
                      onClick={handleClearApiKey}
                      className="px-3 py-2 rounded-xl text-xs font-semibold text-rose-500 hover:bg-rose-500/10"
                    >
                      {t('ai.clearKey')}
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label
                    className="text-xs font-semibold block"
                    style={{ color: 'var(--text-secondary)' }}
                  >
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
                    className="w-full px-3 py-2 rounded-xl text-sm elevated-box focus:outline-none"
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    className="text-xs font-semibold block"
                    style={{ color: 'var(--text-secondary)' }}
                  >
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
                    className="w-full px-3 py-2 rounded-xl text-sm elevated-box focus:outline-none"
                  />
                </div>
              </div>

              <div className="pt-1 flex items-center gap-3">
                <button
                  type="button"
                  disabled={aiTesting}
                  onClick={handleTestAiConnection}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold elevated-box hover:bg-[var(--bg-hover)] disabled:opacity-50"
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
                <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                  {t('breaks.desc')}
                </p>
                <button
                  type="button"
                  onClick={onAddBreak}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold accent-btn shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  {t('breaks.addBreak')}
                </button>
              </div>

              {breaks.length === 0 ? (
                <div
                  className="p-8 rounded-2xl elevated-box text-center text-xs"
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
                          className="p-3.5 rounded-2xl elevated-box flex items-start justify-between gap-3"
                        >
                          <div className="min-w-0 space-y-1.5">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-sm font-semibold truncate">
                                {bp.name}
                              </span>
                              <span
                                className="text-[11px] tabular-num px-2 py-0.5 rounded-md surface-card"
                                style={{ color: 'var(--text-secondary)' }}
                              >
                                {bp.from === bp.to
                                  ? bp.from
                                  : `${bp.from} → ${bp.to}`}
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
                                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] surface-card"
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
                                className="text-[11px]"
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
            </div>
          )}

          {tab === 'ended' && (
            <div className="space-y-3">
              <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                {t('settings.endedDesc')}
              </p>

              {endedTrackers.length === 0 ? (
                <div
                  className="p-8 rounded-2xl elevated-box text-center text-xs"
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
                        className="p-3.5 rounded-2xl elevated-box flex items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: swatch }}
                          />
                          <div className="min-w-0">
                            <div className="text-sm font-semibold truncate">
                              {tr.name}
                            </div>
                            <div
                              className="text-[11px] tabular-num"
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
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold surface-card hover:bg-[var(--bg-hover)]"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            {t('settings.viewTracker')}
                          </button>
                          <button
                            type="button"
                            onClick={() => onResumeTracker(tr)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold accent-soft-badge hover:brightness-105"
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
              <label className="flex items-start justify-between gap-4 p-4 rounded-2xl elevated-box cursor-pointer">
                <div>
                  <div className="text-sm font-semibold">
                    {t('settings.minimizeToTray')}
                  </div>
                  <div className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                    {t('settings.minimizeToTrayDesc')}
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={settings.reminder.minimizeToTray}
                  onChange={(e) =>
                    onUpdateSettings({
                      reminder: {
                        ...settings.reminder,
                        minimizeToTray: e.target.checked
                      }
                    })
                  }
                  className="mt-1 w-4 h-4 accent-[var(--accent)]"
                />
              </label>

              <label className="flex items-center justify-between gap-4 p-4 rounded-2xl elevated-box cursor-pointer">
                <div className="text-sm font-semibold">
                  {t('settings.reminderEnabled')}
                </div>
                <input
                  type="checkbox"
                  checked={settings.reminder.enabled}
                  onChange={(e) =>
                    onUpdateSettings({
                      reminder: {
                        ...settings.reminder,
                        enabled: e.target.checked
                      }
                    })
                  }
                  className="w-4 h-4 accent-[var(--accent)]"
                />
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold block" style={{ color: 'var(--text-secondary)' }}>
                    {t('settings.reminderTime')}
                  </label>
                  <input
                    type="time"
                    value={settings.reminder.time}
                    onChange={(e) =>
                      onUpdateSettings({
                        reminder: {
                          ...settings.reminder,
                          time: e.target.value,
                          lastNotifiedDate: undefined
                        }
                      })
                    }
                    className="w-full px-3.5 py-2 rounded-xl text-sm tabular-num font-bold elevated-box focus:outline-none"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold block" style={{ color: 'var(--text-secondary)' }}>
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
                          className={`flex-1 py-2 rounded-lg text-xs font-semibold border ${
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

              <label className="flex items-center justify-between gap-4 p-3.5 rounded-xl elevated-box cursor-pointer">
                <span className="text-xs font-medium">
                  {t('settings.onlyIfIncomplete')}
                </span>
                <input
                  type="checkbox"
                  checked={settings.reminder.onlyIfIncomplete}
                  onChange={(e) =>
                    onUpdateSettings({
                      reminder: {
                        ...settings.reminder,
                        onlyIfIncomplete: e.target.checked
                      }
                    })
                  }
                  className="w-4 h-4 accent-[var(--accent)]"
                />
              </label>
            </>
          )}

          {tab === 'storage' && (
            <>
              {appInfo && (
                <div className="p-4 rounded-2xl elevated-box space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-sm font-semibold">
                      {t('settings.yourDataTitle')}
                    </div>
                    {appInfo.isPortableDetected && (
                      <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full accent-soft-badge">
                        {t('settings.portableBadge')}
                      </span>
                    )}
                  </div>
                  <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                    {t('settings.yourDataDesc')}
                  </p>
                  <div
                    className="text-[11px] break-all select-all"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    {appInfo.dataFilePath}
                  </div>
                  <button
                    onClick={() => window.api.openDataFolder()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold surface-card hover:bg-[var(--bg-hover)]"
                  >
                    <FolderOpen className="w-3.5 h-3.5" />
                    {t('settings.openFolder')}
                  </button>
                </div>
              )}

              <div className="space-y-2.5">
                <div className="text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                  {t('settings.backupTitle')}
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    onClick={handleExportJson}
                    className="flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-xs font-semibold elevated-box hover:bg-[var(--bg-hover)]"
                  >
                    <Download className="w-3.5 h-3.5" />
                    {t('settings.exportJson')}
                  </button>
                  <button
                    onClick={handleExportCsv}
                    className="flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-xs font-semibold elevated-box hover:bg-[var(--bg-hover)]"
                  >
                    <Download className="w-3.5 h-3.5" />
                    {t('settings.exportCsv')}
                  </button>
                  <button
                    onClick={() => handleImportJson('merge')}
                    className="flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-xs font-semibold elevated-box hover:bg-[var(--bg-hover)]"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    {t('settings.importMerge')}
                  </button>
                  <button
                    onClick={() => handleImportJson('replace')}
                    className="flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-xs font-semibold elevated-box hover:bg-[var(--bg-hover)] text-rose-500"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    {t('settings.importReplace')}
                  </button>
                </div>

                <button
                  type="button"
                  onClick={onImportIcs}
                  className="w-full flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-xs font-semibold accent-soft-badge border border-[var(--accent-border)] hover:brightness-105 transition-all"
                >
                  <CalendarPlus className="w-3.5 h-3.5" />
                  {t('ics.settingsButton')}
                </button>
              </div>
            </>
          )}

          {statusMsg && (
            <div className="p-3 rounded-xl text-xs font-medium accent-soft-badge">
              {statusMsg}
            </div>
          )}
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
