import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { BarChart3 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { addDays, getTodayString } from '../../../shared/aggregations';
import { entryKey } from '../../../shared/types';
import type { AppData } from '../../../shared/types';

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
  size = 54
}) => {
  const pct = total > 0 ? Math.min(100, Math.round((done / total) * 100)) : 0;
  const stroke = 5;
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
          <span className="text-xs font-display font-bold tabular-num">
            {pct}%
          </span>
        </div>
      </div>
      <div className="hidden sm:block">
        <div className="text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>
          {label}
        </div>
        <div className="text-sm font-display font-bold tabular-num">
          {done}/{total}
        </div>
      </div>
    </div>
  );
};

interface Last14DaysCardProps {
  data: AppData;
}

export const Last14DaysCard: React.FC<Last14DaysCardProps> = ({ data }) => {
  const { t } = useTranslation();
  const today = getTodayString();
  const [hoveredBar, setHoveredBar] = useState<{
    date: string;
    count: number;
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
        if (dt.trackerId) {
          completedTrackerIds.add(dt.trackerId);
        } else {
          standaloneDone++;
        }
      }
      const count = completedTrackerIds.size + standaloneDone;
      days.push({
        date: dateStr,
        shortLabel: dateStr.slice(8),
        count,
        isToday: i === 0
      });
    }
    return days;
  }, [today, activeTrackers, data.entries, data.dayTasks]);

  const max14 = Math.max(1, ...last14Days.map((d) => d.count));

  return (
    <div
      className="surface-card rounded-2xl p-4 flex flex-col min-h-0 h-full animate-card-in"
      style={{ '--stagger': 4 } as React.CSSProperties}
    >
      <div className="flex items-start justify-between gap-2 mb-3 shrink-0">
        <div className="min-w-0">
          <h2 className="font-display font-bold text-sm truncate">
            {t('dashboard.last14Days')}
          </h2>
          <p className="text-[11px] truncate" style={{ color: 'var(--text-secondary)' }}>
            {t('dashboard.last14DaysSub')}
          </p>
        </div>
        <span className="icon-chip !w-7 !h-7 shrink-0">
          <BarChart3 className="w-3.5 h-3.5" />
        </span>
      </div>

      <div className="flex-1 min-h-[100px] flex items-end gap-1 pt-1">
        {last14Days.map((d) => {
          const heightPct =
            d.count > 0 ? Math.max(14, Math.round((d.count / max14) * 100)) : 6;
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
                    opacity: d.isToday ? 1 : d.count > 0 ? 0.8 : 0.75
                  }}
                  onMouseEnter={(e) => {
                    const rect = e.currentTarget.getBoundingClientRect();
                    setHoveredBar({
                      date: d.date,
                      count: d.count,
                      x: rect.left + rect.width / 2,
                      y: rect.top
                    });
                  }}
                  onMouseLeave={() => setHoveredBar(null)}
                />
              </div>
              <span
                className={`text-[9px] tabular-num ${
                  d.isToday ? 'font-bold' : ''
                }`}
                style={{
                  color: d.isToday ? 'var(--accent)' : 'var(--text-muted)'
                }}
              >
                {d.shortLabel}
              </span>
            </div>
          );
        })}
      </div>

      {hoveredBar &&
        createPortal(
          <div
            className="fixed z-50 pointer-events-none px-2.5 py-1.5 rounded-lg text-xs shadow-lg border -translate-x-1/2 -translate-y-full -mt-2 tabular-num whitespace-nowrap"
            style={{
              left: hoveredBar.x,
              top: hoveredBar.y,
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-strong)',
              color: 'var(--text-primary)'
            }}
          >
            <span className="font-semibold">{hoveredBar.date}</span> • {hoveredBar.count}
          </div>,
          document.body
        )}
    </div>
  );
};
