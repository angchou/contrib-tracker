import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  EyeOff,
  GripVertical,
  Maximize2,
  Minimize2,
  Pause,
  PictureInPicture2,
  Play,
  RotateCcw,
  SlidersHorizontal,
  Star,
  Volume2,
  VolumeX,
  X
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
  formatFocusClock,
  formatFocusClockFull,
  type FocusTarget,
  type FocusTimerMode
} from '../../../shared/focusUtils';
import { PALETTES } from '../../../shared/palettes';
import { FocusDurationPicker } from './FocusDurationPicker';

export interface FocusSessionState {
  target: FocusTarget;
  status: 'full' | 'mini' | 'corner' | 'hidden';
  mode: FocusTimerMode;
  running: boolean;
  /** Epoch ms when the current running span started (null when paused) */
  startedAtMs: number | null;
  /** Accumulated elapsed seconds before the current running span */
  elapsedBeforeMs: number;
  /** Target duration in seconds for countdown mode */
  targetSeconds: number;
  /** True once countdown has hit 00:00 and fired completion chime */
  notifiedTimeUp: boolean;
  muted: boolean;
}

interface FocusModeViewProps {
  session: FocusSessionState;
  onToggleRun: () => void;
  onReset: (elapsedSeconds: number) => void;
  onChangeMode: (mode: FocusTimerMode) => void;
  onChangeTargetSeconds: (seconds: number) => void;
  onAdd5Minutes: () => void;
  onToggleMute: () => void;
  onMinimize: () => void;
  onCornerTag: () => void;
  onHideBackground: () => void;
  onExpand: () => void;
  onClose: (elapsedSeconds: number) => void;
  onComplete: (elapsedSeconds: number) => void;
  onTimeUp: () => void;
}

function computeElapsedMs(session: FocusSessionState, nowMs: number): number {
  if (!session.running || session.startedAtMs === null) {
    return session.elapsedBeforeMs;
  }
  return session.elapsedBeforeMs + Math.max(0, nowMs - session.startedAtMs);
}

