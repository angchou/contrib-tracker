import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  CalendarCheck,
  CalendarClock,
  CalendarDays,
  Check,
  GripVertical,
  Hash,
  HelpCircle,
  LayoutDashboard,
  LayoutTemplate,
  Moon,
  Plus,
  Settings,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Target,
  Trash2
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
  getTodayString,
  isTrackerActiveOnDate,
  isTrackerDueOnDate,
  isTrackerEnded
} from '../../../shared/aggregations';
import { PALETTES } from '../../../shared/palettes';
import { entryKey } from '../../../shared/types';
import type { ActivePage, AppData, Tracker } from '../../../shared/types';
import { DeleteTrackerConfirmModal } from './DeleteTrackerConfirmModal';
import { ProfileAvatar } from './ProfileAvatar';

interface SidebarProps {
  data: AppData;
  isDark: boolean;
  onSelectPage: (page: ActivePage, trackerId?: string) => void;
  onOpenFocus?: () => void;
  isFocusActive?: boolean;
  onOpenTutorial?: () => void;
  onAddTracker: () => void;
  onOpenTemplates?: () => void;
  onOpenAiPrompt: () => void;
  onOpenSettings: () => void;
  onOpenProfile: () => void;
  onToggleTheme: (e: React.MouseEvent<HTMLButtonElement>) => void;
  onCycleZoom: () => void;
  onQuickToggleToday: (tracker: Tracker) => void;
  onOpenLogTodayModal: (tracker: Tracker) => void;
  onConfigureTracker: (tracker: Tracker) => void;
  onReorderTrackers: (orderedIds: string[]) => void;
  onEndTrackerToday: (tracker: Tracker) => Promise<void>;
  onDeleteTracker: (trackerId: string) => Promise<void>;
}

