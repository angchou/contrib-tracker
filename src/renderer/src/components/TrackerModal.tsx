import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertCircle, MoreHorizontal, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
  CLASSIC_PALETTE_IDS,
  getLevelColor,
  PALETTES,
  PASTEL_PALETTE_IDS
} from '../../../shared/palettes';
import type {
  PaletteId,
  Thresholds,
  Tracker,
  TrackerMode,
  WeekStart
} from '../../../shared/types';
import { ALL_WEEKDAYS, getLocalTodayString } from '../../../shared/validation';

interface TrackerModalProps {
  tracker?: Tracker;
  earliestEntryDate?: string | null;
  weekStart: WeekStart;
  isDark: boolean;
  onClose: () => void;
  onSave: (
    payload: Omit<Tracker, 'id' | 'createdAt'>,
    existingId?: string
  ) => Promise<void>;
}

const InfoTooltip: React.FC<{ text: string }> = ({ text }) => {
  const [pos, setPos] = useState<{
    x: number;
    y: number;
    openBelow: boolean;
  } | null>(null);

  const handleEnter = (e: React.MouseEvent<HTMLSpanElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const tooltipWidth = 224;
    const pad = 12;
    const centerX = rect.left + rect.width / 2;
    const x = Math.min(
      Math.max(pad + tooltipWidth / 2, centerX),
      window.innerWidth - pad - tooltipWidth / 2
    );
    const openBelow = rect.top < 110;
    const y = openBelow ? rect.bottom + 8 : rect.top - 8;
    setPos({ x, y, openBelow });
  };

  return (
    <span
      className="relative inline-flex items-center cursor-help"
      onClick={(e) => e.stopPropagation()}
      onMouseEnter={handleEnter}
      onMouseLeave={() => setPos(null)}
    >
      <AlertCircle
        className={`w-3.5 h-3.5 transition-opacity ${pos ? 'opacity-100' : 'opacity-60'}`}
        style={{ color: 'var(--text-secondary)' }}
      />
      {pos &&
        createPortal(
          <span
            className="fixed z-[60] pointer-events-none w-56 p-2.5 rounded-xl text-[11px] font-normal leading-snug shadow-lg border -translate-x-1/2"
            style={{
              left: pos.x,
              top: pos.y,
              transform: pos.openBelow
                ? 'translate(-50%, 0)'
                : 'translate(-50%, -100%)',
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-strong)',
              color: 'var(--text-primary)'
            }}
          >
            {text}
          </span>,
          document.body
        )}
    </span>
  );
};

