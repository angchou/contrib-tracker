import path from 'path';
import { BrowserWindow, screen } from 'electron';
import type { FocusOverlayAction, FocusOverlaySnapshot } from '../shared/types';

const OVERLAY_WIDTH = 248;
const OVERLAY_HEIGHT = 46;
const VERTICAL_PADDING = 16;

export class FocusOverlayManager {
  private win: BrowserWindow | null = null;
  private snapshot: FocusOverlaySnapshot | null = null;
  private edge: 'left' | 'right' = 'right';
  private savedY: number | null = null;
  private dragOrigin: { x: number; y: number } | null = null;
  private getMainWindow: () => BrowserWindow | null;
  private onShowMainWindow: () => void;
  private onStateChanged?: () => void;

  constructor(opts: {
    getMainWindow: () => BrowserWindow | null;
    onShowMainWindow: () => void;
    onStateChanged?: () => void;
  }) {
    this.getMainWindow = opts.getMainWindow;
    this.onShowMainWindow = opts.onShowMainWindow;
    this.onStateChanged = opts.onStateChanged;
  }

  public getSnapshot(): FocusOverlaySnapshot | null {
    if (!this.snapshot) return null;
    return { ...this.snapshot, edge: this.edge };
  }

  public isOverlayVisible(): boolean {
    return Boolean(this.win && !this.win.isDestroyed() && this.win.isVisible());
  }

  private getEdgePosition(
    edge: 'left' | 'right',
    preferredY?: number | null,
    referencePoint?: { x: number; y: number }
  ): { x: number; y: number } {
    const display = referencePoint
      ? screen.getDisplayNearestPoint(referencePoint)
      : screen.getPrimaryDisplay();
    const { x, y, width, height } = display.workArea;
    const minY = y + VERTICAL_PADDING;
    const maxY = Math.max(minY, y + height - OVERLAY_HEIGHT - VERTICAL_PADDING);
    const defaultY = y + Math.round((height - OVERLAY_HEIGHT) * 0.45);
    const clampedY = Math.min(
      Math.max(minY, preferredY ?? defaultY),
      maxY
    );
    const dockedX = edge === 'left' ? x : x + width - OVERLAY_WIDTH;
    return { x: Math.round(dockedX), y: Math.round(clampedY) };
  }

  private placeWindow(x: number, y: number): void {
    if (!this.win || this.win.isDestroyed()) return;
    this.win.setBounds({
      x: Math.round(x),
      y: Math.round(y),
      width: OVERLAY_WIDTH,
      height: OVERLAY_HEIGHT
    });
  }

  private sendSnapshotToWin(): void {
    if (!this.win || this.win.isDestroyed() || this.win.webContents.isLoading()) {
      return;
    }
    const snap = this.getSnapshot();
    if (snap) {
      this.win.webContents.send('focus:overlayState', snap);
    }
  }

  private snapToNearestEdge(): void {
    if (!this.win || this.win.isDestroyed()) return;
    const bounds = this.win.getBounds();
    const center = {
      x: bounds.x + Math.round(OVERLAY_WIDTH / 2),
      y: bounds.y + Math.round(OVERLAY_HEIGHT / 2)
    };
    const display = screen.getDisplayNearestPoint(center);
    const midX = display.workArea.x + display.workArea.width / 2;
    const nextEdge: 'left' | 'right' = center.x < midX ? 'left' : 'right';
    const pos = this.getEdgePosition(nextEdge, bounds.y, center);

    this.edge = nextEdge;
    this.savedY = pos.y;
    this.placeWindow(pos.x, pos.y);
    this.sendSnapshotToWin();
  }

