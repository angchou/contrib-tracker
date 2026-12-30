import React, { useEffect, useRef, useState } from 'react';
import { Check, EyeOff, GripVertical, Maximize2, Pause, Play, X } from 'lucide-react';
import { formatFocusClock } from '../../../shared/focusUtils';
import type { FocusOverlaySnapshot } from '../../../shared/types';

export const FocusOverlayWidget: React.FC = () => {
  const [snapshot, setSnapshot] = useState<FocusOverlaySnapshot | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [isDragging, setIsDragging] = useState(false);
  const dragStartRef = useRef<{ screenX: number; screenY: number } | null>(null);

  useEffect(() => {
    document.documentElement.style.background = 'transparent';
    document.body.style.background = 'transparent';
    document.body.style.margin = '0';
    document.body.style.overflow = 'hidden';

    let mounted = true;
    void window.api.getFocusOverlaySnapshot?.().then((initial) => {
      if (mounted && initial) setSnapshot(initial);
    });

    const unsub = window.api.onFocusOverlayState?.((next) => {
      if (mounted) setSnapshot(next);
    });
    return () => {
      mounted = false;
      unsub?.();
    };
  }, []);

  useEffect(() => {
    if (!snapshot) return;
    document.documentElement.classList.toggle('dark', snapshot.isDark);
  }, [snapshot?.isDark]);

  useEffect(() => {
    if (!snapshot?.running) return;
    setNowMs(Date.now());
    const id = window.setInterval(() => setNowMs(Date.now()), 250);
    return () => window.clearInterval(id);
  }, [snapshot?.running, snapshot?.startedAtMs]);

  if (!snapshot || !snapshot.active) {
    return null;
  }

  const elapsedMs =
    snapshot.running && snapshot.startedAtMs !== null
      ? snapshot.elapsedBeforeMs + Math.max(0, nowMs - snapshot.startedAtMs)
      : snapshot.elapsedBeforeMs;
  const elapsedSeconds = Math.floor(elapsedMs / 1000);
  const displaySeconds =
    snapshot.mode === 'countdown'
      ? Math.max(0, snapshot.targetSeconds - elapsedSeconds)
      : elapsedSeconds;
  const clock = formatFocusClock(displaySeconds);

  const isDark = snapshot.isDark;
  const isLeft = snapshot.edge === 'left';

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement | null)?.closest('button')) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStartRef.current = { screenX: e.screenX, screenY: e.screenY };
    setIsDragging(true);
    void window.api.sendFocusOverlayAction?.({ type: 'dragStart' });
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStartRef.current) return;
    const dx = e.screenX - dragStartRef.current.screenX;
    const dy = e.screenY - dragStartRef.current.screenY;
    void window.api.sendFocusOverlayAction?.({ type: 'dragMove', dx, dy });
  };

  const finishDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStartRef.current) return;
    dragStartRef.current = null;
    setIsDragging(false);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore if pointer capture already released
    }
    void window.api.sendFocusOverlayAction?.({ type: 'dragEnd' });
  };

  return (
    <div
      className="w-screen h-screen flex items-center select-none"
      style={{ background: 'transparent' }}
    >
      <div
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishDrag}
        onPointerCancel={finishDrag}
        className={`w-full h-full px-2.5 flex items-center justify-between gap-1.5 border ${
          isDragging ? 'cursor-grabbing' : 'cursor-grab'
        } ${
          isLeft
            ? 'rounded-r-2xl rounded-l-none border-l-0 flex-row-reverse'
            : 'rounded-l-2xl rounded-r-none border-r-0'
        }`}
        style={{
          backgroundColor: isDark
            ? 'rgba(16, 21, 28, 0.96)'
            : 'rgba(255, 255, 255, 0.97)',
          borderColor: `${snapshot.swatch}88`,
          color: isDark ? '#f1f5f9' : '#0f172a'
        }}
      >
        {/* Drag handle + status dot + clock */}
        <div
          className={`flex items-center gap-1.5 min-w-0 ${
            isLeft ? 'flex-row-reverse' : ''
          }`}
        >
          <GripVertical
            className="w-3.5 h-3.5 shrink-0 opacity-45"
            aria-hidden="true"
          />
          <span
            className={`w-2 h-2 rounded-full shrink-0 ${
              snapshot.running ? 'animate-pulse' : ''
            }`}
            style={{ backgroundColor: snapshot.swatch }}
          />
          <span className="font-display font-bold tabular-num text-sm tracking-tight shrink-0">
            {clock}
          </span>
        </div>

        {/* Interactive controls */}
        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            onClick={() =>
              void window.api.sendFocusOverlayAction?.({ type: 'toggleRun' })
            }
            className="p-1.5 rounded-lg transition-colors hover:bg-black/10 dark:hover:bg-white/10"
            title={snapshot.running ? 'Pause' : 'Resume'}
          >
            {snapshot.running ? (
              <Pause className="w-3.5 h-3.5" />
            ) : (
              <Play className="w-3.5 h-3.5" />
            )}
          </button>

          {!snapshot.isFreeFocus && (
            <button
              type="button"
              onClick={() =>
                void window.api.sendFocusOverlayAction?.({ type: 'complete' })
              }
              className="p-1.5 rounded-lg transition-colors hover:bg-black/10 dark:hover:bg-white/10"
              style={{ color: snapshot.swatch }}
              title="Complete"
            >
              <Check className="w-3.5 h-3.5" />
            </button>
          )}

          <button
            type="button"
            onClick={() =>
              void window.api.sendFocusOverlayAction?.({ type: 'expand' })
            }
            className="p-1.5 rounded-lg transition-colors hover:bg-black/10 dark:hover:bg-white/10 opacity-80 hover:opacity-100"
            title="Expand"
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() =>
              void window.api.sendFocusOverlayAction?.({ type: 'hide' })
            }
            className="p-1.5 rounded-lg transition-colors hover:bg-black/10 dark:hover:bg-white/10 opacity-75 hover:opacity-100"
            title="Hide (run in background)"
          >
            <EyeOff className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() =>
              void window.api.sendFocusOverlayAction?.({ type: 'close' })
            }
            className="p-1.5 rounded-lg transition-colors hover:bg-rose-500/15 text-rose-500/80 hover:text-rose-500"
            title="Stop"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};
