import fs from 'node:fs';
import path from 'node:path';
import { app, dialog, ipcMain, shell } from 'electron';
import type { BrowserWindow } from 'electron';
import type {
  AiPlannedAction,
  AiPromptContext,
  AppData,
  AppRuntimeInfo,
  AppSettings,
  BreakPeriod,
  CompletedWorkLog,
  CustomHoliday,
  DayTask,
  FocusOverlayAction,
  FocusOverlaySnapshot,
  FocusSessionRecord,
  StoredTemplatePack,
  Tracker,
  UserProfile
} from '../shared/types';
import { applyAiActionsToStore } from './aiApply';
import type { FocusOverlayManager } from './focusOverlay';
import {
  generateAiPlan,
  getAiKeyStatus,
  saveAiApiKey,
  testAiConnection
} from './aiService';
import {
  exportCsvDialog,
  exportJsonDialog,
  importJsonDialog,
  pickAndParseIcsDialog,
  pickAvatarImageDialog
} from './exportImport';
import type { ReminderManager } from './reminder';
import type { LocalJsonStore } from './store';
import type { TrayManager } from './tray';
import type { AppUpdater } from './updater';

export function registerIpcHandlers(deps: {
  store: LocalJsonStore;
  tray: TrayManager;
  updater: AppUpdater;
  reminder: ReminderManager;
  focusOverlay: FocusOverlayManager;
  getWindow: () => BrowserWindow | null;
}): void {
  const { store, tray, updater, reminder, focusOverlay, getWindow } = deps;
  let lastAiSnapshot: AppData | null = null;

  const syncAfterMutation = () => {
    tray.refreshMenu();
  };

  ipcMain.handle('app:getData', () => store.getData());

  ipcMain.handle('app:getAppInfo', (): AppRuntimeInfo => ({
    version: app.getVersion(),
    platform: process.platform,
    dataFilePath: store.getDataFilePath(),
    dataDirPath: store.getDataDir(),
    isPortableDetected: store.isPortableDetected(),
    portableDir: store.getPortableDir()
  }));

  ipcMain.handle('app:updateProfile', (_e, partial: Partial<UserProfile>) => {
    return store.updateProfile(partial);
  });

  ipcMain.handle('app:updateSettings', (_e, partial: Partial<AppSettings>) => {
    const next = store.updateSettings(partial);
    if (partial.zoom) {
      const win = getWindow();
      if (win && !win.isDestroyed()) {
        win.webContents.setZoomFactor(next.settings.zoom / 100);
      }
    }
    syncAfterMutation();
    return next;
  });

  ipcMain.handle('app:createTracker', (_e, input: Omit<Tracker, 'id' | 'createdAt'>) => {
    const next = store.createTracker(input);
    syncAfterMutation();
    return next;
  });

  ipcMain.handle('app:updateTracker', (_e, tracker: Tracker) => {
    const next = store.updateTracker(tracker);
    syncAfterMutation();
    return next;
  });

  ipcMain.handle('app:deleteTracker', (_e, trackerId: string) => {
    const next = store.deleteTracker(trackerId);
    syncAfterMutation();
    return next;
  });

  ipcMain.handle('app:reorderTrackers', (_e, orderedIds: string[]) => {
    const next = store.reorderTrackers(orderedIds);
    syncAfterMutation();
    return next;
  });

  ipcMain.handle(
    'app:upsertEntry',
    (_e, input: { trackerId: string; date: string; value: number; note?: string }) => {
      const next = store.upsertEntry(input);
      syncAfterMutation();
      return next;
    }
  );

  ipcMain.handle('app:deleteEntry', (_e, trackerId: string, date: string) => {
    const next = store.deleteEntry(trackerId, date);
    syncAfterMutation();
    return next;
  });

  ipcMain.handle(
    'app:createDayTask',
    (_e, input: Omit<DayTask, 'id' | 'createdAt' | 'updatedAt'>) => {
      const next = store.createDayTask(input);
      syncAfterMutation();
      return next;
    }
  );

  ipcMain.handle(
    'app:upsertDayTasksBatch',
    (_e, inputs: Array<Omit<DayTask, 'id' | 'createdAt' | 'updatedAt'>>) => {
      const next = store.upsertDayTasksBatch(inputs);
      syncAfterMutation();
      return next;
    }
  );

  ipcMain.handle('app:updateDayTask', (_e, task: DayTask) => {
    const next = store.updateDayTask(task);
    syncAfterMutation();
    return next;
  });

  ipcMain.handle('app:deleteDayTask', (_e, taskId: string) => {
    const next = store.deleteDayTask(taskId);
    syncAfterMutation();
    return next;
  });

  ipcMain.handle('app:deleteDayTasksBatch', (_e, taskIds: string[]) => {
    const next = store.deleteDayTasksBatch(taskIds);
    syncAfterMutation();
    return next;
  });

  ipcMain.handle(
    'app:createBreak',
    (_e, input: Omit<BreakPeriod, 'id' | 'createdAt' | 'updatedAt'>) => {
      const next = store.createBreak(input);
      syncAfterMutation();
      return next;
    }
  );

  ipcMain.handle('app:updateBreak', (_e, bp: BreakPeriod) => {
    const next = store.updateBreak(bp);
    syncAfterMutation();
    return next;
  });

  ipcMain.handle('app:deleteBreak', (_e, breakId: string) => {
    const next = store.deleteBreak(breakId);
    syncAfterMutation();
    return next;
  });

  ipcMain.handle(
    'app:createCustomHoliday',
    (_e, input: Omit<CustomHoliday, 'id' | 'createdAt' | 'updatedAt'>) => {
      return store.createCustomHoliday(input);
    }
  );

  ipcMain.handle('app:updateCustomHoliday', (_e, hol: CustomHoliday) => {
    return store.updateCustomHoliday(hol);
  });

  ipcMain.handle('app:deleteCustomHoliday', (_e, holidayId: string) => {
    return store.deleteCustomHoliday(holidayId);
  });

  ipcMain.handle(
    'app:createFocusSession',
    (_e, input: Omit<FocusSessionRecord, 'id'>) => {
      return store.createFocusSession(input);
    }
  );

  ipcMain.handle('app:deleteFocusSession', (_e, sessionId: string) => {
    return store.deleteFocusSession(sessionId);
  });

  ipcMain.handle(
    'app:createCompletedWorkLog',
    (_e, input: Omit<CompletedWorkLog, 'id' | 'completedAt'>) => {
      return store.createCompletedWorkLog(input);
    }
  );

  ipcMain.handle('app:deleteCompletedWorkLog', (_e, logId: string) => {
    return store.deleteCompletedWorkLog(logId);
  });

  ipcMain.handle(
    'app:createTemplatePack',
    (_e, input: Omit<StoredTemplatePack, 'id' | 'createdAt'>) => {
      return store.createTemplatePack(input);
    }
  );

  ipcMain.handle('app:deleteTemplatePack', (_e, packId: string) => {
    return store.deleteTemplatePack(packId);
  });

  ipcMain.handle('app:restoreStarterTemplatePacks', () => {
    return store.restoreStarterTemplatePacks();
  });

  ipcMain.handle('focus:syncOverlay', (_e, snapshot: FocusOverlaySnapshot) => {
    focusOverlay.sync(snapshot);
  });

  ipcMain.handle('focus:showOverlay', (_e, minimizeMain?: boolean) => {
    focusOverlay.show(Boolean(minimizeMain));
  });

  ipcMain.handle('focus:hideOverlay', () => {
    focusOverlay.hide();
  });

  ipcMain.handle('focus:overlayAction', (_e, action: FocusOverlayAction) => {
    focusOverlay.handleAction(action);
  });

  ipcMain.handle('focus:getOverlaySnapshot', () => {
    return focusOverlay.getSnapshot();
  });

  ipcMain.handle('app:getAiKeyStatus', () => {
    return getAiKeyStatus(store.getDataDir());
  });

  ipcMain.handle('app:setAiApiKey', (_e, apiKey: string) => {
    try {
      const status = saveAiApiKey(store.getDataDir(), apiKey);
      return { ok: true, data: status };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to save API key'
      };
    }
  });

  ipcMain.handle('app:aiTestConnection', async () => {
    try {
      const data = store.getData();
      const reply = await testAiConnection(data.settings.ai, store.getDataDir());
      return { ok: true, data: reply };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Connection failed'
      };
    }
  });

  ipcMain.handle(
    'app:aiPlan',
    async (_e, prompt: string, context?: AiPromptContext) => {
      try {
        const data = store.getData();
        const plan = await generateAiPlan(
          data,
          store.getDataDir(),
          prompt,
          context
        );
        return { ok: true, data: plan };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'AI planning failed'
        };
      }
    }
  );

  ipcMain.handle('app:aiApplyPlan', (_e, actions: AiPlannedAction[]) => {
    try {
      lastAiSnapshot = store.getData();
      const next = applyAiActionsToStore(store, actions);
      const win = getWindow();
      if (win && !win.isDestroyed()) {
        win.webContents.setZoomFactor((next.settings.zoom ?? 100) / 100);
      }
      syncAfterMutation();
      return { ok: true, data: next };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to apply plan'
      };
    }
  });

  ipcMain.handle('app:aiUndoLastApply', () => {
    if (!lastAiSnapshot) {
      return { ok: false, error: 'No previous AI action to undo' };
    }
    try {
      const restored = store.restoreSnapshot(lastAiSnapshot);
      lastAiSnapshot = null;
      const win = getWindow();
      if (win && !win.isDestroyed()) {
        win.webContents.setZoomFactor((restored.settings.zoom ?? 100) / 100);
      }
      syncAfterMutation();
      return { ok: true, data: restored };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Undo failed'
      };
    }
  });

  ipcMain.handle('app:pickAvatarImage', () => {
    const isVi = store.getData().settings.language === 'vi';
    return pickAvatarImageDialog(getWindow(), isVi);
  });

  ipcMain.handle('app:exportJson', () => exportJsonDialog(getWindow(), store));

  ipcMain.handle('app:importJson', async (_e, mode: 'merge' | 'replace') => {
    const result = await importJsonDialog(getWindow(), store, mode);
    if (result.ok) {
      syncAfterMutation();
    }
    return result;
  });

  ipcMain.handle('app:exportCsv', (_e, trackerId: string | 'all') =>
    exportCsvDialog(getWindow(), store, trackerId)
  );

  ipcMain.handle('app:pickIcsFile', () =>
    pickAndParseIcsDialog(getWindow(), store)
  );

  ipcMain.handle('app:openDataFolder', async () => {
    const err = await shell.openPath(store.getDataDir());
    return { ok: !err, error: err || undefined };
  });

  ipcMain.handle('app:pickCustomSoundFile', async () => {
    const win = getWindow();
    const isVi = store.getData().settings.language === 'vi';
    const res = await dialog.showOpenDialog(win ?? undefined!, {
      title: isVi ? 'Chọn file âm thanh thông báo' : 'Choose Notification Audio',
      properties: ['openFile'],
      filters: [
        {
          name: isVi ? 'Âm thanh (MP3, WAV, OGG, M4A)' : 'Audio Files',
          extensions: ['mp3', 'wav', 'ogg', 'm4a']
        }
      ]
    });
    if (res.canceled || res.filePaths.length === 0) {
      return { ok: false, canceled: true };
    }
    const srcPath = res.filePaths[0];
    try {
      const stat = fs.statSync(srcPath);
      if (stat.size > 15 * 1024 * 1024) {
        return {
          ok: false,
          error: isVi
            ? 'File âm thanh vượt quá 15MB.'
            : 'Audio file exceeds 15MB limit.'
        };
      }
      const soundsDir = path.join(store.getDataDir(), 'sounds');
      fs.mkdirSync(soundsDir, { recursive: true });
      const ext = path.extname(srcPath).toLowerCase() || '.mp3';
      const origName = path.basename(srcPath);
      const destFile = `custom-notification-${Date.now()}${ext}`;
      fs.copyFileSync(srcPath, path.join(soundsDir, destFile));
      return { ok: true, data: { filePath: destFile, fileName: origName } };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to copy audio file'
      };
    }
  });

  ipcMain.handle('app:readCustomSoundFile', async (_e, fileName: string) => {
    if (!fileName || fileName.includes('/') || fileName.includes('\\') || fileName.includes('..')) {
      return { ok: false, error: 'Invalid sound filename' };
    }
    try {
      const fullPath = path.join(store.getDataDir(), 'sounds', fileName);
      if (!fs.existsSync(fullPath)) {
        return { ok: false, error: 'Sound file not found' };
      }
      const buf = fs.readFileSync(fullPath);
      const ext = path.extname(fileName).toLowerCase();
      const mime =
        ext === '.wav'
          ? 'audio/wav'
          : ext === '.ogg'
          ? 'audio/ogg'
          : ext === '.m4a'
          ? 'audio/mp4'
          : 'audio/mpeg';
      return { ok: true, data: `data:${mime};base64,${buf.toString('base64')}` };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to read audio file'
      };
    }
  });

  ipcMain.handle('app:clearCustomSoundFile', async (_e, fileName?: string) => {
    if (fileName && !fileName.includes('/') && !fileName.includes('\\') && !fileName.includes('..')) {
      const fullPath = path.join(store.getDataDir(), 'sounds', fileName);
      try {
        if (fs.existsSync(fullPath)) fs.unlinkSync(fullPath);
      } catch {
        // Ignore cleanup errors
      }
    }
    return { ok: true };
  });

  ipcMain.handle(
    'app:snoozeTaskNotification',
    (_e, taskId: string, minutes: number) => {
      reminder.snoozeTask(taskId, minutes);
    }
  );

  ipcMain.handle('app:getUpdateStatus', () => updater.getStatus());
  ipcMain.handle('app:checkForUpdates', () => updater.checkForUpdates());
  ipcMain.handle('app:installUpdate', () => {
    updater.quitAndInstall();
  });
  ipcMain.handle('app:openReleasesPage', () => updater.openReleasesPage());
}
