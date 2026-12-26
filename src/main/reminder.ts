import { Notification } from 'electron';
import { getTodayString, isTrackerDueOnDate } from '../shared/aggregations';
import { entryKey } from '../shared/types';
import type {
  DayTask,
  ReminderSettings,
  TaskNotificationPayload
} from '../shared/types';
import type { LocalJsonStore } from './store';

export function parseHHmmToMinutes(hhmm: string): number | null {
  const m = /^(\d{2}):(\d{2})$/.exec(hhmm.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h < 0 || h > 23 || min < 0 || min > 59) return null;
  return h * 60 + min;
}

export function getTaskNotificationKey(task: DayTask, leadMinutes: number): string {
  return `${task.id}:${task.date}:${task.startTime ?? ''}:${leadMinutes}`;
}

export function shouldTriggerTaskNotification(params: {
  task: DayTask;
  todayStr: string;
  nowMinutes: number;
  reminder: ReminderSettings;
  alreadyNotified: boolean;
}): { trigger: boolean; leadMinutes: number } {
  const { task, todayStr, nowMinutes, reminder, alreadyNotified } = params;
  if (alreadyNotified) return { trigger: false, leadMinutes: 0 };
  if (task.completed || task.allDay || !task.startTime) {
    return { trigger: false, leadMinutes: 0 };
  }
  if (task.date !== todayStr) return { trigger: false, leadMinutes: 0 };

  const globalEnabled = reminder.taskNotificationsEnabled !== false;
  const enabled = task.notifyEnabled !== undefined ? task.notifyEnabled : globalEnabled;
  if (!enabled) return { trigger: false, leadMinutes: 0 };

  const startMinutes = parseHHmmToMinutes(task.startTime);
  if (startMinutes === null) return { trigger: false, leadMinutes: 0 };

  const leadMinutes =
    task.notifyLeadMinutes !== undefined
      ? task.notifyLeadMinutes
      : (reminder.defaultTaskLeadMinutes ?? 0);
  const triggerMinutes = Math.max(0, startMinutes - leadMinutes);

  // Fire within [triggerMinutes, triggerMinutes + 2] window so missed old tasks from hours ago don't spam
  const trigger = nowMinutes >= triggerMinutes && nowMinutes <= triggerMinutes + 2;
  return { trigger, leadMinutes };
}

export class ReminderManager {
  private timer: NodeJS.Timeout | null = null;
  private store: LocalJsonStore;
  private onOpenApp: () => void;
  private onTaskTriggered?: (payload: TaskNotificationPayload) => void;
  private notifiedTaskKeys = new Set<string>();
  private lastDayChecked = '';
  private snoozedTasks = new Map<string, number>();

  constructor(
    store: LocalJsonStore,
    onOpenApp: () => void,
    onTaskTriggered?: (payload: TaskNotificationPayload) => void
  ) {
    this.store = store;
    this.onOpenApp = onOpenApp;
    this.onTaskTriggered = onTaskTriggered;
  }

  public start(): void {
    if (this.timer) return;
    this.timer = setInterval(() => this.check(), 15_000);
    setTimeout(() => this.check(), 4_000);
  }

  public stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  public snoozeTask(taskId: string, minutes: number): void {
    const safeMin = Math.max(1, Math.min(120, Math.round(minutes)));
    this.snoozedTasks.set(taskId, Date.now() + safeMin * 60_000);
  }

  private check(): void {
    const data = this.store.getData();
    const now = new Date();
    const todayStr = getTodayString(now);

    // Clear notified cache on day rollover
    if (this.lastDayChecked && this.lastDayChecked !== todayStr) {
      this.notifiedTaskKeys.clear();
      this.snoozedTasks.clear();
    }
    this.lastDayChecked = todayStr;

    this.checkDailyReminder(data, now, todayStr);
    this.checkDayTasks(data, now, todayStr);
  }

  private checkDailyReminder(
    data: ReturnType<LocalJsonStore['getData']>,
    now: Date,
    todayStr: string
  ): void {
    const rem = data.settings.reminder;
    if (!rem.enabled) return;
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

    this.sendDailyNotification(
      data.settings.language === 'vi',
      incomplete.length,
      dueTrackers.length
    );
  }

  private checkDayTasks(
    data: ReturnType<LocalJsonStore['getData']>,
    now: Date,
    todayStr: string
  ): void {
    const rem = data.settings.reminder;
    const nowMinutes = now.getHours() * 60 + now.getMinutes();
    const nowMs = now.getTime();
    const isVi = data.settings.language === 'vi';

    for (const task of data.dayTasks ?? []) {
      if (task.completed || task.allDay || !task.startTime) continue;

      // 1. Check snoozed tasks
      const snoozeUntil = this.snoozedTasks.get(task.id);
      if (snoozeUntil !== undefined && nowMs >= snoozeUntil) {
        this.snoozedTasks.delete(task.id);
        this.fireTaskNotification(task, 0, isVi, true);
        continue;
      }

      // 2. Check scheduled trigger time
      const leadCandidate =
        task.notifyLeadMinutes !== undefined
          ? task.notifyLeadMinutes
          : (rem.defaultTaskLeadMinutes ?? 0);
      const key = getTaskNotificationKey(task, leadCandidate);
      const { trigger, leadMinutes } = shouldTriggerTaskNotification({
        task,
        todayStr,
        nowMinutes,
        reminder: rem,
        alreadyNotified: this.notifiedTaskKeys.has(key)
      });

      if (trigger) {
        this.notifiedTaskKeys.add(key);
        this.fireTaskNotification(task, leadMinutes, isVi, false);
      }
    }
  }

  private fireTaskNotification(
    task: DayTask,
    leadMinutes: number,
    isVi: boolean,
    isSnooze: boolean
  ): void {
    const startTime = task.startTime ?? '';
    const payload: TaskNotificationPayload = {
      taskId: task.id,
      title: task.title,
      date: task.date,
      startTime,
      endTime: task.endTime,
      palette: task.palette,
      leadMinutes,
      soundMode: task.notifySoundMode,
      isSnooze
    };

    // Send native OS notification (silent so renderer custom sound/voice doesn't collide)
    if (Notification.isSupported()) {
      const title = isVi
        ? isSnooze
          ? `Nhắc lại: ${task.title}`
          : leadMinutes > 0
          ? `Sắp tới giờ (${leadMinutes}p): ${task.title}`
          : `Đến giờ: ${task.title}`
        : isSnooze
        ? `Snoozed Reminder: ${task.title}`
        : leadMinutes > 0
        ? `Starting in ${leadMinutes}m: ${task.title}`
        : `Time for: ${task.title}`;

      const body = task.endTime
        ? `${startTime} – ${task.endTime}`
        : startTime;

      const notif = new Notification({ title, body, silent: true });
      notif.on('click', () => this.onOpenApp());
      notif.show();
    }

    this.onTaskTriggered?.(payload);
  }

  private sendDailyNotification(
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
