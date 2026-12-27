import type { DayTask } from './types';

export interface LayoutInputEvent {
  task: DayTask;
  startMin: number;
  endMin: number;
}

export interface TetrisSlice {
  startMin: number;
  endMin: number;
  leftCol: number;
  rightCol: number;
  /** Coordinates relative to the event's own bounding box (0..100) */
  relLeftPct: number;
  relRightPct: number;
  relTopPct: number;
  relBottomPct: number;
}

export interface RelativeBox {
  leftPct: number;
  widthPct: number;
  topPct: number;
  heightPct: number;
}

export interface PositionedEvent {
  task: DayTask;
  startMin: number;
  endMin: number;
  col: number;
  totalCols: number;
  /** Bounding box horizontal position inside the day column (0..100%) */
  bboxLeftPct: number;
  bboxWidthPct: number;
  /** True when the event forms a non-rectangular interlocking Tetris shape */
  isTetris: boolean;
  slices: TetrisSlice[];
  /** CSS clip-path polygon(...) in relative 0..100% coordinates */
  polygonCss: string;
  /** SVG path `M ... L ... Z` in 0..100 viewBox coordinates */
  svgPath: string;
  /** Vertical left-edge segments for drawing the 3px accent bar */
  leftEdgeSegments: Array<{ x: number; y0: number; y1: number }>;
  /** Safe interior box for title/time/check/note so text is never clipped by a cutout */
  labelBox: RelativeBox;
  /** Horizontal span of the top-most slice (0..100% of bbox) for top resize handle */
  topHandle: { leftPct: number; widthPct: number };
  /** Horizontal span of the bottom-most slice (0..100% of bbox) for bottom resize handle */
  bottomHandle: { leftPct: number; widthPct: number };
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function buildOrthogonalPolygon(slices: TetrisSlice[]): Array<[number, number]> {
  const raw: Array<[number, number]> = [];
  if (slices.length === 0) return raw;

  // Walk down the right edge
  for (const s of slices) {
    raw.push([round2(s.relRightPct), round2(s.relTopPct)]);
    raw.push([round2(s.relRightPct), round2(s.relBottomPct)]);
  }
  // Walk up the left edge
  for (let i = slices.length - 1; i >= 0; i--) {
    const s = slices[i];
    raw.push([round2(s.relLeftPct), round2(s.relBottomPct)]);
    raw.push([round2(s.relLeftPct), round2(s.relTopPct)]);
  }

  // Deduplicate consecutive identical points
  const deduped: Array<[number, number]> = [];
  for (const pt of raw) {
    const prev = deduped[deduped.length - 1];
    if (!prev || prev[0] !== pt[0] || prev[1] !== pt[1]) {
      deduped.push(pt);
    }
  }
  if (
    deduped.length > 1 &&
    deduped[0][0] === deduped[deduped.length - 1][0] &&
    deduped[0][1] === deduped[deduped.length - 1][1]
  ) {
    deduped.pop();
  }

  // Remove collinear intermediate vertices (horizontal or vertical)
  const simplified: Array<[number, number]> = [];
  const n = deduped.length;
  for (let i = 0; i < n; i++) {
    const prev = deduped[(i - 1 + n) % n];
    const curr = deduped[i];
    const next = deduped[(i + 1) % n];
    const sameX = prev[0] === curr[0] && curr[0] === next[0];
    const sameY = prev[1] === curr[1] && curr[1] === next[1];
    if (!sameX && !sameY) {
      simplified.push(curr);
    }
  }

  return simplified;
}

/**
 * Lays out overlapping timed events in a day column using interlocking Tetris-block
 * geometry so that partially overlapping events expand into adjacent free columns
 * instead of leaving white gaps.
 */
export function layoutOverlappingEvents(
  items: LayoutInputEvent[],
  tetrisMode: boolean = true
): PositionedEvent[] {
  if (items.length === 0) return [];

  const sorted = [...items].sort(
    (a, b) => a.startMin - b.startMin || b.endMin - a.endMin
  );

  const positioned: PositionedEvent[] = [];
  let cluster: Array<LayoutInputEvent & { col: number }> = [];
  let clusterEnd = -1;

  const flushCluster = () => {
    if (cluster.length === 0) return;

    const totalCols = Math.max(...cluster.map((c) => c.col)) + 1;

    // Collect all distinct time boundaries in this cluster
    const breakSet = new Set<number>();
    for (const ev of cluster) {
      breakSet.add(ev.startMin);
      breakSet.add(ev.endMin);
    }
    const breaks = Array.from(breakSet).sort((a, b) => a - b);

    // Map each event index in cluster -> raw elementary horizontal slices
    const rawSlicesByIdx: Array<
      Array<{ startMin: number; endMin: number; leftCol: number; rightCol: number }>
    > = cluster.map(() => []);

    for (let bi = 0; bi < breaks.length - 1; bi++) {
      const sStart = breaks[bi];
      const sEnd = breaks[bi + 1];
      if (sEnd <= sStart) continue;

      const active = cluster
        .map((ev, idx) => ({ ev, idx }))
        .filter(({ ev }) => ev.startMin <= sStart && ev.endMin >= sEnd)
        .sort((a, b) => a.ev.col - b.ev.col);

      if (active.length === 0) continue;

      for (let i = 0; i < active.length; i++) {
        const { idx, ev } = active[i];
        const leftCol = tetrisMode ? (i === 0 ? 0 : ev.col) : ev.col;
        const rightCol = tetrisMode
          ? i === active.length - 1
            ? totalCols
            : active[i + 1].ev.col
          : ev.col + 1;
        rawSlicesByIdx[idx].push({
          startMin: sStart,
          endMin: sEnd,
          leftCol,
          rightCol
        });
      }
    }

    for (let idx = 0; idx < cluster.length; idx++) {
      const ev = cluster[idx];
      const rawSlices = rawSlicesByIdx[idx];

      // Merge consecutive slices with identical horizontal span
      const merged: Array<{
        startMin: number;
        endMin: number;
        leftCol: number;
        rightCol: number;
      }> = [];
      for (const sl of rawSlices) {
        const prev = merged[merged.length - 1];
        if (
          prev &&
          prev.endMin === sl.startMin &&
          prev.leftCol === sl.leftCol &&
          prev.rightCol === sl.rightCol
        ) {
          prev.endMin = sl.endMin;
        } else {
          merged.push({ ...sl });
        }
      }

      // Fallback safety if degenerate zero-duration event
      if (merged.length === 0) {
        merged.push({
          startMin: ev.startMin,
          endMin: Math.max(ev.startMin + 1, ev.endMin),
          leftCol: ev.col,
          rightCol: ev.col + 1
        });
      }

      const minCol = Math.min(...merged.map((m) => m.leftCol));
      const maxCol = Math.max(...merged.map((m) => m.rightCol));
      const colSpan = Math.max(1, maxCol - minCol);
      const duration = Math.max(1, ev.endMin - ev.startMin);

      const bboxLeftPct = (minCol / totalCols) * 100;
      const bboxWidthPct = (colSpan / totalCols) * 100;

      const slices: TetrisSlice[] = merged.map((m) => ({
        ...m,
        relLeftPct: round2(((m.leftCol - minCol) / colSpan) * 100),
        relRightPct: round2(((m.rightCol - minCol) / colSpan) * 100),
        relTopPct: round2(((m.startMin - ev.startMin) / duration) * 100),
        relBottomPct: round2(((m.endMin - ev.startMin) / duration) * 100)
      }));

      const isTetris = slices.length > 1;
      const pts = buildOrthogonalPolygon(slices);
      const polygonCss = `polygon(${pts
        .map(([x, y]) => `${x}% ${y}%`)
        .join(', ')})`;
      const svgPath =
        pts.length > 0
          ? `M ${pts[0][0]} ${pts[0][1]} ` +
            pts
              .slice(1)
              .map(([x, y]) => `L ${x} ${y}`)
              .join(' ') +
            ' Z'
          : 'M 0 0 L 100 0 L 100 100 L 0 100 Z';

      const leftEdgeSegments = slices.map((s) => ({
        x: s.relLeftPct,
        y0: s.relTopPct,
        y1: s.relBottomPct
      }));

      // Pick best interior slice for the text/content label:
      // Prefer the top slice if tall enough (>= 25m), otherwise pick the largest-area slice.
      let bestSlice = slices[0];
      if (slices.length > 1) {
        const topDur = slices[0].endMin - slices[0].startMin;
        if (topDur < 25) {
          let bestArea = -1;
          for (const s of slices) {
            const area = (s.rightCol - s.leftCol) * (s.endMin - s.startMin);
            if (area > bestArea) {
              bestArea = area;
              bestSlice = s;
            }
          }
        }
      }

      const labelBox: RelativeBox = {
        leftPct: bestSlice.relLeftPct,
        widthPct: round2(bestSlice.relRightPct - bestSlice.relLeftPct),
        topPct: bestSlice.relTopPct,
        heightPct: round2(bestSlice.relBottomPct - bestSlice.relTopPct)
      };

      const firstSlice = slices[0];
      const lastSlice = slices[slices.length - 1];

      positioned.push({
        task: ev.task,
        startMin: ev.startMin,
        endMin: ev.endMin,
        col: ev.col,
        totalCols,
        bboxLeftPct: round2(bboxLeftPct),
        bboxWidthPct: round2(bboxWidthPct),
        isTetris,
        slices,
        polygonCss,
        svgPath,
        leftEdgeSegments,
        labelBox,
        topHandle: {
          leftPct: firstSlice.relLeftPct,
          widthPct: round2(firstSlice.relRightPct - firstSlice.relLeftPct)
        },
        bottomHandle: {
          leftPct: lastSlice.relLeftPct,
          widthPct: round2(lastSlice.relRightPct - lastSlice.relLeftPct)
        }
      });
    }

    cluster = [];
    clusterEnd = -1;
  };

  for (const item of sorted) {
    if (cluster.length > 0 && item.startMin >= clusterEnd) {
      flushCluster();
    }
    const usedCols = new Set(
      cluster.filter((c) => c.endMin > item.startMin).map((c) => c.col)
    );
    let col = 0;
    while (usedCols.has(col)) col++;
    cluster.push({ ...item, col });
    clusterEnd = Math.max(clusterEnd, item.endMin);
  }
  flushCluster();

  return positioned;
}
