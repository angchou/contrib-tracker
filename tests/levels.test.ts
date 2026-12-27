import { describe, expect, it } from 'vitest';
import {
  getAggregatedLevel,
  getCombinedDayLevel,
  getContributionLevel
} from '../src/shared/levels';
import {
  PALETTES,
  PALETTE_IDS,
  VIBRANT_PALETTE_IDS
} from '../src/shared/palettes';

describe('getContributionLevel', () => {
  const thresholds = { l1: 1, l2: 3, l3: 5, l4: 8 };

  it('returns 0 for zero, negative, or NaN', () => {
    expect(getContributionLevel(0, 'count', thresholds)).toBe(0);
    expect(getContributionLevel(-2, 'count', thresholds)).toBe(0);
    expect(getContributionLevel(Number.NaN, 'count', thresholds)).toBe(0);
    expect(getContributionLevel(0, 'boolean', thresholds)).toBe(0);
  });

  it('maps boolean mode to binary 0 or 4', () => {
    expect(getContributionLevel(0, 'boolean', thresholds)).toBe(0);
    expect(getContributionLevel(1, 'boolean', thresholds)).toBe(4);
    expect(getContributionLevel(5, 'boolean', thresholds)).toBe(4);
  });

  it('maps count mode across thresholds accurately', () => {
    expect(getContributionLevel(0.5, 'count', thresholds)).toBe(1);
    expect(getContributionLevel(1, 'count', thresholds)).toBe(1);
    expect(getContributionLevel(2, 'count', thresholds)).toBe(1);
    expect(getContributionLevel(3, 'count', thresholds)).toBe(2);
    expect(getContributionLevel(4, 'count', thresholds)).toBe(2);
    expect(getContributionLevel(5, 'count', thresholds)).toBe(3);
    expect(getContributionLevel(7, 'count', thresholds)).toBe(3);
    expect(getContributionLevel(8, 'count', thresholds)).toBe(4);
    expect(getContributionLevel(25, 'count', thresholds)).toBe(4);
  });
});

describe('getAggregatedLevel & getCombinedDayLevel', () => {
  it('computes period target ratios', () => {
    expect(getAggregatedLevel(0, 10)).toBe(0);
    expect(getAggregatedLevel(2, 10)).toBe(1);
    expect(getAggregatedLevel(4, 10)).toBe(2);
    expect(getAggregatedLevel(8, 10)).toBe(3);
    expect(getAggregatedLevel(10, 10)).toBe(4);
    expect(getAggregatedLevel(15, 10)).toBe(4);
  });

  it('computes combined tracker completion levels', () => {
    expect(getCombinedDayLevel(0, 4)).toBe(0);
    expect(getCombinedDayLevel(1, 4)).toBe(1);
    expect(getCombinedDayLevel(2, 4)).toBe(2);
    expect(getCombinedDayLevel(3, 4)).toBe(3);
    expect(getCombinedDayLevel(4, 4)).toBe(4);
  });
});

describe('palettes', () => {
  it('registers all 25 palettes including 9 vibrant palettes with 5 shades each', () => {
    expect(PALETTE_IDS).toHaveLength(25);
    expect(VIBRANT_PALETTE_IDS).toHaveLength(9);
    for (const pid of PALETTE_IDS) {
      const spec = PALETTES[pid];
      expect(spec).toBeDefined();
      expect(spec.light).toHaveLength(5);
      expect(spec.dark).toHaveLength(5);
      expect(spec.swatch).toMatch(/^#[0-9a-fA-F]{6}$/);
    }
  });
});