  private ensureWindow(): BrowserWindow {
    if (this.win && !this.win.isDestroyed()) {
      return this.win;
    }

    const pos = this.getEdgePosition(this.edge, this.savedY);

    this.win = new BrowserWindow({
      width: OVERLAY_WIDTH,
      height: OVERLAY_HEIGHT,
      x: pos.x,
      y: pos.y,
      frame: false,
      transparent: true,
      backgroundColor: '#00000000',
      resizable: false,
      maximizable: false,
      minimizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      alwaysOnTop: true,
      hasShadow: false,
      show: false,
      webPreferences: {
        preload: path.join(__dirname, '../preload/index.js'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true
      }
    });

    this.win.setAlwaysOnTop(true, 'floating');
    if (process.platform === 'darwin') {
      this.win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
    }

    this.win.webContents.on('did-finish-load', () => {
      this.sendSnapshotToWin();
    });

    this.win.on('closed', () => {
      this.win = null;
      this.dragOrigin = null;
      this.onStateChanged?.();
    });

    if (process.env['ELECTRON_RENDERER_URL']) {
      const base = process.env['ELECTRON_RENDERER_URL'];
      const sep = base.includes('?') ? '&' : '?';
      void this.win.loadURL(`${base}${sep}focusOverlay=1`);
    } else {
      void this.win.loadFile(path.join(__dirname, '../renderer/index.html'), {
        query: { focusOverlay: '1' }
      });
    }

    return this.win;
  }

  private showDocked(): void {
    const w = this.ensureWindow();
    const pos = this.getEdgePosition(this.edge, this.savedY);
    this.savedY = pos.y;
    if (!w.isVisible()) {
      w.showInactive();
    }
    // Enforce docked edge position after show (Linux WMs often ignore initial x/y before show)
    this.placeWindow(pos.x, pos.y);
    setTimeout(() => {
      if (this.win && !this.win.isDestroyed() && this.win.isVisible() && !this.dragOrigin) {
        this.placeWindow(pos.x, pos.y);
      }
    }, 60);
    this.sendSnapshotToWin();
  }

  public sync(snapshot: FocusOverlaySnapshot): void {
    const prevActive = this.snapshot?.active ?? false;
    const prevRunning = this.snapshot?.running ?? false;
    const prevVisible = this.snapshot?.visible ?? false;
    this.snapshot = { ...snapshot, edge: this.edge };

    if (!snapshot.active) {
      this.hide();
      if (prevActive) this.onStateChanged?.();
      return;
    }

    if (snapshot.visible) {
      this.showDocked();
    } else if (this.win && !this.win.isDestroyed() && this.win.isVisible()) {
      this.win.hide();
    }

    if (
      prevActive !== snapshot.active ||
      prevRunning !== snapshot.running ||
      prevVisible !== snapshot.visible
    ) {
      this.onStateChanged?.();
    }
  }

  public show(hideMain = false): void {
    if (this.snapshot) {
      this.snapshot = { ...this.snapshot, visible: true, edge: this.edge };
    }
    this.showDocked();
    if (hideMain) {
      const main = this.getMainWindow();
      if (main && !main.isDestroyed()) {
        main.hide();
      }
    }
    this.onStateChanged?.();
  }

  public hide(): void {
    this.dragOrigin = null;
    if (this.snapshot) {
      this.snapshot = { ...this.snapshot, visible: false, edge: this.edge };
    }
    if (this.win && !this.win.isDestroyed() && this.win.isVisible()) {
      this.win.hide();
    }
    this.onStateChanged?.();
  }

  public handleAction(action: FocusOverlayAction): void {
    if (action.type === 'dragStart') {
      if (this.win && !this.win.isDestroyed()) {
        const b = this.win.getBounds();
        this.dragOrigin = { x: b.x, y: b.y };
      }
      return;
    }

    if (action.type === 'dragMove') {
      if (this.win && !this.win.isDestroyed() && this.dragOrigin) {
        this.placeWindow(
          this.dragOrigin.x + action.dx,
          this.dragOrigin.y + action.dy
        );
      }
      return;
    }

    if (action.type === 'dragEnd') {
      this.dragOrigin = null;
      this.snapToNearestEdge();
      return;
    }

    if (action.type === 'snapCorner') {
      const nextEdge: 'left' | 'right' =
        action.corner === 'tl' || action.corner === 'bl' ? 'left' : 'right';
      this.edge = nextEdge;
      const pos = this.getEdgePosition(nextEdge, this.savedY);
      this.savedY = pos.y;
      this.placeWindow(pos.x, pos.y);
      this.sendSnapshotToWin();
      return;
    }

    if (action.type === 'hide') {
      this.hide();
    } else if (action.type === 'expand') {
      this.hide();
      this.onShowMainWindow();
    } else if (action.type === 'close' || action.type === 'complete') {
      this.hide();
    }

    const main = this.getMainWindow();
    if (main && !main.isDestroyed()) {
      main.webContents.send('focus:overlayAction', action);
    }
  }

  public destroy(): void {
    this.dragOrigin = null;
    if (this.win && !this.win.isDestroyed()) {
      this.win.destroy();
      this.win = null;
    }
  }
}
