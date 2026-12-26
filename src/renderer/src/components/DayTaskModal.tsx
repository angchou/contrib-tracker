import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  Check,
  ChevronDown,
  Clock,
  MoreHorizontal,
  Repeat,
  Star,
  Trash2,
  X
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
  addDays,
  getTrackerRepeatBounds,
  getTrackerRepeatDates,
  isTrackerActiveOnDate,
  MAX_ONGOING_REPEAT_DAYS
} from '../../../shared/aggregations';
import {
  CLASSIC_PALETTE_IDS,
  PALETTES,
  PASTEL_PALETTE_IDS
} from '../../../shared/palettes';
import type { DayTask, PaletteId, Tracker } from '../../../shared/types';
import { DatePicker } from './ui/DatePicker';
import { TimePicker } from './ui/TimePicker';

export interface DayTaskSaveOptions {
  repeatOnTrackerDays?: boolean;
  repeatUntil?: string;
  removeFutureRepeats?: boolean;
}

interface DayTaskModalProps {
  task?: DayTask;
  trackers?: Tracker[];
  existingDayTasks?: DayTask[];
  initialDate: string;
  initialStartTime?: string;
  initialEndTime?: string;
  defaultPalette: PaletteId;
  onClose: () => void;
  onSave: (
    payload: Omit<DayTask, 'id' | 'createdAt' | 'updatedAt'>,
    existing?: DayTask,
    options?: DayTaskSaveOptions
  ) => Promise<void>;
  onDelete?: (id: string) => Promise<void>;
}

