import { describe, expect, it } from 'vitest';
import {
  computeTaskDefaultMinutes,
  formatFocusClock,
  formatFocusDurationLabel
} from '../src/shared/focusUtils';
import type { DayTask } from '../src/shared/types';

function makeTask(partial: Partial<DayTask>): DayTask {
  return {
    id: 't-1',
    date: '2026-12-29',
    title: 'Deep Work',
    allDay: false,
    completed: false,
    palette: 'cobalt',
    createdAt: '2026-12-29T00:00:00.000Z',
    updatedAt: '2026-12-29T00:00:00.000Z',
    ...partial
  };
}

describe('focusUtils', () => {
  it('computes default countdown minutes from scheduled task duration or falls back to 25m', () => {
    expect(computeTaskDefaultMinutes(undefined)).toBe(25);
    expect(computeTaskDefaultMinutes(makeTask({ allDay: true }))).toBe(25);
    expect(
      computeTaskDefaultMinutes(makeTask({ startTime: '09:00', endTime: '10:30' }))
    ).toBe(90);
    expect(
      computeTaskDefaultMinutes(makeTask({ startTime: '09:00', endTime: '09:02' }))
    ).toBe(5); // minimum 5m clamp
    expect(
      computeTaskDefaultMinutes(makeTask({ startTime: '08:00', endTime: '20:00' }))
    ).toBe(480); // maximum 480m clamp
  });

  it('formats focus clock accurately for minutes and hours', () => {
    expect(formatFocusClock(0)).toBe('00:00');
    expect(formatFocusClock(65)).toBe('01:05');
    expect(formatFocusClock(1500)).toBe('25:00');
    expect(formatFocusClock(3661)).toBe('1:01:01');
    expect(formatFocusClock(-10)).toBe('00:00');
  });

  it('formats localized elapsed focus duration labels', () => {
    expect(formatFocusDurationLabel(45, 'vi')).toBe('45s');
    expect(formatFocusDurationLabel(1500, 'vi')).toBe('25p');
    expect(formatFocusDurationLabel(1518, 'en')).toBe('25m 18s');
    expect(formatFocusDurationLabel(5400, 'en')).toBe('1h 30m');
  });
});
