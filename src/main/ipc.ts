import { app, ipcMain, shell } from 'electron';
import type { BrowserWindow } from 'electron';
import type {
  AiPlannedAction,
  AiPromptContext,
  AppData,
  AppRuntimeInfo,
  AppSettings,
  BreakPeriod,
  DayTask,
  Tracker,
  UserProfile
} from '../shared/types';
import { applyAiActionsToStore } from './aiApply';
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
import type { LocalJsonStore } from './store';
import type { TrayManager } from './tray';
import type { AppUpdater } from './updater';

export function registerIpcHandlers(deps: {
  store: LocalJsonStore;
  tray: TrayManager;
  updater: AppUpdater;
  getWindow: () => BrowserWindow | null;
}): void {
  const { store, tray, updater, getWindow } = deps;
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

  ipcMain.handle('app:getUpdateStatus', () => updater.getStatus());
  ipcMain.handle('app:checkForUpdates', () => updater.checkForUpdates());
  ipcMain.handle('app:installUpdate', () => {
    updater.quitAndInstall();
  });
  ipcMain.handle('app:openReleasesPage', () => updater.openReleasesPage());
}
