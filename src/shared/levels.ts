import type { Thresholds, TrackerMode } from './types';

export type ContributionLevel = 0 | 1 | 2 | 3 | 4;

export function getContributionLevel(
  value: number,
  mode: TrackerMode,
  thresholds: Thresholds
): ContributionLevel {
  if (!Number.isFinite(value) || value <= 0) {
    return 0;
  }

  if (mode === 'boolean') {
    return 4;
  }

  if (value >= thresholds.l4) return 4;
  if (value >= thresholds.l3) return 3;
  if (value >= thresholds.l2) return 2;
  if (value >= thresholds.l1) return 1;
  return 1;
}

export function getAggregatedLevel(total: number, periodTarget: number): ContributionLevel {
  if (!Number.isFinite(total) || total <= 0) {
    return 0;
  }

  const target = periodTarget > 0 ? periodTarget : 1;
  const ratio = total / target;
  if (ratio >= 1) return 4;
  if (ratio >= 0.75) return 3;
  if (ratio >= 0.4) return 2;
  return 1;
}

export function getCombinedDayLevel(
  completedCount: number,
  totalTrackers: number
): ContributionLevel {
  if (completedCount <= 0 || totalTrackers <= 0) {
    return 0;
  }
  const ratio = completedCount / totalTrackers;
  if (ratio >= 1) return 4;
  if (ratio >= 0.75) return 3;
  if (ratio >= 0.4) return 2;
  return 1;
}