export const DayTaskModal: React.FC<DayTaskModalProps> = ({
  task,
  trackers = [],
  existingDayTasks = [],
  initialDate,
  initialStartTime,
  initialEndTime,
  defaultPalette,
  onClose,
  onSave,
  onDelete
}) => {
  const { t } = useTranslation();
  const [title, setTitle] = useState(task?.title ?? '');
  const [trackerId, setTrackerId] = useState<string>(task?.trackerId ?? '');
  const [trackerMenuOpen, setTrackerMenuOpen] = useState(false);
  const trackerDropdownRef = useRef<HTMLDivElement | null>(null);
  const [date, setDate] = useState(task?.date ?? initialDate);
  const [allDay, setAllDay] = useState(
    task ? task.allDay : !(initialStartTime || initialEndTime)
  );
  const [startTime, setStartTime] = useState(
    task?.startTime ?? initialStartTime ?? ''
  );
  const [endTime, setEndTime] = useState(task?.endTime ?? initialEndTime ?? '');
  const [notifyEnabled, setNotifyEnabled] = useState<boolean>(
    task?.notifyEnabled ?? true
  );
  const [notifyLeadMinutes, setNotifyLeadMinutes] = useState<number | undefined>(
    task?.notifyLeadMinutes
  );
  const [note, setNote] = useState(task?.note ?? '');
  const [completed, setCompleted] = useState(task?.completed ?? false);
  const initialFutureCount = useMemo(() => {
    if (!task?.trackerId) return 0;
    return existingDayTasks.filter(
      (dt) =>
        dt.trackerId === task.trackerId &&
        dt.id !== task.id &&
        dt.date > task.date
    ).length;
  }, [existingDayTasks, task]);
  const [repeatOnTrackerDays, setRepeatOnTrackerDays] = useState(
    initialFutureCount > 0
  );
  const [repeatUntil, setRepeatUntil] = useState<string>(() => {
    const baseDate = task?.date ?? initialDate;
    const initTracker = task?.trackerId
      ? trackers.find((tr) => tr.id === task.trackerId)
      : undefined;
    const maxBound = initTracker
      ? getTrackerRepeatBounds(initTracker, baseDate).maxDate
      : addDays(baseDate, MAX_ONGOING_REPEAT_DAYS);
    if (task?.trackerId) {
      const futureDates = existingDayTasks
        .filter((dt) => dt.trackerId === task.trackerId && dt.date > baseDate)
        .map((dt) => dt.date)
        .sort();
      const latest = futureDates[futureDates.length - 1];
      if (latest) return latest > maxBound ? maxBound : latest;
    }
    return maxBound;
  });
  const [palette, setPalette] = useState<PaletteId>(
    task?.palette ?? defaultPalette ?? 'sage'
  );
  const [showAllColors, setShowAllColors] = useState(
    task ? !PASTEL_PALETTE_IDS.slice(0, 5).includes(task.palette) : false
  );
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!trackerMenuOpen) return;
    const handleMouseDown = (e: MouseEvent) => {
      if (
        trackerDropdownRef.current &&
        !trackerDropdownRef.current.contains(e.target as Node)
      ) {
        setTrackerMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', handleMouseDown);
    return () => window.removeEventListener('mousedown', handleMouseDown);
  }, [trackerMenuOpen]);

  const selectedTracker = useMemo(
    () => trackers.find((tr) => tr.id === trackerId),
    [trackers, trackerId]
  );

  const selectableTrackers = useMemo(
    () =>
      trackers.filter(
        (tr) => isTrackerActiveOnDate(tr, date) || tr.id === trackerId
      ),
    [trackers, date, trackerId]
  );

  const repeatBounds = useMemo(() => {
    if (!selectedTracker) return null;
    return getTrackerRepeatBounds(selectedTracker, date);
  }, [selectedTracker, date]);

  const maxRepeatDate =
    repeatBounds?.maxDate ?? addDays(date, MAX_ONGOING_REPEAT_DAYS);

  const effectiveRepeatUntil = useMemo(() => {
    if (repeatUntil < date) return date;
    if (repeatUntil > maxRepeatDate) return maxRepeatDate;
    return repeatUntil;
  }, [repeatUntil, date, maxRepeatDate]);

  const repeatDates = useMemo(() => {
    if (!selectedTracker) return [];
    return getTrackerRepeatDates(selectedTracker, date, effectiveRepeatUntil);
  }, [selectedTracker, date, effectiveRepeatUntil]);

  const dateValidationError = useMemo(() => {
    if (!selectedTracker) return null;
    if (
      (selectedTracker.startDate && date < selectedTracker.startDate) ||
      (selectedTracker.endDate && date > selectedTracker.endDate)
    ) {
      return t('dayTask.dateOutsideTrackerRange');
    }
    if (!isTrackerActiveOnDate(selectedTracker, date)) {
      return t('dayTask.datePausedTracker');
    }
    const hasDuplicate = existingDayTasks.some(
      (dt) =>
        dt.trackerId === selectedTracker.id &&
        dt.date === date &&
        dt.id !== task?.id
    );
    if (hasDuplicate) {
      return t('dayTask.duplicateTrackerDate');
    }
    return null;
  }, [selectedTracker, date, existingDayTasks, task?.id, t]);

  const futureUncompletedCount = useMemo(() => {
    if (!trackerId) return 0;
    return existingDayTasks.filter(
      (dt) =>
        dt.trackerId === trackerId &&
        dt.id !== task?.id &&
        dt.date > date &&
        !dt.completed
    ).length;
  }, [existingDayTasks, trackerId, task?.id, date]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || dateValidationError) return;
    setSaving(true);
    try {
      const effectiveAllDay = allDay || (!startTime.trim() && !endTime.trim());
      await onSave(
        {
          title: title.trim(),
          trackerId: trackerId || undefined,
          date,
          allDay: effectiveAllDay,
          startTime: effectiveAllDay ? undefined : startTime.trim() || undefined,
          endTime: effectiveAllDay ? undefined : endTime.trim() || undefined,
          note: note.trim() || undefined,
          completed,
          palette,
          notifyEnabled: effectiveAllDay ? undefined : notifyEnabled,
          notifyLeadMinutes:
            effectiveAllDay || !notifyEnabled ? undefined : notifyLeadMinutes
        },
        task,
        {
          repeatOnTrackerDays: Boolean(trackerId && repeatOnTrackerDays),
          repeatUntil: effectiveRepeatUntil,
          removeFutureRepeats: Boolean(
            trackerId && !repeatOnTrackerDays && futureUncompletedCount > 0
          )
        }
      );
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const renderSwatch = (pid: PaletteId) => {
    const swatch = PALETTES[pid].swatch;
    const selected = palette === pid;
    return (
      <button
        key={pid}
        type="button"
        onClick={() => setPalette(pid)}
        className="w-7 h-7 rounded-lg transition-transform hover:scale-110 shrink-0"
        style={{
          backgroundColor: swatch,
          boxShadow: selected
            ? '0 0 0 2px var(--bg-surface), 0 0 0 4px var(--text-primary)'
            : undefined
        }}
        title={t(`palettes.${pid}`)}
      />
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-4 animate-modal-backdrop"
      onClick={onClose}
    >
      <div
        className="surface-card ui-modal w-full max-w-md max-h-[90vh] overflow-y-auto space-y-5 animate-modal-in"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            {trackerId ? (
              <Star
                className="w-4 h-4 shrink-0"
                style={{
                  color: (PALETTES[palette] ?? PALETTES.sage).swatch
                }}
                fill={completed ? (PALETTES[palette] ?? PALETTES.sage).swatch : 'none'}
              />
            ) : (
              <span
                className="w-3 h-3 rounded-[2px] rotate-45 shrink-0"
                style={{
                  backgroundColor: (PALETTES[palette] ?? PALETTES.sage).swatch
                }}
              />
            )}
            <h2 className="font-display font-bold text-lg">
              {task
                ? trackerId
                  ? t('dayTask.editTrackerTimeTitle')
                  : t('dayTask.editTitle')
                : t('dayTask.newTitle')}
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
              {t('dayTask.title')}
            </label>
            <input
              required
              autoFocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={t('dayTask.titlePlaceholder')}
              className="w-full px-3.5 py-2.5 rounded-xl text-sm elevated-box focus:outline-none"
            />
          </div>

          {trackers.length > 0 && (
            <div className="space-y-1.5" ref={trackerDropdownRef}>
              <label
                className="text-xs font-semibold block"
                style={{ color: 'var(--text-secondary)' }}
              >
                {t('dayTask.linkTracker')}
              </label>
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setTrackerMenuOpen((v) => !v)}
                  className="w-full px-3 py-2 rounded-xl text-sm elevated-box flex items-center justify-between gap-2 text-left hover:bg-[var(--bg-hover)] transition-colors"
                >
                  <span className="flex items-center gap-2 min-w-0">
                    {selectedTracker ? (
                      <>
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{
                            backgroundColor: (
                              PALETTES[selectedTracker.palette] ?? PALETTES.sage
                            ).swatch
                          }}
                        />
                        <span className="truncate font-medium">
                          {selectedTracker.name}
                        </span>
                      </>
                    ) : (
                      <span style={{ color: 'var(--text-muted)' }}>
                        {t('dayTask.noTracker')}
                      </span>
                    )}
                  </span>
                  <ChevronDown
                    className={`w-4 h-4 shrink-0 transition-transform ${
                      trackerMenuOpen ? 'rotate-180' : ''
                    }`}
                    style={{ color: 'var(--text-muted)' }}
                  />
                </button>

                {trackerMenuOpen && (
                  <div
                    className="absolute z-50 left-0 right-0 mt-1.5 rounded-xl border shadow-xl p-1.5 max-h-48 overflow-y-auto space-y-0.5"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      borderColor: 'var(--border-strong)'
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setTrackerId('');
                        setRepeatOnTrackerDays(false);
                        setTrackerMenuOpen(false);
                      }}
                      className="w-full px-2.5 py-2 rounded-lg text-xs flex items-center justify-between gap-2 hover:bg-[var(--bg-elevated)] text-left transition-colors"
                    >
                      <span style={{ color: 'var(--text-secondary)' }}>
                        {t('dayTask.noTracker')}
                      </span>
                      {!trackerId && (
                        <Check
                          className="w-3.5 h-3.5 shrink-0"
                          style={{ color: 'var(--accent)' }}
                        />
                      )}
                    </button>

                    {selectableTrackers.map((tr) => {
                      const sw = (PALETTES[tr.palette] ?? PALETTES.sage).swatch;
                      const isPicked = tr.id === trackerId;
                      return (
                        <button
                          key={tr.id}
                          type="button"
                          onClick={() => {
                            setTrackerId(tr.id);
                            if (!title.trim()) setTitle(tr.name);
                            setPalette(tr.palette);
                            const futureDates = existingDayTasks
                              .filter(
                                (dt) =>
                                  dt.trackerId === tr.id &&
                                  dt.id !== task?.id &&
                                  dt.date > date
                              )
                              .map((dt) => dt.date)
                              .sort();
                            const bounds = getTrackerRepeatBounds(tr, date);
                            const latest = futureDates[futureDates.length - 1];
                            setRepeatUntil(
                              latest && latest <= bounds.maxDate
                                ? latest
                                : bounds.maxDate
                            );
                            setRepeatOnTrackerDays(futureDates.length > 0);
                            setTrackerMenuOpen(false);
                          }}
                          className="w-full px-2.5 py-2 rounded-lg text-xs font-medium flex items-center justify-between gap-2 hover:bg-[var(--bg-elevated)] text-left transition-colors"
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            <span
                              className="w-2.5 h-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: sw }}
                            />
                            <span className="truncate">{tr.name}</span>
                          </span>
                          {isPicked && (
                            <Check
                              className="w-3.5 h-3.5 shrink-0"
                              style={{ color: sw }}
                            />
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {selectedTracker && (
            <div className="space-y-1">
              <button
                type="button"
                onClick={() => setRepeatOnTrackerDays((v) => !v)}
                className="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl border transition-all"
                style={{
                  backgroundColor: repeatOnTrackerDays
                    ? 'var(--accent-soft)'
                    : 'var(--bg-elevated)',
                  borderColor: repeatOnTrackerDays
                    ? 'var(--accent)'
                    : 'var(--border-subtle)'
                }}
              >
                <span className="flex items-center gap-2 text-xs font-semibold text-left">
                  <Repeat
                    className="w-3.5 h-3.5 shrink-0"
                    style={{
                      color: repeatOnTrackerDays
                        ? 'var(--accent)'
                        : 'var(--text-muted)'
                    }}
                  />
                  {t('dayTask.repeatTrackerDays')}
                </span>
                <span
                  className="w-5 h-5 rounded-md flex items-center justify-center border shrink-0"
                  style={{
                    backgroundColor: repeatOnTrackerDays
                      ? 'var(--accent)'
                      : 'transparent',
                    borderColor: repeatOnTrackerDays
                      ? 'var(--accent)'
                      : 'var(--border-strong)',
                    color: '#ffffff'
                  }}
                >
                  {repeatOnTrackerDays && <Check className="w-3.5 h-3.5" />}
                </span>
              </button>
              {repeatOnTrackerDays && (
                <div className="pt-1.5 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      className="text-[11px] font-semibold"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      {repeatBounds?.isBounded
                        ? t('dayTask.repeatUntilEndDate', {
                            date: repeatBounds.maxDate
                          })
                        : t('dayTask.repeatUntil')}
                    </label>
                    <DatePicker
                      size="sm"
                      min={date}
                      max={maxRepeatDate}
                      value={effectiveRepeatUntil}
                      onChange={(val) => {
                        if (val) setRepeatUntil(val);
                      }}
                    />
                  </div>
                  {repeatDates.length > 0 && (
                    <p
                      className="text-[11px] px-1 tabular-num"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      {t('dayTask.repeatTrackerPreview', {
                        count: repeatDates.length,
                        from: repeatDates[0],
                        to: repeatDates[repeatDates.length - 1]
                      })}
                    </p>
                  )}
                </div>
              )}
              {!repeatOnTrackerDays && futureUncompletedCount > 0 && (
                <p className="text-[11px] px-1 tabular-num text-rose-500">
                  {t('dayTask.repeatTrackerRemovePreview', {
                    count: futureUncompletedCount
                  })}
                </p>
              )}
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label
                className="text-xs font-semibold block"
                style={{ color: 'var(--text-secondary)' }}
              >
                {t('dayTask.date')}
              </label>
              <DatePicker
                min={selectedTracker?.startDate || undefined}
                max={selectedTracker?.endDate || undefined}
                value={date}
                onChange={(val) => {
                  if (val) setDate(val);
                }}
                className="w-full"
              />
            </div>

            <div className="space-y-1.5">
              <label
                className="text-xs font-semibold block"
                style={{ color: 'var(--text-secondary)' }}
              >
                {t('dayTask.timeRange')}
              </label>
              <button
                type="button"
                onClick={() => setAllDay((v) => !v)}
                className={`w-full py-2 px-3 rounded-xl text-xs font-semibold border flex items-center justify-center gap-1.5 transition-all ${
                  allDay
                    ? 'accent-soft-badge border-[var(--accent)]'
                    : 'elevated-box hover:bg-[var(--bg-hover)]'
                }`}
              >
                <Clock className="w-3.5 h-3.5" />
                {t('dayTask.allDay')}
              </button>
            </div>
          </div>

          {dateValidationError && (
            <p className="text-xs text-rose-500 font-medium -mt-2">
              {dateValidationError}
            </p>
          )}

          {!allDay && (
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label
                  className="text-xs font-semibold block"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  {t('dayTask.startTime')}
                </label>
                <TimePicker
                  value={startTime}
                  onChange={setStartTime}
                  className="w-full"
                />
              </div>
              <div className="space-y-1.5">
                <label
                  className="text-xs font-semibold block"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  {t('dayTask.endTime')}
                </label>
                <TimePicker
                  value={endTime}
                  onChange={setEndTime}
                  className="w-full"
                />
              </div>
            </div>
          )}

          {!allDay && (
            <div className="p-3 rounded-xl elevated-box space-y-2">
              <label className="flex items-center justify-between gap-2 cursor-pointer">
                <span className="ui-label font-semibold inline-flex items-center gap-1.5">
                  <Bell className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                  {t('notifications.taskNotifyToggle')}
                </span>
                <input
                  type="checkbox"
                  checked={notifyEnabled}
                  onChange={(e) => setNotifyEnabled(e.target.checked)}
                  className="w-4 h-4 accent-[var(--accent)] cursor-pointer"
                />
              </label>

              {notifyEnabled && (
                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                  <button
                    type="button"
                    onClick={() => setNotifyLeadMinutes(undefined)}
                    className={`ui-press px-2 py-1 rounded-lg ui-meta font-semibold border ${
                      notifyLeadMinutes === undefined
                        ? 'accent-soft-badge border-[var(--accent)]'
                        : 'surface-card hover:bg-[var(--bg-hover)]'
                    }`}
                  >
                    {t('notifications.useDefault')}
                  </button>
                  {[0, 5, 10, 15, 30].map((min) => (
                    <button
                      key={min}
                      type="button"
                      onClick={() => setNotifyLeadMinutes(min)}
                      className={`ui-press px-2 py-1 rounded-lg ui-meta font-semibold border tabular-num ${
                        notifyLeadMinutes === min
                          ? 'accent-soft-badge border-[var(--accent)]'
                          : 'surface-card hover:bg-[var(--bg-hover)]'
                      }`}
                    >
                      {min === 0
                        ? t('notifications.atTime')
                        : t('notifications.minutesBefore', { minutes: min })}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Color */}
          <div className="space-y-1.5">
            <label
              className="text-xs font-semibold block"
              style={{ color: 'var(--text-secondary)' }}
            >
              {t('dayTask.color')}
            </label>
            <div className="flex flex-wrap items-center gap-2">
              {(showAllColors
                ? [...PASTEL_PALETTE_IDS, ...CLASSIC_PALETTE_IDS]
                : PASTEL_PALETTE_IDS.slice(0, 5)
              ).map(renderSwatch)}
              <button
                type="button"
                onClick={() => setShowAllColors((v) => !v)}
                className="w-7 h-7 rounded-lg elevated-box hover:bg-[var(--bg-hover)] flex items-center justify-center"
                title={showAllColors ? t('tracker.fewerColors') : t('tracker.moreColors')}
              >
                <MoreHorizontal className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Note */}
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

          {/* Completed toggle */}
          <button
            type="button"
            onClick={() => setCompleted((v) => !v)}
            className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl border transition-all"
            style={{
              backgroundColor: completed
                ? 'var(--accent-soft)'
                : 'var(--bg-elevated)',
              borderColor: completed ? 'var(--accent)' : 'var(--border-subtle)'
            }}
          >
            <span className="text-xs font-semibold">{t('dayTask.completed')}</span>
            <span
              className="w-5 h-5 rounded-md flex items-center justify-center border"
              style={{
                backgroundColor: completed ? 'var(--accent)' : 'transparent',
                borderColor: completed ? 'var(--accent)' : 'var(--border-strong)',
                color: '#ffffff'
              }}
            >
              {completed && <Check className="w-3.5 h-3.5" />}
            </span>
          </button>

          <div
            className="flex items-center justify-between pt-3 border-t"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            {task && onDelete ? (
              <button
                type="button"
                onClick={async () => {
                  await onDelete(task.id);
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
                disabled={saving || Boolean(dateValidationError)}
                className="px-4 py-2 rounded-xl text-xs font-semibold accent-btn disabled:opacity-45 disabled:cursor-not-allowed"
              >
                {t('common.save')}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
