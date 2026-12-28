import React, { useEffect, useRef, useState } from 'react';
import { Check, Clock, Minus, Pencil, Plus, Star, Target, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { isTrackerDueOnDate } from '../../../shared/aggregations';
import { PALETTES } from '../../../shared/palettes';
import { entryKey } from '../../../shared/types';
import type { AppData, DayTask, Tracker } from '../../../shared/types';
import { playCompletionSound } from '../utils/notificationSound';

interface DayDetailDrawerProps {
  date: string;
  data: AppData;
  onClose: () => void;
  onUpsert: (trackerId: string, date: string, value: number, note?: string) => Promise<void>;
  onOpenFullEntry: (tracker: Tracker, date: string) => void;
  onAddDayTask: (date: string) => void;
  onEditDayTask: (task: DayTask) => void;
  onToggleDayTask: (task: DayTask) => Promise<void>;
  onFocusTask?: (task: DayTask) => void;
  onFocusTracker?: (tracker: Tracker, date: string) => void;
  onMorphTrackerChange?: (key: string, active: boolean) => void;
  onCompletingDayTaskChange?: (taskId: string, active: boolean) => void;
}

export const DayDetailDrawer: React.FC<DayDetailDrawerProps> = ({
  date,
  data,
  onClose,
  onUpsert,
  onOpenFullEntry,
  onAddDayTask,
  onEditDayTask,
  onToggleDayTask,
  onFocusTask,
  onFocusTracker,
  onMorphTrackerChange,
  onCompletingDayTaskChange
}) => {
  const { t } = useTranslation();
  const [completingMap, setCompletingMap] = useState<
    Record<string, 'exit' | 'collapse' | 'morph'>
  >({});
  const timersRef = useRef<number[]>([]);

  useEffect(() => {
    return () => {
      for (const id of timersRef.current) window.clearTimeout(id);
      timersRef.current = [];
    };
  }, []);

  const handleCompleteTask = (task: DayTask) => {
    if (completingMap[task.id]) return;
    playCompletionSound(data.settings.reminder.sound);

    // Tracker Time: smooth in-place spinning Star -> filled Circle morph (zero blink!)
    if (task.trackerId) {
      const mKey = entryKey(task.trackerId, task.date);
      setCompletingMap((prev) => ({ ...prev, [task.id]: 'morph' }));
      onMorphTrackerChange?.(mKey, true);
      const tCommit = window.setTimeout(async () => {
        try {
          await onToggleDayTask(task);
        } finally {
          setCompletingMap((prev) => {
            const next = { ...prev };
            delete next[task.id];
            return next;
          });
          onMorphTrackerChange?.(mKey, false);
        }
      }, 480);
      timersRef.current.push(tCommit);
      return;
    }

    setCompletingMap((prev) => ({ ...prev, [task.id]: 'exit' }));
    onCompletingDayTaskChange?.(task.id, true);

    const tCollapse = window.setTimeout(() => {
      setCompletingMap((prev) =>
        prev[task.id] ? { ...prev, [task.id]: 'collapse' } : prev
      );
    }, 300);

    const tDone = window.setTimeout(async () => {
      try {
        await onToggleDayTask(task);
      } finally {
        setCompletingMap((prev) => {
          const next = { ...prev };
          delete next[task.id];
          return next;
        });
        onCompletingDayTaskChange?.(task.id, false);
      }
    }, 590);

    timersRef.current.push(tCollapse, tDone);
  };

  const activeTrackers = data.trackers.filter((tr) => {
    if (tr.archived) return false;
    if (isTrackerDueOnDate(tr, date)) return true;
    return (data.entries[entryKey(tr.id, date)]?.value ?? 0) > 0;
  });
  const dayTasks = (data.dayTasks ?? []).filter((dt) => dt.date === date);
  const standaloneDayTasks = dayTasks.filter((dt) => !dt.trackerId);
  const trackerTimeByTrackerId = new Map<string, DayTask>();
  for (const dt of dayTasks) {
    if (dt.trackerId) trackerTimeByTrackerId.set(dt.trackerId, dt);
  }
  const activeTrackerIdSet = new Set(activeTrackers.map((tr) => tr.id));
  const mergedTrackerList: Array<{ tracker?: Tracker; task?: DayTask; keyId: string }> = [
    ...activeTrackers.map((tr) => ({
      tracker: tr,
      task: trackerTimeByTrackerId.get(tr.id),
      keyId: tr.id
    })),
    ...dayTasks
      .filter((dt) => dt.trackerId && !activeTrackerIdSet.has(dt.trackerId))
      .map((dt) => ({
        tracker: data.trackers.find((tr) => tr.id === dt.trackerId),
        task: dt,
        keyId: dt.trackerId as string
      }))
  ];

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
        className="w-full max-w-lg h-full flex flex-col border-l p-6 overflow-x-clip animate-drawer-in"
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
              {mergedTrackerList.length + standaloneDayTasks.length} {t('nav.trackers').toLowerCase()}
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-[var(--bg-elevated)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto overflow-x-clip -mx-6 px-6 py-4 space-y-4">
          {/* One-off Day Tasks Section */}
          <div>
            <div className="flex items-center justify-between mb-2.5">
              <span
                className="text-xs font-semibold uppercase tracking-wider"
                style={{ color: 'var(--text-muted)' }}
              >
                {t('dayTask.sectionTitle')} ({standaloneDayTasks.length})
              </span>
              <button
                onClick={() => onAddDayTask(date)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold accent-soft-badge hover:brightness-105"
              >
                <Plus className="w-3.5 h-3.5" />
                {t('dayTask.addTask')}
              </button>
            </div>

            {standaloneDayTasks.map((task, idx) => {
              const swatch = (PALETTES[task.palette] ?? PALETTES.sage).swatch;
              const isDone = task.completed;
              const phase = completingMap[task.id];
              const isCompleting = Boolean(phase);
              const isCollapsing = phase === 'collapse';
              const visualDone = isDone || isCompleting;
              const displayNote = task.note;
              const isLastDayTask = idx === standaloneDayTasks.length - 1;
              return (
                <div
                  key={task.id}
                  className={`task-collapse-wrap ${
                    isCollapsing ? 'is-collapsing' : ''
                  }`}
                  style={{
                    marginBottom: isCollapsing || isLastDayTask ? 0 : 10
                  }}
                >
                  <div className="task-collapse-inner">
                    <div
                      onDoubleClick={() => onFocusTask?.(task)}
                      className={`relative p-3.5 rounded-2xl elevated-box space-y-2 ${
                        isCompleting ? 'z-20 animate-task-pop-slide-drawer' : ''
                      }`}
                      style={isCompleting ? { borderColor: swatch } : undefined}
                    >
                      {isCompleting && (
                        <span
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-0 rounded-[inherit] overflow-hidden"
                        >
                          <span
                            className="block w-full h-full animate-task-fill-sweep"
                            style={{ backgroundColor: swatch }}
                          />
                        </span>
                      )}
                      <div className="relative z-10 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0 flex-1">
                          <span
                            className={`inline-flex items-center justify-center w-3.5 h-3.5 shrink-0 ${
                              isCompleting ? 'animate-task-symbol-pop' : ''
                            }`}
                          >
                            <span
                              className="w-2.5 h-2.5 rounded-[2px] rotate-45 shrink-0"
                              style={
                                visualDone
                                  ? { backgroundColor: swatch }
                                  : {
                                      backgroundColor: 'transparent',
                                      border: `1.5px solid ${swatch}`
                                    }
                              }
                            />
                          </span>
                          <div className="min-w-0 flex-1">
                            <div
                              className={`font-display font-bold text-sm truncate transition-opacity ${
                                visualDone ? 'line-through opacity-65' : ''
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
                            onClick={() => handleCompleteTask(task)}
                            className={`px-2.5 py-1.5 rounded-xl text-xs font-semibold border flex items-center gap-1 transition-all ${
                              isCompleting ? 'animate-task-symbol-pop' : ''
                            }`}
                            style={{
                              backgroundColor: visualDone ? swatch : 'transparent',
                              borderColor: visualDone ? swatch : 'var(--border-strong)',
                              color: visualDone ? '#ffffff' : 'var(--text-primary)'
                            }}
                            title={t('schedule.markDone')}
                          >
                            <Check className="w-3.5 h-3.5" />
                            {visualDone ? t('common.done') : t('common.notDone')}
                          </button>
                          {onFocusTask && (
                            <button
                              onClick={() => onFocusTask(task)}
                              className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)]"
                              style={{ color: 'var(--accent)' }}
                              title={t('focus.action')}
                            >
                              <Target className="w-3.5 h-3.5" />
                            </button>
                          )}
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
                          className="relative z-10 text-xs px-2.5 py-1.5 rounded-lg"
                          style={{
                            backgroundColor: 'var(--bg-surface)',
                            color: 'var(--text-secondary)'
                          }}
                        >
                          {displayNote}
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Unified Trackers Section (includes scheduled Tracker Time so morphing stays in-place with zero CLS) */}
          {mergedTrackerList.length > 0 && (
          <div className="space-y-2.5">
            <div
              className="text-xs font-semibold uppercase tracking-wider"
              style={{ color: 'var(--text-muted)' }}
            >
              {t('nav.trackers')} ({mergedTrackerList.length})
            </div>
            {mergedTrackerList.map(({ tracker, task, keyId }) => {
              const entry = data.entries[entryKey(keyId, date)];
              const val = entry?.value ?? 0;
              const swatch = (
                PALETTES[task?.palette ?? tracker?.palette ?? 'sage'] ?? PALETTES.sage
              ).swatch;

              if (task) {
                const isDone = task.completed || val > 0;
                const trackerNameChanged = Boolean(
                  tracker && tracker.name !== task.title
                );
                const phase = completingMap[task.id];
                const isMorphing = phase === 'morph';
                const visualDone = isDone || isMorphing;
                const displayNote = task.note || entry?.note;
                const noteWillHide = Boolean(task.note && !entry?.note);

                return (
                  <div
                    key={`tr:${keyId}`}
                    onDoubleClick={() => onFocusTask?.(task)}
                    className="p-3.5 rounded-2xl elevated-box"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        <span className="relative inline-flex items-center justify-center w-3.5 h-3.5 shrink-0">
                          <Star
                            className={`w-3.5 h-3.5 ${
                              isMorphing ? 'animate-star-morph-out' : ''
                            }`}
                            style={{ color: swatch }}
                            fill={visualDone ? swatch : 'none'}
                          />
                          {isMorphing && (
                            <span
                              className="absolute w-3 h-3 rounded-full animate-circle-morph-in"
                              style={{ backgroundColor: swatch }}
                            />
                          )}
                        </span>
                        <div className="min-w-0 flex-1">
                          {trackerNameChanged && tracker ? (
                            <div className="grid min-w-0">
                              <div
                                className={`col-start-1 row-start-1 font-display font-bold text-sm truncate transition-opacity duration-300 ${
                                  isMorphing ? 'opacity-0' : 'opacity-100'
                                } ${
                                  visualDone && !isMorphing
                                    ? 'line-through opacity-65'
                                    : ''
                                }`}
                              >
                                {task.title}
                              </div>
                              <div
                                className={`col-start-1 row-start-1 font-display font-bold text-sm truncate transition-opacity duration-300 ${
                                  isMorphing
                                    ? 'opacity-100'
                                    : 'opacity-0 pointer-events-none'
                                }`}
                              >
                                {tracker.name}
                              </div>
                            </div>
                          ) : (
                            <div
                              className={`font-display font-bold text-sm truncate transition-opacity ${
                                visualDone && !isMorphing
                                  ? 'line-through opacity-65'
                                  : ''
                              }`}
                            >
                              {task.title}
                            </div>
                          )}
                          <div
                            className="grid transition-[grid-template-rows,opacity] duration-300"
                            style={{
                              gridTemplateRows: isMorphing ? '0fr' : '1fr',
                              opacity: isMorphing ? 0 : 1,
                              transitionTimingFunction: 'cubic-bezier(0.22, 1, 0.36, 1)'
                            }}
                          >
                            <div className="min-h-0 overflow-hidden">
                              <div
                                className="text-[11px] inline-flex items-center gap-1 tabular-num"
                                style={{ color: 'var(--text-secondary)' }}
                              >
                                <Clock className="w-3 h-3" />
                                {formatTaskTime(task)}
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          onClick={() => handleCompleteTask(task)}
                          className="px-2.5 py-1.5 rounded-xl text-xs font-semibold border flex items-center gap-1 transition-all"
                          style={{
                            backgroundColor: visualDone ? swatch : 'transparent',
                            borderColor: visualDone ? swatch : 'var(--border-strong)',
                            color: visualDone ? '#ffffff' : 'var(--text-primary)'
                          }}
                          title={t('schedule.markDone')}
                        >
                          <Check className="w-3.5 h-3.5" />
                          {visualDone ? t('common.done') : t('common.notDone')}
                        </button>
                        {onFocusTask && (
                          <button
                            onClick={() => onFocusTask(task)}
                            className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)]"
                            style={{ color: 'var(--accent)' }}
                            title={t('focus.action')}
                          >
                            <Target className="w-3.5 h-3.5" />
                          </button>
                        )}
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
                      <div
                        className="grid transition-[grid-template-rows,opacity,margin-top] duration-300"
                        style={{
                          gridTemplateRows: isMorphing && noteWillHide ? '0fr' : '1fr',
                          opacity: isMorphing && noteWillHide ? 0 : 1,
                          marginTop: isMorphing && noteWillHide ? 0 : 10,
                          transitionTimingFunction: 'cubic-bezier(0.22, 1, 0.36, 1)'
                        }}
                      >
                        <div className="min-h-0 overflow-hidden">
                          <p
                            className="text-xs px-2.5 py-1.5 rounded-lg"
                            style={{
                              backgroundColor: 'var(--bg-surface)',
                              color: 'var(--text-secondary)'
                            }}
                          >
                            {displayNote}
                          </p>
                        </div>
                      </div>
                    )}
                  </div>
                );
              }

              if (!tracker) return null;

              return (
                <div
                  key={`tr:${tracker.id}`}
                  onDoubleClick={() => onFocusTracker?.(tracker, date)}
                  className="p-3.5 rounded-2xl elevated-box space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      <span className="inline-flex items-center justify-center w-3.5 h-3.5 shrink-0">
                        <span
                          className="w-3 h-3 rounded-full"
                          style={
                            val > 0
                              ? { backgroundColor: swatch }
                              : {
                                  backgroundColor: 'transparent',
                                  border: `1.5px solid ${swatch}`
                                }
                          }
                        />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="font-display font-bold text-sm truncate">
                          {tracker.name}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {tracker.mode === 'boolean' ? (
                        <button
                          onClick={() =>
                            onUpsert(tracker.id, date, val > 0 ? 0 : 1, entry?.note)
                          }
                          className="px-2.5 py-1.5 rounded-xl text-xs font-semibold border flex items-center gap-1 transition-all"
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

                      {onFocusTracker && (
                        <button
                          onClick={() => onFocusTracker(tracker, date)}
                          className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)]"
                          style={{ color: 'var(--accent)' }}
                          title={t('focus.action')}
                        >
                          <Target className="w-3.5 h-3.5" />
                        </button>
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