export const TrackerModal: React.FC<TrackerModalProps> = ({
  tracker,
  earliestEntryDate,
  weekStart,
  isDark,
  onClose,
  onSave
}) => {
  const { t } = useTranslation();
  const [step, setStep] = useState<number>(0);
  const [name, setName] = useState(tracker?.name ?? '');
  const [description, setDescription] = useState(tracker?.description ?? '');
  const [unit, setUnit] = useState(tracker?.unit ?? '');
  const [mode, setMode] = useState<TrackerMode>(tracker?.mode ?? 'boolean');
  const [activeDays, setActiveDays] = useState<number[]>(
    tracker?.activeDays?.length ? tracker.activeDays : [...ALL_WEEKDAYS]
  );
  const [startDate, setStartDate] = useState<string>(
    tracker?.startDate || getLocalTodayString()
  );
  const [endDate, setEndDate] = useState<string>(tracker?.endDate ?? '');
  const [stepError, setStepError] = useState<string | null>(null);
  const [palette, setPalette] = useState<PaletteId>(tracker?.palette ?? 'sage');
  const [showAllColors, setShowAllColors] = useState(
    tracker ? !PASTEL_PALETTE_IDS.slice(0, 5).includes(tracker.palette) : false
  );
  const [thresholds, setThresholds] = useState<Thresholds>(
    tracker?.thresholds ?? { l1: 1, l2: 3, l3: 5, l4: 8 }
  );
  const [weeklyTargetStr, setWeeklyTargetStr] = useState<string>(
    tracker
      ? tracker.weeklyTarget !== null
        ? String(tracker.weeklyTarget)
        : ''
      : ''
  );
  const [monthlyTargetStr, setMonthlyTargetStr] = useState<string>(
    tracker
      ? tracker.monthlyTarget !== null
        ? String(tracker.monthlyTarget)
        : ''
      : ''
  );

  const dayOrder =
    weekStart === 1 ? [1, 2, 3, 4, 5, 6, 0] : [0, 1, 2, 3, 4, 5, 6];
  const dayLabels = t(
    weekStart === 1 ? 'weekdaysShortMonFirst' : 'weekdaysShortSunFirst',
    { returnObjects: true }
  ) as string[];

  const toggleDay = (dayIdx: number) => {
    setActiveDays((prev) => {
      if (prev.includes(dayIdx)) {
        if (prev.length <= 1) return prev;
        return prev.filter((d) => d !== dayIdx);
      }
      return [...prev, dayIdx];
    });
  };

  const parseOptionalTarget = (raw: string): number | null => {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    const num = Math.round(Number(trimmed));
    return Number.isFinite(num) && num > 0 ? num : null;
  };

  const steps = [
    t('tracker.stepBasics'),
    t('tracker.stepSchedule'),
    t('tracker.stepMode'),
    t('tracker.stepColor')
  ];

  const validateStep = (targetStep: number): boolean => {
    if (targetStep === 0 && !name.trim()) {
      setStepError(t('tracker.nameRequired'));
      return false;
    }
    if (targetStep === 1) {
      if (!startDate) {
        setStepError(t('tracker.startDate'));
        return false;
      }
      if (earliestEntryDate && startDate > earliestEntryDate) {
        setStepError(
          t('tracker.startDateLockedHint', { date: earliestEntryDate })
        );
        return false;
      }
      if (endDate && endDate < startDate) {
        setStepError(t('tracker.invalidEndDate'));
        return false;
      }
    }
    setStepError(null);
    return true;
  };

  const buildPayload = (): Omit<Tracker, 'id' | 'createdAt'> => ({
    name: name.trim(),
    description: description.trim(),
    mode,
    activeDays,
    startDate,
    endDate: endDate || null,
    pausedRanges: tracker?.pausedRanges ?? [],
    unit: mode === 'count' ? unit.trim() : '',
    palette,
    thresholds,
    weeklyTarget: parseOptionalTarget(weeklyTargetStr),
    monthlyTarget: parseOptionalTarget(monthlyTargetStr)
  });

  const handleNext = () => {
    if (!validateStep(step)) return;
    setStep((s) => Math.min(steps.length - 1, s + 1));
  };

  const handleBack = () => {
    setStepError(null);
    setStep((s) => Math.max(0, s - 1));
  };

  const handleSaveAll = async () => {
    if (!validateStep(0)) {
      setStep(0);
      return;
    }
    if (!validateStep(1)) {
      setStep(1);
      return;
    }
    await onSave(buildPayload(), tracker?.id);
    onClose();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (step < steps.length - 1) {
      handleNext();
      return;
    }
    await handleSaveAll();
  };

  const handleFormKeyDown = (e: React.KeyboardEvent<HTMLFormElement>) => {
    if (e.key !== 'Enter' || e.shiftKey) return;
    const target = e.target as HTMLElement;
    if (target.tagName !== 'INPUT') return;

    const inputs = Array.from(
      e.currentTarget.querySelectorAll<HTMLInputElement>(
        'input:not([disabled]):not([type="hidden"])'
      )
    );
    const idx = inputs.indexOf(target as HTMLInputElement);
    if (idx !== -1 && idx < inputs.length - 1) {
      e.preventDefault();
      inputs[idx + 1].focus();
    }
    // On the last input, let the form submit naturally (Next / Create / Save)
  };

  const renderPaletteCard = (pid: PaletteId) => {
    const spec = PALETTES[pid];
    const selected = palette === pid;
    return (
      <button
        key={pid}
        type="button"
        onClick={() => setPalette(pid)}
        className="py-2.5 px-2 rounded-xl border flex items-center justify-center transition-all hover:-translate-y-0.5"
        style={{
          backgroundColor: 'var(--bg-elevated)',
          borderColor: selected ? spec.swatch : 'var(--border-subtle)',
          boxShadow: selected ? `0 0 0 1.5px ${spec.swatch}` : undefined
        }}
        title={t(`palettes.${pid}`)}
      >
        <div className="flex gap-1">
          {([1, 2, 3, 4] as const).map((lvl) => (
            <span
              key={lvl}
              className="w-3 h-3 rounded-[3px]"
              style={{ backgroundColor: getLevelColor(pid, lvl, isDark) }}
            />
          ))}
        </div>
      </button>
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-4 animate-modal-backdrop"
      onClick={onClose}
    >
      <div
        className="surface-card rounded-2xl w-full max-w-lg h-[500px] max-h-[88vh] flex flex-col overflow-hidden animate-modal-in"
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="px-6 py-4 border-b flex items-center justify-between shrink-0"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <h2 className="font-display font-bold text-lg">
            {tracker ? t('tracker.editTitle') : t('tracker.newTitle')}
          </h2>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-[var(--bg-elevated)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Stepper */}
        <div
          className="px-6 py-2.5 border-b grid grid-cols-4 gap-1.5 shrink-0"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          {steps.map((label, idx) => {
            const isCurrent = step === idx;
            const isPast = idx < step;
            return (
              <button
                key={label}
                type="button"
                onClick={() => {
                  if (tracker || idx <= step || validateStep(step)) {
                    setStepError(null);
                    setStep(idx);
                  }
                }}
                className="flex flex-col items-start gap-1 text-left transition-opacity"
                style={{ opacity: isCurrent || isPast || tracker ? 1 : 0.45 }}
              >
                <span
                  className="text-[11px] font-semibold truncate w-full"
                  style={{
                    color: isCurrent ? 'var(--accent)' : 'var(--text-secondary)'
                  }}
                >
                  {idx + 1}. {label}
                </span>
                <span
                  className="h-1 w-full rounded-full transition-all"
                  style={{
                    backgroundColor:
                      isCurrent || isPast
                        ? 'var(--accent)'
                        : 'var(--bg-elevated)'
                  }}
                />
              </button>
            );
          })}
        </div>

        <form
          onSubmit={handleSubmit}
          onKeyDown={handleFormKeyDown}
          className="flex-1 min-h-0 flex flex-col overflow-hidden"
        >
          <div className="flex-1 min-h-0 overflow-y-auto px-6 py-5 space-y-4">
            {/* Step 1: Basics (Name, Description, Unit) */}
            {step === 0 && (
              <>
                <div className="space-y-1.5">
                  <label
                    className="text-xs font-semibold block"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    {t('tracker.name')} <span className="text-rose-500">*</span>
                  </label>
                  <input
                    autoFocus
                    value={name}
                    onChange={(e) => {
                      setName(e.target.value);
                      setStepError(null);
                    }}
                    placeholder={t('tracker.namePlaceholder')}
                    className="w-full px-3.5 py-2.5 rounded-xl text-sm elevated-box focus:outline-none"
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label
                      className="text-xs font-semibold"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      {t('tracker.description')}
                    </label>
                    <span
                      className="text-[10px]"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      {t('tracker.optional')}
                    </span>
                  </div>
                  <input
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder={t('tracker.descriptionPlaceholder')}
                    className="w-full px-3.5 py-2.5 rounded-xl text-sm elevated-box focus:outline-none"
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label
                      className="text-xs font-semibold"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      {t('tracker.unit')}
                    </label>
                    <span
                      className="text-[10px]"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      {t('tracker.optional')}
                    </span>
                  </div>
                  <input
                    value={unit}
                    onChange={(e) => setUnit(e.target.value)}
                    placeholder={t('tracker.unitPlaceholder')}
                    className="w-full px-3.5 py-2.5 rounded-xl text-sm elevated-box focus:outline-none"
                  />
                </div>
              </>
            )}

            {/* Step 2: Schedule (Start, End, Active Days, Weekly/Monthly Target) */}
            {step === 1 && (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label
                      className="text-xs font-semibold block"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      {t('tracker.startDate')}{' '}
                      <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="date"
                      required
                      max={earliestEntryDate || undefined}
                      value={startDate}
                      onChange={(e) => {
                        setStartDate(e.target.value);
                        setStepError(null);
                      }}
                      className="w-full px-3 py-2 rounded-xl text-sm tabular-num elevated-box focus:outline-none"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-1">
                      <label
                        className="text-xs font-semibold"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        {t('tracker.endDate')}
                      </label>
                      {endDate && (
                        <button
                          type="button"
                          onClick={() => {
                            setEndDate('');
                            setStepError(null);
                          }}
                          className="text-[11px] font-medium hover:underline"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          {t('tracker.ongoing')}
                        </button>
                      )}
                    </div>
                    <input
                      type="date"
                      min={startDate}
                      value={endDate}
                      onChange={(e) => {
                        setEndDate(e.target.value);
                        setStepError(null);
                      }}
                      className="w-full px-3 py-2 rounded-xl text-sm tabular-num elevated-box focus:outline-none"
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <label
                        className="text-xs font-semibold"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        {t('tracker.activeDays')}
                      </label>
                      <InfoTooltip text={t('tracker.activeDaysHint')} />
                    </div>
                    <div className="flex items-center gap-1.5 text-[11px]">
                      <button
                        type="button"
                        onClick={() => setActiveDays([...ALL_WEEKDAYS])}
                        className="px-2 py-0.5 rounded-md elevated-box hover:bg-[var(--bg-hover)] font-medium"
                      >
                        {t('tracker.activeDaysEveryDay')}
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveDays([1, 2, 3, 4, 5])}
                        className="px-2 py-0.5 rounded-md elevated-box hover:bg-[var(--bg-hover)] font-medium"
                      >
                        {t('tracker.activeDaysWeekdays')}
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveDays([6, 0])}
                        className="px-2 py-0.5 rounded-md elevated-box hover:bg-[var(--bg-hover)] font-medium"
                      >
                        {t('tracker.activeDaysWeekends')}
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-7 gap-1.5">
                    {dayOrder.map((dayIdx, pos) => {
                      const selected = activeDays.includes(dayIdx);
                      return (
                        <button
                          key={dayIdx}
                          type="button"
                          onClick={() => toggleDay(dayIdx)}
                          className={`py-2 rounded-xl text-xs font-semibold border transition-all ${
                            selected
                              ? 'accent-btn border-transparent'
                              : 'elevated-box hover:bg-[var(--bg-hover)]'
                          }`}
                        >
                          {dayLabels[pos]}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 pt-1">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label
                        className="text-xs font-semibold"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        {t('tracker.weeklyTarget')}
                      </label>
                      <span
                        className="text-[10px]"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        {t('tracker.optional')}
                      </span>
                    </div>
                    <input
                      type="number"
                      min={1}
                      value={weeklyTargetStr}
                      onChange={(e) => setWeeklyTargetStr(e.target.value)}
                      placeholder={t('tracker.noTargetPlaceholder')}
                      className="w-full px-3 py-2 rounded-xl text-sm tabular-num font-semibold elevated-box focus:outline-none"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label
                        className="text-xs font-semibold"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        {t('tracker.monthlyTarget')}
                      </label>
                      <span
                        className="text-[10px]"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        {t('tracker.optional')}
                      </span>
                    </div>
                    <input
                      type="number"
                      min={1}
                      value={monthlyTargetStr}
                      onChange={(e) => setMonthlyTargetStr(e.target.value)}
                      placeholder={t('tracker.noTargetPlaceholder')}
                      className="w-full px-3 py-2 rounded-xl text-sm tabular-num font-semibold elevated-box focus:outline-none"
                    />
                  </div>
                </div>
              </>
            )}

            {/* Step 3: Tracking Mode (+ thresholds for count) */}
            {step === 2 && (
              <>
                <div className="space-y-2">
                  <label
                    className="text-xs font-semibold block"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    {t('tracker.mode')}
                  </label>
                  <div className="grid grid-cols-2 gap-2.5">
                    {(['boolean', 'count'] as TrackerMode[]).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setMode(m)}
                        className="px-3.5 py-3 rounded-xl border flex items-center justify-between gap-2 text-left transition-all"
                        style={{
                          backgroundColor:
                            mode === m
                              ? 'var(--accent-soft)'
                              : 'var(--bg-elevated)',
                          borderColor:
                            mode === m
                              ? 'var(--accent)'
                              : 'var(--border-subtle)'
                        }}
                      >
                        <span className="font-semibold text-sm truncate">
                          {m === 'count'
                            ? t('tracker.modeCount')
                            : t('tracker.modeBoolean')}
                        </span>
                        <InfoTooltip
                          text={
                            m === 'count'
                              ? t('tracker.modeCountDesc')
                              : t('tracker.modeBooleanDesc')
                          }
                        />
                      </button>
                    ))}
                  </div>
                </div>

                {mode === 'count' && (
                  <div className="space-y-2 pt-2">
                    <label
                      className="text-xs font-semibold block"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      {t('tracker.thresholds')}
                    </label>
                    <div className="grid grid-cols-4 gap-2">
                      {(['l1', 'l2', 'l3', 'l4'] as const).map((key, idx) => (
                        <div
                          key={key}
                          className="p-2.5 rounded-xl elevated-box space-y-1.5"
                        >
                          <div className="flex items-center justify-between text-[11px]">
                            <span>{t('tracker.level', { n: idx + 1 })}</span>
                            <span
                              className="w-3 h-3 rounded-[3px]"
                              style={{
                                backgroundColor: getLevelColor(
                                  palette,
                                  (idx + 1) as 1 | 2 | 3 | 4,
                                  isDark
                                )
                              }}
                            />
                          </div>
                          <input
                            type="number"
                            min={1}
                            value={thresholds[key]}
                            onChange={(e) =>
                              setThresholds((prev) => ({
                                ...prev,
                                [key]: Math.max(1, Number(e.target.value) || 1)
                              }))
                            }
                            className="w-full px-2 py-1 rounded-lg text-sm tabular-num font-bold text-center border"
                            style={{
                              backgroundColor: 'var(--bg-surface)',
                              borderColor: 'var(--border-subtle)'
                            }}
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}

            {/* Step 4: Color Palette */}
            {step === 3 && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <label
                    className="text-xs font-semibold"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    {t('tracker.palette')}
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowAllColors((v) => !v)}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium elevated-box hover:bg-[var(--bg-hover)] transition-colors"
                  >
                    <MoreHorizontal className="w-3.5 h-3.5" />
                    <span>
                      {showAllColors
                        ? t('tracker.fewerColors')
                        : t('tracker.moreColors')}
                    </span>
                  </button>
                </div>

                <div className="space-y-1.5">
                  <div
                    className="text-[11px] font-medium"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    {t('tracker.pastelPalettes')}
                  </div>
                  <div className="grid grid-cols-5 gap-2">
                    {(showAllColors
                      ? PASTEL_PALETTE_IDS
                      : PASTEL_PALETTE_IDS.slice(0, 5)
                    ).map(renderPaletteCard)}
                  </div>
                </div>

                {showAllColors && (
                  <div className="space-y-1.5 pt-1">
                    <div
                      className="text-[11px] font-medium"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      {t('tracker.classicPalettes')}
                    </div>
                    <div className="grid grid-cols-5 gap-2">
                      {CLASSIC_PALETTE_IDS.map(renderPaletteCard)}
                    </div>
                  </div>
                )}
              </div>
            )}

            {stepError && (
              <p className="text-xs text-rose-500 font-medium">{stepError}</p>
            )}
          </div>

          <div
            className="px-6 py-3.5 flex items-center justify-between gap-2 border-t shrink-0"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <div>
              {step > 0 ? (
                <button
                  type="button"
                  onClick={handleBack}
                  className="px-4 py-2 rounded-xl text-xs font-semibold elevated-box hover:bg-[var(--bg-hover)]"
                >
                  {t('tracker.back')}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-xl text-xs font-semibold elevated-box hover:bg-[var(--bg-hover)]"
                >
                  {t('common.cancel')}
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              {tracker && step < steps.length - 1 && (
                <button
                  type="button"
                  onClick={handleSaveAll}
                  className="px-4 py-2 rounded-xl text-xs font-semibold elevated-box hover:bg-[var(--bg-hover)]"
                >
                  {t('common.save')}
                </button>
              )}

              <button
                type="submit"
                className="px-5 py-2 rounded-xl text-xs font-semibold accent-btn"
              >
                {step < steps.length - 1
                  ? t('tracker.next')
                  : tracker
                    ? t('common.save')
                    : t('tracker.create')}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
