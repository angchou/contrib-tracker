import React, { useMemo, useState } from 'react';
import { CalendarPlus, Check, Clock, Search, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { PALETTES, PASTEL_PALETTE_IDS } from '../../../shared/palettes';
import type {
  DayTask,
  IcsImportPayload,
  PaletteId
} from '../../../shared/types';

interface IcsImportModalProps {
  payload: IcsImportPayload;
  defaultPalette: PaletteId;
  onClose: () => void;
  onImport: (
    inputs: Array<Omit<DayTask, 'id' | 'createdAt' | 'updatedAt'>>
  ) => Promise<void>;
}

export const IcsImportModal: React.FC<IcsImportModalProps> = ({
  payload,
  defaultPalette,
  onClose,
  onImport
}) => {
  const { t } = useTranslation();
  const [palette, setPalette] = useState<PaletteId>(defaultPalette || 'sky');
  const [query, setQuery] = useState('');
  const [selectedUids, setSelectedUids] = useState<Set<string>>(() => {
    const initial = new Set<string>();
    for (const ev of payload.events) {
      if (!ev.isDuplicate) initial.add(ev.uid);
    }
    return initial;
  });
  const [importing, setImporting] = useState(false);

  const duplicateCount = useMemo(
    () => payload.events.filter((e) => e.isDuplicate).length,
    [payload.events]
  );

  const filteredEvents = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return payload.events;
    return payload.events.filter(
      (ev) =>
        ev.title.toLowerCase().includes(q) ||
        ev.date.includes(q) ||
        (ev.note ?? '').toLowerCase().includes(q)
    );
  }, [payload.events, query]);

  const toggleOne = (uid: string) => {
    setSelectedUids((prev) => {
      const next = new Set(prev);
      if (next.has(uid)) next.delete(uid);
      else next.add(uid);
      return next;
    });
  };

  const selectAllVisible = () => {
    setSelectedUids((prev) => {
      const next = new Set(prev);
      for (const ev of filteredEvents) {
        next.add(ev.uid);
      }
      return next;
    });
  };

  const clearAllVisible = () => {
    setSelectedUids((prev) => {
      const next = new Set(prev);
      for (const ev of filteredEvents) {
        next.delete(ev.uid);
      }
      return next;
    });
  };

  const handleImport = async () => {
    if (selectedUids.size === 0 || importing) return;
    setImporting(true);
    try {
      const batch = payload.events
        .filter((ev) => selectedUids.has(ev.uid))
        .map((ev) => ({
          date: ev.date,
          title: ev.title,
          note: ev.note,
          allDay: ev.allDay,
          startTime: ev.allDay ? undefined : ev.startTime,
          endTime: ev.allDay ? undefined : ev.endTime,
          completed: false,
          palette
        }));
      await onImport(batch);
      onClose();
    } finally {
      setImporting(false);
    }
  };

  const swatch = (PALETTES[palette] ?? PALETTES.sky).swatch;

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/55 backdrop-blur-xs p-4 animate-modal-backdrop"
      onClick={onClose}
    >
      <div
        className="surface-card rounded-2xl w-full max-w-xl h-[560px] max-h-[88vh] flex flex-col overflow-hidden animate-modal-in"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          className="px-6 py-4 border-b flex items-center justify-between gap-3 shrink-0"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="icon-chip !w-8 !h-8 shrink-0">
              <CalendarPlus className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <h2 className="font-display font-bold text-base truncate">
                {t('ics.modalTitle')}
              </h2>
              <p
                className="text-[11px] tabular-num truncate"
                style={{ color: 'var(--text-secondary)' }}
              >
                {payload.fileName} •{' '}
                {t('ics.summary', {
                  total: payload.totalFound,
                  dups: duplicateCount
                })}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-[var(--bg-elevated)] shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Filter & Color Controls */}
        <div
          className="px-6 py-3 border-b space-y-2.5 shrink-0"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search
                className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2"
                style={{ color: 'var(--text-muted)' }}
              />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t('ics.searchPlaceholder')}
                className="w-full pl-8 pr-3 py-1.5 rounded-xl text-xs elevated-box focus:outline-none"
              />
            </div>

            <button
              type="button"
              onClick={selectAllVisible}
              className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold elevated-box hover:bg-[var(--bg-hover)] shrink-0"
            >
              {t('breaks.selectAll')}
            </button>
            <button
              type="button"
              onClick={clearAllVisible}
              className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold elevated-box hover:bg-[var(--bg-hover)] shrink-0"
            >
              {t('breaks.clearAll')}
            </button>
          </div>

          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span
              className="text-[11px] font-semibold"
              style={{ color: 'var(--text-secondary)' }}
            >
              {t('dayTask.color')}
            </span>
            <div className="flex items-center gap-1.5">
              {PASTEL_PALETTE_IDS.slice(0, 7).map((pid) => {
                const sw = PALETTES[pid].swatch;
                const active = palette === pid;
                return (
                  <button
                    key={pid}
                    type="button"
                    onClick={() => setPalette(pid)}
                    className="w-5 h-5 rounded-md transition-transform hover:scale-110"
                    style={{
                      backgroundColor: sw,
                      boxShadow: active
                        ? '0 0 0 2px var(--bg-surface), 0 0 0 3.5px var(--text-primary)'
                        : undefined
                    }}
                    title={t(`palettes.${pid}`)}
                  />
                );
              })}
            </div>
          </div>
        </div>

        {/* Event List */}
        <div className="flex-1 min-h-0 overflow-y-auto px-6 py-3 space-y-1.5">
          {filteredEvents.length === 0 ? (
            <div
              className="h-full flex items-center justify-center text-xs"
              style={{ color: 'var(--text-muted)' }}
            >
              {t('ics.empty')}
            </div>
          ) : (
            filteredEvents.map((ev) => {
              const checked = selectedUids.has(ev.uid);
              const timeLabel = ev.allDay
                ? t('dayTask.allDay')
                : ev.endTime
                  ? `${ev.startTime ?? ''}–${ev.endTime}`
                  : ev.startTime ?? t('dayTask.allDay');
              return (
                <button
                  key={ev.uid}
                  type="button"
                  onClick={() => toggleOne(ev.uid)}
                  className="w-full p-2.5 rounded-xl border flex items-center justify-between gap-3 text-left transition-all"
                  style={{
                    backgroundColor: checked
                      ? 'var(--bg-elevated)'
                      : 'transparent',
                    borderColor: checked
                      ? `${swatch}66`
                      : 'var(--border-subtle)',
                    opacity: checked ? 1 : 0.6
                  }}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-[2px] rotate-45 shrink-0"
                      style={{ backgroundColor: swatch }}
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-semibold truncate">
                          {ev.title}
                        </span>
                        {ev.isDuplicate && (
                          <span
                            className="text-[10px] px-1.5 py-0.5 rounded-md font-semibold shrink-0"
                            style={{
                              backgroundColor: 'rgba(245, 158, 11, 0.16)',
                              color: 'rgb(217, 119, 6)'
                            }}
                          >
                            {t('ics.duplicate')}
                          </span>
                        )}
                      </div>
                      <div
                        className="text-[11px] tabular-num flex items-center gap-1.5 mt-0.5"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        <span>{ev.date}</span>
                        <span>•</span>
                        <span className="inline-flex items-center gap-0.5">
                          <Clock className="w-2.5 h-2.5" />
                          {timeLabel}
                        </span>
                      </div>
                    </div>
                  </div>

                  <span
                    className="w-4.5 h-4.5 min-w-[18px] min-h-[18px] rounded-md border flex items-center justify-center shrink-0"
                    style={{
                      backgroundColor: checked ? swatch : 'transparent',
                      borderColor: checked ? swatch : 'var(--border-strong)',
                      color: '#ffffff'
                    }}
                  >
                    {checked && <Check className="w-3 h-3" />}
                  </span>
                </button>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div
          className="px-6 py-3.5 border-t flex items-center justify-between gap-2 shrink-0"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <span
            className="text-[11px] tabular-num"
            style={{ color: 'var(--text-muted)' }}
          >
            {selectedUids.size} / {payload.events.length}
          </span>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs font-semibold elevated-box hover:bg-[var(--bg-hover)]"
            >
              {t('common.cancel')}
            </button>
            <button
              type="button"
              disabled={selectedUids.size === 0 || importing}
              onClick={handleImport}
              className="px-4 py-2 rounded-xl text-xs font-semibold accent-btn disabled:opacity-45"
            >
              {importing
                ? t('ics.importing')
                : t('ics.importBtn', { count: selectedUids.size })}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
