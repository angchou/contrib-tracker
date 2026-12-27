import { describe, expect, it } from 'vitest';
import {
  layoutOverlappingEvents,
  type PositionedEvent
} from '../src/shared/scheduleLayout';
import type { DayTask } from '../src/shared/types';

function makeTask(id: string, title = id): DayTask {
  return {
    id,
    date: '2026-12-28',
    title,
    allDay: false,
    completed: false,
    palette: 'cobalt',
    createdAt: '2026-12-28T00:00:00.000Z',
    updatedAt: '2026-12-28T00:00:00.000Z'
  };
}

/** Verifies that every elementary time slice in [minStart, maxEnd] has 100% column coverage and zero overlap. */
function assertZeroGapFullCoverage(positioned: PositionedEvent[]) {
  const breakSet = new Set<number>();
  for (const ev of positioned) {
    breakSet.add(ev.startMin);
    breakSet.add(ev.endMin);
  }
  const breaks = Array.from(breakSet).sort((a, b) => a - b);

  for (let i = 0; i < breaks.length - 1; i++) {
    const s = breaks[i];
    const e = breaks[i + 1];
    const spans: Array<[number, number]> = [];
    for (const ev of positioned) {
      for (const sl of ev.slices) {
        if (sl.startMin <= s && sl.endMin >= e) {
          spans.push([
            (sl.leftCol / ev.totalCols) * 100,
            (sl.rightCol / ev.totalCols) * 100
          ]);
        }
      }
    }
    if (spans.length === 0) continue;
    spans.sort((a, b) => a[0] - b[0]);
    expect(spans[0][0]).toBeCloseTo(0, 5);
    for (let j = 1; j < spans.length; j++) {
      // Exact seam: no overlap and no white gap
      expect(spans[j][0]).toBeCloseTo(spans[j - 1][1], 5);
    }
    expect(spans[spans.length - 1][1]).toBeCloseTo(100, 5);
  }
}

describe('layoutOverlappingEvents (Tetris block layout)', () => {
  it('renders a standalone non-overlapping task as a full-width rectangle', () => {
    const res = layoutOverlappingEvents([
      { task: makeTask('A'), startMin: 540, endMin: 660 }
    ]);
    expect(res).toHaveLength(1);
    expect(res[0].isTetris).toBe(false);
    expect(res[0].bboxLeftPct).toBe(0);
    expect(res[0].bboxWidthPct).toBe(100);
    expect(res[0].slices).toHaveLength(1);
  });

  it('packs staggered overlapping tasks (09-11 & 10-12) into interlocking L-shapes with zero white gap', () => {
    const res = layoutOverlappingEvents([
      { task: makeTask('A'), startMin: 540, endMin: 660 }, // 09:00-11:00
      { task: makeTask('B'), startMin: 600, endMin: 720 } // 10:00-12:00
    ]);

    const a = res.find((r) => r.task.id === 'A')!;
    const b = res.find((r) => r.task.id === 'B')!;

    expect(a.isTetris).toBe(true);
    expect(b.isTetris).toBe(true);
    expect(a.bboxLeftPct).toBe(0);
    expect(a.bboxWidthPct).toBe(100);
    expect(b.bboxLeftPct).toBe(0);
    expect(b.bboxWidthPct).toBe(100);

    // A: 09-10 full [0,2], 10-11 left [0,1]
    expect(a.slices.map((s) => [s.startMin, s.endMin, s.leftCol, s.rightCol])).toEqual([
      [540, 600, 0, 2],
      [600, 660, 0, 1]
    ]);
    // B: 10-11 right [1,2], 11-12 full [0,2]
    expect(b.slices.map((s) => [s.startMin, s.endMin, s.leftCol, s.rightCol])).toEqual([
      [600, 660, 1, 2],
      [660, 720, 0, 2]
    ]);
    expect(a.polygonCss).toMatch(/^polygon\(/);
    assertZeroGapFullCoverage(res);
  });

  it('wraps a contained task (09-12 & 10-11) into a C-shape with zero white gap', () => {
    const res = layoutOverlappingEvents([
      { task: makeTask('A'), startMin: 540, endMin: 720 }, // 09:00-12:00
      { task: makeTask('B'), startMin: 600, endMin: 660 } // 10:00-11:00
    ]);

    const a = res.find((r) => r.task.id === 'A')!;
    const b = res.find((r) => r.task.id === 'B')!;

    expect(a.isTetris).toBe(true);
    expect(b.isTetris).toBe(false);
    expect(a.slices.map((s) => [s.startMin, s.endMin, s.leftCol, s.rightCol])).toEqual([
      [540, 600, 0, 2],
      [600, 660, 0, 1],
      [660, 720, 0, 2]
    ]);
    expect(b.bboxLeftPct).toBe(50);
    expect(b.bboxWidthPct).toBe(50);
    assertZeroGapFullCoverage(res);
  });

  it('splits identical time ranges cleanly 50/50 without distortion', () => {
    const res = layoutOverlappingEvents([
      { task: makeTask('A'), startMin: 540, endMin: 660 },
      { task: makeTask('B'), startMin: 540, endMin: 660 }
    ]);

    expect(res[0].isTetris).toBe(false);
    expect(res[1].isTetris).toBe(false);
    expect(res[0].bboxWidthPct).toBe(50);
    expect(res[1].bboxWidthPct).toBe(50);
    assertZeroGapFullCoverage(res);
  });

  it('interlocks 3-task cascade (09-11, 10-12, 11-13) and 3-column freed-middle cleanly', () => {
    const cascade = layoutOverlappingEvents([
      { task: makeTask('A'), startMin: 540, endMin: 660 },
      { task: makeTask('B'), startMin: 600, endMin: 720 },
      { task: makeTask('C'), startMin: 660, endMin: 780 }
    ]);
    assertZeroGapFullCoverage(cascade);

    const threeCol = layoutOverlappingEvents([
      { task: makeTask('A'), startMin: 540, endMin: 720 }, // 09-12
      { task: makeTask('B'), startMin: 540, endMin: 600 }, // 09-10 (middle ends early)
      { task: makeTask('C'), startMin: 540, endMin: 720 } // 09-12
    ]);
    // Sorted by endMin descending: A (col 0), C (col 1), B (col 2, ends early)
    // -> C expands right into B's freed column from 10:00-12:00!
    const c3 = threeCol.find((r) => r.task.id === 'C')!;
    expect(c3.isTetris).toBe(true);
    assertZeroGapFullCoverage(threeCol);
  });

  it('falls back to uniform rectangular columns when tetrisMode is disabled', () => {
    const res = layoutOverlappingEvents(
      [
        { task: makeTask('A'), startMin: 540, endMin: 660 },
        { task: makeTask('B'), startMin: 600, endMin: 720 }
      ],
      false
    );
    const a = res.find((r) => r.task.id === 'A')!;
    const b = res.find((r) => r.task.id === 'B')!;
    expect(a.isTetris).toBe(false);
    expect(b.isTetris).toBe(false);
    expect(a.bboxLeftPct).toBe(0);
    expect(a.bboxWidthPct).toBe(50);
    expect(b.bboxLeftPct).toBe(50);
    expect(b.bboxWidthPct).toBe(50);
  });
});
