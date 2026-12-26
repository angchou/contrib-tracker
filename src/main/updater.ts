import { app, shell } from 'electron';
import type { BrowserWindow } from 'electron';
import { autoUpdater } from 'electron-updater';
import type { UpdateStatus } from '../shared/types';

export const GITHUB_RELEASES_URL =
  'https://github.com/angchou/contrib-tracker/releases/latest';

export class AppUpdater {
  private status: UpdateStatus = {
    state: 'idle',
    currentVersion: app.getVersion()
  };
  private getWindow: () => BrowserWindow | null;
  private initialized = false;

  constructor(getWindow: () => BrowserWindow | null) {
    this.getWindow = getWindow;
  }

  public getStatus(): UpdateStatus {
    return { ...this.status };
  }

  private emit(next: Partial<UpdateStatus>): void {
    this.status = {
      ...this.status,
      ...next,
      currentVersion: app.getVersion()
    };
    const win = this.getWindow();
    if (win && !win.isDestroyed()) {
      win.webContents.send('app:updateStatus', this.getStatus());
    }
  }

  public init(): void {
    if (this.initialized || !app.isPackaged) return;
    this.initialized = true;

    autoUpdater.autoDownload = true;
    autoUpdater.autoInstallOnAppQuit = true;

    autoUpdater.on('checking-for-update', () => {
      this.emit({ state: 'checking', message: undefined, progress: undefined });
    });

    autoUpdater.on('update-available', (info) => {
      this.emit({
        state: 'available',
        latestVersion: info.version,
        progress: 0,
        message: undefined
      });
    });

    autoUpdater.on('update-not-available', () => {
      this.emit({
        state: 'up-to-date',
        latestVersion: app.getVersion(),
        progress: undefined,
        message: undefined
      });
    });

    autoUpdater.on('download-progress', (p) => {
      this.emit({
        state: 'downloading',
        progress: Math.round(p.percent)
      });
    });

    autoUpdater.on('update-downloaded', (info) => {
      this.emit({
        state: 'downloaded',
        latestVersion: info.version,
        progress: 100
      });
    });

    autoUpdater.on('error', (err) => {
      this.emit({
        state: 'error',
        message: err instanceof Error ? err.message : String(err)
      });
    });

    // Silently check a few seconds after startup
    setTimeout(() => {
      void this.checkForUpdates();
    }, 6000);
  }

  public async checkForUpdates(): Promise<UpdateStatus> {
    if (!app.isPackaged) {
      this.emit({
        state: 'up-to-date',
        latestVersion: app.getVersion(),
        message: 'Dev mode — updates are checked in packaged builds.'
      });
      return this.getStatus();
    }

    try {
      this.emit({ state: 'checking', message: undefined });
      await autoUpdater.checkForUpdates();
      return this.getStatus();
    } catch (err) {
      this.emit({
        state: 'error',
        message: err instanceof Error ? err.message : String(err)
      });
      return this.getStatus();
    }
  }

  public quitAndInstall(): void {
    if (this.status.state === 'downloaded') {
      autoUpdater.quitAndInstall(false, true);
    }
  }

  public async openReleasesPage(): Promise<void> {
    await shell.openExternal(GITHUB_RELEASES_URL);
  }
}
