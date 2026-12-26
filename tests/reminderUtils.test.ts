import { describe, expect, it } from 'vitest';
import {
  getTaskNotificationKey,
  parseHHmmToMinutes,
  shouldTriggerTaskNotification
} from '../src/main/reminder';
import { stepCircularIndex } from '../src/shared/dateTimeUtils';
import type { DayTask } from '../src/shared/types';
import { createDefaultReminder } from '../src/shared/validation';

const sampleTask: DayTask = {
  id: 't-1',
  date: '2026-12-26',
  title: 'SQL Practice',
  allDay: false,
  startTime: '14:30',
  endTime: '15:30',
  completed: false,
  palette: 'sky',
  createdAt: '2026-12-26T00:00:00Z',
  updatedAt: '2026-12-26T00:00:00Z'
};

describe('task notifications & circular picker', () => {
  it('triggers task notification at start time minus lead minutes', () => {
    const reminder = { ...createDefaultReminder(), defaultTaskLeadMinutes: 10 };
    expect(parseHHmmToMinutes('14:30')).toBe(870);

    // 14:19 -> not yet
    expect(
      shouldTriggerTaskNotification({
        task: sampleTask,
        todayStr: '2026-12-26',
        nowMinutes: 859,
        reminder,
        alreadyNotified: false
      }).trigger
    ).toBe(false);

    // 14:20 -> trigger!
    const hit = shouldTriggerTaskNotification({
      task: sampleTask,
      todayStr: '2026-12-26',
      nowMinutes: 860,
      reminder,
      alreadyNotified: false
    });
    expect(hit).toEqual({ trigger: true, leadMinutes: 10 });

    // Already notified -> false
    expect(
      shouldTriggerTaskNotification({
        task: sampleTask,
        todayStr: '2026-12-26',
        nowMinutes: 860,
        reminder,
        alreadyNotified: true
      }).trigger
    ).toBe(false);

    expect(getTaskNotificationKey(sampleTask, 10)).toBe('t-1:2026-12-26:14:30:10');
  });

  it('respects per-task disable and completed flags', () => {
    const reminder = createDefaultReminder();
    expect(
      shouldTriggerTaskNotification({
        task: { ...sampleTask, notifyEnabled: false },
        todayStr: '2026-12-26',
        nowMinutes: 870,
        reminder,
        alreadyNotified: false
      }).trigger
    ).toBe(false);

    expect(
      shouldTriggerTaskNotification({
        task: { ...sampleTask, completed: true },
        todayStr: '2026-12-26',
        nowMinutes: 870,
        reminder,
        alreadyNotified: false
      }).trigger
    ).toBe(false);
  });

  it('wraps circular index from max to min and min to max skipping disabled items', () => {
    const opts = [
      { value: 1, disabled: true },
      { value: 2 },
      { value: 3 },
      { value: 4, disabled: true }
    ];
    // At index 2 (value 3), stepping +1 wraps around past disabled 4 & 1 -> index 1 (value 2)
    expect(stepCircularIndex(opts, 2, 1)).toBe(1);
    // At index 1 (value 2), stepping -1 wraps around past disabled 1 & 4 -> index 2 (value 3)
    expect(stepCircularIndex(opts, 1, -1)).toBe(2);
  });
});
