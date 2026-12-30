import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeft,
  ArrowRight,
  CalendarClock,
  CalendarDays,
  CalendarPlus,
  Check,
  Compass,
  Database,
  LayoutDashboard,
  ListChecks,
  Pause,
  Play,
  Plus,
  Settings,
  Sparkles,
  Star,
  Target,
  X
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { formatFocusClock } from '../../../shared/focusUtils';
import type { ActivePage, NotificationSoundSettings } from '../../../shared/types';
import { playCompletionSound } from '../utils/notificationSound';

interface TourStepDef {
  id: string;
  page?: ActivePage;
  selector?: string;
  placement: 'center' | 'right' | 'left' | 'bottom' | 'top';
  icon: React.FC<{ className?: string; style?: React.CSSProperties }>;
  titleKey: string;
  bodyKey: string;
}

const TOUR_STEPS: TourStepDef[] = [
  {
    id: 'welcome',
    page: 'dashboard',
    placement: 'center',
    icon: Compass,
    titleKey: 'tutorial.step1Title',
    bodyKey: 'tutorial.step1Body'
  },
  {
    id: 'trackers',
    page: 'dashboard',
    selector: '[data-tour="sidebar-trackers"]',
    placement: 'right',
    icon: ListChecks,
    titleKey: 'tutorial.step2Title',
    bodyKey: 'tutorial.step2Body'
  },
  {
    id: 'dashboard',
    page: 'dashboard',
    selector: '[data-tour="dashboard-main"]',
    placement: 'center',
    icon: LayoutDashboard,
    titleKey: 'tutorial.step3Title',
    bodyKey: 'tutorial.step3Body'
  },
  {
    id: 'schedule',
    page: 'today',
    selector: '[data-tour="nav-today"]',
    placement: 'right',
    icon: CalendarClock,
    titleKey: 'tutorial.step4Title',
    bodyKey: 'tutorial.step4Body'
  },
  {
    id: 'calendar',
    page: 'calendar',
    selector: '[data-tour="nav-calendar"]',
    placement: 'right',
    icon: CalendarDays,
    titleKey: 'tutorial.step5Title',
    bodyKey: 'tutorial.step5Body'
  },
  {
    id: 'calendar-actions',
    page: 'calendar',
    selector: '[data-tour="calendar-actions"]',
    placement: 'bottom',
    icon: CalendarPlus,
    titleKey: 'tutorial.step6Title',
    bodyKey: 'tutorial.step6Body'
  },
  {
    id: 'focus',
    page: 'dashboard',
    selector: '[data-tour="nav-focus"]',
    placement: 'right',
    icon: Target,
    titleKey: 'tutorial.step7Title',
    bodyKey: 'tutorial.step7Body'
  },
  {
    id: 'ai',
    page: 'dashboard',
    selector: '[data-tour="nav-ai"]',
    placement: 'top',
    icon: Sparkles,
    titleKey: 'tutorial.step8Title',
    bodyKey: 'tutorial.step8Body'
  },
  {
    id: 'settings',
    page: 'dashboard',
    selector: '[data-tour="nav-settings"]',
    placement: 'top',
    icon: Settings,
    titleKey: 'tutorial.step9Title',
    bodyKey: 'tutorial.step9Body'
  }
];

interface SpotlightRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

interface TutorialTourProps {
  open: boolean;
  activePage: ActivePage;
  isDemoActive: boolean;
  canToggleDemo: boolean;
  canKeepDemo: boolean;
  soundSettings?: NotificationSoundSettings;
  onToggleDemo?: () => void;
  onKeepDemo?: () => Promise<void>;
  onNavigatePage: (page: ActivePage) => void;
  onClose: () => void;
}

