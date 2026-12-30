import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { hmsToSeconds, splitSecondsToHms } from '../../../shared/focusUtils';

interface FocusDurationPickerProps {
  totalSeconds: number;
  onChangeSeconds: (nextSeconds: number) => void;
  showPresets?: boolean;
}

const PRESET_MINUTES = [15, 25, 45, 60];

interface TimeSegmentInputProps {
  label: string;
  value: number;
  max: number;
  onChange: (val: number) => void;
}

const TimeSegmentInput: React.FC<TimeSegmentInputProps> = ({
  label,
  value,
  max,
  onChange
}) => {
  const [draft, setDraft] = useState(() => String(value).padStart(2, '0'));
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) {
      setDraft(String(value).padStart(2, '0'));
    }
  }, [value, focused]);

  const commit = (raw: string) => {
    const parsed = parseInt(raw.trim(), 10);
    const clamped = Number.isNaN(parsed)
      ? 0
      : Math.max(0, Math.min(max, parsed));
    onChange(clamped);
    setDraft(String(clamped).padStart(2, '0'));
  };

  return (
    <div className="flex flex-col items-center gap-1">
      <input
        type="text"
        inputMode="numeric"
        value={draft}
        aria-label={label}
        onFocus={(e) => {
          setFocused(true);
          e.currentTarget.select();
        }}
        onChange={(e) => {
          const digits = e.target.value.replace(/[^\d]/g, '').slice(0, 2);
          setDraft(digits);
          if (digits !== '') {
            const n = Math.max(0, Math.min(max, parseInt(digits, 10)));
            onChange(n);
          }
        }}
        onBlur={() => {
          setFocused(false);
          commit(draft);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            e.currentTarget.blur();
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            const next = value >= max ? 0 : value + 1;
            onChange(next);
            setDraft(String(next).padStart(2, '0'));
          } else if (e.key === 'ArrowDown') {
            e.preventDefault();
            const next = value <= 0 ? max : value - 1;
            onChange(next);
            setDraft(String(next).padStart(2, '0'));
          }
        }}
        className="w-16 py-2.5 rounded-xl text-center font-display font-bold text-2xl tabular-num elevated-box focus:outline-none focus:border-[var(--accent)] transition-colors"
        style={{ color: 'var(--text-primary)' }}
      />
      <span
        className="ui-micro font-semibold uppercase tracking-wide"
        style={{ color: 'var(--text-muted)' }}
      >
        {label}
      </span>
    </div>
  );
};

export const FocusDurationPicker: React.FC<FocusDurationPickerProps> = ({
  totalSeconds,
  onChangeSeconds,
  showPresets = true
}) => {
  const { t } = useTranslation();
  const { hours, minutes, seconds } = splitSecondsToHms(totalSeconds);

  return (
    <div className="flex flex-col items-center gap-3.5">
      {showPresets && (
        <div className="flex items-center justify-center gap-1.5 flex-wrap">
          {PRESET_MINUTES.map((mins) => {
            const active = totalSeconds === mins * 60;
            return (
              <button
                key={mins}
                type="button"
                onClick={() => onChangeSeconds(mins * 60)}
                className={`ui-press px-3 py-1 rounded-lg ui-micro font-semibold tabular-num transition-colors ${
                  active
                    ? 'accent-soft-badge'
                    : 'elevated-box hover:bg-[var(--bg-hover)]'
                }`}
                style={active ? undefined : { color: 'var(--text-secondary)' }}
              >
                {t('focus.presetMinutes', { minutes: mins })}
              </button>
            );
          })}
        </div>
      )}

      <div className="flex items-start justify-center gap-2">
        <TimeSegmentInput
          label={t('focus.hours')}
          value={hours}
          max={23}
          onChange={(h) => onChangeSeconds(hmsToSeconds(h, minutes, seconds))}
        />
        <span
          className="font-display font-bold text-2xl pt-2"
          style={{ color: 'var(--text-muted)' }}
        >
          :
        </span>
        <TimeSegmentInput
          label={t('focus.minutes')}
          value={minutes}
          max={59}
          onChange={(m) => onChangeSeconds(hmsToSeconds(hours, m, seconds))}
        />
        <span
          className="font-display font-bold text-2xl pt-2"
          style={{ color: 'var(--text-muted)' }}
        >
          :
        </span>
        <TimeSegmentInput
          label={t('focus.seconds')}
          value={seconds}
          max={59}
          onChange={(s) => onChangeSeconds(hmsToSeconds(hours, minutes, s))}
        />
      </div>
    </div>
  );
};
