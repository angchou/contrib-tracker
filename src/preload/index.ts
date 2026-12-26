import { contextBridge, ipcRenderer } from 'electron';
import type {
  AppData,
  ElectronApi,
  TaskNotificationPayload,
  UpdateStatus
} from '../shared/types';

const api: ElectronApi = {
  getData: () => ipcRenderer.invoke('app:getData'),
  getAppInfo: () => ipcRenderer.invoke('app:getAppInfo'),
  updateProfile: (partial) => ipcRenderer.invoke('app:updateProfile', partial),
  updateSettings: (partial) => ipcRenderer.invoke('app:updateSettings', partial),
  createTracker: (input) => ipcRenderer.invoke('app:createTracker', input),
  updateTracker: (tracker) => ipcRenderer.invoke('app:updateTracker', tracker),
  deleteTracker: (trackerId) => ipcRenderer.invoke('app:deleteTracker', trackerId),
  reorderTrackers: (orderedIds) => ipcRenderer.invoke('app:reorderTrackers', orderedIds),
  upsertEntry: (input) => ipcRenderer.invoke('app:upsertEntry', input),
  deleteEntry: (trackerId, date) => ipcRenderer.invoke('app:deleteEntry', trackerId, date),
  createDayTask: (input) => ipcRenderer.invoke('app:createDayTask', input),
  upsertDayTasksBatch: (inputs) => ipcRenderer.invoke('app:upsertDayTasksBatch', inputs),
  updateDayTask: (task) => ipcRenderer.invoke('app:updateDayTask', task),
  deleteDayTask: (taskId) => ipcRenderer.invoke('app:deleteDayTask', taskId),
  deleteDayTasksBatch: (taskIds) => ipcRenderer.invoke('app:deleteDayTasksBatch', taskIds),
  createBreak: (input) => ipcRenderer.invoke('app:createBreak', input),
  updateBreak: (bp) => ipcRenderer.invoke('app:updateBreak', bp),
  deleteBreak: (breakId) => ipcRenderer.invoke('app:deleteBreak', breakId),
  createCustomHoliday: (input) => ipcRenderer.invoke('app:createCustomHoliday', input),
  updateCustomHoliday: (hol) => ipcRenderer.invoke('app:updateCustomHoliday', hol),
  deleteCustomHoliday: (holidayId) => ipcRenderer.invoke('app:deleteCustomHoliday', holidayId),
  getAiKeyStatus: () => ipcRenderer.invoke('app:getAiKeyStatus'),
  setAiApiKey: (apiKey) => ipcRenderer.invoke('app:setAiApiKey', apiKey),
  aiTestConnection: () => ipcRenderer.invoke('app:aiTestConnection'),
  aiPlan: (prompt, context) => ipcRenderer.invoke('app:aiPlan', prompt, context),
  aiApplyPlan: (actions) => ipcRenderer.invoke('app:aiApplyPlan', actions),
  aiUndoLastApply: () => ipcRenderer.invoke('app:aiUndoLastApply'),
  pickAvatarImage: () => ipcRenderer.invoke('app:pickAvatarImage'),
  exportJson: () => ipcRenderer.invoke('app:exportJson'),
  importJson: (mode) => ipcRenderer.invoke('app:importJson', mode),
  exportCsv: (trackerId) => ipcRenderer.invoke('app:exportCsv', trackerId),
  pickIcsFile: () => ipcRenderer.invoke('app:pickIcsFile'),
  openDataFolder: () => ipcRenderer.invoke('app:openDataFolder'),
  pickCustomSoundFile: () => ipcRenderer.invoke('app:pickCustomSoundFile'),
  readCustomSoundFile: (filePath) =>
    ipcRenderer.invoke('app:readCustomSoundFile', filePath),
  clearCustomSoundFile: (filePath) =>
    ipcRenderer.invoke('app:clearCustomSoundFile', filePath),
  snoozeTaskNotification: (taskId, minutes) =>
    ipcRenderer.invoke('app:snoozeTaskNotification', taskId, minutes),
  getUpdateStatus: () => ipcRenderer.invoke('app:getUpdateStatus'),
  checkForUpdates: () => ipcRenderer.invoke('app:checkForUpdates'),
  installUpdate: () => ipcRenderer.invoke('app:installUpdate'),
  openReleasesPage: () => ipcRenderer.invoke('app:openReleasesPage'),
  onUpdateStatus: (callback: (status: UpdateStatus) => void) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      status: UpdateStatus
    ) => {
      callback(status);
    };
    ipcRenderer.on('app:updateStatus', listener);
    return () => {
      ipcRenderer.removeListener('app:updateStatus', listener);
    };
  },
  onTaskNotification: (
    callback: (payload: TaskNotificationPayload) => void
  ) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      payload: TaskNotificationPayload
    ) => {
      callback(payload);
    };
    ipcRenderer.on('app:taskNotification', listener);
    return () => {
      ipcRenderer.removeListener('app:taskNotification', listener);
    };
  },
  onDataChanged: (callback: (data: AppData) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, data: AppData) => {
      callback(data);
    };
    ipcRenderer.on('app:dataChanged', listener);
    return () => {
      ipcRenderer.removeListener('app:dataChanged', listener);
    };
  }
};

contextBridge.exposeInMainWorld('api', api);
