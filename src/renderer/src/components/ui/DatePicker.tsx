import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Calendar } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { getTodayString } from '../../../../shared/aggregations';
import { NumberWheelColumn } from './NumberWheelColumn';
import {
  clampDateString,
  formatDateDisplay,
  formatDateIso,
  getDaysInMonth,
  pad2,
  parseDateParts,
  shiftDateByMonths,
  shiftDateString
} from '../../../../shared/dateTimeUtils';

export interface DatePickerProps {
  value: string; // 'YYYY-MM-DD' or ''
  onChange: (value: string) => void;
  min?: string;
  max?: string;
  placeholder?: string;
  allowClear?: boolean;
  disabled?: boolean;
  hideYear?: boolean;
  size?: 'sm' | 'md';
  variant?: 'elevated' | 'surface';
  className?: string;
}

export const DatePicker: React.FC<DatePickerProps> = ({
  value,
  onChange,
  min,
  max,
  placeholder = '—',
  allowClear = false,
  disabled = false,
  hideYear = false,
  size = 'md',
  variant = 'elevated',
  className = ''
}) => {
  const { t } = useTranslation();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [showYearInPopover, setShowYearInPopover] = useState(!hideYear);
  const [pos, setPos] = useState<{ top: number; left: number }>({ top: 0, left: 0 });

  const todayStr = getTodayString();
  const effectiveIso = useMemo(() => {
    if (value && parseDateParts(value)) return value;
    return clampDateString(todayStr, min, max);
  }, [value, todayStr, min, max]);

  // Local draft state inside popover: zero parent re-renders until user confirms
  const [draftIso, setDraftIso] = useState(effectiveIso);

  useEffect(() => {
    if (open) {
      setDraftIso(effectiveIso);
      setShowYearInPopover(!hideYear);
    }
  }, [open, effectiveIso, hideYear]);

  const parts = useMemo(
    () => parseDateParts(open ? draftIso : effectiveIso) ?? { year: 2026, month: 1, day: 1 },
    [open, draftIso, effectiveIso]
  );

  // Direct wheel on trigger button: ±1 day (Shift+Wheel: ±1 month)
  useEffect(() => {
    const el = triggerRef.current;
    if (!el || disabled) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.deltaY === 0) return;
      const dir = e.deltaY > 0 ? 1 : -1;
      const base = value && parseDateParts(value) ? value : effectiveIso;
      let next = e.shiftKey
        ? shiftDateByMonths(base, dir, min, max)
        : shiftDateString(base, dir, min, max);
      // Circular wrap when bounded by min & max
      if (next === base && min && max) {
        next = dir > 0 ? min : max;
      }
      if (next !== value) onChange(next);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [value, effectiveIso, min, max, disabled, onChange]);

  // Compute portal popover position
  const updatePosition = () => {
    const rect = triggerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const popW = showYearInPopover ? 300 : 216;
    const popH = 290;
    const margin = 8;
    const fitsBelow = rect.bottom + popH + margin <= window.innerHeight;
    const top = fitsBelow
      ? rect.bottom + 6
      : Math.max(margin, rect.top - popH - 6);
    const left = Math.min(
      Math.max(margin, rect.left),
      window.innerWidth - popW - margin
    );
    setPos({ top, left });
  };

  useEffect(() => {
    if (!open) return;
    updatePosition();
    const onDocMouseDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        popoverRef.current?.contains(target) ||
        triggerRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
      }
    };
    window.addEventListener('mousedown', onDocMouseDown);
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('resize', updatePosition);
    return () => {
      window.removeEventListener('mousedown', onDocMouseDown);
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('resize', updatePosition);
    };
  }, [open, showYearInPopover]);

  const minParts = min ? parseDateParts(min) : null;
  const maxParts = max ? parseDateParts(max) : null;

  // Stable year range (never shifts while scrolling -> prevents off-center jumps)
  const yearRange = useMemo(() => {
    const baseYear = parseDateParts(effectiveIso)?.year ?? new Date().getFullYear();
    const minY = Math.min(2000, baseYear - 5, minParts?.year ?? 2000);
    const maxY = Math.max(2050, baseYear + 5, maxParts?.year ?? 2050);
    const opts = [];
    for (let y = minY; y <= maxY; y++) {
      const disabledYear =
        (minParts && y < minParts.year) || (maxParts && y > maxParts.year)
          ? true
          : false;
      opts.push({ value: y, label: String(y), disabled: disabledYear });
    }
    return opts;
  }, [effectiveIso, minParts, maxParts]);

  const monthOptions = useMemo(() => {
    const opts = [];
    for (let m = 1; m <= 12; m++) {
      const firstOfMonth = formatDateIso(parts.year, m, 1);
      const lastOfMonth = formatDateIso(parts.year, m, getDaysInMonth(parts.year, m));
      const disabledMonth =
        Boolean(min && lastOfMonth < min) || Boolean(max && firstOfMonth > max);
      opts.push({ value: m, label: pad2(m), disabled: disabledMonth });
    }
    return opts;
  }, [parts.year, min, max]);

  const dayOptions = useMemo(() => {
    const days = getDaysInMonth(parts.year, parts.month);
    const opts = [];
    for (let d = 1; d <= days; d++) {
      const iso = formatDateIso(parts.year, parts.month, d);
      const disabledDay = Boolean(min && iso < min) || Boolean(max && iso > max);
      opts.push({ value: d, label: pad2(d), disabled: disabledDay });
    }
    return opts;
  }, [parts.year, parts.month, min, max]);

  const commitDraftParts = (y: number, m: number, d: number) => {
    const next = clampDateString(formatDateIso(y, m, d), min, max);
    setDraftIso(next);
  };

  const handleConfirm = () => {
    const next = clampDateString(draftIso, min, max);
    if (next !== value) onChange(next);
    setOpen(false);
  };

  const sizeClass =
    size === 'sm' ? 'px-2.5 py-1.5 rounded-lg ui-label' : 'px-3 py-2 rounded-xl ui-label';
  const surfaceClass = variant === 'surface' ? 'surface-card' : 'elevated-box';

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        onClick={() => setOpen((v) => !v)}
        title={t('picker.dateScrollHint')}
        className={`ui-press inline-flex items-center justify-between gap-2 tabular-num font-semibold focus:outline-none hover:bg-[var(--bg-hover)] disabled:opacity-50 ${sizeClass} ${surfaceClass} ${className}`}
        style={{
          color: value ? 'var(--text-primary)' : 'var(--text-muted)',
          borderColor: open ? 'var(--accent)' : undefined
        }}
      >
        <span className="truncate">
          {value
            ? hideYear
              ? `${pad2(parseDateParts(value)?.day ?? 1)}/${pad2(parseDateParts(value)?.month ?? 1)}`
              : formatDateDisplay(value)
            : placeholder}
        </span>
        <Calendar
          className="w-3.5 h-3.5 shrink-0"
          style={{ color: open ? 'var(--accent)' : 'var(--text-muted)' }}
        />
      </button>

      {open &&
        createPortal(
          <div
            ref={popoverRef}
            onClick={(e) => e.stopPropagation()}
            onMouseDown={(e) => e.stopPropagation()}
            className={`fixed z-[120] surface-card rounded-2xl p-3 shadow-2xl animate-popover-in ${
              showYearInPopover ? 'w-[300px]' : 'w-[216px]'
            }`}
            style={{
              top: pos.top,
              left: pos.left,
              border: 'var(--border-w) solid var(--border-subtle)'
            }}
          >
            <div className="flex items-start justify-between gap-1.5">
              <NumberWheelColumn
                label={t('picker.day')}
                options={dayOptions}
                value={parts.day}
                onChange={(d) => commitDraftParts(parts.year, parts.month, d)}
                widthClass="flex-1"
              />
              <NumberWheelColumn
                label={t('picker.month')}
                options={monthOptions}
                value={parts.month}
                onChange={(m) => commitDraftParts(parts.year, m, parts.day)}
                widthClass="flex-1"
              />
              {showYearInPopover && (
                <NumberWheelColumn
                  label={t('picker.year')}
                  options={yearRange}
                  value={parts.year}
                  onChange={(y) => commitDraftParts(y, parts.month, parts.day)}
                  widthClass="w-20"
                />
              )}
            </div>

            <div
              className="mt-2.5 pt-2 border-t flex items-center justify-between gap-1.5"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              <div className="flex items-center gap-1">
                {hideYear && !showYearInPopover ? (
                  <button
                    type="button"
                    onClick={() => setShowYearInPopover(true)}
                    className="px-2 py-1 rounded-lg ui-meta font-semibold elevated-box hover:bg-[var(--bg-hover)] tabular-num"
                    title={t('breaks.changeYearHint')}
                  >
                    {parts.year}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setDraftIso(clampDateString(todayStr, min, max));
                    }}
                    className="px-2 py-1 rounded-lg ui-meta font-semibold elevated-box hover:bg-[var(--bg-hover)]"
                  >
                    {t('picker.today')}
                  </button>
                )}
                {allowClear && (value || draftIso) && (
                  <button
                    type="button"
                    onClick={() => {
                      onChange('');
                      setOpen(false);
                    }}
                    className="px-2 py-1 rounded-lg ui-meta font-semibold text-rose-500 hover:bg-rose-500/10"
                  >
                    {t('picker.clear')}
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={handleConfirm}
                className="px-2.5 py-1 rounded-lg ui-meta font-semibold accent-btn"
              >
                {t('picker.done')}
              </button>
            </div>
          </div>,
          document.body
        )}
    </>
  );
};
