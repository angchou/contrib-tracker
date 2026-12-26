import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Clock } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { NumberWheelColumn } from './NumberWheelColumn';
import {
  formatTimeHHmm,
  pad2,
  parseTimeParts,
  shiftTimeString
} from '../../../../shared/dateTimeUtils';

export interface TimePickerProps {
  value: string; // 'HH:mm'
  onChange: (value: string) => void;
  disabled?: boolean;
  size?: 'sm' | 'md';
  variant?: 'elevated' | 'surface';
  className?: string;
}

const HOUR_OPTIONS = Array.from({ length: 24 }, (_, h) => ({
  value: h,
  label: pad2(h)
}));

const MINUTE_OPTIONS = Array.from({ length: 60 }, (_, m) => ({
  value: m,
  label: pad2(m)
}));

const QUICK_MINUTES = [0, 15, 30, 45];

export const TimePicker: React.FC<TimePickerProps> = ({
  value,
  onChange,
  disabled = false,
  size = 'md',
  variant = 'elevated',
  className = ''
}) => {
  const { t } = useTranslation();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number }>({ top: 0, left: 0 });

  // Local draft state inside popover: zero parent re-renders until user confirms
  const [draftTime, setDraftTime] = useState(value || '09:00');

  useEffect(() => {
    if (open) {
      setDraftTime(value || '09:00');
    }
  }, [open, value]);

  const parts = useMemo(
    () => parseTimeParts((open ? draftTime : value) || '09:00'),
    [open, draftTime, value]
  );

  // Direct wheel on trigger button: ±5 min (Shift+Wheel: ±1 hour)
  useEffect(() => {
    const el = triggerRef.current;
    if (!el || disabled) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.deltaY === 0) return;
      const dir = e.deltaY > 0 ? 1 : -1;
      const delta = e.shiftKey ? dir * 60 : dir * 5;
      onChange(shiftTimeString(value || '09:00', delta));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [value, disabled, onChange]);

  const updatePosition = () => {
    const rect = triggerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const popW = 204;
    const popH = 315;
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
  }, [open]);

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
        title={t('picker.timeScrollHint')}
        className={`ui-press inline-flex items-center justify-between gap-2 tabular-num font-semibold focus:outline-none hover:bg-[var(--bg-hover)] disabled:opacity-50 ${sizeClass} ${surfaceClass} ${className}`}
        style={{
          color: 'var(--text-primary)',
          borderColor: open ? 'var(--accent)' : undefined
        }}
      >
        <span>{formatTimeHHmm(parts.hour, parts.minute)}</span>
        <Clock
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
            className="fixed z-[120] w-[204px] surface-card rounded-2xl p-3 shadow-2xl animate-popover-in"
            style={{
              top: pos.top,
              left: pos.left,
              border: 'var(--border-w) solid var(--border-subtle)'
            }}
          >
            <div className="flex items-start justify-center gap-2">
              <NumberWheelColumn
                label={t('picker.hour')}
                options={HOUR_OPTIONS}
                value={parts.hour}
                onChange={(h) => setDraftTime(formatTimeHHmm(h, parts.minute))}
                widthClass="flex-1"
              />
              <div
                className="pt-14 font-bold ui-card-title select-none"
                style={{ color: 'var(--text-muted)' }}
              >
                :
              </div>
              <NumberWheelColumn
                label={t('picker.minute')}
                options={MINUTE_OPTIONS}
                value={parts.minute}
                onChange={(m) => setDraftTime(formatTimeHHmm(parts.hour, m))}
                widthClass="flex-1"
              />
            </div>

            {/* Quick minute chips */}
            <div className="mt-2 grid grid-cols-4 gap-1">
              {QUICK_MINUTES.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setDraftTime(formatTimeHHmm(parts.hour, m))}
                  className={`py-1 rounded-md ui-meta font-semibold tabular-num transition-all ${
                    parts.minute === m
                      ? 'accent-soft-badge border border-[var(--accent)]'
                      : 'elevated-box hover:bg-[var(--bg-hover)]'
                  }`}
                >
                  :{pad2(m)}
                </button>
              ))}
            </div>

            <div
              className="mt-2 pt-2 border-t flex items-center justify-between gap-1.5"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              <button
                type="button"
                onClick={() => {
                  const now = new Date();
                  setDraftTime(formatTimeHHmm(now.getHours(), now.getMinutes()));
                }}
                className="px-2 py-1 rounded-lg ui-meta font-semibold elevated-box hover:bg-[var(--bg-hover)]"
              >
                {t('picker.now')}
              </button>
              <button
                type="button"
                onClick={() => {
                  const next = formatTimeHHmm(parts.hour, parts.minute);
                  if (next !== value) onChange(next);
                  setOpen(false);
                }}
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
