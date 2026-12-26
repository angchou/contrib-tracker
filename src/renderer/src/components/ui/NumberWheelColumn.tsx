import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { stepCircularIndex } from '../../../../shared/dateTimeUtils';

export interface WheelOption {
  value: number;
  label: string;
  disabled?: boolean;
}

interface NumberWheelColumnProps {
  label: string;
  options: WheelOption[];
  value: number;
  onChange: (value: number) => void;
  widthClass?: string;
}

const ITEM_HEIGHT = 28;

export const NumberWheelColumn: React.FC<NumberWheelColumnProps> = ({
  label,
  options,
  value,
  onChange,
  widthClass = 'w-16'
}) => {
  const listRef = useRef<HTMLDivElement>(null);
  const [draft, setDraft] = useState(String(value));
  const [editing, setEditing] = useState(false);
  const prevLenRef = useRef(options.length);

  const selectedIndex = options.findIndex((o) => o.value === value);

  useEffect(() => {
    if (!editing) {
      const opt = options.find((o) => o.value === value);
      setDraft(opt ? opt.label : String(value));
    }
  }, [value, options, editing]);

  // Keep selected item centered in the 5-row viewport
  useEffect(() => {
    const el = listRef.current;
    if (!el || selectedIndex < 0) return;
    const targetTop = selectedIndex * ITEM_HEIGHT;
    const lengthChanged = prevLenRef.current !== options.length;
    prevLenRef.current = options.length;
    if (lengthChanged || Math.abs(el.scrollTop - targetTop) > ITEM_HEIGHT * 3) {
      el.scrollTop = targetTop;
    } else if (Math.abs(el.scrollTop - targetTop) > 1) {
      el.scrollTo({ top: targetTop, behavior: 'auto' });
    }
  }, [selectedIndex, options.length]);

  const stepValue = (direction: -1 | 1) => {
    const nextIdx = stepCircularIndex(options, selectedIndex, direction);
    if (nextIdx >= 0) {
      onChange(options[nextIdx].value);
    }
  };

  // Non-passive wheel listener to prevent modal/page scrolling
  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.deltaY === 0) return;
      stepValue(e.deltaY > 0 ? 1 : -1);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  });

  const commitDraft = () => {
    setEditing(false);
    const parsed = parseInt(draft.trim(), 10);
    if (Number.isNaN(parsed)) {
      const opt = options.find((o) => o.value === value);
      setDraft(opt ? opt.label : String(value));
      return;
    }
    const enabled = options.filter((o) => !o.disabled);
    if (enabled.length === 0) return;
    // Find exact match or nearest enabled option
    const exact = enabled.find((o) => o.value === parsed);
    if (exact) {
      onChange(exact.value);
      return;
    }
    let nearest = enabled[0];
    let bestDist = Math.abs(enabled[0].value - parsed);
    for (const opt of enabled) {
      const dist = Math.abs(opt.value - parsed);
      if (dist < bestDist) {
        bestDist = dist;
        nearest = opt;
      }
    }
    onChange(nearest.value);
  };

  return (
    <div className={`flex flex-col items-center select-none ${widthClass}`}>
      <span
        className="ui-meta font-semibold uppercase tracking-wide mb-1"
        style={{ color: 'var(--text-muted)' }}
      >
        {label}
      </span>

      {/* Direct numeric input */}
      <input
        type="text"
        inputMode="numeric"
        value={draft}
        onFocus={(e) => {
          setEditing(true);
          e.currentTarget.select();
        }}
        onChange={(e) => {
          const digitsOnly = e.target.value.replace(/[^\d]/g, '').slice(0, 4);
          setDraft(digitsOnly);
        }}
        onBlur={commitDraft}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            e.stopPropagation();
            commitDraft();
            e.currentTarget.blur();
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            stepValue(-1);
          } else if (e.key === 'ArrowDown') {
            e.preventDefault();
            stepValue(1);
          }
        }}
        className="w-full text-center ui-label font-bold tabular-num py-1 rounded-lg elevated-box focus:outline-none focus:ring-1 focus:ring-[var(--accent)] mb-1"
        aria-label={label}
      />

      <button
        type="button"
        onClick={() => stepValue(-1)}
        className="w-full flex items-center justify-center py-0.5 rounded-md hover:bg-[var(--bg-hover)] transition-colors"
        style={{ color: 'var(--text-muted)' }}
        tabIndex={-1}
      >
        <ChevronUp className="w-3.5 h-3.5" />
      </button>

      {/* Wheel viewport: 5 rows (140px), active band in center */}
      <div className="relative w-full h-[140px] overflow-hidden rounded-lg">
        {/* Center selection highlight */}
        <div
          className="pointer-events-none absolute inset-x-0.5 top-[56px] h-[28px] rounded-md"
          style={{
            backgroundColor: 'var(--accent-soft)',
            border: 'var(--border-w) solid var(--accent-border)'
          }}
        />

        <div
          ref={listRef}
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'ArrowUp') {
              e.preventDefault();
              stepValue(-1);
            } else if (e.key === 'ArrowDown') {
              e.preventDefault();
              stepValue(1);
            }
          }}
          className="h-full overflow-y-auto no-scrollbar focus:outline-none relative z-10"
          style={{ scrollbarWidth: 'none' }}
        >
          <div style={{ height: ITEM_HEIGHT * 2 }} />
          {options.map((opt) => {
            const isSelected = opt.value === value;
            return (
              <button
                key={opt.value}
                type="button"
                disabled={opt.disabled}
                onClick={() => {
                  if (!opt.disabled) onChange(opt.value);
                }}
                style={{
                  height: ITEM_HEIGHT,
                  color: opt.disabled
                    ? 'var(--text-muted)'
                    : isSelected
                    ? 'var(--accent)'
                    : 'var(--text-secondary)'
                }}
                className={`w-full flex items-center justify-center tabular-num transition-colors ${
                  isSelected
                    ? 'ui-label font-bold'
                    : 'ui-meta font-medium hover:text-[var(--text-primary)]'
                } ${opt.disabled ? 'opacity-30 cursor-not-allowed' : 'cursor-pointer'}`}
              >
                {opt.label}
              </button>
            );
          })}
          <div style={{ height: ITEM_HEIGHT * 2 }} />
        </div>
      </div>

      <button
        type="button"
        onClick={() => stepValue(1)}
        className="w-full flex items-center justify-center py-0.5 rounded-md hover:bg-[var(--bg-hover)] transition-colors"
        style={{ color: 'var(--text-muted)' }}
        tabIndex={-1}
      >
        <ChevronDown className="w-3.5 h-3.5" />
      </button>
    </div>
  );
};
