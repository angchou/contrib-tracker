import React, { useState } from 'react';
import { Check, Minus, Plus, Trash2, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { getTaskCssVars, PALETTES } from '../../../shared/palettes';
import type { ContributionEntry, Tracker } from '../../../shared/types';

interface EntryModalProps {
  tracker: Tracker;
  date: string;
  isDark: boolean;
  entry?: ContributionEntry;
  onClose: () => void;
  onSave: (value: number, note?: string) => Promise<void>;
  onDelete: () => Promise<void>;
}

export const EntryModal: React.FC<EntryModalProps> = ({
  tracker,
  date,
  isDark,
  entry,
  onClose,
  onSave,
  onDelete
}) => {
  const { t } = useTranslation();
  const [value, setValue] = useState<number>(
    entry?.value ?? (tracker.mode === 'boolean' ? 1 : 1)
  );
  const [note, setNote] = useState<string>(entry?.note ?? '');
  const [saving, setSaving] = useState(false);

  const swatch = (PALETTES[tracker.palette] ?? PALETTES.sage).swatch;
  const taskVars = getTaskCssVars(tracker.palette, isDark);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSave(value, note);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-4 animate-modal-backdrop"
      onClick={onClose}
    >
      <div
        className="surface-card rounded-2xl w-full max-w-md p-6 space-y-5 animate-modal-in"
        style={taskVars as React.CSSProperties}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span
                className="w-3 h-3 rounded-full"
                style={{ backgroundColor: swatch }}
              />
              <h2 className="font-display font-bold text-lg">
                {t('entry.title')}
              </h2>
            </div>
            <p
              className="text-xs tabular-num mt-1"
              style={{ color: 'var(--text-secondary)' }}
            >
              {tracker.name} • {date}
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-[var(--bg-elevated)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {tracker.mode === 'boolean' ? (
            <div className="space-y-2">
              <label className="text-xs font-semibold block" style={{ color: 'var(--text-secondary)' }}>
                {t('entry.contributed')}
              </label>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setValue(1)}
                  className="py-3 rounded-xl font-semibold text-sm border flex items-center justify-center gap-2 transition-all"
                  style={{
                    backgroundColor: value > 0 ? swatch : 'var(--bg-elevated)',
                    borderColor: value > 0 ? swatch : 'var(--border-subtle)',
                    color: value > 0 ? '#ffffff' : 'var(--text-primary)'
                  }}
                >
                  <Check className="w-4 h-4" />
                  {t('common.yes')}
                </button>
                <button
                  type="button"
                  onClick={() => setValue(0)}
                  className="py-3 rounded-xl font-semibold text-sm border transition-all"
                  style={{
                    backgroundColor:
                      value === 0 ? 'var(--bg-hover)' : 'var(--bg-elevated)',
                    borderColor:
                      value === 0 ? 'var(--border-strong)' : 'var(--border-subtle)'
                  }}
                >
                  {t('common.no')}
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              <label className="text-xs font-semibold block" style={{ color: 'var(--text-secondary)' }}>
                {t('entry.quantity')} {tracker.unit ? `(${tracker.unit})` : ''}
              </label>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setValue((v) => Math.max(0, v - 1))}
                  className="p-3 rounded-xl elevated-box hover:bg-[var(--bg-hover)]"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <input
                  type="number"
                  min={0}
                  step="any"
                  value={value}
                  onChange={(e) => setValue(Math.max(0, Number(e.target.value) || 0))}
                  className="flex-1 text-center text-xl tabular-num font-bold py-2.5 rounded-xl elevated-box focus:outline-none focus:ring-2"
                  style={{ color: 'var(--text-primary)' }}
                />
                <button
                  type="button"
                  onClick={() => setValue((v) => v + 1)}
                  className="p-3 rounded-xl elevated-box hover:bg-[var(--bg-hover)]"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>
              {/* Quick presets based on thresholds */}
              <div className="flex items-center gap-1.5 pt-1">
                {[0, tracker.thresholds.l1, tracker.thresholds.l2, tracker.thresholds.l3, tracker.thresholds.l4].map(
                  (preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setValue(preset)}
                      className="flex-1 py-1 rounded-lg text-xs tabular-num elevated-box hover:bg-[var(--bg-hover)]"
                    >
                      {preset}
                    </button>
                  )
                )}
              </div>
            </div>
          )}

          <div className="space-y-1.5">
            <label className="text-xs font-semibold block" style={{ color: 'var(--text-secondary)' }}>
              {t('common.note')}
            </label>
            <textarea
              rows={3}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={t('common.notePlaceholder')}
              className="w-full p-3 rounded-xl text-sm elevated-box focus:outline-none resize-none"
              style={{ color: 'var(--text-primary)' }}
            />
          </div>

          <div className="flex items-center justify-between pt-2">
            {entry ? (
              <button
                type="button"
                onClick={async () => {
                  await onDelete();
                  onClose();
                }}
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold text-rose-500 hover:bg-rose-500/10 transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {t('entry.clearEntry')}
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
                disabled={saving}
                className="px-4 py-2 rounded-xl text-xs font-semibold accent-btn"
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
