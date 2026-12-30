import path from 'path';
import { app, BrowserWindow, nativeImage } from 'electron';
import { FocusOverlayManager } from './focusOverlay';
import { registerIpcHandlers } from './ipc';
import { ReminderManager } from './reminder';
import { LocalJsonStore } from './store';
import { TrayManager } from './tray';
import { AppUpdater } from './updater';

app.setName('ContribTracker');

// Required on Windows 10/11 for native toast notifications
if (process.platform === 'win32') {
  app.setAppUserModelId('com.local.contribtracker');
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
}

let mainWindow: BrowserWindow | null = null;
let isQuitting = false;
let store: LocalJsonStore;
let tray: TrayManager;
let reminder: ReminderManager;
let updater: AppUpdater;
let focusOverlay: FocusOverlayManager;

function detectPortableDir(): string | null {
  if (process.env.PORTABLE_EXECUTABLE_DIR) {
    return process.env.PORTABLE_EXECUTABLE_DIR;
  }
  if (process.env.APPIMAGE) {
    return path.dirname(process.env.APPIMAGE);
  }
  if (app.isPackaged) {
    return path.dirname(app.getPath('exe'));
  }
  return path.join(app.getAppPath(), 'local-portable-data');
}

function showMainWindow(): void {
  if (!mainWindow) {
    createWindow();
    return;
  }
  if (mainWindow.isMinimized()) {
    mainWindow.restore();
  }
  mainWindow.show();
  mainWindow.focus();
}

function broadcastDataChanged(): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('app:dataChanged', store.getData());
  }
}

function createWindow(): void {
  const iconPath = app.isPackaged
    ? path.join(process.resourcesPath, 'icon.png')
    : path.join(app.getAppPath(), 'resources', 'icon.png');

  const icon = nativeImage.createFromPath(iconPath);

  mainWindow = new BrowserWindow({
    width: 1240,
    height: 820,
    minWidth: 960,
    minHeight: 640,
    show: false,
    autoHideMenuBar: true,
    icon: icon.isEmpty() ? undefined : icon,
    title: 'ContribTracker',
    backgroundColor: '#10151C',
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  mainWindow.webContents.on('did-finish-load', () => {
    const zoom = store.getData().settings.zoom ?? 100;
    mainWindow?.webContents.setZoomFactor(zoom / 100);
  });

  mainWindow.on('ready-to-show', () => {
    const zoom = store.getData().settings.zoom ?? 100;
    mainWindow?.webContents.setZoomFactor(zoom / 100);
    mainWindow?.show();
  });

  mainWindow.on('close', (event) => {
    const minimizeToTray = store.getData().settings.reminder.minimizeToTray;
    if (!isQuitting && minimizeToTray) {
      event.preventDefault();
      mainWindow?.hide();
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  if (process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL']);
  } else {
    mainWindow.loadFile(path.join(__dirname, '../renderer/index.html'));
  }
}

app.on('second-instance', () => {
  showMainWindow();
});

app.whenReady().then(() => {
  const defaultLanguage = 'en';

  store = new LocalJsonStore({
    userDataDir: app.getPath('userData'),
    portableDir: detectPortableDir(),
    defaultLanguage
  });

  reminder = new ReminderManager(
    store,
    () => showMainWindow(),
    (payload) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('app:taskNotification', payload);
      }
    }
  );
  tray = new TrayManager({
    store,
    onShowWindow: () => showMainWindow(),
    onDataUpdated: () => broadcastDataChanged(),
    getFocusStatus: () => {
      const snap = focusOverlay?.getSnapshot();
      if (!snap || !snap.active) return null;
      return {
        running: snap.running,
        overlayVisible: focusOverlay.isOverlayVisible(),
        title: snap.title
      };
    },
    onToggleFocusOverlay: () => {
      if (!focusOverlay) return;
      if (focusOverlay.isOverlayVisible()) {
        focusOverlay.handleAction({ type: 'hide' });
      } else {
        focusOverlay.show(false);
      }
    },
    onOpenFocusFull: () => {
      focusOverlay?.handleAction({ type: 'expand' });
    },
    onQuit: () => {
      isQuitting = true;
      app.quit();
    }
  });

  focusOverlay = new FocusOverlayManager({
    getMainWindow: () => mainWindow,
    onShowMainWindow: () => showMainWindow(),
    onStateChanged: () => tray?.refreshMenu()
  });

  updater = new AppUpdater(() => mainWindow);

  registerIpcHandlers({
    store,
    tray,
    updater,
    reminder,
    focusOverlay,
    getWindow: () => mainWindow
  });

  createWindow();
  tray.init();
  reminder.start();
  updater.init();

  app.on('activate', () => {
    showMainWindow();
  });
});

app.on('before-quit', () => {
  isQuitting = true;
  reminder?.stop();
  focusOverlay?.destroy();
  tray?.destroy();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin' && isQuitting) {
    app.quit();
  }
});
