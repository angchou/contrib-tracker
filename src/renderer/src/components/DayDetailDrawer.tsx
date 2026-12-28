import React from 'react';
import { Check, Clock, Minus, Pencil, Plus, Star, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { isTrackerDueOnDate } from '../../../shared/aggregations';
import { PALETTES } from '../../../shared/palettes';
import { entryKey } from '../../../shared/types';
import type { AppData, DayTask, Tracker } from '../../../shared/types';

interface DayDetailDrawerProps {
  date: string;
  data: AppData;
  onClose: () => void;
  onUpsert: (trackerId: string, date: string, value: number, note?: string) => Promise<void>;
  onOpenFullEntry: (tracker: Tracker, date: string) => void;
  onAddDayTask: (date: string) => void;
  onEditDayTask: (task: DayTask) => void;
  onToggleDayTask: (task: DayTask) => Promise<void>;
}

export const DayDetailDrawer: React.FC<DayDetailDrawerProps> = ({
  date,
  data,
  onClose,
  onUpsert,
  onOpenFullEntry,
  onAddDayTask,
  onEditDayTask,
  onToggleDayTask
}) => {
  const { t } = useTranslation();
  const activeTrackers = data.trackers.filter((tr) => {
    if (tr.archived) return false;
    if (isTrackerDueOnDate(tr, date)) return true;
    return (data.entries[entryKey(tr.id, date)]?.value ?? 0) > 0;
  });
  const dayTasks = (data.dayTasks ?? []).filter((dt) => dt.date === date);
  const mergedTrackerIds = new Set(
    dayTasks
      .filter((dt) => Boolean(dt.trackerId))
      .map((dt) => dt.trackerId as string)
  );
  const standaloneTrackers = activeTrackers.filter(
    (tr) => !mergedTrackerIds.has(tr.id)
  );

  const formatTaskTime = (task: DayTask) => {
    if (task.allDay || (!task.startTime && !task.endTime)) {
      return t('dayTask.allDay');
    }
    if (task.startTime && task.endTime) {
      return `${task.startTime}–${task.endTime}`;
    }
    return task.startTime || task.endTime || t('dayTask.allDay');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-xs animate-modal-backdrop"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg h-full flex flex-col border-l p-6 animate-drawer-in"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)'
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between pb-4 border-b" style={{ borderColor: 'var(--border-subtle)' }}>
          <div>
            <h2 className="font-display font-bold text-lg">
              {t('calendar.dayActivity', { date })}
            </h2>
            <p className="text-xs tabular-num mt-0.5" style={{ color: 'var(--text-secondary)' }}>
              {standaloneTrackers.length + dayTasks.length} {t('nav.trackers').toLowerCase()}
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-[var(--bg-elevated)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto py-4 space-y-4">
          {/* One-off Day Tasks Section */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span
                className="text-xs font-semibold uppercase tracking-wider"
                style={{ color: 'var(--text-muted)' }}
              >
                {t('dayTask.sectionTitle')} ({dayTasks.length})
              </span>
              <button
                onClick={() => onAddDayTask(date)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold accent-soft-badge hover:brightness-105"
              >
                <Plus className="w-3.5 h-3.5" />
                {t('dayTask.addTask')}
              </button>
            </div>

            {dayTasks.map((task) => {
              const swatch = (PALETTES[task.palette] ?? PALETTES.sage).swatch;
              const linkedEntry = task.trackerId
                ? data.entries[entryKey(task.trackerId, date)]
                : undefined;
              const isDone = task.trackerId
                ? task.completed || (linkedEntry?.value ?? 0) > 0
                : task.completed;
              const displayNote = task.note || linkedEntry?.note;
              return (
                <div
                  key={task.id}
                  className="p-3.5 rounded-2xl elevated-box space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      {task.trackerId ? (
                        <Star
                          className="w-3.5 h-3.5 shrink-0"
                          style={{ color: swatch }}
                          fill={isDone ? swatch : 'none'}
                        />
                      ) : (
                        <span
                          className="w-2.5 h-2.5 rounded-[2px] rotate-45 shrink-0"
                          style={{ backgroundColor: swatch }}
                        />
                      )}
                      <div className="min-w-0">
                        <div
                          className={`font-display font-bold text-sm truncate ${
                            isDone ? 'line-through opacity-60' : ''
                          }`}
                        >
                          {task.title}
                        </div>
                        <div
                          className="text-[11px] inline-flex items-center gap-1 tabular-num"
                          style={{ color: 'var(--text-secondary)' }}
                        >
                          <Clock className="w-3 h-3" />
                          {formatTaskTime(task)}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        onClick={() => onToggleDayTask(task)}
                        className="px-2.5 py-1.5 rounded-xl text-xs font-semibold border flex items-center gap-1 transition-all"
                        style={{
                          backgroundColor: isDone ? swatch : 'transparent',
                          borderColor: isDone ? swatch : 'var(--border-strong)',
                          color: isDone ? '#ffffff' : 'var(--text-primary)'
                        }}
                        title={t('schedule.markDone')}
                      >
                        <Check className="w-3.5 h-3.5" />
                        {isDone ? t('common.done') : t('common.notDone')}
                      </button>
                      <button
                        onClick={() => onEditDayTask(task)}
                        className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)]"
                        title={t('common.edit')}
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {displayNote && (
                    <p
                      className="text-xs px-2.5 py-1.5 rounded-lg"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        color: 'var(--text-secondary)'
                      }}
                    >
                      {displayNote}
                    </p>
                  )}
                </div>
              );
            })}
          </div>

          {/* Recurring Trackers Section (excludes trackers merged into Tracker Time above) */}
          {standaloneTrackers.length > 0 && (
          <div className="space-y-2.5">
            <div
              className="text-xs font-semibold uppercase tracking-wider"
              style={{ color: 'var(--text-muted)' }}
            >
              {t('nav.trackers')}
            </div>
            {standaloneTrackers.map((tracker) => {
            const entry = data.entries[entryKey(tracker.id, date)];
            const val = entry?.value ?? 0;
            const swatch = (PALETTES[tracker.palette] ?? PALETTES.sage).swatch;

            return (
              <div
                key={tracker.id}
                className="p-4 rounded-2xl elevated-box space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-3 h-3 rounded-full shrink-0"
                      style={{ backgroundColor: swatch }}
                    />
                    <span className="font-display font-bold text-sm truncate">
                      {tracker.name}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {tracker.mode === 'boolean' ? (
                      <button
                        onClick={() =>
                          onUpsert(tracker.id, date, val > 0 ? 0 : 1, entry?.note)
                        }
                        className="px-3 py-1.5 rounded-xl text-xs font-semibold border flex items-center gap-1 transition-all"
                        style={{
                          backgroundColor: val > 0 ? swatch : 'transparent',
                          borderColor: val > 0 ? swatch : 'var(--border-strong)',
                          color: val > 0 ? '#ffffff' : 'var(--text-primary)'
                        }}
                      >
                        <Check className="w-3.5 h-3.5" />
                        {val > 0 ? t('common.done') : t('common.notDone')}
                      </button>
                    ) : (
                      <div className="flex items-center gap-1">
                        <button
                          onClick={() =>
                            onUpsert(
                              tracker.id,
                              date,
                              Math.max(0, val - 1),
                              entry?.note
                            )
                          }
                          className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] border"
                          style={{ borderColor: 'var(--border-subtle)' }}
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <span className="min-w-[36px] text-center tabular-num font-bold text-sm">
                          {val}
                        </span>
                        <button
                          onClick={() =>
                            onUpsert(tracker.id, date, val + 1, entry?.note)
                          }
                          className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] border"
                          style={{ borderColor: 'var(--border-subtle)' }}
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}

                    <button
                      onClick={() => onOpenFullEntry(tracker, date)}
                      className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)]"
                      title={t('common.edit')}
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {entry?.note && (
                  <p
                    className="text-xs px-2.5 py-1.5 rounded-lg"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      color: 'var(--text-secondary)'
                    }}
                  >
                    {entry.note}
                  </p>
                )}
              </div>
            );
          })}
          </div>
          )}
        </div>
      </div>
    </div>
  );
};
