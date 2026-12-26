import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  addDays,
  closeTrackerOnDate,
  getTodayString,
  getTrackerRepeatDates,
  isTrackerEnded,
  resumeTrackerOnDate
} from '../../shared/aggregations';
import {
  comboHasModifier,
  DEFAULT_SHORTCUTS,
  getEffectiveShortcut,
  matchesShortcutEvent
} from '../../shared/shortcuts';
import type { ShortcutId } from '../../shared/shortcuts';
import { entryKey } from '../../shared/types';
import type {
  ActivePage,
  BreakPeriod,
  DayTask,
  IcsImportPayload,
  TaskNotificationPayload,
  Tracker,
  ZoomLevel
} from '../../shared/types';
import { createDefaultSoundSettings } from '../../shared/validation';
import {
  playNotificationSound,
  stopNotificationSound
} from './utils/notificationSound';
import { TaskNotificationBanner } from './components/TaskNotificationBanner';
import { AiChatWidget } from './components/AiChatWidget';
import { BreakModal } from './components/BreakModal';
import { DashboardView } from './components/DashboardView';
import { DayDetailDrawer } from './components/DayDetailDrawer';
import { DayTaskModal } from './components/DayTaskModal';
import { EntryModal } from './components/EntryModal';
import { ErrorBoundary } from './components/ErrorBoundary';
import { IcsImportModal } from './components/IcsImportModal';
import { OnboardingView } from './components/OnboardingView';
import { OverallCalendarView } from './components/OverallCalendarView';
import { ProfileModal } from './components/ProfileModal';
import { SettingsModal } from './components/SettingsModal';
import type { SettingsTab } from './components/SettingsModal';
import { Sidebar } from './components/Sidebar';
import { TodayTimelineView } from './components/TodayTimelineView';
import { TrackerDetailView } from './components/TrackerDetailView';
import { TrackerModal } from './components/TrackerModal';
import { useAppData } from './hooks/useAppData';

