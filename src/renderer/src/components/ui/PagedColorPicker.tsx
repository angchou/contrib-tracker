import React, { useEffect, useMemo, useState } from 'react';
import { Check, ChevronLeft, ChevronRight } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
  CLASSIC_PALETTE_IDS,
  getLevelColor,
  PALETTES,
  PASTEL_PALETTE_IDS,
  VIBRANT_PALETTE_IDS
} from '../../../../shared/palettes';
import type { PaletteId } from '../../../../shared/types';

type ColorGroup = 'vibrant' | 'pastel' | 'classic';

interface PagedColorPickerProps {
  value: PaletteId;
  onChange: (palette: PaletteId) => void;
  isDark?: boolean;
  variant?: 'card' | 'swatch';
  pageSize?: number;
  showLabel?: boolean;
}

const GROUPS: Array<{ id: ColorGroup; ids: PaletteId[] }> = [
  { id: 'vibrant', ids: VIBRANT_PALETTE_IDS },
  { id: 'pastel', ids: PASTEL_PALETTE_IDS },
  { id: 'classic', ids: CLASSIC_PALETTE_IDS }
];

export const PagedColorPicker: React.FC<PagedColorPickerProps> = ({
  value,
  onChange,
  isDark = true,
  variant = 'swatch',
  pageSize = 5,
  showLabel = true
}) => {
  const { t } = useTranslation();

  const initialGroup: ColorGroup = useMemo(() => {
    const g = PALETTES[value]?.group;
    return g ?? 'vibrant';
  }, [value]);

  const [group, setGroup] = useState<ColorGroup>(initialGroup);
  const [page, setPage] = useState<number>(0);
  const [slideDir, setSlideDir] = useState<'left' | 'right'>('right');

  const items = useMemo(
    () => GROUPS.find((g) => g.id === group)?.ids ?? VIBRANT_PALETTE_IDS,
    [group]
  );
  const totalPages = Math.max(1, Math.ceil(items.length / pageSize));

  // Sync active page if current selected color is inside this group
  useEffect(() => {
    const idx = items.indexOf(value);
    if (idx >= 0) {
      setPage(Math.floor(idx / pageSize));
    } else {
      setPage(0);
    }
  }, [group, items, pageSize]);

  const safePage = Math.min(page, totalPages - 1);
  const visible = items.slice(safePage * pageSize, safePage * pageSize + pageSize);

  const goPage = (delta: -1 | 1) => {
    if (totalPages <= 1) return;
    setSlideDir(delta > 0 ? 'right' : 'left');
    setPage((p) => (p + delta + totalPages) % totalPages);
  };

  return (
    <div className="space-y-2">
      {/* Group tabs + page dots on one fixed row (zero CLS) */}
      <div className="flex items-center justify-between gap-2">
        <div className="inline-flex items-center gap-1 p-0.5 rounded-xl elevated-box">
          {GROUPS.map((g) => {
            const active = group === g.id;
            return (
              <button
                key={g.id}
                type="button"
                onClick={() => {
                  setSlideDir('right');
                  setGroup(g.id);
                }}
                className={`ui-press px-2.5 py-1 rounded-lg ui-meta font-semibold transition-colors ${
                  active
                    ? 'accent-soft-badge'
                    : 'hover:bg-[var(--bg-hover)]'
                }`}
                style={
                  !active ? { color: 'var(--text-secondary)' } : undefined
                }
              >
                {g.id === 'vibrant'
                  ? t('tracker.vibrantPalettes')
                  : g.id === 'pastel'
                  ? t('tracker.pastelPalettes')
                  : t('tracker.classicPalettes')}
              </button>
            );
          })}
        </div>

        {totalPages > 1 && (
          <div className="flex items-center gap-1.5">
            {Array.from({ length: totalPages }, (_, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => {
                  setSlideDir(idx >= safePage ? 'right' : 'left');
                  setPage(idx);
                }}
                className="h-1.5 rounded-full transition-all"
                style={{
                  width: idx === safePage ? 16 : 6,
                  backgroundColor:
                    idx === safePage ? 'var(--accent)' : 'var(--border-strong)'
                }}
                aria-label={`Page ${idx + 1}`}
              />
            ))}
          </div>
        )}
      </div>

      {/* Fixed-height single horizontal row with prev/next buttons (zero vertical CLS) */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => goPage(-1)}
          disabled={totalPages <= 1}
          className="ui-press p-1.5 rounded-xl elevated-box hover:bg-[var(--bg-hover)] disabled:opacity-30 shrink-0"
          aria-label="Previous colors"
        >
          <ChevronLeft className="w-3.5 h-3.5" />
        </button>

        <div className="flex-1 min-w-0 overflow-hidden py-1.5 px-1">
          <div
            key={`${group}-${safePage}`}
            className={`${
              variant === 'swatch' && !showLabel
                ? 'flex items-center justify-center gap-2.5'
                : 'grid gap-2'
            } ${
              slideDir === 'right'
                ? 'animate-slide-in-right'
                : 'animate-slide-in-left'
            }`}
            style={
              variant === 'swatch' && !showLabel
                ? undefined
                : { gridTemplateColumns: `repeat(${pageSize}, minmax(0, 1fr))` }
            }
          >
            {visible.map((pid) => {
              const spec = PALETTES[pid];
              const selected = value === pid;
              if (variant === 'card') {
                return (
                  <button
                    key={pid}
                    type="button"
                    onClick={() => onChange(pid)}
                    className="ui-press p-2 rounded-xl border flex flex-col items-center gap-1.5 transition-colors"
                    style={{
                      backgroundColor: selected
                        ? 'var(--accent-soft)'
                        : 'var(--bg-elevated)',
                      borderColor: selected
                        ? spec.swatch
                        : 'var(--border-subtle)',
                      boxShadow: selected
                        ? `0 0 0 1px ${spec.swatch}`
                        : undefined
                    }}
                    title={t(`palettes.${pid}`)}
                  >
                    <div className="flex gap-0.5">
                      {([1, 2, 3, 4] as const).map((lvl) => (
                        <span
                          key={lvl}
                          className="w-3 h-3 rounded-[3px]"
                          style={{
                            backgroundColor: getLevelColor(pid, lvl, isDark)
                          }}
                        />
                      ))}
                    </div>
                    {showLabel && (
                      <span
                        className="ui-micro font-semibold truncate w-full text-center"
                        style={{
                          color: selected
                            ? 'var(--text-primary)'
                            : 'var(--text-muted)'
                        }}
                      >
                        {t(`palettes.${pid}`)}
                      </span>
                    )}
                  </button>
                );
              }

              if (!showLabel) {
                return (
                  <button
                    key={pid}
                    type="button"
                    onClick={() => onChange(pid)}
                    className="ui-press w-9 h-9 shrink-0 rounded-lg flex items-center justify-center transition-transform duration-150 hover:scale-105"
                    style={{
                      backgroundColor: spec.swatch,
                      boxShadow: selected
                        ? `0 0 0 2px var(--bg-surface), 0 0 0 3.5px ${spec.swatch}`
                        : 'inset 0 0 0 1px rgba(0,0,0,0.1)'
                    }}
                    title={t(`palettes.${pid}`)}
                    aria-label={t(`palettes.${pid}`)}
                  >
                    {selected && (
                      <Check
                        className="w-4 h-4 text-white drop-shadow-xs"
                        strokeWidth={2.75}
                      />
                    )}
                  </button>
                );
              }

              return (
                <button
                  key={pid}
                  type="button"
                  onClick={() => onChange(pid)}
                  className="ui-press h-9 rounded-xl flex items-center justify-center gap-1.5 px-2 border transition-colors"
                  style={{
                    backgroundColor: selected
                      ? `${spec.swatch}22`
                      : 'var(--bg-elevated)',
                    borderColor: selected
                      ? spec.swatch
                      : 'var(--border-subtle)',
                    boxShadow: selected
                      ? `0 0 0 1px ${spec.swatch}`
                      : undefined
                  }}
                  title={t(`palettes.${pid}`)}
                >
                  <span
                    className="w-4 h-4 rounded-md shrink-0"
                    style={{ backgroundColor: spec.swatch }}
                  />
                  <span className="ui-micro font-semibold truncate">
                    {t(`palettes.${pid}`)}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <button
          type="button"
          onClick={() => goPage(1)}
          disabled={totalPages <= 1}
          className="ui-press p-1.5 rounded-xl elevated-box hover:bg-[var(--bg-hover)] disabled:opacity-30 shrink-0"
          aria-label="Next colors"
        >
          <ChevronRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};