export const TutorialTour: React.FC<TutorialTourProps> = ({
  open,
  activePage,
  isDemoActive,
  canToggleDemo,
  canKeepDemo,
  soundSettings,
  onToggleDemo,
  onKeepDemo,
  onNavigatePage,
  onClose
}) => {
  const { t } = useTranslation();
  const maskId = useId().replace(/:/g, '');
  const [stepIdx, setStepIdx] = useState(0);
  const [spotRect, setSpotRect] = useState<SpotlightRect | null>(null);
  const [cardHeight, setCardHeight] = useState<number>(280);
  const [savingDemo, setSavingDemo] = useState(false);
  const cardRef = useRef<HTMLDivElement | null>(null);

  // Interactive micro-demo states
  const [demoChecked, setDemoChecked] = useState(false);
  const [demoCount, setDemoCount] = useState(1);
  const [demoMorphState, setDemoMorphState] = useState<'star' | 'morphing' | 'circle'>('star');
  const [demoClockRunning, setDemoClockRunning] = useState(true);
  const [demoClockSec, setDemoClockSec] = useState(142); // starts at 02:22
  const [demoAiApplied, setDemoAiApplied] = useState(false);

  const step = TOUR_STEPS[stepIdx] ?? TOUR_STEPS[0];
  const isFirst = stepIdx === 0;
  const isLast = stepIdx === TOUR_STEPS.length - 1;

  // Reset states when opened
  useEffect(() => {
    if (open) {
      setStepIdx(0);
      setDemoChecked(false);
      setDemoCount(1);
      setDemoMorphState('star');
      setDemoClockRunning(true);
      setDemoClockSec(142);
      setDemoAiApplied(false);
      setSavingDemo(false);
    }
  }, [open]);

  // Live ticking mini stopwatch on Focus step
  useEffect(() => {
    if (!open || step.id !== 'focus' || !demoClockRunning) return;
    const id = window.setInterval(() => {
      setDemoClockSec((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [open, step.id, demoClockRunning]);

  // Auto-navigate to the step's page when needed
  useEffect(() => {
    if (!open || !step.page) return;
    if (activePage !== step.page) {
      onNavigatePage(step.page);
    }
  }, [open, step.page, activePage, onNavigatePage]);

  // Measure target element rect & keep synced on resize/scroll
  useLayoutEffect(() => {
    if (!open) {
      setSpotRect(null);
      return;
    }

    const measure = () => {
      if (cardRef.current) {
        setCardHeight(cardRef.current.offsetHeight || 280);
      }
      if (!step.selector) {
        setSpotRect(null);
        return;
      }
      const el = document.querySelector<HTMLElement>(step.selector);
      if (!el) {
        setSpotRect(null);
        return;
      }
      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) {
        setSpotRect(null);
        return;
      }
      const pad = 6;
      setSpotRect({
        top: Math.max(4, r.top - pad),
        left: Math.max(4, r.left - pad),
        width: Math.min(window.innerWidth - 8, r.width + pad * 2),
        height: Math.min(window.innerHeight - 8, r.height + pad * 2)
      });
    };

    measure();
    const raf1 = window.requestAnimationFrame(measure);
    const tSettle = window.setTimeout(measure, 180);
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => {
      window.cancelAnimationFrame(raf1);
      window.clearTimeout(tSettle);
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
    };
  }, [open, stepIdx, step.selector, activePage, demoAiApplied, demoMorphState]);

  // Keyboard navigation
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      } else if (e.key === 'ArrowRight' || e.key === 'Enter') {
        e.preventDefault();
        e.stopPropagation();
        if (stepIdx >= TOUR_STEPS.length - 1) {
          onClose();
        } else {
          setStepIdx((i) => Math.min(TOUR_STEPS.length - 1, i + 1));
        }
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        e.stopPropagation();
        setStepIdx((i) => Math.max(0, i - 1));
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open, stepIdx, onClose]);

  if (!open) return null;

  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const cardWidth = Math.min(385, vw - 32);
  const gap = 16;
  const margin = 16;

  let cardStyle: React.CSSProperties;
  if (!spotRect || step.placement === 'center') {
    cardStyle = {
      width: cardWidth,
      left: Math.round((vw - cardWidth) / 2),
      top: Math.max(margin, Math.round((vh - cardHeight) / 2))
    };
  } else if (step.placement === 'right') {
    const rightSpace = vw - (spotRect.left + spotRect.width) - gap - margin;
    const left =
      rightSpace >= cardWidth
        ? spotRect.left + spotRect.width + gap
        : Math.max(margin, Math.min(vw - cardWidth - margin, spotRect.left));
    const top = Math.max(
      margin,
      Math.min(vh - cardHeight - margin, spotRect.top)
    );
    cardStyle = { width: cardWidth, left, top };
  } else if (step.placement === 'bottom') {
    const left = Math.max(
      margin,
      Math.min(
        vw - cardWidth - margin,
        spotRect.left + spotRect.width / 2 - cardWidth / 2
      )
    );
    const belowTop = spotRect.top + spotRect.height + gap;
    const top =
      belowTop + cardHeight + margin <= vh
        ? belowTop
        : Math.max(margin, spotRect.top - cardHeight - gap);
    cardStyle = { width: cardWidth, left, top };
  } else if (step.placement === 'top') {
    const left = Math.max(
      margin,
      Math.min(
        vw - cardWidth - margin,
        spotRect.left + spotRect.width / 2 - cardWidth / 2
      )
    );
    const aboveTop = spotRect.top - cardHeight - gap;
    const top =
      aboveTop >= margin
        ? aboveTop
        : Math.min(vh - cardHeight - margin, spotRect.top + spotRect.height + gap);
    cardStyle = { width: cardWidth, left, top };
  } else {
    const left = Math.max(margin, spotRect.left - cardWidth - gap);
    const top = Math.max(
      margin,
      Math.min(vh - cardHeight - margin, spotRect.top)
    );
    cardStyle = { width: cardWidth, left, top };
  }

  const triggerStarMorph = () => {
    if (demoMorphState === 'morphing') return;
    if (demoMorphState === 'circle') {
      setDemoMorphState('star');
      return;
    }
    playCompletionSound(soundSettings);
    setDemoMorphState('morphing');
    window.setTimeout(() => {
      setDemoMorphState('circle');
    }, 460);
  };

  const renderInteractiveDemo = () => {
    if (step.id === 'trackers') {
      return (
        <div className="p-2.5 rounded-xl elevated-box space-y-2">
          <div className="ui-micro font-semibold uppercase tracking-wide" style={{ color: 'var(--text-muted)' }}>
            {t('tutorial.tryClickHint')}
          </div>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span
                className="w-2.5 h-2.5 rounded-full shrink-0 transition-all"
                style={
                  demoChecked
                    ? { backgroundColor: '#10b981' }
                    : { border: '1.5px solid #10b981' }
                }
              />
              <span className="ui-label font-semibold truncate">
                {t('tutorial.demoTrackerName')}
              </span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setDemoCount((c) => c + 1);
                  playCompletionSound(soundSettings);
                }}
                className="ui-press px-2 py-1 rounded-lg ui-micro font-bold tabular-num border transition-all hover:scale-105"
                style={{
                  backgroundColor: '#3b82f6',
                  borderColor: '#3b82f6',
                  color: '#ffffff'
                }}
              >
                <Plus className="w-2.5 h-2.5 inline mr-0.5" />
                {demoCount}
              </button>
              <button
                type="button"
                onClick={() => {
                  const next = !demoChecked;
                  setDemoChecked(next);
                  if (next) playCompletionSound(soundSettings);
                }}
                className="ui-press w-7 h-7 rounded-lg border flex items-center justify-center transition-all hover:scale-105"
                style={{
                  backgroundColor: demoChecked ? '#10b981' : 'transparent',
                  borderColor: demoChecked ? '#10b981' : 'var(--border-strong)',
                  color: demoChecked ? '#ffffff' : 'var(--text-muted)'
                }}
              >
                <Check className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      );
    }

    if (step.id === 'calendar') {
      return (
        <div className="p-2.5 rounded-xl elevated-box space-y-2">
          <div className="flex items-center justify-between gap-2 ui-micro">
            <span className="inline-flex items-center gap-1 font-medium">
              <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: '#10b981' }} />
              {t('calendar.legendCircle')}
            </span>
            <span className="inline-flex items-center gap-1 font-medium">
              <span className="w-2 h-2 rounded-[1.5px] rotate-45" style={{ backgroundColor: '#f59e0b' }} />
              {t('calendar.legendDiamond')}
            </span>
            <span className="inline-flex items-center gap-1 font-medium">
              <Star className="w-3 h-3" style={{ color: '#3b82f6' }} fill="#3b82f6" />
              {t('calendar.legendStar')}
            </span>
          </div>

          <button
            type="button"
            onClick={triggerStarMorph}
            className="w-full px-2.5 py-2 rounded-lg border flex items-center justify-between gap-2 hover:bg-[var(--bg-hover)] transition-colors"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <div className="flex items-center gap-2">
              <span className="relative inline-flex items-center justify-center w-4 h-4">
                {demoMorphState !== 'circle' && (
                  <Star
                    className={`w-3.5 h-3.5 ${
                      demoMorphState === 'morphing' ? 'animate-star-morph-out' : ''
                    }`}
                    style={{ color: '#3b82f6' }}
                    fill={demoMorphState === 'morphing' ? '#3b82f6' : 'none'}
                  />
                )}
                {demoMorphState !== 'star' && (
                  <span
                    className={`absolute w-2.5 h-2.5 rounded-full ${
                      demoMorphState === 'morphing' ? 'animate-circle-morph-in' : ''
                    }`}
                    style={{ backgroundColor: '#3b82f6' }}
                  />
                )}
              </span>
              <span className="ui-meta font-semibold">
                {t('tutorial.tryMorphHint')}
              </span>
            </div>
            <span className="ui-micro font-bold px-1.5 py-0.5 rounded accent-soft-badge">
              {demoMorphState === 'circle' ? '↺' : 'Done'}
            </span>
          </button>
        </div>
      );
    }

    if (step.id === 'focus') {
      return (
        <div className="p-3 rounded-xl bg-black text-white flex items-center justify-between gap-3 border border-white/15">
          <div className="flex items-center gap-2.5">
            <span
              className={`w-2 h-2 rounded-full ${
                demoClockRunning ? 'animate-pulse bg-emerald-400' : 'bg-white/40'
              }`}
            />
            <span className="font-display font-bold text-xl tabular-num tracking-tight">
              {formatFocusClock(demoClockSec)}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setDemoClockRunning((r) => !r)}
            className="ui-press px-2.5 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-xs font-semibold inline-flex items-center gap-1"
          >
            {demoClockRunning ? (
              <>
                <Pause className="w-3 h-3" />
                {t('focus.pause')}
              </>
            ) : (
              <>
                <Play className="w-3 h-3" />
                {t('focus.resume')}
              </>
            )}
          </button>
        </div>
      );
    }

    if (step.id === 'ai') {
      return (
        <div className="p-2.5 rounded-xl elevated-box space-y-2">
          <button
            type="button"
            onClick={() => setDemoAiApplied((v) => !v)}
            className="w-full text-left px-2.5 py-2 rounded-lg border hover:bg-[var(--bg-hover)] transition-colors flex items-center justify-between gap-2"
            style={{ borderColor: 'var(--accent-border)' }}
          >
            <span className="ui-meta font-medium truncate">
              “{t('tutorial.aiExamplePrompt')}”
            </span>
            <Sparkles className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent)' }} />
          </button>
          {demoAiApplied && (
            <div className="px-2.5 py-1.5 rounded-lg accent-soft-badge ui-micro font-semibold animate-popover-in">
              ✓ {t('tutorial.aiExampleResult')}
            </div>
          )}
        </div>
      );
    }

    return null;
  };

  const StepIcon = step.icon;

  return createPortal(
    <div
      className="fixed inset-0 z-[140] select-none"
      role="dialog"
      aria-modal="true"
      aria-label={t(step.titleKey)}
    >
      {/* Dimmed backdrop with smooth SVG spotlight cutout */}
      <svg
        className="fixed inset-0 w-full h-full pointer-events-auto"
        onClick={onClose}
      >
        <defs>
          <mask id={`tour-mask-${maskId}`}>
            <rect x="0" y="0" width="100%" height="100%" fill="white" />
            {spotRect && (
              <rect
                x={spotRect.left}
                y={spotRect.top}
                width={spotRect.width}
                height={spotRect.height}
                rx="14"
                ry="14"
                fill="black"
              />
            )}
          </mask>
        </defs>
        <rect
          x="0"
          y="0"
          width="100%"
          height="100%"
          fill="rgba(5, 8, 16, 0.52)"
          mask={`url(#tour-mask-${maskId})`}
        />
        {spotRect && (
          <rect
            x={spotRect.left}
            y={spotRect.top}
            width={spotRect.width}
            height={spotRect.height}
            rx="14"
            ry="14"
            fill="none"
            stroke="var(--accent)"
            strokeWidth="2"
            style={{
              filter: 'drop-shadow(0 0 10px var(--accent-glow))'
            }}
          />
        )}
      </svg>

      {/* Floating Coach-Mark Card */}
      <div
        ref={cardRef}
        key={step.id}
        onClick={(e) => e.stopPropagation()}
        className="fixed z-[141] surface-card rounded-2xl p-4 shadow-2xl space-y-3 animate-popover-in"
        style={{
          ...cardStyle,
          borderColor: 'var(--accent-border)',
          boxShadow: '0 18px 46px rgba(0, 0, 0, 0.42)'
        }}
      >
        {/* Top bar: icon + step counter + Live Demo badge + close */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="icon-chip !w-7 !h-7 shrink-0">
              <StepIcon className="w-3.5 h-3.5" />
            </span>
            <span
              className="ui-meta font-semibold tabular-num"
              style={{ color: 'var(--accent)' }}
            >
              {t('tutorial.stepOf', {
                current: stepIdx + 1,
                total: TOUR_STEPS.length
              })}
            </span>
            {isDemoActive && (
              <span className="px-1.5 py-0.5 rounded-md ui-micro font-bold accent-soft-badge shrink-0">
                {t('tutorial.demoBadge')}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {canToggleDemo && onToggleDemo && (
              <button
                type="button"
                onClick={onToggleDemo}
                className="ui-press px-2 py-1 rounded-lg ui-micro font-semibold elevated-box hover:bg-[var(--bg-hover)] inline-flex items-center gap-1"
                title={t('tutorial.toggleDemo')}
              >
                <Database className="w-3 h-3" style={{ color: 'var(--accent)' }} />
                <span>{isDemoActive ? t('tutorial.myData') : t('tutorial.demoBadge')}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="ui-press p-1 rounded-lg hover:bg-[var(--bg-hover)]"
              style={{ color: 'var(--text-muted)' }}
              title={t('tutorial.skip')}
              aria-label={t('tutorial.skip')}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Crisp Title & 1-sentence Body */}
        <div className="space-y-1">
          <h3 className="font-display font-bold text-base leading-snug">
            {t(step.titleKey)}
          </h3>
          <p
            className="ui-label leading-relaxed"
            style={{ color: 'var(--text-secondary)' }}
          >
            {t(step.bodyKey)}
          </p>
        </div>

        {/* Interactive live micro-demo */}
        {renderInteractiveDemo()}

        {/* Progress dots */}
        <div className="flex items-center justify-center gap-1.5 pt-0.5">
          {TOUR_STEPS.map((s, idx) => (
            <button
              key={s.id}
              type="button"
              onClick={() => setStepIdx(idx)}
              className="h-1.5 rounded-full transition-all duration-200"
              style={{
                width: idx === stepIdx ? '20px' : '6px',
                backgroundColor:
                  idx <= stepIdx ? 'var(--accent)' : 'var(--bg-elevated)'
              }}
              aria-label={`Step ${idx + 1}`}
            />
          ))}
        </div>

        {/* Footer navigation */}
        <div className="flex items-center justify-between gap-2 pt-0.5">
          <button
            type="button"
            onClick={onClose}
            className="ui-meta font-semibold px-2 py-1.5 rounded-lg hover:bg-[var(--bg-hover)] transition-colors"
            style={{ color: 'var(--text-muted)' }}
          >
            {t('tutorial.skip')}
          </button>

          <div className="flex items-center gap-2">
            {!isFirst && (
              <button
                type="button"
                onClick={() => setStepIdx((i) => Math.max(0, i - 1))}
                className="ui-press inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl ui-label font-semibold elevated-box hover:bg-[var(--bg-hover)]"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>{t('tutorial.back')}</span>
              </button>
            )}

            {isLast && canKeepDemo && onKeepDemo ? (
              <>
                <button
                  type="button"
                  disabled={savingDemo}
                  onClick={async () => {
                    setSavingDemo(true);
                    try {
                      await onKeepDemo();
                    } finally {
                      setSavingDemo(false);
                    }
                  }}
                  className="ui-press inline-flex items-center gap-1 px-3 py-1.5 rounded-xl ui-label font-semibold elevated-box hover:bg-[var(--bg-hover)] disabled:opacity-50"
                >
                  <Database className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                  <span>{t('tutorial.keepDemo')}</span>
                </button>
                <button
                  type="button"
                  disabled={savingDemo}
                  onClick={onClose}
                  className="ui-press inline-flex items-center gap-1 px-3 py-1.5 rounded-xl ui-label font-semibold accent-btn disabled:opacity-50"
                >
                  <span>{t('tutorial.startFresh')}</span>
                  <Check className="w-3.5 h-3.5" />
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => {
                  if (isLast) {
                    onClose();
                  } else {
                    setStepIdx((i) => Math.min(TOUR_STEPS.length - 1, i + 1));
                  }
                }}
                className="ui-press inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl ui-label font-semibold accent-btn"
              >
                <span>{isLast ? t('tutorial.finish') : t('tutorial.next')}</span>
                {isLast ? (
                  <Check className="w-3.5 h-3.5" />
                ) : (
                  <ArrowRight className="w-3.5 h-3.5" />
                )}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};