export const Sidebar: React.FC<SidebarProps> = ({
  data,
  isDark,
  onSelectPage,
  onOpenFocus,
  isFocusActive,
  onOpenTutorial,
  onAddTracker,
  onOpenTemplates,
  onOpenAiPrompt,
  onOpenSettings,
  onOpenProfile,
  onToggleTheme,
  onCycleZoom,
  onQuickToggleToday,
  onOpenLogTodayModal,
  onConfigureTracker,
  onReorderTrackers,
  onEndTrackerToday,
  onDeleteTracker
}) => {
  const { t } = useTranslation();
  const today = getTodayString();
  const activeTrackers = data.trackers.filter(
    (tr) => !tr.archived && !isTrackerEnded(tr, today)
  );
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);
  const [contextMenu, setContextMenu] = useState<{
    tracker: Tracker;
    x: number;
    y: number;
  } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Tracker | null>(null);
  const [endHovering, setEndHovering] = useState(false);
  const [endHoldProgress, setEndHoldProgress] = useState(0); // 0..100
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!contextMenu) {
      setEndHovering(false);
      setEndHoldProgress(0);
    }
  }, [contextMenu]);

  useEffect(() => {
    if (!endHovering || !contextMenu) {
      setEndHoldProgress(0);
      return;
    }
    const start = Date.now();
    const durationMs = 5000;
    const id = window.setInterval(() => {
      const pct = Math.min(100, ((Date.now() - start) / durationMs) * 100);
      setEndHoldProgress(pct);
      if (pct >= 100) {
        window.clearInterval(id);
      }
    }, 100);
    return () => window.clearInterval(id);
  }, [endHovering, contextMenu]);

  useEffect(() => {
    if (!contextMenu) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setContextMenu(null);
    };
    const handleMouseDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setContextMenu(null);
      }
    };
    window.addEventListener('keydown', handleKey);
    window.addEventListener('mousedown', handleMouseDown);
    return () => {
      window.removeEventListener('keydown', handleKey);
      window.removeEventListener('mousedown', handleMouseDown);
    };
  }, [contextMenu]);

  const handleDrop = (targetId: string) => {
    if (!draggedId || draggedId === targetId) {
      setDraggedId(null);
      setDragOverId(null);
      return;
    }
    const ids = activeTrackers.map((tr) => tr.id);
    const fromIdx = ids.indexOf(draggedId);
    const toIdx = ids.indexOf(targetId);
    if (fromIdx === -1 || toIdx === -1) {
      setDraggedId(null);
      setDragOverId(null);
      return;
    }
    ids.splice(fromIdx, 1);
    ids.splice(toIdx, 0, draggedId);
    onReorderTrackers(ids);
    setDraggedId(null);
    setDragOverId(null);
  };

  const canDelete = true;

  return (
    <aside
      className="w-64 shrink-0 h-full flex flex-col border-r select-none"
      style={{
        backgroundColor: 'var(--bg-surface)',
        borderColor: 'var(--border-subtle)'
      }}
    >
      {/* Profile mini card + Help/Guide button */}
      <div
        className="p-4 border-b flex items-center gap-1.5"
        style={{ borderColor: 'var(--border-subtle)' }}
      >
        <button
          onClick={onOpenProfile}
          className="flex-1 min-w-0 flex items-center gap-3 p-2 -m-2 rounded-xl transition-colors text-left hover:bg-[var(--bg-elevated)]"
          title={t('nav.editProfile')}
        >
          <ProfileAvatar profile={data.profile} size="sm" />
          <div className="min-w-0 flex-1">
            <div className="font-display font-bold text-sm truncate">
              {data.profile.displayName}
            </div>
            <div
              className="text-xs truncate"
              style={{ color: 'var(--text-secondary)' }}
            >
              {data.profile.handle}
            </div>
          </div>
        </button>
        {onOpenTutorial && (
          <button
            type="button"
            onClick={onOpenTutorial}
            className="ui-press p-1.5 rounded-lg hover:bg-[var(--bg-elevated)] transition-colors shrink-0"
            style={{ color: 'var(--text-muted)' }}
            title={t('tutorial.openButton')}
            aria-label={t('tutorial.openButton')}
          >
            <HelpCircle className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Main Navigation */}
      <div className="px-3 pt-3 space-y-1">
        <button
          onClick={() => onSelectPage('dashboard')}
          className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm font-medium transition-all ${
            data.settings.activePage === 'dashboard'
              ? 'active-nav-item pl-3.5'
              : 'border border-transparent hover:bg-[var(--bg-elevated)]'
          }`}
        >
          <LayoutDashboard className="w-4 h-4 shrink-0" />
          <span className="truncate">{t('nav.dashboard')}</span>
        </button>

        <button
          data-tour="nav-today"
          onClick={() => onSelectPage('today')}
          className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm font-medium transition-all ${
            data.settings.activePage === 'today'
              ? 'active-nav-item pl-3.5'
              : 'border border-transparent hover:bg-[var(--bg-elevated)]'
          }`}
        >
          <CalendarClock className="w-4 h-4 shrink-0" />
          <span className="truncate">{t('nav.today')}</span>
        </button>

        <button
          data-tour="nav-calendar"
          onClick={() => onSelectPage('calendar')}
          className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm font-medium transition-all ${
            data.settings.activePage === 'calendar'
              ? 'active-nav-item pl-3.5'
              : 'border border-transparent hover:bg-[var(--bg-elevated)]'
          }`}
        >
          <CalendarDays className="w-4 h-4 shrink-0" />
          <span className="truncate">{t('nav.calendar')}</span>
        </button>

        {onOpenFocus && (
          <button
            data-tour="nav-focus"
            onClick={onOpenFocus}
            className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-sm font-medium transition-all ${
              isFocusActive
                ? 'active-nav-item pl-3.5'
                : 'border border-transparent hover:bg-[var(--bg-elevated)]'
            }`}
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <Target className="w-4 h-4 shrink-0" />
              <span className="truncate">{t('nav.focus')}</span>
            </span>
            {isFocusActive && (
              <span
                className="w-2 h-2 rounded-full animate-pulse shrink-0"
                style={{ backgroundColor: 'var(--accent)' }}
              />
            )}
          </button>
        )}
      </div>

      {/* Trackers list */}
      <div className="px-3 pt-5 pb-2 flex items-center justify-between" data-tour="sidebar-trackers">
        <span
          className="text-[11px] font-semibold uppercase tracking-wider px-2"
          style={{ color: 'var(--text-muted)' }}
        >
          {t('nav.trackers')}
        </span>
        <button
          onClick={onAddTracker}
          className="p-1 rounded-lg hover:bg-[var(--bg-elevated)] transition-colors"
          style={{ color: 'var(--text-secondary)' }}
          title={t('nav.addTracker')}
        >
          <Plus className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-3 space-y-1 pb-3">
        {activeTrackers.map((tracker) => {
          const isSelected =
            data.settings.activePage === 'tracker' &&
            data.settings.activeTrackerId === tracker.id;
          const todayEntry = data.entries[entryKey(tracker.id, today)];
          const todayDone = (todayEntry?.value ?? 0) > 0;
          const isDueToday = isTrackerDueOnDate(tracker, today);
          const isOnBreakToday = !isTrackerActiveOnDate(tracker, today);
          const spec = PALETTES[tracker.palette] ?? PALETTES.sage;
          const taskAccent = isDark ? spec.accentDark : spec.accentLight;
          const taskSoft = isDark ? spec.accentSoftDark : spec.accentSoftLight;

          const isDragging = draggedId === tracker.id;
          const isDragOver = dragOverId === tracker.id && draggedId !== tracker.id;

          return (
            <div
              key={tracker.id}
              draggable
              onDragStart={(e) => {
                setDraggedId(tracker.id);
                e.dataTransfer.effectAllowed = 'copyMove';
                e.dataTransfer.setData('text/plain', tracker.id);
                e.dataTransfer.setData('application/x-tracker-id', tracker.id);
              }}
              onDragOver={(e) => {
                e.preventDefault();
                e.dataTransfer.dropEffect = 'move';
                if (dragOverId !== tracker.id) {
                  setDragOverId(tracker.id);
                }
              }}
              onDragLeave={() => {
                if (dragOverId === tracker.id) setDragOverId(null);
              }}
              onDrop={(e) => {
                e.preventDefault();
                handleDrop(tracker.id);
              }}
              onDragEnd={() => {
                setDraggedId(null);
                setDragOverId(null);
              }}
              onContextMenu={(e) => {
                e.preventDefault();
                const menuW = 200;
                const menuH = 136;
                const x = Math.min(e.clientX, window.innerWidth - menuW - 8);
                const y = Math.min(e.clientY, window.innerHeight - menuH - 8);
                setContextMenu({ tracker, x, y });
              }}
              className={`group flex items-center gap-1.5 px-2 py-2 rounded-xl text-sm transition-all cursor-pointer border ${
                isSelected ? 'font-semibold' : 'border-transparent hover:bg-[var(--bg-elevated)]'
              } ${isDragging ? 'opacity-40' : ''}`}
              style={{
                ...(isSelected
                  ? {
                      backgroundColor: taskSoft,
                      borderColor: `${taskAccent}55`,
                      color: taskAccent
                    }
                  : {}),
                ...(isDragOver
                  ? {
                      borderTopColor: 'var(--accent)',
                      boxShadow: '0 -2px 0 0 var(--accent)'
                    }
                  : {})
              }}
              onClick={() => onSelectPage('tracker', tracker.id)}
            >
              <GripVertical
                className="w-3.5 h-3.5 shrink-0 opacity-0 group-hover:opacity-45 cursor-grab active:cursor-grabbing -ml-0.5"
                style={{ color: 'var(--text-muted)' }}
              />
              <span
                className="w-2.5 h-2.5 rounded-full shrink-0"
                style={{ backgroundColor: spec.swatch }}
              />
              <span
                className={`truncate flex-1 ${!isDueToday ? 'opacity-65' : ''}`}
                title={
                  !isDueToday
                    ? isOnBreakToday
                      ? t('common.onBreak')
                      : t('common.offToday')
                    : undefined
                }
              >
                {tracker.name}
              </span>

              <span
                className="ui-meta p-1 rounded-md opacity-70"
                style={{
                  backgroundColor: 'var(--bg-app)',
                  color: 'var(--text-secondary)'
                }}
                title={
                  tracker.mode === 'count'
                    ? t('tracker.modeCount')
                    : t('tracker.modeBoolean')
                }
              >
                {tracker.mode === 'count' ? (
                  <Hash className="w-2.5 h-2.5" />
                ) : (
                  <Check className="w-2.5 h-2.5" />
                )}
              </span>

              {isDueToday && (
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    onQuickToggleToday(tracker);
                  }}
                  className="w-6 h-6 rounded-lg flex items-center justify-center text-xs tabular-num font-semibold transition-all border shrink-0 hover:scale-110 active:scale-95"
                  style={{
                    backgroundColor: todayDone ? spec.swatch : 'transparent',
                    borderColor: todayDone ? spec.swatch : 'var(--border-strong)',
                    color: todayDone ? '#ffffff' : 'var(--text-muted)'
                  }}
                  title={t('common.logToday')}
                >
                  {tracker.mode === 'boolean' ? (
                    todayDone ? <Check className="w-3.5 h-3.5" /> : null
                  ) : todayEntry?.value ? (
                    todayEntry.value
                  ) : (
                    <Plus className="w-3 h-3" />
                  )}
                </button>
              )}
            </div>
          );
        })}

        <button
          onClick={onAddTracker}
          className="w-full mt-2 flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium border border-dashed transition-colors hover:bg-[var(--bg-elevated)]"
          style={{
            borderColor: 'var(--border-strong)',
            color: 'var(--text-secondary)'
          }}
        >
          <Plus className="w-3.5 h-3.5" />
          {t('nav.addTracker')}
        </button>

        {activeTrackers.length === 0 && onOpenTemplates && (
          <button
            type="button"
            onClick={onOpenTemplates}
            className="ui-press w-full mt-1.5 flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold accent-soft-badge"
          >
            <LayoutTemplate className="w-3.5 h-3.5" />
            <span>{t('templates.button')}</span>
          </button>
        )}
      </div>

      {/* Bottom Utility Bar */}
      <div
        className="p-3 border-t flex items-center justify-between gap-1.5"
        style={{ borderColor: 'var(--border-subtle)' }}
      >
        <button
          onClick={onCycleZoom}
          className="px-2.5 py-1.5 rounded-lg text-xs tabular-num font-semibold elevated-box hover:bg-[var(--bg-hover)] hover:border-[var(--accent-border)] transition-all"
          title={t('settings.zoom')}
        >
          {data.settings.zoom ?? 100}%
        </button>

        <button
          onClick={onToggleTheme}
          className="p-1.5 rounded-lg elevated-box hover:bg-[var(--bg-hover)] hover:border-[var(--accent-border)] transition-all"
          title={t('settings.theme')}
        >
          {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>

        <button
          data-tour="nav-ai"
          onClick={onOpenAiPrompt}
          className="p-1.5 rounded-lg accent-soft-badge border border-[var(--accent-border)] hover:brightness-105 transition-all"
          title={`${t('ai.title')} (Ctrl+K)`}
        >
          <Sparkles className="w-4 h-4" />
        </button>

        <button
          data-tour="nav-settings"
          onClick={onOpenSettings}
          className={`flex-1 flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors ${
            data.settings.activePage === 'settings'
              ? 'accent-soft-badge border border-[var(--accent-border)]'
              : 'elevated-box hover:bg-[var(--bg-hover)]'
          }`}
        >
          <Settings className="w-3.5 h-3.5" />
          <span className="truncate">{t('nav.settings')}</span>
        </button>
      </div>

      {/* Right-click context menu on tracker */}
      {contextMenu &&
        createPortal(
          <div
            ref={menuRef}
            className="fixed z-[65] w-52 surface-card rounded-xl p-1.5 shadow-xl border animate-popover-in space-y-0.5"
            style={{
              left: contextMenu.x,
              top: contextMenu.y,
              borderColor: 'var(--border-strong)'
            }}
          >
            {isTrackerDueOnDate(contextMenu.tracker, today) && (
              <button
                type="button"
                onClick={() => {
                  onOpenLogTodayModal(contextMenu.tracker);
                  setContextMenu(null);
                }}
                className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium hover:bg-[var(--bg-elevated)] text-left transition-colors"
              >
                <Plus className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                {t('common.logToday')}
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                onConfigureTracker(contextMenu.tracker);
                setContextMenu(null);
              }}
              className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium hover:bg-[var(--bg-elevated)] text-left transition-colors"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" style={{ color: 'var(--text-secondary)' }} />
              {t('tracker.editTitle')}
            </button>

            <button
              type="button"
              onMouseEnter={() => setEndHovering(true)}
              onMouseLeave={() => {
                setEndHovering(false);
                setEndHoldProgress(0);
              }}
              onClick={async () => {
                if (endHoldProgress < 100) return;
                const tr = contextMenu.tracker;
                setContextMenu(null);
                await onEndTrackerToday(tr);
              }}
              className={`relative overflow-hidden w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs font-medium hover:bg-[var(--bg-elevated)] text-left transition-colors ${
                endHoldProgress >= 100 ? 'cursor-pointer' : 'cursor-wait'
              }`}
              style={{
                opacity: endHoldProgress >= 100 ? 1 : 0.78
              }}
            >
              <span
                className="absolute inset-y-0 left-0 pointer-events-none transition-[width] duration-100 ease-linear"
                style={{
                  width: `${endHoldProgress}%`,
                  backgroundColor: 'var(--accent-soft)'
                }}
              />
              <span className="relative z-10 inline-flex items-center gap-2">
                <CalendarCheck
                  className="w-3.5 h-3.5"
                  style={{
                    color: endHoldProgress >= 100 ? 'var(--accent)' : 'var(--text-secondary)'
                  }}
                />
                {t('tracker.endTracker')}
              </span>
              {endHovering && endHoldProgress < 100 && (
                <span
                  className="relative z-10 ui-meta tabular-num font-semibold"
                  style={{ color: 'var(--text-muted)' }}
                >
                  {Math.ceil(((100 - endHoldProgress) / 100) * 5)}s
                </span>
              )}
              {endHoldProgress >= 100 && (
                <Check
                  className="relative z-10 w-3.5 h-3.5"
                  style={{ color: 'var(--accent)' }}
                />
              )}
            </button>

            <div className="my-1 border-t" style={{ borderColor: 'var(--border-subtle)' }} />

            <button
              type="button"
              disabled={!canDelete}
              onClick={() => {
                const tr = contextMenu.tracker;
                setContextMenu(null);
                if (!canDelete) return;
                setDeleteTarget(tr);
              }}
              className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-rose-500 hover:bg-rose-500/10 text-left transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
              title={canDelete ? t('common.permanentDeleteButton') : t('common.cannotDeleteLast')}
            >
              <Trash2 className="w-3.5 h-3.5" />
              {t('common.permanentDeleteButton')}
            </button>
          </div>,
          document.body
        )}

      {deleteTarget && (
        <DeleteTrackerConfirmModal
          trackerName={deleteTarget.name}
          onCancel={() => setDeleteTarget(null)}
          onConfirm={async () => {
            await onDeleteTracker(deleteTarget.id);
          }}
        />
      )}
    </aside>
  );
};
