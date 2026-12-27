import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  CalendarOff,
  CalendarRange,
  Check,
  ListChecks,
  Pencil,
  Plus,
  Trash2,
  X
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { getTodayString, isTrackerEnded } from '../../../shared/aggregations';
import { formatDateIso, parseDateParts } from '../../../shared/dateTimeUtils';
import {
  getBreakSegments,
  getNextUpcomingBreakSegment,
  trackerOverlapsDateRange
} from '../../../shared/holidays';
import { PALETTES } from '../../../shared/palettes';
import { entryKey } from '../../../shared/types';
import type {
  BreakPeriod,
  BreakSegment,
  ContributionEntry,
  DayTask,
  Tracker
} from '../../../shared/types';
import { DatePicker } from './ui/DatePicker';

interface BreakModalProps {
  breakPeriod?: BreakPeriod;
  trackers: Tracker[];
  dayTasks: DayTask[];
  entries: Record<string, ContributionEntry>;
  onClose: () => void;
  onSave: (
    payload: Omit<BreakPeriod, 'id' | 'createdAt' | 'updatedAt'>,
    existing?: BreakPeriod
  ) => Promise<void>;
  onDelete?: (breakId: string) => Promise<void>;
}

export const BreakModal: React.FC<BreakModalProps> = ({
  breakPeriod,
  trackers,
  dayTasks,
  entries,
  onClose,
  onSave,
  onDelete
}) => {
  const { t } = useTranslation();
  const today = getTodayString();
  const availableTrackers = useMemo(
    () =>
      trackers.filter(
        (tr) =>
          !tr.archived &&
          (!isTrackerEnded(tr, today) ||
            (breakPeriod?.trackerIds ?? []).includes(tr.id))
      ),
    [trackers, today, breakPeriod]
  );

  const [name, setName] = useState(breakPeriod?.name ?? '');
  const [segments, setSegments] = useState<BreakSegment[]>(() =>
    breakPeriod
      ? getBreakSegments(breakPeriod)
          .map((s) => ({
            ...s,
            trackerIds: Array.isArray(s.trackerIds)
              ? [...s.trackerIds]
              : [...(breakPeriod.trackerIds ?? [])]
          }))
          .sort((a, b) => b.from.localeCompare(a.from))
      : [
          {
            from: today,
            to: today,
            trackerIds: availableTrackers
              .filter((tr) => trackerOverlapsDateRange(tr, today, today))
              .map((tr) => tr.id)
          }
        ]
  );
  const [focusedSegIdx, setFocusedSegIdx] = useState<number | null>(null);
  const segListRef = useRef<HTMLDivElement>(null);
  const [rangeTrackerPopover, setRangeTrackerPopover] = useState<{
    idx: number;
    top: number;
    left: number;
  } | null>(null);
  const rangePopoverRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!rangeTrackerPopover) return;
    const onDocDown = (e: MouseEvent) => {
      if (rangePopoverRef.current?.contains(e.target as Node)) return;
      setRangeTrackerPopover(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setRangeTrackerPopover(null);
      }
    };
    window.addEventListener('mousedown', onDocDown);
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('mousedown', onDocDown);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [rangeTrackerPopover]);

  const openRangeTrackerPopover = (
    idx: number,
    btnEl: HTMLButtonElement
  ) => {
    const rect = btnEl.getBoundingClientRect();
    const popW = 340;
    const popH = 260;
    const margin = 10;
    const fitsBelow = rect.bottom + popH + margin <= window.innerHeight;
    const top = fitsBelow
      ? rect.bottom + 6
      : Math.max(margin, rect.top - popH - 6);
    const left = Math.min(
      Math.max(margin, rect.right - popW),
      window.innerWidth - popW - margin
    );
    setRangeTrackerPopover((cur) =>
      cur && cur.idx === idx ? null : { idx, top, left }
    );
  };

  const getEligibleTrackersForSegment = (seg: BreakSegment): Tracker[] => {
    return trackers.filter((tr) => trackerOverlapsDateRange(tr, seg.from, seg.to));
  };

  const getEffectiveSegTrackerIds = (seg: BreakSegment): string[] => {
    const eligible = getEligibleTrackersForSegment(seg);
    const eligibleSet = new Set(eligible.map((tr) => tr.id));
    const raw = Array.isArray(seg.trackerIds) ? seg.trackerIds : [];
    return raw.filter((id) => eligibleSet.has(id));
  };

  const toggleTrackerForSegment = (segIdx: number, tid: string) => {
    setSegments((prev) =>
      prev.map((s, i) => {
        if (i !== segIdx) return s;
        const current = getEffectiveSegTrackerIds(s);
        const next = current.includes(tid)
          ? current.filter((x) => x !== tid)
          : [...current, tid];
        return { ...s, trackerIds: next };
      })
    );
  };
  const [trackerIds, setTrackerIds] = useState<string[]>(
    breakPeriod?.trackerIds ?? availableTrackers.map((tr) => tr.id)
  );
  const [note, setNote] = useState(breakPeriod?.note ?? '');
  const [saving, setSaving] = useState(false);
  const [segmentsModalOpen, setSegmentsModalOpen] = useState(false);
  const [forceMultiYear, setForceMultiYear] = useState(false);
  const [extraYears, setExtraYears] = useState<number[]>([]);
  const [selectedFilter, setSelectedFilter] = useState<string | null>(null); // 'YYYY' | 'YYYY-YYYY' | null (All)
  const [addingYearOpen, setAddingYearOpen] = useState(false);
  const [newYearDraft, setNewYearDraft] = useState<string>(
    String(new Date().getFullYear() + 1)
  );
  const [editingYear, setEditingYear] = useState<number | null>(null);
  const [editYearDraft, setEditYearDraft] = useState<string>('');

  const handleRenameYearSubmit = () => {
    if (editingYear === null) return;
    const parsed = parseInt(editYearDraft.trim(), 10);
    if (!Number.isInteger(parsed) || parsed < 1970 || parsed > 2100) return;
    const oldYear = editingYear;
    if (parsed !== oldYear) {
      setSegments((prev) =>
        prev.map((s) => {
          const fp = parseDateParts(s.from);
          const tp = parseDateParts(s.to);
          const nextFrom =
            fp && fp.year === oldYear
              ? formatDateIso(parsed, fp.month, fp.day)
              : s.from;
          const nextTo =
            tp && tp.year === oldYear
              ? formatDateIso(parsed, tp.month, tp.day)
              : s.to;
          return { ...s, from: nextFrom, to: nextTo < nextFrom ? nextFrom : nextTo };
        })
      );
      setExtraYears((prev) => {
        const filtered = prev.filter((y) => y !== oldYear);
        return filtered.includes(parsed) ? filtered : [...filtered, parsed];
      });
      if (selectedFilter === String(oldYear)) {
        setSelectedFilter(String(parsed));
      }
    }
    setEditingYear(null);
  };

  // Extract sorted unique single years (for default calculation & Add Year seed)
  const availableYears = useMemo(() => {
    const yearSet = new Set<number>(extraYears);
    for (const s of segments) {
      const fy = Number(s.from.slice(0, 4));
      const ty = Number(s.to.slice(0, 4));
      if (Number.isInteger(fy) && fy > 1900) yearSet.add(fy);
      if (Number.isInteger(ty) && ty > 1900) yearSet.add(ty);
    }
    if (yearSet.size === 0) yearSet.add(Number(today.slice(0, 4)));
    return Array.from(yearSet).sort((a, b) => a - b);
  }, [segments, extraYears, today]);

  // Build smart year tabs: single years ('2026') + cross-year spans ('2026-2027')
  const yearTabs = useMemo(() => {
    const tabMap = new Map<
      string,
      { key: string; fromYear: number; toYear: number; label: string; count: number }
    >();

    // Ensure user-added years always appear
    for (const yr of extraYears) {
      const key = String(yr);
      tabMap.set(key, { key, fromYear: yr, toYear: yr, label: String(yr), count: 0 });
    }

    for (const s of segments) {
      const fy = Number(s.from.slice(0, 4));
      const ty = Number(s.to.slice(0, 4));
      if (!Number.isInteger(fy) || !Number.isInteger(ty)) continue;
      if (fy === ty) {
        const key = String(fy);
        const existing = tabMap.get(key);
        if (existing) existing.count += 1;
        else tabMap.set(key, { key, fromYear: fy, toYear: fy, label: String(fy), count: 1 });
      } else {
        const lo = Math.min(fy, ty);
        const hi = Math.max(fy, ty);
        const key = `${lo}-${hi}`;
        const existing = tabMap.get(key);
        if (existing) existing.count += 1;
        else {
          tabMap.set(key, {
            key,
            fromYear: lo,
            toYear: hi,
            label: `${lo} – ${hi}`,
            count: 1
          });
        }
      }
    }

    return Array.from(tabMap.values()).sort(
      (a, b) => a.fromYear - b.fromYear || a.toYear - b.toYear
    );
  }, [segments, extraYears]);

  const hasCrossYearSpan = yearTabs.some((tab) => tab.fromYear !== tab.toYear);
  const isMultiYear = forceMultiYear || availableYears.length > 1 || hasCrossYearSpan;

  const activeTabObj = useMemo(() => {
    if (!selectedFilter) return null;
    return yearTabs.find((tab) => tab.key === selectedFilter) ?? null;
  }, [selectedFilter, yearTabs]);

  const activeFilterYear =
    activeTabObj && activeTabObj.fromYear === activeTabObj.toYear
      ? activeTabObj.fromYear
      : null;

  const displayedSegments = useMemo(() => {
    return segments
      .map((seg, idx) => ({ seg, idx }))
      .filter(({ seg }) => {
        if (!activeTabObj) return true;
        const fy = Number(seg.from.slice(0, 4));
        const ty = Number(seg.to.slice(0, 4));
        return fy === activeTabObj.fromYear && ty === activeTabObj.toYear;
      });
  }, [segments, activeTabObj]);

  const focusNewTopSegment = () => {
    setFocusedSegIdx(0);
    window.requestAnimationFrame(() => {
      segListRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
    });
  };

  const handleAddSegment = (targetYear?: number) => {
    if (activeTabObj && activeTabObj.fromYear !== activeTabObj.toYear) {
      const fromSeed = `${activeTabObj.fromYear}-12-31`;
      const toSeed = `${activeTabObj.toYear}-01-01`;
      setSegments((prev) => [
        { from: fromSeed, to: toSeed, trackerIds: [] },
        ...prev
      ]);
      focusNewTopSegment();
      return;
    }
    const chosenYear =
      targetYear ??
      activeFilterYear ??
      (availableYears.length === 1 ? availableYears[0] : undefined);
    if (chosenYear !== undefined) {
      const inYear = segments.filter(
        (s) =>
          Number(s.from.slice(0, 4)) === chosenYear &&
          Number(s.to.slice(0, 4)) === chosenYear
      );
      const newestInYear = inYear[0];
      const seedDate =
        newestInYear && Number(newestInYear.to.slice(0, 4)) === chosenYear
          ? newestInYear.to
          : `${chosenYear}-01-01`;
      setSegments((prev) => [
        { from: seedDate, to: seedDate, trackerIds: [] },
        ...prev
      ]);
    } else {
      const newest = segments[0];
      setSegments((prev) => [
        { from: newest?.to ?? today, to: newest?.to ?? today, trackerIds: [] },
        ...prev
      ]);
    }
    focusNewTopSegment();
  };

  const handleAddYearSubmit = () => {
    const parsed = parseInt(newYearDraft.trim(), 10);
    if (!Number.isInteger(parsed) || parsed < 1970 || parsed > 2100) return;
    setExtraYears((prev) => (prev.includes(parsed) ? prev : [...prev, parsed]));
    setForceMultiYear(true);
    setSelectedFilter(String(parsed));
    setAddingYearOpen(false);
    // If that year has no segments yet, seed one cleanly at top & highlight it
    const hasAny = segments.some(
      (s) => Number(s.from.slice(0, 4)) === parsed && Number(s.to.slice(0, 4)) === parsed
    );
    if (!hasAny) {
      const seed = `${parsed}-01-01`;
      setSegments((prev) => [{ from: seed, to: seed, trackerIds: [] }, ...prev]);
      focusNewTopSegment();
    }
  };

  const toggleTracker = (id: string) => {
    if (segments.length === 1) {
      toggleTrackerForSegment(0, id);
      return;
    }
    setTrackerIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const invalidDates =
    segments.length === 0 ||
    segments.some((s) => !s.from || !s.to || s.to < s.from);

  const affectedTrackerTimeCount = useMemo(() => {
    if (invalidDates) return 0;
    return dayTasks.filter((dt) => {
      if (!dt.trackerId || dt.completed) return false;
      const hitSeg = segments.some((s) => {
        if (dt.date < s.from || dt.date > s.to) return false;
        const rawIds = Array.isArray(s.trackerIds) ? s.trackerIds : [];
        return rawIds.includes(dt.trackerId!);
      });
      if (!hitSeg) return false;
      const entry = entries[entryKey(dt.trackerId, dt.date)];
      return !(entry && entry.value > 0);
    }).length;
  }, [dayTasks, entries, segments, invalidDates]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || invalidDates) return;
    const sorted = [...segments]
      .map((s) => {
        const effectiveIds = getEffectiveSegTrackerIds(s);
        return {
          from: s.from,
          to: s.to,
          ...(s.label?.trim() ? { label: s.label.trim() } : {}),
          trackerIds: effectiveIds
        };
      })
      .sort((a, b) => a.from.localeCompare(b.from));
    const minFrom = sorted.reduce(
      (acc, s) => (s.from < acc ? s.from : acc),
      sorted[0].from
    );
    const maxTo = sorted.reduce(
      (acc, s) => (s.to > acc ? s.to : acc),
      sorted[0].to
    );
    const unionTrackerIds = Array.from(
      new Set(sorted.flatMap((s) => s.trackerIds ?? []))
    );
    setSaving(true);
    try {
      await onSave(
        {
          name: name.trim(),
          from: minFrom,
          to: maxTo,
          segments: sorted,
          trackerIds: unionTrackerIds,
          note: note.trim() || undefined
        },
        breakPeriod
      );
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const allSelected =
    availableTrackers.length > 0 &&
    availableTrackers.every((tr) => trackerIds.includes(tr.id));

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/55 backdrop-blur-xs p-4 animate-modal-backdrop"
      onClick={onClose}
    >
      <div
        className="surface-card ui-modal w-full max-w-xl max-h-[90vh] overflow-y-auto space-y-5 animate-modal-in"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <CalendarOff className="w-4 h-4" style={{ color: 'var(--accent)' }} />
            <h2 className="font-display font-bold text-lg">
              {breakPeriod ? t('breaks.editTitle') : t('breaks.newTitle')}
            </h2>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-[var(--bg-elevated)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label
              className="text-xs font-semibold block"
              style={{ color: 'var(--text-secondary)' }}
            >
              {t('breaks.name')}
            </label>
            <input
              required
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t('breaks.namePlaceholder')}
              className="w-full px-3.5 py-2.5 rounded-xl text-sm elevated-box focus:outline-none"
            />
          </div>

          {/* Multi-segment date ranges */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label
                className="ui-label font-semibold"
                style={{ color: 'var(--text-secondary)' }}
              >
                {t('breaks.segmentsLabel')} ({segments.length})
              </label>
              {segments.length === 1 && (
                <button
                  type="button"
                  onClick={() => setSegmentsModalOpen(true)}
                  className="inline-flex items-center gap-1 ui-meta font-semibold hover:underline"
                  style={{ color: 'var(--accent)' }}
                >
                  <CalendarRange className="w-3 h-3" />
                  {t('breaks.manageSegments')}
                </button>
              )}
            </div>

            {segments.length === 1 ? (
              (() => {
                const seg = segments[0];
                return (
                  <div className="p-2.5 rounded-xl elevated-box space-y-2">
                    <div className="grid grid-cols-2 gap-2">
                      <div className="space-y-1">
                        <span
                          className="ui-meta block"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          {t('breaks.from')}
                        </span>
                        <DatePicker
                          size="sm"
                          variant="surface"
                          value={seg.from}
                          onChange={(val) => {
                            if (!val) return;
                            setSegments([
                              { ...seg, from: val, to: seg.to < val ? val : seg.to }
                            ]);
                          }}
                          className="w-full"
                        />
                      </div>
                      <div className="space-y-1">
                        <span
                          className="ui-meta block"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          {t('breaks.to')}
                        </span>
                        <DatePicker
                          size="sm"
                          variant="surface"
                          min={seg.from}
                          value={seg.to}
                          onChange={(val) => {
                            if (!val) return;
                            setSegments([{ ...seg, to: val }]);
                          }}
                          className="w-full"
                        />
                      </div>
                    </div>
                    <input
                      type="text"
                      value={seg.label ?? ''}
                      onChange={(e) =>
                        setSegments([{ ...seg, label: e.target.value }])
                      }
                      placeholder={t('breaks.segmentLabelPlaceholder')}
                      className="w-full px-2.5 py-1 rounded-lg ui-meta surface-card focus:outline-none"
                    />
                  </div>
                );
              })()
            ) : (
              (() => {
                const picked = getNextUpcomingBreakSegment(segments, today);
                const latest = picked?.segment ?? segments[0];
                const status = picked?.status ?? 'past';
                const statusBadgeStyle =
                  status === 'ongoing'
                    ? { backgroundColor: 'rgba(16, 185, 129, 0.16)', color: '#10b981' }
                    : status === 'upcoming'
                    ? { backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }
                    : { backgroundColor: 'var(--bg-surface)', color: 'var(--text-muted)' };
                return (
                  <button
                    type="button"
                    onClick={() => setSegmentsModalOpen(true)}
                    className="w-full text-left p-3 rounded-xl elevated-box hover:bg-[var(--bg-hover)] transition-colors flex items-center justify-between gap-2.5"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="ui-label font-semibold tabular-num">
                          {latest.from === latest.to
                            ? latest.from
                            : `${latest.from} → ${latest.to}`}
                        </span>
                        <span
                          className="ui-meta font-semibold px-2 py-0.5 rounded-full shrink-0"
                          style={statusBadgeStyle}
                        >
                          {t(
                            status === 'ongoing'
                              ? 'breaks.statusOngoing'
                              : status === 'upcoming'
                              ? 'breaks.statusUpcoming'
                              : 'breaks.statusPast'
                          )}
                        </span>
                      </div>
                      {latest.label && (
                        <div
                          className="ui-meta truncate"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          {latest.label}
                        </div>
                      )}
                    </div>
                    <span
                      className="ui-meta font-semibold inline-flex items-center gap-1 shrink-0"
                      style={{ color: 'var(--accent)' }}
                    >
                      <CalendarRange className="w-3.5 h-3.5" />
                      {t('breaks.manageSegments')}
                    </span>
                  </button>
                );
              })()
            )}
          </div>

          {invalidDates && (
            <p className="text-xs text-rose-500 font-medium -mt-2">
              {t('breaks.invalidRange')}
            </p>
          )}

          {/* Affected Trackers selector (inline for 1 range; per-range summary for >1 ranges) */}
          {segments.length === 1 ? (
            (() => {
              const seg0 = segments[0];
              const eligible0 = getEligibleTrackersForSegment(seg0);
              const selected0 = new Set(getEffectiveSegTrackerIds(seg0));
              const allSel0 =
                eligible0.length > 0 && eligible0.every((tr) => selected0.has(tr.id));
              return (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      className="text-xs font-semibold"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      {t('breaks.affectedTrackers')} ({selected0.size})
                    </label>
                    {eligible0.length > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          setSegments([
                            {
                              ...seg0,
                              trackerIds: allSel0 ? [] : eligible0.map((tr) => tr.id)
                            }
                          ])
                        }
                        className="text-[11px] font-semibold hover:underline"
                        style={{ color: 'var(--accent)' }}
                      >
                        {allSel0 ? t('breaks.clearAll') : t('breaks.selectAll')}
                      </button>
                    )}
                  </div>

                  {eligible0.length === 0 ? (
                    <div
                      className="p-3 rounded-xl elevated-box text-center ui-meta"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      {t('breaks.noActiveTrackersInRange')}
                    </div>
                  ) : (
                    <div className="space-y-1.5 max-h-44 overflow-y-auto pr-0.5">
                      {eligible0.map((tr) => {
                        const swatch = (PALETTES[tr.palette] ?? PALETTES.sage).swatch;
                        const picked = selected0.has(tr.id);
                        return (
                          <button
                            key={tr.id}
                            type="button"
                            onClick={() => toggleTracker(tr.id)}
                            className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl border text-left transition-all"
                            style={{
                              backgroundColor: picked
                                ? `${swatch}18`
                                : 'var(--bg-elevated)',
                              borderColor: picked ? swatch : 'var(--border-subtle)'
                            }}
                          >
                            <span className="flex items-center gap-2 min-w-0">
                              <span
                                className="w-2.5 h-2.5 rounded-full shrink-0"
                                style={{ backgroundColor: swatch }}
                              />
                              <span className="text-xs font-semibold truncate">
                                {tr.name}
                              </span>
                            </span>
                            <span
                              className="w-4.5 h-4.5 min-w-[18px] min-h-[18px] rounded-md border flex items-center justify-center shrink-0"
                              style={{
                                backgroundColor: picked ? swatch : 'transparent',
                                borderColor: picked ? swatch : 'var(--border-strong)',
                                color: '#ffffff'
                              }}
                            >
                              {picked && <Check className="w-3 h-3" />}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })()
          ) : (
            (() => {
              const unionIds = Array.from(
                new Set(segments.flatMap((s) => getEffectiveSegTrackerIds(s)))
              );
              const unionTrackers = trackers.filter((tr) =>
                unionIds.includes(tr.id)
              );
              return (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      className="text-xs font-semibold"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      {t('breaks.affectedTrackers')} ({unionTrackers.length})
                    </label>
                    <button
                      type="button"
                      onClick={() => setSegmentsModalOpen(true)}
                      className="ui-meta font-semibold hover:underline"
                      style={{ color: 'var(--accent)' }}
                    >
                      {t('breaks.manageSegments')}
                    </button>
                  </div>
                  <div className="p-2.5 rounded-xl elevated-box flex flex-wrap gap-1.5">
                    {unionTrackers.length === 0 ? (
                      <span
                        className="ui-meta"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        —
                      </span>
                    ) : (
                      unionTrackers.map((tr) => {
                        const sw = (PALETTES[tr.palette] ?? PALETTES.sage).swatch;
                        return (
                          <span
                            key={tr.id}
                            className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md ui-meta surface-card"
                          >
                            <span
                              className="w-2 h-2 rounded-full shrink-0"
                              style={{ backgroundColor: sw }}
                            />
                            <span className="truncate max-w-[140px]">
                              {tr.name}
                            </span>
                          </span>
                        );
                      })
                    )}
                  </div>
                </div>
              );
            })()
          )}

          {affectedTrackerTimeCount > 0 && (
            <div
              className="px-3 py-2 rounded-xl text-xs border"
              style={{
                backgroundColor: 'var(--accent-soft)',
                borderColor: 'var(--accent-border)',
                color: 'var(--text-primary)'
              }}
            >
              {t('breaks.pruneWarning', { count: affectedTrackerTimeCount })}
            </div>
          )}

          {/* Optional Note */}
          <div className="space-y-1.5">
            <label
              className="text-xs font-semibold block"
              style={{ color: 'var(--text-secondary)' }}
            >
              {t('common.note')}
            </label>
            <textarea
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={t('common.notePlaceholder')}
              className="w-full p-3 rounded-xl text-sm elevated-box focus:outline-none resize-none"
            />
          </div>

          <div
            className="flex items-center justify-between pt-3 border-t"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            {breakPeriod && onDelete ? (
              <button
                type="button"
                onClick={async () => {
                  await onDelete(breakPeriod.id);
                  onClose();
                }}
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold text-rose-500 hover:bg-rose-500/10"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {t('common.delete')}
              </button>
            ) : (
              <div />
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl text-xs font-semibold elevated-box hover:bg-[var(--bg-hover)]"
              >
                {t('common.cancel')}
              </button>
              <button
                type="submit"
                disabled={saving || invalidDates}
                className="px-4 py-2 rounded-xl text-xs font-semibold accent-btn disabled:opacity-45 disabled:cursor-not-allowed"
              >
                {t('common.save')}
              </button>
            </div>
          </div>
        </form>
      </div>

      {/* Dedicated Fixed-Height Ranges Modal (Zero CLS + Smart Year Mode) */}
      {segmentsModalOpen &&
        createPortal(
          <div
            className="fixed inset-0 z-[75] flex items-center justify-center bg-black/55 backdrop-blur-xs p-4 animate-modal-backdrop"
            onClick={(e) => {
              e.stopPropagation();
              setSegmentsModalOpen(false);
            }}
          >
            <div
              className="surface-card ui-modal w-full max-w-2xl h-[560px] max-h-[86vh] flex flex-col overflow-hidden animate-modal-in"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Header */}
              <div
                className="flex items-center justify-between gap-2 pb-3 border-b shrink-0"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <CalendarRange
                    className="w-4 h-4 shrink-0"
                    style={{ color: 'var(--accent)' }}
                  />
                  <h3 className="font-display font-bold ui-card-title truncate">
                    {t('breaks.segmentsModalTitle')}
                  </h3>
                  <span
                    className="ui-meta font-semibold px-2 py-0.5 rounded-full elevated-box tabular-num shrink-0"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    {segments.length}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setFocusedSegIdx(null);
                    setSegmentsModalOpen(false);
                  }}
                  className="p-1.5 rounded-lg hover:bg-[var(--bg-elevated)] shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Always-visible Year Selector Bar (All = full DD/MM/YYYY for cross-year ranges) */}
                <div
                  className="flex flex-wrap items-center gap-1.5 py-2.5 border-b shrink-0"
                  style={{ borderColor: 'var(--border-subtle)' }}
                >
                  <button
                    type="button"
                    onClick={() => setSelectedFilter(null)}
                    className={`ui-press px-2.5 py-1 rounded-lg ui-meta font-semibold border transition-colors ${
                      activeTabObj === null
                        ? 'accent-soft-badge border-[var(--accent)]'
                        : 'elevated-box hover:bg-[var(--bg-hover)]'
                    }`}
                  >
                    {t('breaks.allYears')}
                  </button>
                  {yearTabs.map((tab) => {
                    const isSingle = tab.fromYear === tab.toYear;
                    const active = activeTabObj?.key === tab.key;

                    if (isSingle && editingYear === tab.fromYear) {
                      return (
                        <div key={tab.key} className="inline-flex items-center gap-1">
                          <input
                            type="text"
                            inputMode="numeric"
                            value={editYearDraft}
                            onChange={(e) =>
                              setEditYearDraft(
                                e.target.value.replace(/[^\d]/g, '').slice(0, 4)
                              )
                            }
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                handleRenameYearSubmit();
                              } else if (e.key === 'Escape') {
                                setEditingYear(null);
                              }
                            }}
                            autoFocus
                            className="w-16 px-2 py-1 rounded-lg ui-meta font-bold tabular-num elevated-box focus:outline-none focus:ring-1 focus:ring-[var(--accent)]"
                          />
                          <button
                            type="button"
                            onClick={handleRenameYearSubmit}
                            className="px-1.5 py-1 rounded-lg ui-meta font-semibold accent-btn"
                          >
                            <Check className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingYear(null)}
                            className="p-1 rounded-lg hover:bg-[var(--bg-hover)]"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      );
                    }

                    return (
                      <div
                        key={tab.key}
                        className={`inline-flex items-center rounded-lg border transition-colors ${
                          active
                            ? 'accent-soft-badge border-[var(--accent)]'
                            : 'elevated-box hover:bg-[var(--bg-hover)]'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => setSelectedFilter(tab.key)}
                          onDoubleClick={() => {
                            if (!isSingle) return;
                            setEditingYear(tab.fromYear);
                            setEditYearDraft(String(tab.fromYear));
                          }}
                          className="ui-press px-2.5 py-1 ui-meta font-semibold tabular-num"
                          title={isSingle ? t('common.edit') : undefined}
                        >
                          {tab.label} ({tab.count})
                        </button>
                        {isSingle && active && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingYear(tab.fromYear);
                              setEditYearDraft(String(tab.fromYear));
                            }}
                            className="pr-1.5 py-1 opacity-75 hover:opacity-100"
                            title={t('common.edit')}
                          >
                            <Pencil className="w-3 h-3" />
                          </button>
                        )}
                        {isSingle && tab.count === 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              setExtraYears((prev) =>
                                prev.filter((y) => y !== tab.fromYear)
                              );
                              if (selectedFilter === tab.key) setSelectedFilter(null);
                            }}
                            className="pr-1.5 py-1 text-rose-500 opacity-75 hover:opacity-100"
                            title={t('common.delete')}
                          >
                            <X className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    );
                  })}

                  {addingYearOpen ? (
                    <div className="inline-flex items-center gap-1">
                      <input
                        type="text"
                        inputMode="numeric"
                        value={newYearDraft}
                        onChange={(e) =>
                          setNewYearDraft(e.target.value.replace(/[^\d]/g, '').slice(0, 4))
                        }
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleAddYearSubmit();
                          } else if (e.key === 'Escape') {
                            setAddingYearOpen(false);
                          }
                        }}
                        autoFocus
                        className="w-16 px-2 py-1 rounded-lg ui-meta font-bold tabular-num elevated-box focus:outline-none focus:ring-1 focus:ring-[var(--accent)]"
                      />
                      <button
                        type="button"
                        onClick={handleAddYearSubmit}
                        className="px-2 py-1 rounded-lg ui-meta font-semibold accent-btn"
                      >
                        <Check className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setAddingYearOpen(false)}
                        className="p-1 rounded-lg hover:bg-[var(--bg-hover)]"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        const nextY =
                          (availableYears[availableYears.length - 1] ??
                            new Date().getFullYear()) + 1;
                        setNewYearDraft(String(nextY));
                        setAddingYearOpen(true);
                      }}
                      className="ui-press inline-flex items-center gap-1 px-2 py-1 rounded-lg ui-meta font-semibold elevated-box hover:bg-[var(--bg-hover)]"
                      style={{ color: 'var(--accent)' }}
                    >
                      <Plus className="w-3 h-3" />
                      {t('breaks.addYear')}
                    </button>
                  )}
                </div>

              {/* Scrollable List Body */}
              <div
                ref={segListRef}
                className="flex-1 min-h-0 overflow-y-auto py-3 space-y-2 pr-1"
              >
                {displayedSegments.map(({ seg, idx }) => {
                  const crossesYears = seg.from.slice(0, 4) !== seg.to.slice(0, 4);
                  // Hide year only when explicitly filtered into a single-year tab (in All & span tabs, show full DD/MM/YYYY)
                  const compactMonthDay = activeFilterYear !== null && !crossesYears;
                  const isFocused = focusedSegIdx === idx;
                  const isDimmed = focusedSegIdx !== null && !isFocused;

                  return (
                    <div
                      key={idx}
                      className={`p-2.5 rounded-xl elevated-box space-y-2 transition-opacity ${
                        isFocused
                          ? 'animate-tab-in opacity-100'
                          : isDimmed
                          ? 'opacity-35 pointer-events-none select-none'
                          : 'opacity-100'
                      }`}
                      style={
                        isFocused
                          ? {
                              border: 'var(--border-w) solid var(--accent)',
                              boxShadow: '0 0 0 2px var(--accent-soft)'
                            }
                          : undefined
                      }
                    >
                      <div className="grid grid-cols-2 gap-2">
                        <div className="space-y-1">
                          <span
                            className="ui-meta block"
                            style={{ color: 'var(--text-muted)' }}
                          >
                            {t('breaks.from')}
                          </span>
                          <DatePicker
                            size="sm"
                            variant="surface"
                            hideYear={compactMonthDay}
                            value={seg.from}
                            onChange={(val) => {
                              if (!val) return;
                              setSegments((prev) =>
                                prev.map((s, i) =>
                                  i === idx
                                    ? {
                                        ...s,
                                        from: val,
                                        to: s.to < val ? val : s.to
                                      }
                                    : s
                                )
                              );
                            }}
                            className="w-full"
                          />
                        </div>
                        <div className="space-y-1">
                          <span
                            className="ui-meta block"
                            style={{ color: 'var(--text-muted)' }}
                          >
                            {t('breaks.to')}
                          </span>
                          <DatePicker
                            size="sm"
                            variant="surface"
                            hideYear={compactMonthDay}
                            min={seg.from}
                            value={seg.to}
                            onChange={(val) => {
                              if (!val) return;
                              setSegments((prev) =>
                                prev.map((s, i) =>
                                  i === idx ? { ...s, to: val } : s
                                )
                              );
                            }}
                            className="w-full"
                          />
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={seg.label ?? ''}
                          onChange={(e) => {
                            const val = e.target.value;
                            setSegments((prev) =>
                              prev.map((s, i) =>
                                i === idx ? { ...s, label: val } : s
                              )
                            );
                          }}
                          placeholder={t('breaks.segmentLabelPlaceholder')}
                          className="flex-1 px-2.5 py-1 rounded-lg ui-meta surface-card focus:outline-none"
                        />
                        <button
                          type="button"
                          onMouseDown={(e) => e.stopPropagation()}
                          onClick={(e) => openRangeTrackerPopover(idx, e.currentTarget)}
                          className={`ui-press inline-flex items-center gap-1 px-2 py-1 rounded-lg ui-meta font-semibold border shrink-0 transition-colors ${
                            rangeTrackerPopover?.idx === idx
                              ? 'accent-soft-badge border-[var(--accent)]'
                              : 'surface-card hover:bg-[var(--bg-hover)]'
                          }`}
                          title={t('breaks.rangeTrackers')}
                        >
                          <ListChecks className="w-3 h-3" />
                          <span className="tabular-num">
                            {getEffectiveSegTrackerIds(seg).length}
                          </span>
                        </button>
                        {isFocused && (
                          <button
                            type="button"
                            onClick={() => setFocusedSegIdx(null)}
                            className="ui-press inline-flex items-center gap-1 px-2.5 py-1 rounded-lg ui-meta font-semibold accent-btn shrink-0"
                          >
                            <Check className="w-3 h-3" />
                            {t('picker.done')}
                          </button>
                        )}
                        {segments.length > 1 && (
                          <button
                            type="button"
                            onClick={() => {
                              setSegments((prev) =>
                                prev.filter((_, i) => i !== idx)
                              );
                              setFocusedSegIdx((cur) => {
                                if (cur === null || cur === idx) return null;
                                return cur > idx ? cur - 1 : cur;
                              });
                            }}
                            className="p-1 rounded-lg text-rose-500 hover:bg-rose-500/10"
                            title={t('common.delete')}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Footer */}
              <div
                className="pt-3 border-t flex items-center justify-between gap-2 shrink-0"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                <button
                  type="button"
                  onClick={() => handleAddSegment()}
                  className="ui-press inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl ui-label font-semibold elevated-box hover:bg-[var(--bg-hover)]"
                  style={{ color: 'var(--accent)' }}
                >
                  <Plus className="w-3.5 h-3.5" />
                  {activeTabObj
                    ? `${t('breaks.addSegment')} (${activeTabObj.label})`
                    : t('breaks.addSegment')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setFocusedSegIdx(null);
                    setSegmentsModalOpen(false);
                  }}
                  className="ui-press px-4 py-1.5 rounded-xl ui-label font-semibold accent-btn"
                >
                  {t('picker.done')}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Per-Range Affected Trackers Float Window */}
      {rangeTrackerPopover &&
        segments[rangeTrackerPopover.idx] &&
        (() => {
          const segIdx = rangeTrackerPopover.idx;
          const seg = segments[segIdx];
          const eligible = getEligibleTrackersForSegment(seg);
          const selectedSet = new Set(getEffectiveSegTrackerIds(seg));
          const allPicked =
            eligible.length > 0 && eligible.every((tr) => selectedSet.has(tr.id));

          return createPortal(
            <div
              ref={rangePopoverRef}
              onMouseDown={(e) => e.stopPropagation()}
              onClick={(e) => e.stopPropagation()}
              className="fixed z-[130] w-[340px] surface-card rounded-2xl p-3 shadow-2xl animate-popover-in space-y-2.5"
              style={{
                top: rangeTrackerPopover.top,
                left: rangeTrackerPopover.left,
                border: 'var(--border-w) solid var(--border-subtle)'
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="ui-label font-bold truncate">
                    {t('breaks.rangeTrackers')}
                  </div>
                  <div
                    className="ui-meta tabular-num truncate"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    {seg.from === seg.to ? seg.from : `${seg.from} → ${seg.to}`}
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {eligible.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setSegments((prev) =>
                          prev.map((s, i) =>
                            i === segIdx
                              ? {
                                  ...s,
                                  trackerIds: allPicked
                                    ? []
                                    : eligible.map((tr) => tr.id)
                                }
                              : s
                          )
                        );
                      }}
                      className="ui-meta font-semibold hover:underline px-1"
                      style={{ color: 'var(--accent)' }}
                    >
                      {allPicked ? t('breaks.clearAll') : t('breaks.selectAll')}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setRangeTrackerPopover(null)}
                    className="p-1 rounded-lg hover:bg-[var(--bg-hover)]"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {eligible.length === 0 ? (
                <div
                  className="py-5 text-center ui-meta rounded-xl elevated-box px-3"
                  style={{ color: 'var(--text-muted)' }}
                >
                  {t('breaks.noActiveTrackersInRange')}
                </div>
              ) : (
                <div className="space-y-1 max-h-[190px] overflow-y-auto pr-0.5">
                  {eligible.map((tr) => {
                    const checked = selectedSet.has(tr.id);
                    const sw = (PALETTES[tr.palette] ?? PALETTES.sage).swatch;
                    return (
                      <button
                        key={tr.id}
                        type="button"
                        onClick={() => toggleTrackerForSegment(segIdx, tr.id)}
                        className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl border text-left transition-colors ${
                          checked
                            ? 'accent-soft-badge border-[var(--accent)]'
                            : 'elevated-box hover:bg-[var(--bg-hover)]'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: sw }}
                          />
                          <div className="min-w-0">
                            <div className="ui-label font-semibold truncate">
                              {tr.name}
                            </div>
                            <div
                              className="ui-meta tabular-num truncate"
                              style={{ color: 'var(--text-muted)' }}
                            >
                              {tr.startDate} → {tr.endDate ?? t('tracker.ongoing')}
                            </div>
                          </div>
                        </div>
                        <div
                          className={`w-4 h-4 rounded-md border flex items-center justify-center shrink-0 ${
                            checked ? 'accent-btn border-transparent' : ''
                          }`}
                          style={
                            !checked
                              ? { borderColor: 'var(--border-strong)' }
                              : undefined
                          }
                        >
                          {checked && <Check className="w-3 h-3" />}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>,
            document.body
          );
        })()}
    </div>
  );
};
