import React from 'react';

interface ToggleSwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  size?: 'sm' | 'md';
  ariaLabel?: string;
}

export const ToggleSwitch: React.FC<ToggleSwitchProps> = ({
  checked,
  onChange,
  disabled = false,
  size = 'md',
  ariaLabel
}) => {
  const isSm = size === 'sm';
  const trackW = isSm ? 34 : 42;
  const trackH = isSm ? 20 : 24;
  const knobSize = isSm ? 16 : 20;
  const travel = trackW - knobSize - 4;

  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      disabled={disabled}
      onClick={(e) => {
        e.stopPropagation();
        if (!disabled) onChange(!checked);
      }}
      className="relative inline-flex items-center shrink-0 rounded-full p-[2px] cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] disabled:opacity-45 disabled:cursor-not-allowed transition-colors duration-200"
      style={{
        width: trackW,
        height: trackH,
        backgroundColor: checked ? 'var(--accent)' : 'var(--border-strong)',
        boxShadow: checked
          ? 'inset 0 0 0 1px rgba(255,255,255,0.12)'
          : 'inset 0 1px 2px rgba(0,0,0,0.18)'
      }}
    >
      <span
        className="block rounded-full bg-white shadow-sm transition-transform duration-200"
        style={{
          width: knobSize,
          height: knobSize,
          transform: `translate3d(${checked ? travel : 0}px, 0, 0)`,
          transitionTimingFunction: 'var(--ease-pop)'
        }}
      />
    </button>
  );
};
