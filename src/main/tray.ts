import path from 'path';
import { app, Menu, nativeImage, Tray } from 'electron';
import { getTodayString, isTrackerDueOnDate } from '../shared/aggregations';
import { entryKey } from '../shared/types';
import type { LocalJsonStore } from './store';

export class TrayManager {
  private tray: Tray | null = null;
  private store: LocalJsonStore;
  private onShowWindow: () => void;
  private onDataUpdated: () => void;
  private getFocusStatus?: () => {
    running: boolean;
    overlayVisible: boolean;
    title: string;
  } | null;
  private onToggleFocusOverlay?: () => void;
  private onOpenFocusFull?: () => void;
  private onQuit: () => void;

  constructor(opts: {
    store: LocalJsonStore;
    onShowWindow: () => void;
    onDataUpdated: () => void;
    getFocusStatus?: () => {
      running: boolean;
      overlayVisible: boolean;
      title: string;
    } | null;
    onToggleFocusOverlay?: () => void;
    onOpenFocusFull?: () => void;
    onQuit: () => void;
  }) {
    this.store = opts.store;
    this.onShowWindow = opts.onShowWindow;
    this.onDataUpdated = opts.onDataUpdated;
    this.getFocusStatus = opts.getFocusStatus;
    this.onToggleFocusOverlay = opts.onToggleFocusOverlay;
    this.onOpenFocusFull = opts.onOpenFocusFull;
    this.onQuit = opts.onQuit;
  }

  private resolveIconPath(): string {
    return app.isPackaged
      ? path.join(process.resourcesPath, 'tray-icon.png')
      : path.join(app.getAppPath(), 'resources', 'tray-icon.png');
  }

  public init(): void {
    if (this.tray) return;
    let icon = nativeImage.createFromPath(this.resolveIconPath());
    if (icon.isEmpty()) {
      // Safe fallback 16x16 green square PNG
      icon = nativeImage.createFromDataURL(
        'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAK0lEQVR4nGNgGAWjgP6ASf7/fyL1Mg0M+v///0TqZRoY9P///4nUyzQwCAAAw7YKEfJ2v10AAAAASUVORK5CYII='
      );
    }

    this.tray = new Tray(icon.resize({ width: 18, height: 18 }));
    this.tray.setToolTip('ContribTracker');
    this.tray.on('click', () => {
      this.onShowWindow();
    });
    this.refreshMenu();
  }

  public refreshMenu(): void {
    if (!this.tray) return;
    const data = this.store.getData();
    const isVi = data.settings.language === 'vi';
    const today = getTodayString();
    const activeTrackers = data.trackers.filter(
      (t) => !t.archived && isTrackerDueOnDate(t, today)
    );

    let doneToday = 0;
    const quickLogItems: Electron.MenuItemConstructorOptions[] = activeTrackers.map(
      (tracker) => {
        const entry = data.entries[entryKey(tracker.id, today)];
        const val = entry?.value ?? 0;
        if (val > 0) doneToday++;
        const status =
          tracker.mode === 'boolean'
            ? val > 0
              ? '[x]'
              : '[ ]'
            : `+1 (${val}${tracker.unit ? ` ${tracker.unit}` : ''})`;
        return {
          label: `${status}  ${tracker.name}`,
          click: () => {
            this.store.quickLogToday(tracker.id);
            this.refreshMenu();
            this.onDataUpdated();
          }
        };
      }
    );

    const focusStatus = this.getFocusStatus?.() ?? null;
    const focusMenuItems: Electron.MenuItemConstructorOptions[] = focusStatus
      ? [
          { type: 'separator' },
          {
            label: isVi
              ? `Focus (${focusStatus.running ? 'Đang chạy' : 'Tạm dừng'})${focusStatus.title ? `: ${focusStatus.title}` : ''}`
              : `Focus (${focusStatus.running ? 'Running' : 'Paused'})${focusStatus.title ? `: ${focusStatus.title}` : ''}`,
            enabled: false
          },
          {
            label: focusStatus.overlayVisible
              ? isVi
                ? 'Ẩn tag góc màn hình (chạy ngầm)'
                : 'Hide Corner Tag (run in background)'
              : isVi
                ? 'Hiện tag góc màn hình'
                : 'Show Corner Tag',
            click: () => this.onToggleFocusOverlay?.()
          },
          {
            label: isVi ? 'Mở màn hình Focus' : 'Open Focus Screen',
            click: () => this.onOpenFocusFull?.()
          }
        ]
      : [];

    const template: Electron.MenuItemConstructorOptions[] = [
      {
        label: isVi ? 'Mở ContribTracker' : 'Open ContribTracker',
        click: () => this.onShowWindow()
      },
      ...focusMenuItems,
      { type: 'separator' },
      {
        label: isVi
          ? `Hôm nay: ${doneToday}/${activeTrackers.length} công việc`
          : `Today: ${doneToday}/${activeTrackers.length} completed`,
        enabled: false
      },
      {
        label: isVi ? 'Ghi nhanh hôm nay' : 'Quick Log Today',
        submenu:
          quickLogItems.length > 0
            ? quickLogItems
            : [{ label: isVi ? '(Chưa có công việc)' : '(No trackers)', enabled: false }]
      },
      { type: 'separator' },
      {
        label: isVi ? 'Thoát hoàn toàn' : 'Quit ContribTracker',
        click: () => this.onQuit()
      }
    ];

    this.tray.setContextMenu(Menu.buildFromTemplate(template));
    this.tray.setToolTip(
      isVi
        ? `ContribTracker — Hôm nay ${doneToday}/${activeTrackers.length}`
        : `ContribTracker — Today ${doneToday}/${activeTrackers.length}`
    );
  }

  public destroy(): void {
    if (this.tray) {
      this.tray.destroy();
      this.tray = null;
    }
  }
}