export const FocusModeView: React.FC<FocusModeViewProps> = ({
  session,
  onToggleRun,
  onReset,
  onChangeMode,
  onChangeTargetSeconds,
  onAdd5Minutes,
  onToggleMute,
  onMinimize,
  onCornerTag,
  onHideBackground,
  onExpand,
  onClose,
  onComplete,
  onTimeUp
}) => {
  const { t } = useTranslation();
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [zenDimmed, setZenDimmed] = useState<boolean>(false);
  const [editingDuration, setEditingDuration] = useState<boolean>(false);
  const idleTimerRef = useRef<number | null>(null);
  const timeUpFiredRef = useRef<boolean>(session.notifiedTimeUp);
  const miniPillRef = useRef<HTMLDivElement | null>(null);
  const [miniPos, setMiniPos] = useState<{ left: number; top: number } | null>(null);
  const [isDraggingMini, setIsDraggingMini] = useState(false);
  const didDragRef = useRef(false);

  // Re-clamp dragged mini pill inside viewport on window resize
  useEffect(() => {
    if (session.status !== 'mini' || !miniPos) return;
    const onResize = () => {
      const el = miniPillRef.current;
      const w = el?.offsetWidth ?? 260;
      const h = el?.offsetHeight ?? 48;
      const pad = 12;
      setMiniPos((prev) =>
        prev
          ? {
              left: Math.min(Math.max(pad, prev.left), Math.max(pad, window.innerWidth - w - pad)),
              top: Math.min(Math.max(pad, prev.top), Math.max(pad, window.innerHeight - h - pad))
            }
          : null
      );
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [session.status, miniPos]);

  const handleMiniMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const targetEl = e.target as HTMLElement | null;
    if (targetEl?.closest('button')) return;
    const el = miniPillRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const startX = e.clientX;
    const startY = e.clientY;
    const offsetX = e.clientX - rect.left;
    const offsetY = e.clientY - rect.top;
    const pillW = rect.width;
    const pillH = rect.height;
    const pad = 12;
    didDragRef.current = false;

    const onMouseMove = (ev: MouseEvent) => {
      const dist = Math.hypot(ev.clientX - startX, ev.clientY - startY);
      if (dist > 4) {
        didDragRef.current = true;
        setIsDraggingMini(true);
      }
      if (!didDragRef.current) return;
      const nextLeft = Math.min(
        Math.max(pad, ev.clientX - offsetX),
        Math.max(pad, window.innerWidth - pillW - pad)
      );
      const nextTop = Math.min(
        Math.max(pad, ev.clientY - offsetY),
        Math.max(pad, window.innerHeight - pillH - pad)
      );
      setMiniPos({ left: nextLeft, top: nextTop });
    };

    const onMouseUp = () => {
      setIsDraggingMini(false);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
  };

  useEffect(() => {
    timeUpFiredRef.current = session.notifiedTimeUp;
  }, [session.notifiedTimeUp]);

  // High-accuracy tick synced to wall clock (zero drift when backgrounded)
  useEffect(() => {
    if (!session.running) return;
    setNowMs(Date.now());
    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, 250);
    return () => window.clearInterval(id);
  }, [session.running, session.startedAtMs]);

  const elapsedMs = computeElapsedMs(session, nowMs);
  const elapsedSeconds = Math.floor(elapsedMs / 1000);
  const remainingSeconds =
    session.mode === 'countdown'
      ? Math.max(0, session.targetSeconds - elapsedSeconds)
      : elapsedSeconds;
  const isTimeUp =
    session.mode === 'countdown' &&
    session.targetSeconds > 0 &&
    elapsedSeconds >= session.targetSeconds;

  // Fire time-up chime once when countdown hits 00:00
  useEffect(() => {
    if (isTimeUp && !timeUpFiredRef.current) {
      timeUpFiredRef.current = true;
      onTimeUp();
    }
  }, [isTimeUp, onTimeUp]);

  // Zen auto-dim after 4 seconds of idle pointer while running in fullscreen
  useEffect(() => {
    if (session.status !== 'full' || !session.running) {
      setZenDimmed(false);
      if (idleTimerRef.current) {
        window.clearTimeout(idleTimerRef.current);
        idleTimerRef.current = null;
      }
      return;
    }

    const resetIdle = () => {
      setZenDimmed(false);
      if (idleTimerRef.current) window.clearTimeout(idleTimerRef.current);
      idleTimerRef.current = window.setTimeout(() => {
        setZenDimmed(true);
      }, 4000);
    };

    resetIdle();
    window.addEventListener('mousemove', resetIdle);
    window.addEventListener('mousedown', resetIdle);
    window.addEventListener('keydown', resetIdle);
    return () => {
      window.removeEventListener('mousemove', resetIdle);
      window.removeEventListener('mousedown', resetIdle);
      window.removeEventListener('keydown', resetIdle);
      if (idleTimerRef.current) window.clearTimeout(idleTimerRef.current);
    };
  }, [session.status, session.running]);

  // Focus Mode keyboard shortcuts (Space = Pause/Resume, Esc = Minimize/Exit, M = Mute)
  useEffect(() => {
    if (session.status !== 'full') return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        e.stopPropagation();
        onToggleRun();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        if (session.running || elapsedSeconds > 0) {
          onMinimize();
        } else {
          onClose(elapsedSeconds);
        }
      } else if (e.key.toLowerCase() === 'm' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        onToggleMute();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [
    session.status,
    session.running,
    elapsedSeconds,
    onToggleRun,
    onMinimize,
    onClose,
    onToggleMute
  ]);

  const { target } = session;
  const isFreeFocus = target.kind === 'free';
  const swatch = (PALETTES[target.palette] ?? PALETTES.sage).swatch;
  const isCountdown = session.mode === 'countdown';
  const hasStarted = session.running || elapsedSeconds > 0;
  const activeSeconds = isCountdown ? remainingSeconds : elapsedSeconds;
  const displayClock = formatFocusClock(activeSeconds);
  const fullClock = formatFocusClockFull(activeSeconds);

  useEffect(() => {
    if (hasStarted || !isCountdown) {
      setEditingDuration(false);
    }
  }, [hasStarted, isCountdown]);

  // Corner Tag (OS floating window) or Hidden (silent background): render nothing in main window
  if (session.status === 'corner' || session.status === 'hidden') {
    return null;
  }

  const renderSymbol = (sizeClass = 'w-3.5 h-3.5') => {
    if (target.kind === 'tracker' || target.task?.trackerId) {
      if (target.task?.trackerId) {
        return (
          <Star
            className={`${sizeClass} shrink-0`}
            style={{ color: swatch }}
            fill={swatch}
          />
        );
      }
      return (
        <span
          className="w-3 h-3 rounded-full shrink-0"
          style={{ backgroundColor: swatch }}
        />
      );
    }
    return (
      <span
        className="w-2.5 h-2.5 rounded-[2px] rotate-45 shrink-0"
        style={{ backgroundColor: swatch }}
      />
    );
  };

  // Minimized floating pill (default: bottom-left right next to sidebar, smoothly draggable)
  if (session.status === 'mini') {
    const defaultLeft = Math.min(272, Math.max(12, window.innerWidth - 280));
    return createPortal(
      <div
        ref={miniPillRef}
        onMouseDown={handleMiniMouseDown}
        className={`fixed z-[115] surface-card rounded-2xl px-3 py-2.5 shadow-2xl flex items-center gap-2.5 max-w-[360px] select-none ${
          isDraggingMini
            ? 'cursor-grabbing'
            : 'cursor-grab animate-toast-in'
        }`}
        style={{
          ...(miniPos
            ? { left: miniPos.left, top: miniPos.top }
            : { left: defaultLeft, bottom: 20 }),
          border: `var(--border-w) solid ${swatch}66`,
          boxShadow: '0 10px 28px rgba(0, 0, 0, 0.28)',
          transition: isDraggingMini ? 'none' : undefined
        }}
      >
        <GripVertical
          className="w-3.5 h-3.5 shrink-0 opacity-45"
          style={{ color: 'var(--text-muted)' }}
        />

        <div
          className="flex items-center gap-2 min-w-0 cursor-pointer"
          onClick={() => {
            if (didDragRef.current) {
              didDragRef.current = false;
              return;
            }
            onExpand();
          }}
          title={t('focus.expand')}
        >
          <span
            className={`w-2.5 h-2.5 rounded-full shrink-0 ${
              session.running ? 'animate-pulse' : ''
            }`}
            style={{ backgroundColor: swatch }}
          />
          <span className="font-display font-bold tabular-num text-sm shrink-0">
            {displayClock}
          </span>
          {!isFreeFocus && (
            <span
              className="ui-meta truncate max-w-[110px]"
              style={{ color: 'var(--text-secondary)' }}
            >
              {target.title}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={onToggleRun}
            className="ui-press p-1.5 rounded-lg hover:bg-[var(--bg-hover)]"
            title={session.running ? t('focus.pause') : t('focus.resume')}
          >
            {session.running ? (
              <Pause className="w-3.5 h-3.5" />
            ) : (
              <Play className="w-3.5 h-3.5" />
            )}
          </button>
          {!isFreeFocus && (
            <button
              type="button"
              onClick={() => onComplete(elapsedSeconds)}
              className="ui-press p-1.5 rounded-lg hover:bg-[var(--bg-hover)]"
              style={{ color: swatch }}
              title={t('focus.complete')}
            >
              <Check className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={onCornerTag}
            className="ui-press p-1.5 rounded-lg hover:bg-[var(--bg-hover)]"
            style={{ color: 'var(--text-secondary)' }}
            title={t('focus.cornerTag')}
          >
            <PictureInPicture2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onHideBackground}
            className="ui-press p-1.5 rounded-lg hover:bg-[var(--bg-hover)]"
            style={{ color: 'var(--text-secondary)' }}
            title={t('focus.hideBackground')}
          >
            <EyeOff className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onExpand}
            className="ui-press p-1.5 rounded-lg hover:bg-[var(--bg-hover)]"
            style={{ color: 'var(--text-secondary)' }}
            title={t('focus.expand')}
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onClose(elapsedSeconds)}
            className="ui-press p-1.5 rounded-lg hover:bg-[var(--bg-hover)]"
            style={{ color: 'var(--text-muted)' }}
            title={t('focus.exit')}
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>,
      document.body
    );
  }

  // Fullscreen ultra-minimalist Zen Focus Mode — pure solid white (light) or pure black (dark)
  return createPortal(
    <div className="fixed inset-0 z-[115] flex flex-col select-none bg-white dark:bg-black animate-modal-backdrop">
      {/* Top minimal bar (auto-dims in Zen mode) */}
      <div
        className="flex items-center justify-between px-6 py-4 transition-opacity duration-500"
        style={{ opacity: zenDimmed ? 0.12 : 1 }}
      >
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onCornerTag}
            className="ui-press inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl ui-label font-semibold accent-soft-badge"
            title={t('focus.cornerTag')}
          >
            <PictureInPicture2 className="w-3.5 h-3.5" />
            <span>{t('focus.cornerTag')}</span>
          </button>
          <button
            type="button"
            onClick={onMinimize}
            className="ui-press inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl ui-label font-medium elevated-box hover:bg-[var(--bg-hover)]"
            style={{ color: 'var(--text-secondary)' }}
          >
            <Minimize2 className="w-3.5 h-3.5" />
            <span>{t('focus.minimize')}</span>
          </button>
          <button
            type="button"
            onClick={onHideBackground}
            className="ui-press inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl ui-label font-medium elevated-box hover:bg-[var(--bg-hover)]"
            style={{ color: 'var(--text-secondary)' }}
            title={t('focus.hideBackground')}
          >
            <EyeOff className="w-3.5 h-3.5" />
            <span>{t('focus.hideBackground')}</span>
          </button>
          <button
            type="button"
            onClick={() => onClose(elapsedSeconds)}
            className="ui-press p-2 rounded-xl elevated-box hover:bg-[var(--bg-hover)]"
            style={{ color: 'var(--text-muted)' }}
            title={t('focus.exit')}
            aria-label={t('focus.exit')}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <button
          type="button"
          onClick={onToggleMute}
          className="ui-press p-2 rounded-xl elevated-box hover:bg-[var(--bg-hover)]"
          style={{ color: session.muted ? 'var(--text-muted)' : 'var(--text-secondary)' }}
          title={session.muted ? t('notifications.unmuteTaskNotify') : t('notifications.mute')}
        >
          {session.muted ? (
            <VolumeX className="w-4 h-4" />
          ) : (
            <Volume2 className="w-4 h-4" />
          )}
        </button>
      </div>

      {/* Centered Zero-Distraction Stage */}
      <div className="flex-1 flex flex-col items-center justify-center px-6 pb-12 gap-10 animate-modal-in">
        {/* Task identity (hidden in pure free Focus mode for maximum calm) */}
        {!isFreeFocus && (
          <div className="flex flex-col items-center text-center max-w-xl space-y-2">
            <div className="inline-flex items-center gap-2.5">
              {renderSymbol('w-4 h-4')}
              <h1 className="font-display font-bold text-2xl sm:text-3xl tracking-tight">
                {target.title}
              </h1>
            </div>
            {target.note && (
              <p
                className="ui-label max-w-md line-clamp-2 transition-opacity duration-500"
                style={{
                  color: 'var(--text-secondary)',
                  opacity: zenDimmed ? 0.3 : 0.8
                }}
              >
                {target.note}
              </p>
            )}
          </div>
        )}

        {/* Mode toggle (Stopwatch vs Countdown) + presets — ONLY visible before Start / after Reset */}
        {!hasStarted && (
          <div
            className="flex flex-col items-center gap-2.5 transition-opacity duration-500"
            style={{ opacity: zenDimmed ? 0.12 : 1 }}
          >
            <div className="inline-flex items-center p-1 rounded-xl elevated-box gap-1">
              <button
                type="button"
                onClick={() => onChangeMode('stopwatch')}
                className={`px-3 py-1 rounded-lg ui-micro font-semibold transition-colors ${
                  !isCountdown
                    ? 'accent-btn'
                    : 'hover:bg-[var(--bg-hover)]'
                }`}
                style={!isCountdown ? undefined : { color: 'var(--text-secondary)' }}
              >
                {t('focus.stopwatch')}
              </button>
              <button
                type="button"
                onClick={() => onChangeMode('countdown')}
                className={`px-3 py-1 rounded-lg ui-micro font-semibold transition-colors ${
                  isCountdown
                    ? 'accent-btn'
                    : 'hover:bg-[var(--bg-hover)]'
                }`}
                style={isCountdown ? undefined : { color: 'var(--text-secondary)' }}
              >
                {t('focus.countdown')}
              </button>
            </div>

            {isCountdown && (
              <div className="flex items-center gap-1.5 flex-wrap justify-center">
                {[15, 25, 45, 60].map((mins) => {
                  const active = session.targetSeconds === mins * 60;
                  return (
                    <button
                      key={mins}
                      type="button"
                      onClick={() => onChangeTargetSeconds(mins * 60)}
                      className={`px-2.5 py-1 rounded-lg ui-micro font-semibold tabular-num transition-colors ${
                        active
                          ? 'accent-soft-badge'
                          : 'elevated-box hover:bg-[var(--bg-hover)]'
                      }`}
                      style={
                        active ? undefined : { color: 'var(--text-secondary)' }
                      }
                    >
                      {t('focus.presetMinutes', { minutes: mins })}
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => setEditingDuration((v) => !v)}
                  className={`ui-press inline-flex items-center gap-1 px-2.5 py-1 rounded-lg ui-micro font-semibold transition-colors ${
                    editingDuration
                      ? 'accent-soft-badge'
                      : 'elevated-box hover:bg-[var(--bg-hover)]'
                  }`}
                  style={
                    editingDuration
                      ? undefined
                      : { color: 'var(--text-secondary)' }
                  }
                  title={t('focus.editDuration')}
                >
                  <SlidersHorizontal className="w-3 h-3" />
                  <span>{t('focus.editDuration')}</span>
                </button>
              </div>
            )}
          </div>
        )}

        {/* Pure minimalist HH:MM:SS clock (or H:M:S wheel/input editor when editing before start) */}
        {!hasStarted && isCountdown && editingDuration ? (
          <div className="surface-card rounded-2xl px-6 py-4">
            <FocusDurationPicker
              totalSeconds={session.targetSeconds}
              onChangeSeconds={onChangeTargetSeconds}
              showPresets={false}
            />
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center gap-2">
            <span
              onClick={() => {
                if (!hasStarted && isCountdown) {
                  setEditingDuration(true);
                }
              }}
              className={`font-display font-bold tabular-num tracking-tight leading-none text-6xl sm:text-8xl ${
                !hasStarted && isCountdown
                  ? 'cursor-pointer hover:opacity-80 transition-opacity'
                  : ''
              }`}
              style={{ color: 'var(--text-primary)' }}
              title={
                !hasStarted && isCountdown
                  ? t('focus.editDuration')
                  : undefined
              }
            >
              {fullClock}
            </span>
            <span
              className="ui-meta uppercase tracking-widest font-semibold transition-opacity duration-500"
              style={{
                color: 'var(--text-muted)',
                opacity: zenDimmed ? 0.18 : 0.75
              }}
            >
              {session.notifiedTimeUp
                ? t('focus.timeUp')
                : session.running
                ? t('focus.focusing')
                : elapsedSeconds > 0
                ? t('focus.paused')
                : t('focus.ready')}
            </span>
            {isCountdown && session.notifiedTimeUp && (
              <button
                type="button"
                onClick={onAdd5Minutes}
                className="mt-1 px-3 py-1 rounded-lg ui-micro font-semibold accent-btn"
              >
                {t('focus.add5m')}
              </button>
            )}
          </div>
        )}

        {/* Minimal 3-button controls */}
        <div
          className="flex items-center gap-3.5 transition-opacity duration-500"
          style={{ opacity: zenDimmed ? 0.16 : 1 }}
        >
          <button
            type="button"
            onClick={() => onReset(elapsedSeconds)}
            disabled={elapsedSeconds === 0 && !session.running}
            className="ui-press w-11 h-11 rounded-2xl elevated-box flex items-center justify-center hover:bg-[var(--bg-hover)] disabled:opacity-30"
            style={{ color: 'var(--text-secondary)' }}
            title={t('focus.reset')}
            aria-label={t('focus.reset')}
          >
            <RotateCcw className="w-4 h-4" />
          </button>

          <button
            type="button"
            disabled={isCountdown && session.targetSeconds <= 0 && !session.running}
            onClick={onToggleRun}
            className="ui-press h-12 px-7 rounded-2xl font-display font-bold text-sm text-white flex items-center gap-2 transition-transform hover:brightness-105 disabled:opacity-40"
            style={{
              backgroundColor: swatch
            }}
          >
            {session.running ? (
              <>
                <Pause className="w-4 h-4" />
                <span>{t('focus.pause')}</span>
              </>
            ) : (
              <>
                <Play className="w-4 h-4" />
                <span>
                  {elapsedSeconds > 0 ? t('focus.resume') : t('focus.start')}
                </span>
              </>
            )}
          </button>

          {!isFreeFocus && (
            <button
              type="button"
              onClick={() => onComplete(elapsedSeconds)}
              className="ui-press h-11 px-4 rounded-2xl elevated-box flex items-center gap-1.5 ui-label font-semibold hover:bg-[var(--bg-hover)]"
              style={{
                borderColor: `${swatch}66`,
                color: 'var(--text-primary)'
              }}
              title={t('focus.complete')}
            >
              <Check className="w-4 h-4" style={{ color: swatch }} />
              <span>{t('focus.complete')}</span>
            </button>
          )}
        </div>
      </div>

      {/* Subtle bottom shortcut hint (dims away completely in Zen mode) */}
      <div
        className="pb-4 text-center ui-micro transition-opacity duration-500"
        style={{
          color: 'var(--text-muted)',
          opacity: zenDimmed ? 0 : 0.55
        }}
      >
        {t('focus.zenHint')}
      </div>
    </div>,
    document.body
  );
};
