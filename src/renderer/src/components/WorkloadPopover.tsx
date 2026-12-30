import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  Activity,
  AlertTriangle,
  CalendarClock,
  CalendarOff,
  CheckCircle2,
  ShieldAlert,
  Sparkles,
  X
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
  formatHoursCompact,
  type BurnoutReport,
  type WorkloadReason
} from '../../../shared/burnoutUtils';

interface WorkloadPopoverProps {
  report: BurnoutReport;
  anchorRect: { top: number; bottom: number; left: number; right: number; width: number };
  onClose: () => void;
  onPlanBreak?: () => void;
  onOpenHeaviestDay?: (date: string) => void;
}

const TIER_META = {
  balanced: {
    color: '#10b981',
    bg: 'rgba(16, 185, 129, 0.14)',
    Icon: CheckCircle2
  },
  heavy: {
    color: '#f59e0b',
    bg: 'rgba(245, 158, 11, 0.14)',
    Icon: AlertTriangle
  },
  overload: {
    color: '#f43f5e',
    bg: 'rgba(244, 63, 94, 0.15)',
    Icon: ShieldAlert
  }
} as const;

export const WorkloadPopover: React.FC<WorkloadPopoverProps> = ({
  report,
  anchorRect,
  onClose,
  onPlanBreak,
  onOpenHeaviestDay
}) => {
  const { t } = useTranslation();
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    const onMouseDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('mousedown', onMouseDown);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('mousedown', onMouseDown);
    };
  }, [onClose]);

  const width = Math.min(370, window.innerWidth - 24);
  const pad = 12;
  const left = Math.min(
    Math.max(pad, anchorRect.left),
    Math.max(pad, window.innerWidth - width - pad)
  );
  const top = Math.min(window.innerHeight - 380, anchorRect.bottom + 8);

  const meta = TIER_META[report.tier];
  const TierIcon = meta.Icon;

  const limitMinutes = report.dailyLimitHours * 60;
  const maxDayMins = Math.max(
    limitMinutes,
    ...report.last7Days.map((d) => d.mergedMinutes)
  );
  const limitLinePct = Math.min(
    94,
    Math.max(12, Math.round((limitMinutes / maxDayMins) * 100))
  );

  const renderReasonText = (r: WorkloadReason) => {
    switch (r.code) {
      case 'daily_overload':
        return t('workload.reasonDailyOverload', r.params);
      case 'heavy_week':
        return t('workload.reasonHeavyWeek', r.params);
      case 'long_stretch':
        return t('workload.reasonLongStretch', r.params);
      case 'late_night':
        return t('workload.reasonLateNight', r.params);
      case 'no_rest_days':
        return t('workload.reasonNoRest', r.params);
      case 'planned_recovery':
        return t('workload.reasonPlannedRecovery');
    }
  };

  return createPortal(
    <div
      ref={ref}
      className="fixed z-[125] surface-card rounded-2xl p-4 shadow-2xl space-y-3 animate-popover-in"
      style={{
        width,
        left,
        top: Math.max(pad, top),
        borderColor: 'var(--border-strong)',
        boxShadow: '0 18px 42px rgba(0, 0, 0, 0.36)'
      }}
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className="w-7 h-7 rounded-xl flex items-center justify-center shrink-0"
            style={{ backgroundColor: meta.bg, color: meta.color }}
          >
            <TierIcon className="w-4 h-4" />
          </span>
          <div className="min-w-0">
            <div className="font-display font-bold text-sm leading-tight truncate">
              {t(`workload.tier_${report.tier}`)}
            </div>
            <div className="ui-micro tabular-num" style={{ color: 'var(--text-muted)' }}>
              {t('workload.scoreLabel', {
                score: report.score,
                limit: `${report.dailyLimitHours}h`
              })}
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-1 rounded-lg hover:bg-[var(--bg-hover)]"
          style={{ color: 'var(--text-muted)' }}
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Risk Progress Bar */}
      <div className="space-y-1">
        <div
          className="w-full h-2 rounded-full overflow-hidden"
          style={{ backgroundColor: 'var(--bg-elevated)' }}
        >
          <div
            className="h-full rounded-full transition-all duration-500"
            style={{
              width: `${Math.max(4, report.score)}%`,
              backgroundColor: meta.color
            }}
          />
        </div>
        <div
          className="flex items-center justify-between ui-micro tabular-num"
          style={{ color: 'var(--text-muted)' }}
        >
          <span>
            {t('workload.todayMerged')}: <strong>{formatHoursCompact(report.todayMinutes)}</strong>
          </span>
          <span>
            {t('workload.weekMerged')}: <strong>{formatHoursCompact(report.weekTotalMinutes)}</strong>
          </span>
        </div>
      </div>

      {/* 7-Day Merged Workload Mini Bars + Dashed Daily Limit Line */}
      <div className="p-2.5 rounded-xl elevated-box space-y-1.5">
        <div className="flex items-center justify-between ui-micro" style={{ color: 'var(--text-muted)' }}>
          <span className="inline-flex items-center gap-1 font-semibold">
            <Activity className="w-3 h-3" style={{ color: 'var(--accent)' }} />
            {t('workload.last7DaysTitle')}
          </span>
          <span className="tabular-num">
            {t('workload.capLabel', { limit: `${report.dailyLimitHours}h` })}
          </span>
        </div>
        <div className="relative h-16 flex items-end gap-1.5 pt-2">
          <div
            className="pointer-events-none absolute left-0 right-0 border-t border-dashed opacity-60"
            style={{
              bottom: `calc(16px + (100% - 20px) * ${limitLinePct / 100})`,
              borderColor: '#f59e0b'
            }}
          />
          {report.last7Days.map((d) => {
            const pct =
              d.mergedMinutes > 0
                ? Math.max(12, Math.round((d.mergedMinutes / maxDayMins) * 100))
                : 6;
            const barColor = d.isBreakDay
              ? '#a855f7'
              : d.mergedMinutes > limitMinutes * 1.15
                ? '#f43f5e'
                : d.mergedMinutes >= limitMinutes * 0.95
                  ? '#f59e0b'
                  : 'var(--accent)';
            return (
              <div
                key={d.date}
                className="flex-1 h-full flex flex-col items-center justify-end gap-0.5"
                title={`${d.date}: ${formatHoursCompact(d.mergedMinutes)}`}
              >
                <div className="w-full flex-1 flex items-end">
                  <div
                    className="w-full rounded-t-md transition-all"
                    style={{
                      height: `${pct}%`,
                      backgroundColor:
                        d.mergedMinutes > 0 || d.isBreakDay
                          ? barColor
                          : 'var(--bg-surface)',
                      opacity: d.isToday ? 1 : 0.82
                    }}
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
        </div>
      </div>

      {/* Reasons / Signals */}
      <div className="space-y-1.5">
        {report.reasons.length === 0 ? (
          <div
            className="px-3 py-2 rounded-xl ui-meta flex items-center gap-2"
            style={{ backgroundColor: meta.bg, color: meta.color }}
          >
            <Sparkles className="w-3.5 h-3.5 shrink-0" />
            <span>{t('workload.balancedMessage')}</span>
          </div>
        ) : (
          report.reasons.map((r) => {
            const chipColor =
              r.severity === 'relief'
                ? '#10b981'
                : r.severity === 'high'
                  ? '#f43f5e'
                  : '#f59e0b';
            return (
              <div
                key={r.code}
                className="px-2.5 py-1.5 rounded-xl elevated-box ui-meta flex items-start gap-2"
              >
                <span
                  className="w-1.5 h-1.5 rounded-full mt-1.5 shrink-0"
                  style={{ backgroundColor: chipColor }}
                />
                <span style={{ color: 'var(--text-primary)' }}>
                  {renderReasonText(r)}
                </span>
              </div>
            );
          })
        )}
      </div>

      {/* Actionable Recovery Buttons */}
      <div className="flex items-center gap-2 pt-1">
        {report.heaviestDay && onOpenHeaviestDay && (
          <button
            type="button"
            onClick={() => {
              const target = report.heaviestDay!.date;
              onClose();
              onOpenHeaviestDay(target);
            }}
            className="ui-press flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl ui-meta font-semibold elevated-box hover:bg-[var(--bg-hover)]"
          >
            <CalendarClock className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
            <span className="truncate">{t('workload.openHeaviestDay')}</span>
          </button>
        )}
        {onPlanBreak && (
          <button
            type="button"
            onClick={() => {
              onClose();
              onPlanBreak();
            }}
            className="ui-press flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl ui-meta font-semibold accent-btn"
          >
            <CalendarOff className="w-3.5 h-3.5" />
            <span className="truncate">{t('workload.planBreak')}</span>
          </button>
        )}
      </div>
    </div>,
    document.body
  );
};
