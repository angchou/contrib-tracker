import React, { useEffect, useId, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { BarChart3, Clock, Flame, Sparkles } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
  addDays,
  getTodayString,
  isTrackerDueOnDate,
  parseLocalDate
} from '../../../shared/aggregations';
import {
  formatHoursCompact,
  parseHhmmToMinutes
} from '../../../shared/burnoutUtils';
import {
  calculateFocusSummary,
  formatFocusHoursShort
} from '../../../shared/focusUtils';
import { getContrastFocusColor, PALETTES } from '../../../shared/palettes';
import { entryKey } from '../../../shared/types';
import type { AppData, DayTask } from '../../../shared/types';

/* -------------------------------------------------------------------------- */
/* 1. CompletionRing (Reusable circular progress ring)                        */
/* -------------------------------------------------------------------------- */

interface CompletionRingProps {
  done: number;
  total: number;
  label: string;
  size?: number;
}

export const CompletionRing: React.FC<CompletionRingProps> = ({
  done,
  total,
  label,
  size = 48
}) => {
  const pct = total > 0 ? Math.min(100, Math.round((done / total) * 100)) : 0;
  const stroke = 4.5;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (pct / 100) * circumference;

  return (
    <div className="flex items-center gap-2.5 shrink-0">
      <div className="relative" style={{ width: size, height: size }}>
        <svg width={size} height={size} className="-rotate-90">
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="var(--bg-elevated)"
            strokeWidth={stroke}
          />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="var(--accent)"
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={offset}
            className="transition-all duration-500 ease-out"
          />
        </svg>
        <div className="absolute inset-0 flex items-center justify-center">
          <span className="ui-micro font-display font-bold tabular-num">
            {pct}%
          </span>
        </div>
      </div>
      {label ? (
        <div className="hidden sm:block">
          <div className="ui-meta font-medium" style={{ color: 'var(--text-secondary)' }}>
            {label}
          </div>
          <div className="ui-card-title font-display font-bold tabular-num">
            {done}/{total}
          </div>
        </div>
      ) : null}
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* 2. StatRingCard (Top row circular ring KPI card)                           */
/* -------------------------------------------------------------------------- */

interface StatRingCardProps {
  title: string;
  value: string;
  sub: string;
  pct: number;
  color?: string;
  stagger?: number;
  onClick?: () => void;
}

export const StatRingCard: React.FC<StatRingCardProps> = ({
  title,
  value,
  sub,
  pct,
  color = 'var(--accent)',
  stagger = 1,
  onClick
}) => {
  const clamped = Math.max(0, Math.min(100, Math.round(pct)));
  const size = 46;
  const stroke = 4.5;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (clamped / 100) * circumference;

  const Wrapper = onClick ? 'button' : 'div';

  return (
    <Wrapper
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={`kpi-card rounded-2xl px-3.5 py-2.5 flex items-center justify-between gap-2.5 text-left animate-card-in ${
        onClick ? 'cursor-pointer hover:border-[var(--accent-border)]' : ''
      }`}
      style={{ '--stagger': stagger } as React.CSSProperties}
    >
      <div className="min-w-0 flex-1">
        <div className="ui-micro font-semibold uppercase tracking-wide truncate" style={{ color: 'var(--text-muted)' }}>
          {title}
        </div>
        <div className="text-base font-display font-bold tabular-num mt-0.5 leading-tight truncate">
          {value}
        </div>
        <div className="ui-micro truncate mt-0.5" style={{ color: 'var(--text-secondary)' }}>
          {sub}
        </div>
      </div>

      <div className="relative shrink-0" style={{ width: size, height: size }}>
        <svg width={size} height={size} className="-rotate-90">
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="var(--bg-elevated)"
            strokeWidth={stroke}
          />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke={color}
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={offset}
            className="transition-all duration-500 ease-out"
          />
        </svg>
        <div className="absolute inset-0 flex items-center justify-center">
          <span className="ui-micro font-display font-bold tabular-num">
            {clamped}%
          </span>
        </div>
      </div>
    </Wrapper>
  );
};

/* -------------------------------------------------------------------------- */
/* 3. MomentumGaugeCard (Top row 5th card — semi-circle speedometer gauge)    */
/* -------------------------------------------------------------------------- */

interface MomentumGaugeCardProps {
  title: string;
  score: number; // 0..100
  bestStreak: number;
  stagger?: number;
}

export const MomentumGaugeCard: React.FC<MomentumGaugeCardProps> = ({
  title,
  score,
  bestStreak,
  stagger = 5
}) => {
  const clamped = Math.max(0, Math.min(100, Math.round(score)));
  // Needle angle: -90deg (left, 0%) -> 0deg (top, 50%) -> +90deg (right, 100%)
  const angleDeg = -90 + (clamped / 100) * 180;

  return (
    <div
      className="kpi-card rounded-2xl px-3.5 py-2.5 flex items-center justify-between gap-2.5 animate-card-in"
      style={{ '--stagger': stagger } as React.CSSProperties}
    >
      <div className="min-w-0 flex-1">
        <div className="ui-micro font-semibold uppercase tracking-wide truncate" style={{ color: 'var(--text-muted)' }}>
          {title}
        </div>
        <div className="text-base font-display font-bold tabular-num mt-0.5 leading-tight truncate">
          {clamped}%
        </div>
        <div
          className="ui-micro flex items-center gap-1 mt-0.5 tabular-num truncate"
          style={{ color: 'var(--text-secondary)' }}
        >
          <Flame className="w-3 h-3 shrink-0" style={{ color: 'var(--accent)' }} />
          <span>{bestStreak}d</span>
        </div>
      </div>

      <svg
        width="84"
        height="46"
        viewBox="0 0 100 56"
        className="shrink-0"
        aria-hidden="true"
      >
        {/* Background track */}
        <path
          d="M 12 48 A 38 38 0 0 1 88 48"
          fill="none"
          stroke="var(--bg-elevated)"
          strokeWidth="7"
          strokeLinecap="round"
        />
        {/* Left segment (rose: 180° → 128°) */}
        <path
          d="M 12 48 A 38 38 0 0 1 26.6 18.06"
          fill="none"
          stroke="#f43f5e"
          strokeWidth="7"
          strokeLinecap="round"
          opacity="0.9"
        />
        {/* Middle segment (amber: 112° → 68°) */}
        <path
          d="M 35.77 12.77 A 38 38 0 0 1 64.23 12.77"
          fill="none"
          stroke="#f59e0b"
          strokeWidth="7"
          strokeLinecap="round"
          opacity="0.9"
        />
        {/* Right segment (emerald: 52° → 0°) */}
        <path
          d="M 73.4 18.06 A 38 38 0 0 1 88 48"
          fill="none"
          stroke="#10b981"
          strokeWidth="7"
          strokeLinecap="round"
          opacity="0.92"
        />
        {/* Needle */}
        <g
          style={{
            transform: `rotate(${angleDeg}deg)`,
            transformOrigin: '50px 48px',
            transition: 'transform 500ms cubic-bezier(0.22, 1, 0.36, 1)'
          }}
        >
          <line
            x1="50"
            y1="48"
            x2="50"
            y2="20"
            stroke="var(--text-primary)"
            strokeWidth="2.6"
            strokeLinecap="round"
          />
        </g>
        <circle cx="50" cy="48" r="4" fill="var(--text-primary)" />
      </svg>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* 4. MiniAreaSparkline (Per-tracker 14d mini gradient area sparkline)        */
/* -------------------------------------------------------------------------- */

interface MiniAreaSparklineProps {
  values: number[];
  color: string;
}

export const MiniAreaSparkline: React.FC<MiniAreaSparklineProps> = ({
  values,
  color
}) => {
  const uid = useId();
  const gradId = `spark-${uid.replace(/:/g, '')}`;
  const w = 72;
  const h = 24;
  const padY = 3;
  const maxVal = Math.max(1, ...values);
  const count = Math.max(2, values.length);

  const pts = values.map((v, idx) => {
    const x = (idx / (count - 1)) * w;
    const y = h - padY - (v / maxVal) * (h - padY * 2);
    return { x, y };
  });

  const linePath = pts
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(' ');
  const areaPath = `${linePath} L ${w} ${h} L 0 ${h} Z`;

  return (
    <svg
      width={w}
      height={h}
      viewBox={`0 0 ${w} ${h}`}
      className="shrink-0 overflow-visible"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.38" />
          <stop offset="100%" stopColor={color} stopOpacity="0.02" />
        </linearGradient>
      </defs>
      <path d={areaPath} fill={`url(#${gradId})`} />
      <path
        d={linePath}
        fill="none"
        stroke={color}
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
};

/* -------------------------------------------------------------------------- */
/* 5. DualTrendAreaChart (Middle-left dual-series area chart)                 */
/* -------------------------------------------------------------------------- */

interface DualTrendAreaChartProps {
  data: AppData;
}

export const DualTrendAreaChart: React.FC<DualTrendAreaChartProps> = ({
  data
}) => {
  const { t } = useTranslation();
  const uid = useId();
  const today = getTodayString();
  const [rangeDays, setRangeDays] = useState<14 | 30>(14);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [hoverPos, setHoverPos] = useState<{ x: number; y: number } | null>(null);

  const activeTrackers = useMemo(
    () => data.trackers.filter((tr) => !tr.archived),
    [data.trackers]
  );

  const focusByDate = useMemo(() => {
    const map = new Map<string, number>();
    for (const s of data.focusSessions ?? []) {
      map.set(s.date, (map.get(s.date) ?? 0) + Math.round(s.durationSeconds / 60));
    }
    return map;
  }, [data.focusSessions]);

  const { points, totalCompleted, totalFocusMins, deltaPct } = useMemo(() => {
    const computeDayCount = (dateStr: string) => {
      const doneTrackerIds = new Set<string>();
      for (const tr of activeTrackers) {
        const entry = data.entries[entryKey(tr.id, dateStr)];
        if (entry && entry.value > 0) doneTrackerIds.add(tr.id);
      }
      let standaloneDone = 0;
      for (const dt of data.dayTasks ?? []) {
        if (dt.date !== dateStr || !dt.completed) continue;
        if (dt.trackerId) doneTrackerIds.add(dt.trackerId);
        else standaloneDone++;
      }
      return doneTrackerIds.size + standaloneDone;
    };

    const pts: Array<{
      date: string;
      shortLabel: string;
      completed: number;
      focusMins: number;
    }> = [];
    let curSum = 0;
    let focusSum = 0;
    for (let i = rangeDays - 1; i >= 0; i--) {
      const d = addDays(today, -i);
      const completed = computeDayCount(d);
      const focusMins = focusByDate.get(d) ?? 0;
      curSum += completed;
      focusSum += focusMins;
      pts.push({
        date: d,
        shortLabel: d.slice(5),
        completed,
        focusMins
      });
    }

    let prevSum = 0;
    for (let i = rangeDays * 2 - 1; i >= rangeDays; i--) {
      prevSum += computeDayCount(addDays(today, -i));
    }
    const delta =
      prevSum > 0
        ? Math.round(((curSum - prevSum) / prevSum) * 100)
        : curSum > 0
        ? 100
        : 0;

    return {
      points: pts,
      totalCompleted: curSum,
      totalFocusMins: focusSum,
      deltaPct: delta
    };
  }, [activeTrackers, data.entries, data.dayTasks, focusByDate, rangeDays, today]);

  const w = 400;
  const h = 140;
  const padTop = 12;
  const padBot = 10;
  const maxCompleted = Math.max(1, ...points.map((p) => p.completed));
  const maxFocus = Math.max(1, ...points.map((p) => p.focusMins));
  const n = Math.max(2, points.length);

  const compCoords = points.map((p, i) => ({
    x: (i / (n - 1)) * w,
    y: h - padBot - (p.completed / maxCompleted) * (h - padTop - padBot)
  }));
  const focusCoords = points.map((p, i) => ({
    x: (i / (n - 1)) * w,
    y: h - padBot - (p.focusMins / maxFocus) * (h - padTop - padBot) * 0.85
  }));

  const toLine = (coords: Array<{ x: number; y: number }>) =>
    coords
      .map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
      .join(' ');
  const compLine = toLine(compCoords);
  const compArea = `${compLine} L ${w} ${h - padBot} L 0 ${h - padBot} Z`;
  const focusLine = toLine(focusCoords);
  const focusArea = `${focusLine} L ${w} ${h - padBot} L 0 ${h - padBot} Z`;

  const gradCompId = `dual-comp-${uid.replace(/:/g, '')}`;
  const gradFocusId = `dual-focus-${uid.replace(/:/g, '')}`;
  const focusColor = getContrastFocusColor(data.profile.accentColor);
  const hoveredPoint = hoverIdx !== null ? points[hoverIdx] : null;

  return (
    <div className="flex flex-col justify-between h-full">
      <div className="flex items-start justify-between gap-2 mb-2 shrink-0">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <h2 className="font-display font-bold ui-card-title truncate">
              {t('dashboard.trendTitle')}
            </h2>
            <span
              className="ui-micro font-bold px-1.5 py-0.5 rounded-md tabular-num"
              style={{
                backgroundColor:
                  deltaPct >= 0
                    ? 'rgba(16, 185, 129, 0.14)'
                    : 'rgba(244, 63, 94, 0.14)',
                color: deltaPct >= 0 ? '#10b981' : '#f43f5e'
              }}
            >
              {deltaPct >= 0 ? `+${deltaPct}%` : `${deltaPct}%`}
            </span>
          </div>
          <div className="flex items-baseline gap-2.5 mt-0.5">
            <span className="text-xl font-display font-bold tabular-num leading-none">
              {totalCompleted}
            </span>
            <span className="ui-micro tabular-num" style={{ color: 'var(--text-secondary)' }}>
              {t('dashboard.trendCompleted')} •{' '}
              {formatFocusHoursShort(totalFocusMins * 60, data.settings.language)}{' '}
              {t('dashboard.tabFocus')}
            </span>
          </div>
        </div>

        <div className="flex items-center elevated-box rounded-lg p-0.5 shrink-0">
          {([14, 30] as const).map((days) => (
            <button
              key={days}
              type="button"
              onClick={() => setRangeDays(days)}
              className={`px-2 py-0.5 rounded-md ui-micro font-semibold transition-colors ${
                rangeDays === days
                  ? 'accent-soft-badge'
                  : 'hover:bg-[var(--bg-hover)]'
              }`}
            >
              {days}d
            </button>
          ))}
        </div>
      </div>

      {/* Interactive Dual Area SVG (fixed balanced height) */}
      <div
        className="relative h-[190px] shrink-0 w-full my-auto"
        onMouseLeave={() => {
          setHoverIdx(null);
          setHoverPos(null);
        }}
        onMouseMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const relX = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
          const idx = Math.round((relX / Math.max(1, rect.width)) * (n - 1));
          setHoverIdx(Math.max(0, Math.min(points.length - 1, idx)));
          setHoverPos({ x: e.clientX, y: rect.top + 8 });
        }}
      >
        <svg
          viewBox={`0 0 ${w} ${h}`}
          preserveAspectRatio="none"
          className="w-full h-full overflow-visible"
        >
          <defs>
            <linearGradient id={gradCompId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.32" />
              <stop offset="100%" stopColor="var(--accent)" stopOpacity="0.02" />
            </linearGradient>
            <linearGradient id={gradFocusId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={focusColor} stopOpacity="0.28" />
              <stop offset="100%" stopColor={focusColor} stopOpacity="0.02" />
            </linearGradient>
          </defs>

          {/* Subtle horizontal gridlines */}
          {[0.25, 0.5, 0.75, 1].map((frac) => {
            const y = padTop + frac * (h - padTop - padBot);
            return (
              <line
                key={frac}
                x1="0"
                y1={y}
                x2={w}
                y2={y}
                stroke="var(--border-subtle)"
                strokeDasharray="3 3"
                vectorEffect="non-scaling-stroke"
              />
            );
          })}

          {/* Focus series (high-contrast complementary hue) */}
          <path d={focusArea} fill={`url(#${gradFocusId})`} />
          <path
            d={focusLine}
            fill="none"
            stroke={focusColor}
            strokeWidth="2"
            vectorEffect="non-scaling-stroke"
          />

          {/* Completed items series (accent) */}
          <path d={compArea} fill={`url(#${gradCompId})`} />
          <path
            d={compLine}
            fill="none"
            stroke="var(--accent)"
            strokeWidth="2.2"
            vectorEffect="non-scaling-stroke"
          />

          {/* Hover vertical guide */}
          {hoverIdx !== null && compCoords[hoverIdx] && (
            <line
              x1={compCoords[hoverIdx].x}
              y1={padTop}
              x2={compCoords[hoverIdx].x}
              y2={h - padBot}
              stroke="var(--border-strong)"
              strokeDasharray="2 2"
              vectorEffect="non-scaling-stroke"
            />
          )}
        </svg>
      </div>

      {/* Bottom X-axis endpoints + Legend */}
      <div className="flex items-center justify-between gap-2 pt-1.5 shrink-0 ui-micro">
        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1.5 font-medium">
            <span
              className="w-2.5 h-2.5 rounded-full inline-block"
              style={{ backgroundColor: 'var(--accent)' }}
            />
            {t('dashboard.trendCompleted')}
          </span>
          <span className="inline-flex items-center gap-1.5 font-medium">
            <span
              className="w-2.5 h-2.5 rounded-full inline-block"
              style={{ backgroundColor: focusColor }}
            />
            {t('dashboard.trendFocusMin')}
          </span>
        </div>
        <span className="tabular-num" style={{ color: 'var(--text-muted)' }}>
          {points[0]?.shortLabel} → {points[points.length - 1]?.shortLabel}
        </span>
      </div>

      {hoveredPoint &&
        hoverPos &&
        createPortal(
          <div
            className="fixed z-50 pointer-events-none px-2.5 py-1.5 rounded-lg ui-meta shadow-lg border -translate-x-1/2 -translate-y-full tabular-num whitespace-nowrap"
            style={{
              left: hoverPos.x,
              top: hoverPos.y,
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-strong)',
              color: 'var(--text-primary)'
            }}
          >
            <span className="font-bold">{hoveredPoint.date}</span> •{' '}
            {hoveredPoint.completed} {t('dashboard.trendCompleted').toLowerCase()} •{' '}
            {formatFocusHoursShort(
              hoveredPoint.focusMins * 60,
              data.settings.language
            )}
          </div>,
          document.body
        )}
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* 6. TrackerShareDonut (Middle-right top multi-segment donut)                */
/* -------------------------------------------------------------------------- */

interface TrackerShareDonutProps {
  data: AppData;
}

export const TrackerShareDonut: React.FC<TrackerShareDonutProps> = ({ data }) => {
  const { t } = useTranslation();
  const today = getTodayString();
  const [hoveredSeg, setHoveredSeg] = useState<{
    name: string;
    count: number;
    pct: number;
    x: number;
    y: number;
  } | null>(null);

  const activeTrackers = useMemo(
    () => data.trackers.filter((tr) => !tr.archived),
    [data.trackers]
  );

  const { segments, total7d } = useMemo(() => {
    const counts: Array<{ id: string; name: string; color: string; count: number }> = [];
    for (const tr of activeTrackers) {
      let c = 0;
      for (let i = 0; i < 7; i++) {
        const d = addDays(today, -i);
        const entry = data.entries[entryKey(tr.id, d)];
        if (entry && entry.value > 0) c += 1;
      }
      if (c > 0) {
        counts.push({
          id: tr.id,
          name: tr.name,
          color: (PALETTES[tr.palette] ?? PALETTES.sage).swatch,
          count: c
        });
      }
    }
    counts.sort((a, b) => b.count - a.count);
    const total = counts.reduce((acc, s) => acc + s.count, 0);
    return { segments: counts.slice(0, 5), total7d: total };
  }, [activeTrackers, data.entries, today]);

  const size = 96;
  const stroke = 11;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const gap = segments.length > 1 ? 4 : 0;

  let cumulativeOffset = 0;

  return (
    <div className="flex items-center justify-between gap-3 shrink-0">
      <div className="min-w-0 flex-1 space-y-1.5">
        <div className="font-display font-bold ui-card-title truncate">
          {t('dashboard.shareDonutTitle')}
        </div>
        {segments.length === 0 ? (
          <div className="ui-micro" style={{ color: 'var(--text-muted)' }}>
            {t('dashboard.noTasksToday')}
          </div>
        ) : (
          <div className="space-y-1">
            {segments.slice(0, 4).map((seg) => {
              const pct = total7d > 0 ? Math.round((seg.count / total7d) * 100) : 0;
              return (
                <div
                  key={seg.id}
                  className="flex items-center justify-between gap-1.5 ui-micro"
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: seg.color }}
                    />
                    <span className="truncate font-medium">{seg.name}</span>
                  </div>
                  <span
                    className="tabular-num font-semibold shrink-0"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    {pct}%
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="relative shrink-0" style={{ width: size, height: size }}>
        <svg width={size} height={size} className="-rotate-90">
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="var(--bg-elevated)"
            strokeWidth={stroke}
          />
          {segments.map((seg) => {
            const frac = total7d > 0 ? seg.count / total7d : 0;
            const segLen = Math.max(0, frac * circumference - gap);
            const dashOffset = -cumulativeOffset;
            cumulativeOffset += frac * circumference;
            const pct = total7d > 0 ? Math.round(frac * 100) : 0;
            return (
              <circle
                key={seg.id}
                cx={size / 2}
                cy={size / 2}
                r={radius}
                fill="none"
                stroke={seg.color}
                strokeWidth={stroke}
                strokeDasharray={`${segLen} ${circumference}`}
                strokeDashoffset={dashOffset}
                className="transition-all duration-500 cursor-pointer hover:opacity-85"
                onMouseEnter={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  setHoveredSeg({
                    name: seg.name,
                    count: seg.count,
                    pct,
                    x: rect.left + rect.width / 2,
                    y: rect.top
                  });
                }}
                onMouseLeave={() => setHoveredSeg(null)}
              />
            );
          })}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
          <span className="text-base font-display font-bold tabular-num leading-none">
            {total7d}
          </span>
          <span className="ui-micro mt-0.5" style={{ color: 'var(--text-muted)' }}>
            7d
          </span>
        </div>
      </div>

      {hoveredSeg &&
        createPortal(
          <div
            className="fixed z-50 pointer-events-none px-2.5 py-1 rounded-lg ui-meta shadow-lg border -translate-x-1/2 -translate-y-full -mt-1 tabular-num whitespace-nowrap"
            style={{
              left: hoveredSeg.x,
              top: hoveredSeg.y,
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-strong)',
              color: 'var(--text-primary)'
            }}
          >
            <span className="font-semibold">{hoveredSeg.name}</span>: {hoveredSeg.count}d (
            {hoveredSeg.pct}%)
          </div>,
          document.body
        )}
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* 7. HorizontalDayTimeline (Bottom-right horizontal milestone strip)         */
/* -------------------------------------------------------------------------- */

interface HorizontalDayTimelineProps {
  tasks: DayTask[];
  nextUpTaskId: string | null;
  onEditDayTask: (task: DayTask) => void;
  onFocusTask?: (task: DayTask) => void;
}

export const HorizontalDayTimeline: React.FC<HorizontalDayTimelineProps> = ({
  tasks,
  onEditDayTask,
  onFocusTask
}) => {
  const { t } = useTranslation();
  const [nowMinutes, setNowMinutes] = useState<number>(() => {
    const n = new Date();
    return n.getHours() * 60 + n.getMinutes();
  });
  const [activeHoverId, setActiveHoverId] = useState<string | null>(null);
  const [barTip, setBarTip] = useState<{
    task: DayTask;
    swatch: string;
    durationLabel: string;
    x: number;
    y: number;
  } | null>(null);

  useEffect(() => {
    const id = window.setInterval(() => {
      const n = new Date();
      setNowMinutes(n.getHours() * 60 + n.getMinutes());
    }, 60_000);
    return () => window.clearInterval(id);
  }, []);

  const { parsedBlocks, laneCount } = useMemo(() => {
    const list = tasks
      .filter((dt) => !dt.allDay && Boolean(dt.startTime))
      .map((task) => {
        const start = parseHhmmToMinutes(task.startTime) ?? 0;
        const parsedEnd = parseHhmmToMinutes(task.endTime);
        const end =
          parsedEnd === null
            ? Math.min(1440, start + 30)
            : parsedEnd > start
              ? parsedEnd
              : 1440;
        const durationMin = Math.max(15, end - start);
        const swatch = (PALETTES[task.palette] ?? PALETTES.sage).swatch;
        return { task, start, end, durationMin, swatch };
      })
      .sort((a, b) => a.start - b.start || a.end - b.end);

    // Greedy interval-graph lane packing: supports unlimited overlapping tasks with zero collisions
    const laneEnds: number[] = [];
    const blocks = list.map((item) => {
      let lane = laneEnds.findIndex((endMin) => item.start >= endMin);
      if (lane === -1) {
        lane = laneEnds.length;
        laneEnds.push(item.end);
      } else {
        laneEnds[lane] = item.end;
      }
      return { ...item, lane };
    });

    return {
      parsedBlocks: blocks,
      laneCount: Math.max(1, laneEnds.length)
    };
  }, [tasks]);

  const barPad = 2;
  const laneGap = 2;
  const laneHeight = laneCount === 1 ? 20 : laneCount === 2 ? 15 : 12;
  const barTrackHeight =
    barPad * 2 + laneCount * laneHeight + (laneCount - 1) * laneGap;
  const barStartMin = useMemo(() => {
    const earliest = parsedBlocks.length > 0 ? parsedBlocks[0].start : 360;
    return earliest < 360 ? Math.floor(earliest / 60) * 60 : 360; // default 06:00
  }, [parsedBlocks]);
  const barEndMin = 1440; // 24:00
  const barSpan = Math.max(60, barEndMin - barStartMin);

  const nowPct =
    nowMinutes >= barStartMin && nowMinutes <= barEndMin
      ? ((nowMinutes - barStartMin) / barSpan) * 100
      : null;

  const nowHhmm = `${String(Math.floor(nowMinutes / 60)).padStart(2, '0')}:${String(
    nowMinutes % 60
  ).padStart(2, '0')}`;

  const hourTicks = useMemo(() => {
    const ticks: number[] = [];
    const step = barStartMin < 360 ? 360 : 360; // every 6 hours
    for (let m = barStartMin; m <= barEndMin; m += step) {
      ticks.push(m);
    }
    if (ticks[ticks.length - 1] !== barEndMin) ticks.push(barEndMin);
    return ticks;
  }, [barStartMin]);

  return (
    <div className="px-1 py-0.5 flex flex-col gap-1.5 overflow-hidden animate-card-in">
      {/* Header */}
      <div className="flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-1.5 min-w-0">
          <Clock className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent)' }} />
          <h2 className="font-display font-bold ui-card-title truncate">
            {t('dashboard.timelineTitle')}
          </h2>
          {parsedBlocks.length > 0 && (
            <span className="px-1.5 py-0.5 rounded-md ui-micro font-semibold elevated-box tabular-num shrink-0" style={{ color: 'var(--text-secondary)' }}>
              {t('dashboard.timelineBlocks', { count: parsedBlocks.length })}
            </span>
          )}
        </div>
        <span
          className="ui-micro tabular-num font-semibold shrink-0"
          style={{ color: 'var(--accent)' }}
        >
          {nowHhmm}
        </span>
      </div>

      {parsedBlocks.length === 0 ? (
        <div
          className="flex-1 flex flex-col items-center justify-center gap-1 text-center ui-meta min-h-[96px]"
          style={{ color: 'var(--text-muted)' }}
        >
          <Sparkles className="w-4 h-4 opacity-50" style={{ color: 'var(--accent)' }} />
          <span>{t('dashboard.timelineEmpty')}</span>
        </div>
      ) : (
        <>
          {/* Proportional Day Bar (06:00–24:00) + live NOW cursor */}
          <div className="shrink-0 space-y-1">
            <div
              className="w-full rounded-xl overflow-y-auto no-scrollbar max-h-[84px]"
              style={{ backgroundColor: 'var(--bg-elevated)' }}
            >
              <div
                className="relative w-full overflow-hidden"
                style={{ height: barTrackHeight }}
              >
                {parsedBlocks.map((b) => {
                  const leftPct = Math.max(0, ((b.start - barStartMin) / barSpan) * 100);
                  const widthPct = Math.max(
                    2.2,
                    ((Math.min(b.end, barEndMin) - Math.max(b.start, barStartMin)) /
                      barSpan) *
                      100
                  );
                  const clampedWidth = Math.min(100 - leftPct, widthPct);
                  const isHovered = activeHoverId === b.task.id;
                  const isDimmed = activeHoverId !== null && !isHovered;
                  const isUpcoming = !b.task.completed && b.start > nowMinutes;
                  const isOngoing =
                    !b.task.completed && nowMinutes >= b.start && nowMinutes < b.end;
                  const baseOpacity = b.task.completed
                    ? 0.42
                    : isOngoing
                      ? 0.98
                      : isUpcoming
                        ? 0.52
                        : 0.72;
                  const showInlineLabel = laneCount === 1 && clampedWidth >= 16;
                  return (
                    <button
                      key={b.task.id}
                      type="button"
                      onClick={() => onEditDayTask(b.task)}
                      onDoubleClick={() => onFocusTask?.(b.task)}
                      onMouseEnter={(e) => {
                        setActiveHoverId(b.task.id);
                        const r = e.currentTarget.getBoundingClientRect();
                        setBarTip({
                          task: b.task,
                          swatch: b.swatch,
                          durationLabel: formatHoursCompact(b.durationMin),
                          x: r.left + r.width / 2,
                          y: r.top
                        });
                      }}
                      onMouseLeave={() => {
                        setActiveHoverId(null);
                        setBarTip(null);
                      }}
                      className="absolute rounded-[4px] px-1.5 flex items-center overflow-hidden transition-all duration-150 focus:outline-none text-left"
                      style={{
                        left: `${leftPct}%`,
                        width: `${clampedWidth}%`,
                        top: barPad + b.lane * (laneHeight + laneGap),
                        height: laneHeight,
                        backgroundColor: b.swatch,
                        opacity: isHovered ? 1 : isDimmed ? 0.25 : baseOpacity,
                        filter: isHovered ? 'brightness(1.16)' : undefined
                      }}
                    >
                      {showInlineLabel && (
                        <span className="ui-micro font-bold text-white truncate leading-none drop-shadow-sm">
                          {b.task.title}
                        </span>
                      )}
                    </button>
                  );
                })}

                {/* Live NOW vertical cursor */}
                {nowPct !== null && (
                  <div
                    className="pointer-events-none absolute top-0 bottom-0 w-[2px] z-10"
                    style={{
                      left: `${nowPct}%`,
                      backgroundColor: '#f43f5e',
                      boxShadow: '0 0 6px rgba(244, 63, 94, 0.85)'
                    }}
                  />
                )}
              </div>
            </div>

            {/* Compact hour ticks */}
            <div
              className="flex items-center justify-between ui-micro tabular-num leading-none"
              style={{ color: 'var(--text-muted)' }}
            >
              {hourTicks.map((m) => (
                <span key={m}>{String(Math.floor(m / 60)).padStart(2, '0')}:00</span>
              ))}
            </div>
          </div>
        </>
      )}

      {barTip &&
        createPortal(
          <div
            className="fixed z-50 pointer-events-none px-2.5 py-1.5 rounded-lg ui-meta shadow-lg border -translate-x-1/2 -translate-y-full -mt-1.5 max-w-[240px]"
            style={{
              left: barTip.x,
              top: barTip.y,
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-strong)',
              color: 'var(--text-primary)'
            }}
          >
            <div className="flex items-center gap-1.5">
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: barTip.swatch }}
              />
              <span className="font-semibold truncate">{barTip.task.title}</span>
            </div>
            <div
              className="ui-micro tabular-num mt-0.5"
              style={{ color: 'var(--text-secondary)' }}
            >
              {barTip.task.startTime}
              {barTip.task.endTime ? `–${barTip.task.endTime}` : ''} •{' '}
              {barTip.durationLabel}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* 8. Compact14DayBars (Bottom-left alternate Bar Chart view)                 */
/* -------------------------------------------------------------------------- */

export const Compact14DayBars: React.FC<{ data: AppData }> = ({ data }) => {
  const { t } = useTranslation();
  const today = getTodayString();
  const [hoveredTip, setHoveredTip] = useState<{
    text: string;
    x: number;
    y: number;
  } | null>(null);

  const activeTrackers = useMemo(
    () => data.trackers.filter((tr) => !tr.archived),
    [data.trackers]
  );

  const last14Days = useMemo(() => {
    const days: Array<{
      date: string;
      shortLabel: string;
      count: number;
      isToday: boolean;
    }> = [];
    for (let i = 13; i >= 0; i--) {
      const dateStr = addDays(today, -i);
      const completedTrackerIds = new Set<string>();
      for (const tr of activeTrackers) {
        const entry = data.entries[entryKey(tr.id, dateStr)];
        if (entry && entry.value > 0) completedTrackerIds.add(tr.id);
      }
      let standaloneDone = 0;
      for (const dt of data.dayTasks ?? []) {
        if (dt.date !== dateStr || !dt.completed) continue;
        if (dt.trackerId) completedTrackerIds.add(dt.trackerId);
        else standaloneDone++;
      }
      days.push({
        date: dateStr,
        shortLabel: dateStr.slice(8),
        count: completedTrackerIds.size + standaloneDone,
        isToday: i === 0
      });
    }
    return days;
  }, [today, activeTrackers, data.entries, data.dayTasks]);

  const max14 = Math.max(1, ...last14Days.map((d) => d.count));

  return (
    <div className="flex-1 flex items-end gap-1.5 pt-1 min-h-[96px] animate-tab-in">
      {last14Days.map((d) => {
        const heightPct =
          d.count > 0 ? Math.max(14, Math.round((d.count / max14) * 100)) : 8;
        return (
          <div
            key={d.date}
            className="flex-1 h-full flex flex-col items-center justify-end gap-1"
          >
            <div className="w-full flex-1 flex items-end">
              <div
                className="w-full rounded-t-md transition-all duration-300 cursor-pointer hover:brightness-110"
                style={{
                  height: `${heightPct}%`,
                  backgroundColor:
                    d.count > 0 ? 'var(--accent)' : 'var(--bg-elevated)',
                  opacity: d.isToday ? 1 : d.count > 0 ? 0.82 : 0.7
                }}
                onMouseEnter={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  setHoveredTip({
                    text: `${d.date}: ${d.count} ${t('common.done').toLowerCase()}`,
                    x: rect.left + rect.width / 2,
                    y: rect.top
                  });
                }}
                onMouseLeave={() => setHoveredTip(null)}
              />
            </div>
            <span
              className={`ui-micro tabular-num ${d.isToday ? 'font-bold' : ''}`}
              style={{
                color: d.isToday ? 'var(--accent)' : 'var(--text-muted)'
              }}
            >
              {d.shortLabel}
            </span>
          </div>
        );
      })}

      {hoveredTip &&
        createPortal(
          <div
            className="fixed z-50 pointer-events-none px-2.5 py-1.5 rounded-lg ui-label shadow-lg border -translate-x-1/2 -translate-y-full -mt-2 tabular-num whitespace-nowrap"
            style={{
              left: hoveredTip.x,
              top: hoveredTip.y,
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-strong)',
              color: 'var(--text-primary)'
            }}
          >
            {hoveredTip.text}
          </div>,
          document.body
        )}
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* Legacy export preserved for backward compatibility                         */
/* -------------------------------------------------------------------------- */

interface DashboardInsightsCardProps {
  data: AppData;
}

export const DashboardInsightsCard: React.FC<DashboardInsightsCardProps> = ({
  data
}) => {
  const { t } = useTranslation();
  const today = getTodayString();
  const [chartTab, setChartTab] = useState<'14d' | 'weekday' | 'focus'>('14d');
  const focusSummary = useMemo(
    () => calculateFocusSummary(data.focusSessions, today),
    [data.focusSessions, today]
  );

  const weekdayStats = useMemo(() => {
    const activeTrackers = data.trackers.filter((tr) => !tr.archived);
    const buckets = Array.from({ length: 7 }, () => ({ done: 0, due: 0 }));
    for (let i = 29; i >= 0; i--) {
      const d = addDays(today, -i);
      const dow = parseLocalDate(d).getDay();
      for (const tr of activeTrackers) {
        if (!isTrackerDueOnDate(tr, d)) continue;
        buckets[dow].due++;
        const entry = data.entries[entryKey(tr.id, d)];
        if (entry && entry.value > 0) buckets[dow].done++;
      }
    }
    const labels = t(
      data.settings.weekStart === 1
        ? 'weekdaysShortMonFirst'
        : 'weekdaysShortSunFirst',
      { returnObjects: true }
    ) as string[];
    const order =
      data.settings.weekStart === 1 ? [1, 2, 3, 4, 5, 6, 0] : [0, 1, 2, 3, 4, 5, 6];
    return order.map((dow, idx) => ({
      dow,
      label: labels[idx] ?? String(dow),
      pct: buckets[dow].due > 0 ? Math.round((buckets[dow].done / buckets[dow].due) * 100) : 0
    }));
  }, [data.trackers, data.entries, data.settings.weekStart, today, t]);

  return (
    <div className="surface-card ui-card flex flex-col min-h-0 h-full">
      <div className="flex items-center justify-between gap-2 mb-2 shrink-0">
        <div className="flex items-center gap-1.5">
          <BarChart3 className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
          <h2 className="font-display font-bold ui-card-title">
            {t('dashboard.last14Days')}
          </h2>
        </div>
        <div className="flex items-center elevated-box rounded-lg p-0.5">
          {(['14d', 'weekday', 'focus'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setChartTab(tab)}
              className={`px-2 py-0.5 rounded-md ui-micro font-semibold ${
                chartTab === tab ? 'accent-soft-badge' : ''
              }`}
            >
              {tab}
            </button>
          ))}
        </div>
      </div>
      {chartTab === '14d' ? (
        <Compact14DayBars data={data} />
      ) : chartTab === 'weekday' ? (
        <div className="flex-1 flex items-end gap-2 min-h-0">
          {weekdayStats.map((w) => (
            <div key={w.dow} className="flex-1 h-full flex flex-col items-center justify-end gap-1">
              <div className="w-full flex-1 flex items-end">
                <div
                  className="w-full rounded-t-md"
                  style={{
                    height: `${Math.max(10, w.pct)}%`,
                    backgroundColor: 'var(--accent)'
                  }}
                />
              </div>
              <span className="ui-micro">{w.label}</span>
            </div>
          ))}
        </div>
      ) : (
        <div className="flex-1 flex items-center justify-center ui-meta">
          {formatFocusHoursShort(focusSummary.weekSeconds, data.settings.language)}
        </div>
      )}
    </div>
  );
};

export const Last14DaysCard = DashboardInsightsCard;
