import React, { useMemo, useState } from 'react';
import { CalendarOff, Check, Trash2, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { getTodayString, isTrackerEnded } from '../../../shared/aggregations';
import { PALETTES } from '../../../shared/palettes';
import { entryKey } from '../../../shared/types';
import type {
  BreakPeriod,
  ContributionEntry,
  DayTask,
  Tracker
} from '../../../shared/types';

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
  const [from, setFrom] = useState(breakPeriod?.from ?? today);
  const [to, setTo] = useState(breakPeriod?.to ?? today);
  const [trackerIds, setTrackerIds] = useState<string[]>(
    breakPeriod?.trackerIds ?? availableTrackers.map((tr) => tr.id)
  );
  const [note, setNote] = useState(breakPeriod?.note ?? '');
  const [saving, setSaving] = useState(false);

  const toggleTracker = (id: string) => {
    setTrackerIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const invalidDates = Boolean(from && to && to < from);

  const affectedTrackerTimeCount = useMemo(() => {
    if (invalidDates || trackerIds.length === 0) return 0;
    const picked = new Set(trackerIds);
    return dayTasks.filter((dt) => {
      if (!dt.trackerId || !picked.has(dt.trackerId)) return false;
      if (dt.date < from || dt.date > to) return false;
      if (dt.completed) return false;
      const entry = entries[entryKey(dt.trackerId, dt.date)];
      return !(entry && entry.value > 0);
    }).length;
  }, [dayTasks, entries, trackerIds, from, to, invalidDates]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || invalidDates || trackerIds.length === 0) return;
    setSaving(true);
    try {
      await onSave(
        {
          name: name.trim(),
          from,
          to,
          trackerIds,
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
        className="surface-card rounded-2xl w-full max-w-md max-h-[90vh] overflow-y-auto p-6 space-y-5 animate-modal-in"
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

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label
                className="text-xs font-semibold block"
                style={{ color: 'var(--text-secondary)' }}
              >
                {t('breaks.from')}
              </label>
              <input
                type="date"
                required
                value={from}
                onChange={(e) => {
                  setFrom(e.target.value);
                  if (to < e.target.value) setTo(e.target.value);
                }}
                className="w-full px-3 py-2 rounded-xl text-sm tabular-num elevated-box focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label
                className="text-xs font-semibold block"
                style={{ color: 'var(--text-secondary)' }}
              >
                {t('breaks.to')}
              </label>
              <input
                type="date"
                required
                min={from}
                value={to}
                onChange={(e) => setTo(e.target.value)}
                className="w-full px-3 py-2 rounded-xl text-sm tabular-num elevated-box focus:outline-none"
              />
            </div>
          </div>

          {invalidDates && (
            <p className="text-xs text-rose-500 font-medium -mt-2">
              {t('breaks.invalidRange')}
            </p>
          )}

          {/* Affected Trackers selector */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label
                className="text-xs font-semibold"
                style={{ color: 'var(--text-secondary)' }}
              >
                {t('breaks.affectedTrackers')} ({trackerIds.length})
              </label>
              {availableTrackers.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    setTrackerIds(
                      allSelected ? [] : availableTrackers.map((tr) => tr.id)
                    )
                  }
                  className="text-[11px] font-semibold hover:underline"
                  style={{ color: 'var(--accent)' }}
                >
                  {allSelected ? t('breaks.clearAll') : t('breaks.selectAll')}
                </button>
              )}
            </div>

            <div className="space-y-1.5 max-h-44 overflow-y-auto pr-0.5">
              {availableTrackers.map((tr) => {
                const swatch = (PALETTES[tr.palette] ?? PALETTES.sage).swatch;
                const picked = trackerIds.includes(tr.id);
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

            {trackerIds.length === 0 && (
              <p className="text-[11px] text-rose-500">
                {t('breaks.selectAtLeastOne')}
              </p>
            )}
          </div>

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
                disabled={saving || invalidDates || trackerIds.length === 0}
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
