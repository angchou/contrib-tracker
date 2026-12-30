import { describe, expect, it } from 'vitest';
import { buildDemoSandboxData } from '../src/shared/demoData';
import { createDefaultAppData } from '../src/shared/validation';

describe('demoData', () => {
  it('builds a non-mutating realistic demo dataset for both vi and en', () => {
    const baseEn = createDefaultAppData('en');
    const demoEn = buildDemoSandboxData(baseEn, '2026-12-30');

    // Original baseData must remain untouched
    expect(baseEn.trackers).toHaveLength(0);
    expect(baseEn.dayTasks).toHaveLength(0);
    expect(baseEn.focusSessions).toHaveLength(0);

    // Demo data has rich populated records
    expect(demoEn.trackers).toHaveLength(4);
    expect(Object.keys(demoEn.entries).length).toBeGreaterThan(40);
    expect(demoEn.dayTasks.length).toBeGreaterThanOrEqual(4);
    expect(demoEn.breaks).toHaveLength(1);
    expect(demoEn.focusSessions.length).toBeGreaterThan(6);

    // Includes overlapping timed tasks on today for the live Tetris schedule demo
    const todayTimed = demoEn.dayTasks.filter(
      (t) => t.date === '2026-12-30' && !t.allDay && t.startTime && t.endTime
    );
    expect(todayTimed.length).toBeGreaterThanOrEqual(2);
    expect(todayTimed[0].startTime).toBe('09:00');
    expect(todayTimed[0].endTime).toBe('11:00');
    expect(todayTimed[1].startTime).toBe('10:00');
    expect(todayTimed[1].endTime).toBe('11:30');

    // Vietnamese localization works cleanly
    const demoVi = buildDemoSandboxData(createDefaultAppData('vi'), '2026-12-30');
    expect(demoVi.trackers[0].name).toBe('Tự học sâu');
    expect(demoVi.breaks[0].name).toContain('nghỉ');
  });
});
