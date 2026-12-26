import { Notification } from 'electron';
import { getTodayString, isTrackerDueOnDate } from '../shared/aggregations';
import { entryKey } from '../shared/types';
import type { LocalJsonStore } from './store';

export class ReminderManager {
  private timer: NodeJS.Timeout | null = null;
  private store: LocalJsonStore;
  private onOpenApp: () => void;

  constructor(store: LocalJsonStore, onOpenApp: () => void) {
    this.store = store;
    this.onOpenApp = onOpenApp;
  }

  public start(): void {
    if (this.timer) return;
    this.timer = setInterval(() => this.check(), 30_000);
    // Also run once shortly after startup
    setTimeout(() => this.check(), 5_000);
  }

  public stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  private check(): void {
    const data = this.store.getData();
    const rem = data.settings.reminder;
    if (!rem.enabled) return;

    const now = new Date();
    const todayStr = getTodayString(now);
    if (rem.lastNotifiedDate === todayStr) return;

    const dayOfWeek = now.getDay();
    if (!rem.daysOfWeek.includes(dayOfWeek)) return;

    const [targetH, targetM] = rem.time.split(':').map(Number);
    const nowMinutes = now.getHours() * 60 + now.getMinutes();
    const targetMinutes = targetH * 60 + targetM;
    if (nowMinutes < targetMinutes) return;

    const dueTrackers = data.trackers.filter(
      (t) => !t.archived && isTrackerDueOnDate(t, todayStr)
    );
    if (dueTrackers.length === 0) return;

    const incomplete = dueTrackers.filter((t) => {
      const entry = data.entries[entryKey(t.id, todayStr)];
      return !entry || entry.value <= 0;
    });

    if (rem.onlyIfIncomplete && incomplete.length === 0) {
      return;
    }

    this.store.updateSettings({
      reminder: {
        ...rem,
        lastNotifiedDate: todayStr
      }
    });

    this.sendNotification(
      data.settings.language === 'vi',
      incomplete.length,
      dueTrackers.length
    );
  }

  private sendNotification(
    isVi: boolean,
    incompleteCount: number,
    totalCount: number
  ): boolean {
    if (!Notification.isSupported()) return false;
    const title = isVi
      ? 'ContribTracker — Nhắc ghi đóng góp hôm nay'
      : 'ContribTracker — Daily Contribution Reminder';

    const body = isVi
      ? incompleteCount > 0
        ? `Bạn còn ${incompleteCount}/${totalCount} công việc chưa ghi hôm nay. Giữ vững chuỗi streak nhé!`
        : `Tuyệt vời! Bạn đã hoàn thành cả ${totalCount} công việc hôm nay.`
      : incompleteCount > 0
        ? `You have ${incompleteCount}/${totalCount} trackers left for today. Keep your streak alive!`
        : `Awesome! All ${totalCount} trackers are logged for today.`;

    const notif = new Notification({ title, body });
    notif.on('click', () => this.onOpenApp());
    notif.show();
    return true;
  }
}
