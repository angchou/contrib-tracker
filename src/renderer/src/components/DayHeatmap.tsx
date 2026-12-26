import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { buildDayMatrix, getTodayString } from '../../../shared/aggregations';
import { getLevelColor } from '../../../shared/palettes';
import type { ContributionEntry, Tracker, WeekStart } from '../../../shared/types';

interface DayHeatmapProps {
  tracker: Tracker;
  year: number;
  weekStart: WeekStart;
  entries: Record<string, ContributionEntry>;
  isDark: boolean;
  onSelectDate: (date: string) => void;
  onQuickIncrement: (date: string) => void;
}

export const DayHeatmap: React.FC<DayHeatmapProps> = ({
  tracker,
  year,
  weekStart,
  entries,
  isDark,
  onSelectDate,
  onQuickIncrement
}) => {
  const { t } = useTranslation();
  const today = getTodayString();
  const [hovered, setHovered] = useState<{
    date: string;
    value: number;
    note?: string;
    x: number;
    y: number;
  } | null>(null);

  const matrix = useMemo(
    () => buildDayMatrix(year, weekStart, entries, tracker),
    [year, weekStart, entries, tracker]
  );

  const monthsShort = t('monthsShort', { returnObjects: true }) as string[];
  const weekdays = t(
    weekStart === 1 ? 'weekdaysShortMonFirst' : 'weekdaysShortSunFirst',
    { returnObjects: true }
  ) as string[];

  const cellSize = 16;
  const gap = 4;
  const colStep = cellSize + gap;

  const formatTooltipValue = (val: number) => {
    if (tracker.mode === 'boolean') {
      return val > 0 ? t('common.done') : t('common.notDone');
    }
    if (val <= 0) return `0 ${tracker.unit || ''}`.trim();
    return `${val} ${tracker.unit || ''}`.trim();
  };

  return (
    <div className="surface-card rounded-2xl p-5 relative">
      <div className="overflow-x-auto pb-2">
        <div className="inline-block min-w-max">
          {/* Month labels row */}
          <div className="relative h-5 mb-1" style={{ marginLeft: 32 }}>
            {matrix.monthLabels.map((ml) => (
              <span
                key={ml.month}
                className="absolute text-[11px] font-medium"
                style={{
                  left: ml.weekIndex * colStep,
                  color: 'var(--text-muted)'
                }}
              >
                {monthsShort[ml.month]}
              </span>
            ))}
          </div>

          <div className="flex">
            {/* Weekday labels */}
            <div
              className="flex flex-col mr-2 text-[10px] font-medium select-none"
              style={{ gap, color: 'var(--text-muted)', width: 24 }}
            >
              {weekdays.map((wd, idx) => (
                <div
                  key={idx}
                  className="flex items-center justify-end pr-0.5"
                  style={{ height: cellSize }}
                >
                  {idx % 2 === 0 ? wd : ''}
                </div>
              ))}
            </div>

            {/* Grid columns */}
            <div className="flex" style={{ gap }}>
              {matrix.weeks.map((week, wIdx) => (
                <div key={wIdx} className="flex flex-col" style={{ gap }}>
                  {week.map((cell) => {
                    if (!cell.inYear) {
                      return (
                        <div
                          key={cell.date}
                          style={{ width: cellSize, height: cellSize }}
                        />
                      );
                    }
                    const bg = getLevelColor(tracker.palette, cell.level, isDark);
                    const isToday = cell.date === today;

                    return (
                      <button
                        key={cell.date}
                        type="button"
                        onClick={(e) => {
                          if (e.shiftKey) {
                            onQuickIncrement(cell.date);
                          } else {
                            onSelectDate(cell.date);
                          }
                        }}
                        onMouseEnter={(e) => {
                          const rect = e.currentTarget.getBoundingClientRect();
                          setHovered({
                            date: cell.date,
                            value: cell.value,
                            note: cell.note,
                            x: rect.left + rect.width / 2,
                            y: rect.top
                          });
                        }}
                        onMouseLeave={() => setHovered(null)}
                        className={`rounded-[3px] transition-transform duration-150 hover:scale-125 focus:outline-none relative ${isToday ? 'animate-today-ring' : ''}`}
                        style={{
                          width: cellSize,
                          height: cellSize,
                          backgroundColor: bg,
                          boxShadow: isToday
                            ? '0 0 0 1.5px var(--accent)'
                            : undefined
                        }}
                        aria-label={`${cell.date}: ${formatTooltipValue(cell.value)}`}
                      />
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Legend & Hint */}
      <div className="mt-3 pt-3 border-t flex flex-wrap items-center justify-between gap-2 text-xs"
        style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}
      >
        <span>{t('common.shiftClickHint')}</span>
        <div className="flex items-center gap-1.5">
          <span>
            {tracker.mode === 'boolean' ? t('common.no') : t('common.less')}
          </span>
          {(tracker.mode === 'boolean'
            ? ([0, 4] as const)
            : ([0, 1, 2, 3, 4] as const)
          ).map((lvl) => (
            <span
              key={lvl}
              className="w-3 h-3 rounded-[3px] inline-block"
              style={{ backgroundColor: getLevelColor(tracker.palette, lvl, isDark) }}
            />
          ))}
          <span>
            {tracker.mode === 'boolean' ? t('common.yes') : t('common.more')}
          </span>
        </div>
      </div>

      {/* Floating Tooltip rendered in body portal so ancestor transforms never offset it */}
      {hovered &&
        createPortal(
          <div
            className="fixed z-50 pointer-events-none px-2.5 py-1.5 rounded-lg text-xs shadow-lg border -translate-x-1/2 -translate-y-full -mt-2"
            style={{
              left: hovered.x,
              top: hovered.y,
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-strong)',
              color: 'var(--text-primary)'
            }}
          >
            <div className="tabular-num font-semibold">
              {hovered.date} • {formatTooltipValue(hovered.value)}
            </div>
            {hovered.note && (
              <div
                className="text-[11px] max-w-[220px] truncate mt-0.5"
                style={{ color: 'var(--text-secondary)' }}
              >
                {hovered.note}
              </div>
            )}
          </div>,
          document.body
        )}
    </div>
  );
};