export default function App() {
  const { t } = useTranslation();
  const {
    data,
    appInfo,
    isDark,
    updateProfile,
    updateSettings,
    createTracker,
    updateTracker,
    deleteTracker,
    reorderTrackers,
    upsertEntry,
    deleteEntry,
    createDayTask,
    upsertDayTasksBatch,
    updateDayTask,
    deleteDayTask,
    deleteDayTasksBatch,
    createBreak,
    updateBreak,
    deleteBreak,
    createCustomHoliday,
    deleteCustomHoliday,
    applyAiPlan,
    undoAiPlan,
    reloadData
  } = useAppData();

  const [entryModalState, setEntryModalState] = useState<{
    tracker: Tracker;
    date: string;
  } | null>(null);
  const [dayTaskModalState, setDayTaskModalState] = useState<{
    open: boolean;
    initialDate: string;
    initialStartTime?: string;
    initialEndTime?: string;
    editing?: DayTask;
  }>({ open: false, initialDate: getTodayString() });
  const [dayDrawerDate, setDayDrawerDate] = useState<string | null>(null);
  const [scheduleDate, setScheduleDate] = useState<string>(() => getTodayString());
  const [highlightedDate, setHighlightedDate] = useState<string | null>(null);
  const [trackerModalState, setTrackerModalState] = useState<{
    open: boolean;
    editing?: Tracker;
  }>({ open: false });
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [aiModalOpen, setAiModalOpen] = useState(false);
  const [activeTaskNotif, setActiveTaskNotif] =
    useState<TaskNotificationPayload | null>(null);

  useEffect(() => {
    const zoom = data?.settings.zoom ?? 100;
    document.documentElement.dataset.zoom = String(zoom);
  }, [data?.settings.zoom]);

  useEffect(() => {
    document.documentElement.dataset.motion = data?.settings.reduceMotion
      ? 'reduced'
      : 'full';
  }, [data?.settings.reduceMotion]);

  // Listen for Day Task notifications from Main Process
  useEffect(() => {
    if (!window.api.onTaskNotification) return;
    return window.api.onTaskNotification((payload) => {
      setActiveTaskNotif(payload);
      const sound = {
        ...createDefaultSoundSettings(),
        ...(data?.settings.reminder.sound ?? {})
      };
      const lang = data?.settings.language ?? 'en';
      const speechText =
        lang === 'vi'
          ? payload.leadMinutes > 0
            ? `Còn ${payload.leadMinutes} phút nữa đến giờ: ${payload.title}`
            : `Đến giờ: ${payload.title}`
          : payload.leadMinutes > 0
          ? `Starting in ${payload.leadMinutes} minutes: ${payload.title}`
          : `Time for: ${payload.title}`;
      playNotificationSound({
        sound,
        modeOverride: payload.soundMode,
        speechText,
        lang
      }).catch(() => {});
    });
  }, [data?.settings.reminder.sound, data?.settings.language]);

  // Block accidental Ctrl+A / Copy / Cut outside editable inputs
  useEffect(() => {
    const isEditable = (el: EventTarget | null): boolean => {
      const node = el as HTMLElement | null;
      if (!node || !node.tagName) return false;
      return (
        node.tagName === 'INPUT' ||
        node.tagName === 'TEXTAREA' ||
        node.tagName === 'SELECT' ||
        node.isContentEditable
      );
    };
    const onSelectAllGuard = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') {
        if (!isEditable(e.target) && !isEditable(document.activeElement)) {
          e.preventDefault();
        }
      }
    };
    const onCopyOrCut = (e: ClipboardEvent) => {
      if (!isEditable(e.target) && !isEditable(document.activeElement)) {
        e.preventDefault();
      }
    };
    window.addEventListener('keydown', onSelectAllGuard, true);
    document.addEventListener('copy', onCopyOrCut);
    document.addEventListener('cut', onCopyOrCut);
    return () => {
      window.removeEventListener('keydown', onSelectAllGuard, true);
      document.removeEventListener('copy', onCopyOrCut);
      document.removeEventListener('cut', onCopyOrCut);
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!data) return;
      if (document.body.dataset.recordingShortcut === 'true') return;

      const target = e.target as HTMLElement | null;
      const isTyping = Boolean(
        target &&
          (target.tagName === 'INPUT' ||
            target.tagName === 'TEXTAREA' ||
            target.tagName === 'SELECT' ||
            target.isContentEditable)
      );

      const customShortcuts = data.settings.shortcuts as
        | Partial<Record<ShortcutId, string>>
        | undefined;

      for (const def of DEFAULT_SHORTCUTS) {
        const combo = getEffectiveShortcut(def.id, customShortcuts);
        if (!combo) continue;
        if (isTyping && !def.allowInInput && !comboHasModifier(combo)) continue;
        if (!matchesShortcutEvent(e, combo)) continue;

        e.preventDefault();
        switch (def.id) {
          case 'nav.dashboard':
            updateSettings({ activePage: 'dashboard' });
            break;
          case 'nav.schedule':
            updateSettings({ activePage: 'today' });
            break;
          case 'nav.calendar':
            updateSettings({ activePage: 'calendar' });
            break;
          case 'nav.settings':
            setSettingsInitialTab('general');
            updateSettings({ activePage: 'settings' });
            break;
          case 'nav.shortcuts':
            setSettingsInitialTab('shortcuts');
            updateSettings({ activePage: 'settings' });
            break;
          case 'schedule.today':
            if (data.settings.activePage === 'today') {
              setScheduleDate(getTodayString());
            } else if (data.settings.activePage === 'calendar') {
              window.dispatchEvent(new CustomEvent('ct:calendar-nav', { detail: 'today' }));
            }
            break;
          case 'schedule.prev':
            if (data.settings.activePage === 'today') {
              setScheduleDate((prev) => addDays(prev, -7));
            } else if (data.settings.activePage === 'calendar') {
              window.dispatchEvent(new CustomEvent('ct:calendar-nav', { detail: 'prev' }));
            }
            break;
          case 'schedule.next':
            if (data.settings.activePage === 'today') {
              setScheduleDate((prev) => addDays(prev, 7));
            } else if (data.settings.activePage === 'calendar') {
              window.dispatchEvent(new CustomEvent('ct:calendar-nav', { detail: 'next' }));
            }
            break;
          case 'ai.toggle':
            setAiModalOpen((v) => !v);
            break;
          case 'action.newTask':
            setDayTaskModalState({
              open: true,
              initialDate:
                data.settings.activePage === 'today' ? scheduleDate : getTodayString()
            });
            break;
          case 'action.newTracker':
            setTrackerModalState({ open: true });
            break;
          case 'action.newBreak':
            setBreakModalState({ open: true });
            break;
          case 'theme.cycle': {
            const order: Array<'light' | 'dark' | 'system'> = ['light', 'dark', 'system'];
            const next =
              order[(order.indexOf(data.settings.theme) + 1) % order.length];
            updateSettings({ theme: next });
            break;
          }
        }
        return;
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [data, scheduleDate, updateSettings]);
  const [settingsInitialTab, setSettingsInitialTab] =
    useState<SettingsTab>('general');
  const [breakModalState, setBreakModalState] = useState<{
    open: boolean;
    editing?: BreakPeriod;
  }>({ open: false });
  const [icsImportPayload, setIcsImportPayload] =
    useState<IcsImportPayload | null>(null);
  const [icsError, setIcsError] = useState<string | null>(null);

  const activeTracker = useMemo(() => {
    if (!data) return null;
    return (
      data.trackers.find((tr) => tr.id === data.settings.activeTrackerId) ??
      data.trackers[0] ??
      null
    );
  }, [data]);

  if (!data) {
    return (
      <div className="h-full flex items-center justify-center text-sm" style={{ color: 'var(--text-secondary)' }}>
        {t('app.loading')}
      </div>
    );
  }

  const handleSelectPage = (page: ActivePage, trackerId?: string) => {
    updateSettings({
      activePage: page,
      ...(trackerId ? { activeTrackerId: trackerId } : {})
    });
  };

  const handleQuickLog = async (tracker: Tracker, date: string) => {
    const existing = data.entries[entryKey(tracker.id, date)];
    const nextVal =
      tracker.mode === 'boolean'
        ? existing && existing.value > 0
          ? 0
          : 1
        : (existing?.value ?? 0) + 1;

    await upsertEntry({
      trackerId: tracker.id,
      date,
      value: nextVal,
      note: existing?.note
    });

    const linkedTasks = (data.dayTasks ?? []).filter(
      (dt) => dt.trackerId === tracker.id && dt.date === date
    );
    const shouldBeCompleted = nextVal > 0;
    for (const dt of linkedTasks) {
      if (dt.completed !== shouldBeCompleted) {
        await updateDayTask({ ...dt, completed: shouldBeCompleted });
      }
    }
  };

  const handleToggleTheme = (event?: React.MouseEvent<HTMLButtonElement>) => {
    const nextTheme = isDark ? 'light' : 'dark';
    const doc = document as Document & {
      startViewTransition?: (cb: () => void | Promise<void>) => {
        ready: Promise<void>;
      };
    };

    if (
      !doc.startViewTransition ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      updateSettings({ theme: nextTheme });
      return;
    }

    const rect = event?.currentTarget.getBoundingClientRect();
    const x = rect ? rect.left + rect.width / 2 : window.innerWidth / 2;
    const y = rect ? rect.top + rect.height / 2 : window.innerHeight / 2;
    const maxRadius = Math.hypot(
      Math.max(x, window.innerWidth - x),
      Math.max(y, window.innerHeight - y)
    );

    const transition = doc.startViewTransition(() => {
      document.documentElement.classList.toggle('dark', nextTheme === 'dark');
      updateSettings({ theme: nextTheme });
    });

    transition.ready.then(() => {
      document.documentElement.animate(
        {
          clipPath: [
            `circle(0px at ${x}px ${y}px)`,
            `circle(${maxRadius}px at ${x}px ${y}px)`
          ]
        },
        {
          duration: 460,
          easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
          pseudoElement: '::view-transition-new(root)'
        }
      );
    });
  };

  const handleToggleDayTask = async (task: DayTask) => {
    const nextCompleted = !task.completed;
    await updateDayTask({ ...task, completed: nextCompleted });
    if (task.trackerId) {
      const tracker = data.trackers.find((tr) => tr.id === task.trackerId);
      if (tracker) {
        const existing = data.entries[entryKey(tracker.id, task.date)];
        if (nextCompleted && (!existing || existing.value <= 0)) {
          await upsertEntry({
            trackerId: tracker.id,
            date: task.date,
            value: 1,
            note: existing?.note
          });
        } else if (!nextCompleted && tracker.mode === 'boolean' && existing) {
          await upsertEntry({
            trackerId: tracker.id,
            date: task.date,
            value: 0,
            note: existing.note
          });
        }
      }
    }
  };

  const handleCycleZoom = () => {
    const order: ZoomLevel[] = [100, 125, 150];
    const current = data.settings.zoom ?? 100;
    const next = order[(order.indexOf(current) + 1) % order.length];
    updateSettings({ zoom: next });
  };

  const handleOpenIcsImport = async () => {
    setIcsError(null);
    const res = await window.api.pickIcsFile();
    if (res.canceled) return;
    if (!res.ok || !res.data) {
      setIcsError(res.error || 'Failed to read .ics file');
      window.setTimeout(() => setIcsError(null), 4000);
      return;
    }
    setIcsImportPayload(res.data);
  };

  if (!data.settings.onboardingCompleted) {
    return (
      <OnboardingView
        profile={data.profile}
        settings={data.settings}
        isDark={isDark}
        onUpdateSettings={async (partial) => {
          await updateSettings(partial);
        }}
        onComplete={async (profilePatch) => {
          await updateProfile(profilePatch);
          await updateSettings({ onboardingCompleted: true });
        }}
      />
    );
  }

  return (
    <div className="h-full flex overflow-hidden app-canvas">
      <Sidebar
        data={data}
        isDark={isDark}
        onSelectPage={handleSelectPage}
        onAddTracker={() => setTrackerModalState({ open: true })}
        onOpenAiPrompt={() => setAiModalOpen((v) => !v)}
        onOpenSettings={() => {
          setSettingsInitialTab('general');
          handleSelectPage('settings');
        }}
        onOpenProfile={() => setProfileModalOpen(true)}
        onToggleTheme={handleToggleTheme}
        onCycleZoom={handleCycleZoom}
        onQuickToggleToday={(tracker) => handleQuickLog(tracker, getTodayString())}
        onOpenLogTodayModal={(tracker) =>
          setEntryModalState({ tracker, date: getTodayString() })
        }
        onConfigureTracker={(tracker) =>
          setTrackerModalState({ open: true, editing: tracker })
        }
        onReorderTrackers={(orderedIds) => {
          reorderTrackers(orderedIds);
        }}
        onEndTrackerToday={async (tracker) => {
          const todayStr = getTodayString();
          await updateTracker(closeTrackerOnDate(tracker, todayStr));
        }}
        onDeleteTracker={async (id) => {
          await deleteTracker(id);
        }}
      />

      <main
        className={`flex-1 h-full ${
          data.settings.activePage === 'today' ||
          data.settings.activePage === 'dashboard' ||
          data.settings.activePage === 'settings'
            ? 'p-5 overflow-hidden flex flex-col'
            : 'p-6 overflow-y-auto'
        }`}
      >
        <ErrorBoundary onReset={() => handleSelectPage('dashboard')}>
        <div
          key={`${data.settings.activePage}:${data.settings.activePage === 'tracker' ? activeTracker?.id ?? '' : ''}`}
          className={`animate-page-in ${
            data.settings.activePage === 'today' ||
            data.settings.activePage === 'dashboard' ||
            data.settings.activePage === 'settings'
              ? 'flex-1 min-h-0 flex flex-col'
              : ''
          }`}
        >
          {data.settings.activePage === 'dashboard' && (
            <DashboardView
              data={data}
              isDark={isDark}
              onOpenTracker={(id) => handleSelectPage('tracker', id)}
              onOpenDayDrawer={(date) => setDayDrawerDate(date)}
              onQuickLogToday={(tracker) => handleQuickLog(tracker, getTodayString())}
              onOpenEntryModal={(tracker, date) =>
                setEntryModalState({ tracker, date })
              }
              onAddDayTask={(date) =>
                setDayTaskModalState({ open: true, initialDate: date })
              }
              onEditDayTask={(task) =>
                setDayTaskModalState({
                  open: true,
                  initialDate: task.date,
                  editing: task
                })
              }
              onToggleDayTask={handleToggleDayTask}
            />
          )}

          {data.settings.activePage === 'today' && (
            <TodayTimelineView
              data={data}
              selectedDate={scheduleDate}
              highlightedDate={highlightedDate}
              onClearHighlight={() => setHighlightedDate(null)}
              onChangeDate={setScheduleDate}
              onAddDayTask={(date, startTime, endTime) =>
                setDayTaskModalState({
                  open: true,
                  initialDate: date,
                  initialStartTime: startTime,
                  initialEndTime: endTime
                })
              }
              onEditDayTask={(task) =>
                setDayTaskModalState({
                  open: true,
                  initialDate: task.date,
                  editing: task
                })
              }
              onToggleDayTask={handleToggleDayTask}
              onCreateDayTask={async (input) => {
                await createDayTask(input);
              }}
              onUpdateDayTask={async (task) => {
                await updateDayTask(task);
              }}
              onDeleteDayTask={async (taskId) => {
                await deleteDayTask(taskId);
              }}
              onUpsertEntry={async (trackerId, date, value, note) => {
                await upsertEntry({ trackerId, date, value, note });
              }}
              onOpenEntryModal={(tracker, date) =>
                setEntryModalState({ tracker, date })
              }
            />
          )}

          {data.settings.activePage === 'calendar' && (
            <OverallCalendarView
              data={data}
              onOpenDayDrawer={(date) => setDayDrawerDate(date)}
              onOpenDaySchedule={(date) => {
                setScheduleDate(date);
                setHighlightedDate(date);
                handleSelectPage('today');
              }}
              onUpsertEntry={async (trackerId, date, value, note) => {
                await upsertEntry({ trackerId, date, value, note });
              }}
              onOpenFullEntry={(tracker, date) =>
                setEntryModalState({ tracker, date })
              }
              onAddDayTask={(date) =>
                setDayTaskModalState({ open: true, initialDate: date })
              }
              onEditDayTask={(task) =>
                setDayTaskModalState({
                  open: true,
                  initialDate: task.date,
                  editing: task
                })
              }
              onToggleDayTask={handleToggleDayTask}
              onToggleShowDots={() =>
                updateSettings({
                  showCalendarDots: !(data.settings.showCalendarDots ?? true)
                })
              }
              onOpenBreaks={() => {
                setSettingsInitialTab('breaks');
                handleSelectPage('settings');
              }}
              onImportIcs={handleOpenIcsImport}
            />
          )}

          {data.settings.activePage === 'settings' && (
            <SettingsModal
              settings={data.settings}
              trackers={data.trackers}
              breaks={data.breaks ?? []}
              customHolidays={data.customHolidays ?? []}
              appInfo={appInfo}
              initialTab={settingsInitialTab}
              onClose={() => handleSelectPage('dashboard')}
              onUpdateSettings={async (partial) => {
                await updateSettings(partial);
              }}
              onResumeTracker={async (tracker) => {
                const todayStr = getTodayString();
                await updateTracker(resumeTrackerOnDate(tracker, todayStr, null));
              }}
              onViewTracker={(id) => {
                handleSelectPage('tracker', id);
              }}
              onDeleteTracker={async (id) => {
                await deleteTracker(id);
              }}
              onAddBreak={() => setBreakModalState({ open: true })}
              onEditBreak={(bp) => setBreakModalState({ open: true, editing: bp })}
              onDeleteBreak={async (id) => {
                await deleteBreak(id);
              }}
              onCreateCustomHoliday={async (input) => {
                await createCustomHoliday(input);
              }}
              onDeleteCustomHoliday={async (id) => {
                await deleteCustomHoliday(id);
              }}
              onImportIcs={handleOpenIcsImport}
              onDataImported={reloadData}
            />
          )}

          {data.settings.activePage === 'tracker' && activeTracker && (
            <TrackerDetailView
              tracker={activeTracker}
              entries={data.entries}
              weekStart={data.settings.weekStart}
              viewMode={data.settings.defaultView}
              isDark={isDark}
              onChangeViewMode={(mode) => updateSettings({ defaultView: mode })}
              onEditTracker={(tracker) =>
                setTrackerModalState({ open: true, editing: tracker })
              }
              onSelectDate={(tracker, date) =>
                setEntryModalState({ tracker, date })
              }
              onQuickIncrement={(tracker, date) => handleQuickLog(tracker, date)}
            />
          )}
        </div>
        </ErrorBoundary>
      </main>

      {/* Modals & Drawers */}
      {entryModalState && (
        <EntryModal
          tracker={entryModalState.tracker}
          date={entryModalState.date}
          isDark={isDark}
          entry={
            data.entries[
              entryKey(entryModalState.tracker.id, entryModalState.date)
            ]
          }
          onClose={() => setEntryModalState(null)}
          onSave={async (value, note) => {
            await upsertEntry({
              trackerId: entryModalState.tracker.id,
              date: entryModalState.date,
              value,
              note
            });
          }}
          onDelete={async () => {
            await deleteEntry(entryModalState.tracker.id, entryModalState.date);
          }}
        />
      )}

      {dayDrawerDate && (
        <DayDetailDrawer
          date={dayDrawerDate}
          data={data}
          onClose={() => setDayDrawerDate(null)}
          onUpsert={async (trackerId, date, value, note) => {
            await upsertEntry({ trackerId, date, value, note });
          }}
          onOpenFullEntry={(tracker, date) => {
            setDayDrawerDate(null);
            setEntryModalState({ tracker, date });
          }}
          onAddDayTask={(date) => {
            setDayTaskModalState({ open: true, initialDate: date });
          }}
          onEditDayTask={(task) => {
            setDayTaskModalState({
              open: true,
              initialDate: task.date,
              editing: task
            });
          }}
          onToggleDayTask={async (task) => {
            await updateDayTask({ ...task, completed: !task.completed });
          }}
        />
      )}

      {dayTaskModalState.open && (
        <DayTaskModal
          task={dayTaskModalState.editing}
          trackers={data.trackers.filter(
            (tr) =>
              !tr.archived &&
              (!isTrackerEnded(tr, getTodayString()) ||
                tr.id === dayTaskModalState.editing?.trackerId)
          )}
          existingDayTasks={data.dayTasks ?? []}
          initialDate={dayTaskModalState.initialDate}
          initialStartTime={dayTaskModalState.initialStartTime}
          initialEndTime={dayTaskModalState.initialEndTime}
          defaultPalette={data.profile.accentColor}
          onClose={() =>
            setDayTaskModalState({ open: false, initialDate: getTodayString() })
          }
          onSave={async (payload, existing, options) => {
            if (options?.repeatOnTrackerDays && payload.trackerId) {
              const targetTracker = data.trackers.find(
                (tr) => tr.id === payload.trackerId
              );
              if (targetTracker) {
                const repeatDates = getTrackerRepeatDates(
                  targetTracker,
                  payload.date,
                  options.repeatUntil
                );
                if (existing && repeatDates.includes(payload.date)) {
                  await updateDayTask({ ...existing, ...payload });
                }
                const batchInputs = repeatDates
                  .filter((d) => !(existing && d === payload.date))
                  .map((d) => ({
                    ...payload,
                    date: d,
                    completed: d === payload.date ? payload.completed : false
                  }));
                if (batchInputs.length > 0) {
                  await upsertDayTasksBatch(batchInputs);
                }
                return;
              }
            }

            if (options?.removeFutureRepeats && payload.trackerId) {
              const toDeleteIds = (data.dayTasks ?? [])
                .filter(
                  (dt) =>
                    dt.trackerId === payload.trackerId &&
                    dt.id !== existing?.id &&
                    dt.date > payload.date &&
                    !dt.completed &&
                    (data.entries[entryKey(payload.trackerId!, dt.date)]?.value ?? 0) <= 0
                )
                .map((dt) => dt.id);
              if (toDeleteIds.length > 0) {
                await deleteDayTasksBatch(toDeleteIds);
              }
            }

            if (existing) {
              await updateDayTask({
                ...existing,
                ...payload
              });
            } else {
              await createDayTask(payload);
            }
          }}
          onDelete={async (id) => {
            await deleteDayTask(id);
          }}
        />
      )}

      {trackerModalState.open && (
        <TrackerModal
          tracker={trackerModalState.editing}
          earliestEntryDate={(() => {
            const editing = trackerModalState.editing;
            if (!editing) return null;
            const prefix = `${editing.id}:`;
            let earliest: string | null = null;
            for (const [k, entry] of Object.entries(data.entries)) {
              if (k.startsWith(prefix) && entry.value > 0) {
                if (!earliest || entry.date < earliest) earliest = entry.date;
              }
            }
            return earliest;
          })()}
          weekStart={data.settings.weekStart}
          isDark={isDark}
          onClose={() => setTrackerModalState({ open: false })}
          onSave={async (payload, existingId) => {
            if (existingId && trackerModalState.editing) {
              await updateTracker({
                ...trackerModalState.editing,
                ...payload
              });
            } else {
              const next = await createTracker(payload);
              await updateSettings({
                activePage: 'tracker',
                activeTrackerId: next.settings.activeTrackerId
              });
            }
          }}
        />
      )}

      {profileModalOpen && (
        <ProfileModal
          profile={data.profile}
          onClose={() => setProfileModalOpen(false)}
          onSave={async (partial) => {
            await updateProfile(partial);
          }}
        />
      )}

      <AiChatWidget
        open={aiModalOpen}
        onToggleOpen={() => setAiModalOpen((v) => !v)}
        onClose={() => setAiModalOpen(false)}
        data={data}
        aiContext={{
          activePage: data.settings.activePage,
          selectedDate: scheduleDate,
          activeTrackerId:
            data.settings.activePage === 'tracker'
              ? activeTracker?.id
              : undefined
        }}
        onOpenAiSettings={() => {
          setSettingsInitialTab('ai');
          handleSelectPage('settings');
        }}
        onNavigate={(page, opts) => {
          if (opts?.selectedDate) {
            setScheduleDate(opts.selectedDate);
          }
          handleSelectPage(page, opts?.trackerId);
        }}
        onApplyActions={async (actions) => {
          return await applyAiPlan(actions);
        }}
        onUndoLastApply={async () => {
          return await undoAiPlan();
        }}
      />

      {icsImportPayload && (
        <IcsImportModal
          payload={icsImportPayload}
          defaultPalette="sky"
          onClose={() => setIcsImportPayload(null)}
          onImport={async (inputs) => {
            await upsertDayTasksBatch(inputs);
          }}
        />
      )}

      {activeTaskNotif && (
        <TaskNotificationBanner
          payload={activeTaskNotif}
          onDismiss={() => {
            stopNotificationSound();
            setActiveTaskNotif(null);
          }}
          onStopSound={() => stopNotificationSound()}
          onSnooze={(minutes) => {
            stopNotificationSound();
            window.api.snoozeTaskNotification?.(activeTaskNotif.taskId, minutes);
            setActiveTaskNotif(null);
          }}
          onMarkDone={async () => {
            stopNotificationSound();
            const task = (data.dayTasks ?? []).find(
              (dt) => dt.id === activeTaskNotif.taskId
            );
            setActiveTaskNotif(null);
            if (task && !task.completed) {
              await handleToggleDayTask(task);
            }
          }}
        />
      )}

      {icsError && (
        <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-[70] px-4 py-2.5 rounded-xl text-xs font-semibold bg-rose-500 text-white shadow-lg animate-toast-in">
          {icsError}
        </div>
      )}

      {breakModalState.open && (
        <BreakModal
          breakPeriod={breakModalState.editing}
          trackers={data.trackers}
          dayTasks={data.dayTasks ?? []}
          entries={data.entries}
          onClose={() => setBreakModalState({ open: false })}
          onSave={async (payload, existing) => {
            if (existing) {
              await updateBreak({ ...existing, ...payload });
            } else {
              await createBreak(payload);
            }
          }}
          onDelete={async (id) => {
            await deleteBreak(id);
          }}
        />
      )}
    </div>
  );
}
