import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { BarChart3 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
  addDays,
  getTodayString,
  isTrackerDueOnDate,
  parseLocalDate
} from '../../../shared/aggregations';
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
          <span className="ui-label font-display font-bold tabular-num">
            {pct}%
          </span>
        </div>
      </div>
      <div className="hidden sm:block">
        <div className="ui-meta font-medium" style={{ color: 'var(--text-secondary)' }}>
          {label}
        </div>
        <div className="ui-card-title font-display font-bold tabular-num">
          {done}/{total}
        </div>
      </div>
    </div>
  );
};

interface DashboardInsightsCardProps {
  data: AppData;
}

export const DashboardInsightsCard: React.FC<DashboardInsightsCardProps> = ({
  data
}) => {
  const { t } = useTranslation();
  const today = getTodayString();
  const [chartTab, setChartTab] = useState<'14d' | 'weekday'>('14d');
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
  const avg14 = useMemo(() => {
    const sum = last14Days.reduce((acc, d) => acc + d.count, 0);
    return Math.round((sum / Math.max(1, last14Days.length)) * 10) / 10;
  }, [last14Days]);
  const avgLinePct = Math.min(95, Math.max(6, Math.round((avg14 / max14) * 100)));

  const weekdayStats = useMemo(() => {
    const completedTrackerDates = new Set<string>();
    for (const dt of data.dayTasks ?? []) {
      if (dt.trackerId && dt.completed) {
        completedTrackerDates.add(entryKey(dt.trackerId, dt.date));
      }
    }
    const buckets = Array.from({ length: 7 }, () => ({ done: 0, due: 0 }));
    for (let i = 29; i >= 0; i--) {
      const d = addDays(today, -i);
      const dow = parseLocalDate(d).getDay(); // 0..6
      for (const tr of activeTrackers) {
        if (!isTrackerDueOnDate(tr, d)) continue;
        buckets[dow].due++;
        const entry = data.entries[entryKey(tr.id, d)];
        if (
          (entry && entry.value > 0) ||
          completedTrackerDates.has(entryKey(tr.id, d))
        ) {
          buckets[dow].done++;
        }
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
    const todayDow = parseLocalDate(today).getDay();

    return order.map((dow, idx) => {
      const b = buckets[dow];
      const pct = b.due > 0 ? Math.round((b.done / b.due) * 100) : 0;
      return {
        dow,
        label: labels[idx] ?? String(dow),
        pct,
        done: b.done,
        due: b.due,
        isToday: dow === todayDow
      };
    });
  }, [activeTrackers, data.entries, data.dayTasks, data.settings.weekStart, today, t]);

  return (
    <div
      className="surface-card ui-card flex flex-col min-h-0 h-full animate-card-in"
      style={{ '--stagger': 4 } as React.CSSProperties}
    >
      <div className="flex items-start justify-between gap-2 mb-3 shrink-0">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <BarChart3
              className="w-3.5 h-3.5 shrink-0"
              style={{ color: 'var(--accent)' }}
            />
            <h2 className="font-display font-bold ui-card-title truncate">
              {chartTab === '14d'
                ? t('dashboard.last14Days')
                : t('dashboard.tabWeekday')}
            </h2>
          </div>
          <p className="ui-meta truncate mt-0.5" style={{ color: 'var(--text-secondary)' }}>
            {chartTab === '14d'
              ? `${t('dashboard.avgLabel')}: ${avg14}/d`
              : t('dashboard.weekdaySub')}
          </p>
        </div>

        <div className="flex items-center elevated-box rounded-lg p-0.5 shrink-0">
          <button
            type="button"
            onClick={() => setChartTab('14d')}
            className={`px-2 py-0.5 rounded-md ui-meta font-semibold transition-colors ${
              chartTab === '14d'
                ? 'accent-soft-badge'
                : 'hover:bg-[var(--bg-hover)]'
            }`}
          >
            {t('dashboard.tab14Days')}
          </button>
          <button
            type="button"
            onClick={() => setChartTab('weekday')}
            className={`px-2 py-0.5 rounded-md ui-meta font-semibold transition-colors ${
              chartTab === 'weekday'
                ? 'accent-soft-badge'
                : 'hover:bg-[var(--bg-hover)]'
            }`}
          >
            {t('dashboard.tabWeekday')}
          </button>
        </div>
      </div>

      {chartTab === '14d' ? (
        <div key="14d" className="relative flex-1 min-h-[100px] flex items-end gap-1 pt-2 animate-tab-in">
          {avg14 > 0 && (
            <div
              className="pointer-events-none absolute left-0 right-0 border-t border-dashed opacity-45"
              style={{
                bottom: `calc(18px + (100% - 24px) * ${avgLinePct / 100})`,
                borderColor: 'var(--accent)'
              }}
            />
          )}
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
                  className={`ui-micro tabular-num ${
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
      ) : (
        <div className="flex-1 min-h-[100px] flex items-end gap-2 pt-2">
          {weekdayStats.map((w) => {
            const heightPct = w.pct > 0 ? Math.max(14, w.pct) : 6;
            return (
              <div
                key={w.dow}
                className="flex-1 h-full flex flex-col items-center justify-end gap-1"
              >
                <span
                  className="ui-micro tabular-num font-semibold"
                  style={{
                    color: w.pct > 0 ? 'var(--text-secondary)' : 'var(--text-muted)'
                  }}
                >
                  {w.pct}%
                </span>
                <div className="w-full flex-1 flex items-end">
                  <div
                    className="w-full rounded-t-md transition-all duration-300 cursor-pointer hover:brightness-110"
                    style={{
                      height: `${heightPct}%`,
                      backgroundColor:
                        w.pct > 0 ? 'var(--accent)' : 'var(--bg-elevated)',
                      opacity: w.isToday ? 1 : w.pct > 0 ? 0.78 : 0.7
                    }}
                    onMouseEnter={(e) => {
                      const rect = e.currentTarget.getBoundingClientRect();
                      setHoveredTip({
                        text: `${w.label}: ${w.done}/${w.due} (${w.pct}%)`,
                        x: rect.left + rect.width / 2,
                        y: rect.top
                      });
                    }}
                    onMouseLeave={() => setHoveredTip(null)}
                  />
                </div>
                <span
                  className={`ui-micro font-semibold ${
                    w.isToday ? 'font-bold' : ''
                  }`}
                  style={{
                    color: w.isToday ? 'var(--accent)' : 'var(--text-muted)'
                  }}
                >
                  {w.label}
                </span>
              </div>
            );
          })}
        </div>
      )}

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

export const Last14DaysCard = DashboardInsightsCard;
