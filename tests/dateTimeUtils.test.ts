import { describe, expect, it } from 'vitest';
import {
  clampDateString,
  formatDateDisplay,
  formatDateIso,
  formatTimeHHmm,
  getDaysInMonth,
  parseDateParts,
  parseTimeParts,
  shiftDateByMonths,
  shiftDateString,
  shiftTimeString
} from '../src/shared/dateTimeUtils';

describe('dateTimeUtils', () => {
  it('handles leap years and month lengths accurately', () => {
    expect(getDaysInMonth(2024, 2)).toBe(29);
    expect(getDaysInMonth(2025, 2)).toBe(28);
    expect(getDaysInMonth(2026, 4)).toBe(30);
    expect(getDaysInMonth(2026, 12)).toBe(31);
  });

  it('clamps day when formatting invalid day for target month', () => {
    expect(formatDateIso(2025, 2, 31)).toBe('2025-02-28');
    expect(formatDateIso(2024, 2, 31)).toBe('2024-02-29');
    expect(formatDateDisplay('2026-12-26')).toBe('26/12/2026');
    expect(parseDateParts('2025-02-29')).toBeNull();
  });

  it('shifts dates by days and months with min/max clamping', () => {
    expect(shiftDateString('2026-12-31', 1)).toBe('2027-01-01');
    expect(shiftDateString('2026-12-26', -5, '2026-12-24')).toBe('2026-12-24');
    expect(shiftDateString('2026-12-26', 10, undefined, '2026-12-30')).toBe(
      '2026-12-30'
    );
    expect(shiftDateByMonths('2026-01-31', 1)).toBe('2026-02-28');
    expect(clampDateString('2026-01-01', '2026-02-01', '2026-03-01')).toBe(
      '2026-02-01'
    );
  });

  it('parses and shifts time wrapping across midnight', () => {
    expect(parseTimeParts('09:30')).toEqual({ hour: 9, minute: 30 });
    expect(formatTimeHHmm(25, 65)).toBe('01:05');
    expect(shiftTimeString('23:55', 10)).toBe('00:05');
    expect(shiftTimeString('00:05', -10)).toBe('23:55');
  });
});
