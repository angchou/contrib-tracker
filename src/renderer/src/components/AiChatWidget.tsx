import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpDown,
  Bot,
  CalendarClock,
  CalendarOff,
  Check,
  CheckCircle2,
  Compass,
  Copy,
  Eraser,
  Flag,
  Layers,
  Loader2,
  MoveRight,
  Pencil,
  PlayCircle,
  PlusCircle,
  RotateCcw,
  Send,
  Settings,
  Sliders,
  Sparkles,
  Trash2,
  Undo2,
  User,
  Wand2,
  X
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
  formatShortcutString,
  getEffectiveShortcut
} from '../../../shared/shortcuts';
import type { ShortcutId } from '../../../shared/shortcuts';
import { computeActionImpactWarnings } from '../../../shared/aiActions';
import { AI_SKILLS, matchSlashSkill } from '../../../shared/aiSkills';
import type { AiSkillDefinition } from '../../../shared/aiSkills';
import { PALETTES } from '../../../shared/palettes';
import type {
  ActivePage,
  AiPlannedAction,
  AiPlanResult,
  AiPromptContext,
  AppData
} from '../../../shared/types';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  plan?: AiPlanResult;
  selectedIdx?: number[];
  applied?: boolean;
  undone?: boolean;
  error?: string;
}

interface AiChatWidgetProps {
  open: boolean;
  onToggleOpen: () => void;
  onClose: () => void;
  data: AppData;
  aiContext: Omit<AiPromptContext, 'recentMessages'>;
  onOpenAiSettings: () => void;
  onNavigate?: (
    page: ActivePage,
    opts?: { selectedDate?: string; trackerId?: string }
  ) => void;
  onApplyActions: (
    actions: AiPlannedAction[]
  ) => Promise<{ ok: boolean; error?: string }>;
  onUndoLastApply: () => Promise<{ ok: boolean; error?: string }>;
}

export const AiChatWidget: React.FC<AiChatWidgetProps> = ({
  open,
  onToggleOpen,
  onClose,
  data,
  aiContext,
  onOpenAiSettings,
  onNavigate,
  onApplyActions,
  onUndoLastApply
}) => {
  const { t } = useTranslation();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [applyingMsgId, setApplyingMsgId] = useState<string | null>(null);
  const [lastAppliedMsgId, setLastAppliedMsgId] = useState<string | null>(null);
  const [undoing, setUndoing] = useState(false);
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState('');
  const [hasKey, setHasKey] = useState(true);
  const [showSkillsBar, setShowSkillsBar] = useState(false);
  const endRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const isGemini = (data.settings.ai?.provider ?? 'gemini') === 'gemini';
  const lang = data.settings.language === 'vi' ? 'vi' : 'en';

  const slashQuery =
    input.startsWith('/') && !input.includes(' ')
      ? input.slice(1).toLowerCase()
      : null;
  const slashMatches =
    slashQuery !== null
      ? AI_SKILLS.filter(
          (s) =>
            s.command.toLowerCase().includes(slashQuery) ||
            s.label[lang].toLowerCase().includes(slashQuery)
        )
      : [];

  useEffect(() => {
    if (!open) return;
    window.api
      .getAiKeyStatus()
      .then((res) => setHasKey(res.hasKey))
      .catch(() => setHasKey(false));
  }, [open]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading, open]);

  const runPrompt = async (
    promptText: string,
    baseMessages: ChatMessage[],
    explicitSkillId?: string
  ) => {
    const matched = !explicitSkillId ? matchSlashSkill(promptText) : null;
    const skillId = explicitSkillId ?? matched?.skill.id;
    const effectivePrompt = matched
      ? matched.restPrompt || matched.skill.defaultPrompt[lang]
      : promptText;

    const userMsg: ChatMessage = {
      id: `u-${Date.now().toString(36)}`,
      role: 'user',
      text: promptText
    };
    const nextList = [...baseMessages, userMsg];
    setMessages(nextList);
    setLoading(true);
    try {
      const recentMessages = baseMessages
        .slice(-4)
        .map((m) => ({
          role: m.role,
          text: m.plan?.clarification || m.text
        }))
        .filter((m) => m.text.trim());
      const res = await window.api.aiPlan(effectivePrompt, {
        ...aiContext,
        ...(skillId ? { skillId } : {}),
        recentMessages
      });
      if (!res.ok || !res.data) {
        setMessages((prev) => [
          ...prev,
          {
            id: `a-${Date.now().toString(36)}`,
            role: 'assistant',
            text: '',
            error: res.error || 'Failed to generate plan'
          }
        ]);
        return;
      }
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now().toString(36)}`,
          role: 'assistant',
          text: res.data!.clarification || res.data!.summary,
          plan: res.data!,
          selectedIdx: res.data!.actions.map((_, idx) => idx),
          applied: false
        }
      ]);
    } finally {
      setLoading(false);
    }
  };

  const handleSend = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || loading) return;
    setInput('');
    await runPrompt(trimmed, messages);
  };

  const handleRepromptFromEdit = async (msgId: string) => {
    const trimmed = editingText.trim();
    if (!trimmed || loading) return;
    const idx = messages.findIndex((m) => m.id === msgId);
    const keepBefore = idx >= 0 ? messages.slice(0, idx) : messages;
    setEditingMsgId(null);
    setEditingText('');
    await runPrompt(trimmed, keepBefore);
  };

  const toggleAction = (msgId: string, actionIdx: number) => {
    setMessages((prev) =>
      prev.map((m) => {
        if (m.id !== msgId || m.applied) return m;
        const curr = m.selectedIdx ?? [];
        const next = curr.includes(actionIdx)
          ? curr.filter((i) => i !== actionIdx)
          : [...curr, actionIdx];
        return { ...m, selectedIdx: next };
      })
    );
  };

  const handleSelectSkill = async (skill: AiSkillDefinition) => {
    setShowSkillsBar(false);
    // Skills that benefit from user specifics prefill input; analysis/action skills run immediately
    if (skill.id === 'new-habit' || skill.id === 'break') {
      setInput(`${skill.command} `);
      textareaRef.current?.focus();
      return;
    }
    setInput('');
    await runPrompt(skill.command, messages, skill.id);
  };

  const handleApply = async (msg: ChatMessage) => {
    if (!msg.plan || !msg.selectedIdx?.length || applyingMsgId) return;
    setApplyingMsgId(msg.id);
    try {
      const chosen = msg.plan.actions.filter((_, idx) =>
        msg.selectedIdx!.includes(idx)
      );
      const navActions = chosen.filter(
        (a): a is Extract<AiPlannedAction, { type: 'navigate_app' }> =>
          a.type === 'navigate_app'
      );
      const storeActions = chosen.filter((a) => a.type !== 'navigate_app');

      if (storeActions.length > 0) {
        const res = await onApplyActions(storeActions);
        if (!res.ok) {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === msg.id
                ? { ...m, error: res.error || 'Failed to apply changes' }
                : m
            )
          );
          return;
        }
        setLastAppliedMsgId(msg.id);
      }

      if (navActions.length > 0 && onNavigate) {
        const lastNav = navActions[navActions.length - 1];
        onNavigate(lastNav.page, {
          selectedDate: lastNav.selectedDate,
          trackerId: lastNav.trackerId
        });
      }

      setMessages((prev) =>
        prev.map((m) =>
          m.id === msg.id
            ? { ...m, applied: true, undone: false, error: undefined }
            : m
        )
      );
    } finally {
      setApplyingMsgId(null);
    }
  };

  const handleUndo = async (msgId: string) => {
    if (undoing) return;
    setUndoing(true);
    try {
      const res = await onUndoLastApply();
      if (!res.ok) {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === msgId ? { ...m, error: res.error || 'Undo failed' } : m
          )
        );
        return;
      }
      setMessages((prev) =>
        prev.map((m) =>
          m.id === msgId ? { ...m, applied: false, undone: true } : m
        )
      );
      setLastAppliedMsgId(null);
    } finally {
      setUndoing(false);
    }
  };

  const renderActionSummary = (action: AiPlannedAction) => {
    if (action.type === 'create_tracker') {
      const sw = (PALETTES[action.palette] ?? PALETTES.sage).swatch;
      const timeText = action.scheduleTime
        ? action.scheduleTime.allDay
          ? t('dayTask.allDay')
          : `${action.scheduleTime.startTime ?? ''}–${action.scheduleTime.endTime ?? ''}`
        : null;
      return {
        icon: PlusCircle,
        badge: t('ai.actionCreateTracker'),
        color: sw,
        title: action.name,
        detail: [
          `${action.startDate} → ${action.endDate || t('tracker.ongoing')}`,
          action.mode === 'count' ? t('tracker.modeCount') : t('tracker.modeBoolean'),
          timeText
        ]
          .filter(Boolean)
          .join(' • ')
      };
    }

    if (action.type === 'update_tracker') {
      const tr = data.trackers.find((x) => x.id === action.trackerId);
      const sw = (
        PALETTES[action.patch.palette ?? tr?.palette ?? 'sage'] ?? PALETTES.sage
      ).swatch;
      return {
        icon: Sliders,
        badge: t('ai.actionUpdateTracker'),
        color: sw,
        title:
          action.patch.name || action.trackerName || tr?.name || action.trackerId,
        detail: Object.keys(action.patch).join(', ')
      };
    }

    if (action.type === 'create_day_task') {
      const sw = (PALETTES[action.palette] ?? PALETTES.sage).swatch;
      const timeStr = action.allDay
        ? t('dayTask.allDay')
        : `${action.startTime ?? ''}–${action.endTime ?? ''}`;
      return {
        icon: CalendarClock,
        badge: t('ai.actionCreateDayTask'),
        color: sw,
        title: action.title,
        detail: `${action.date} • ${timeStr}${action.repeatOnTrackerDays ? ' • Repeat' : ''}`
      };
    }

    if (action.type === 'update_day_task') {
      const p = action.patch;
      const changes = [
        p.date,
        p.startTime || p.endTime ? `${p.startTime ?? ''}–${p.endTime ?? ''}` : '',
        p.allDay ? t('dayTask.allDay') : '',
        p.completed !== undefined ? (p.completed ? 'Done' : 'Pending') : '',
        p.title ? `→ ${p.title}` : ''
      ]
        .filter(Boolean)
        .join(' • ');
      return {
        icon: CalendarClock,
        badge: t('ai.actionUpdateDayTask'),
        color: 'var(--accent)',
        title: action.title || action.taskId || 'Task',
        detail: `${action.matchedCount} task(s)${changes ? ` • ${changes}` : ''}`
      };
    }

    if (action.type === 'delete_day_task') {
      const rangeText =
        action.from && action.to && action.from !== action.to
          ? `${action.from} → ${action.to}`
          : action.date || action.from || '';
      return {
        icon: Trash2,
        badge: t('ai.actionDeleteDayTask'),
        color: '#f43f5e',
        title: action.title || action.taskId || 'Task',
        detail: `${action.matchedCount} task(s)${rangeText ? ` • ${rangeText}` : ''}`
      };
    }

    if (action.type === 'update_break') {
      const existingBreak = (data.breaks ?? []).find(
        (b) => b.id === action.breakId
      );
      return {
        icon: CalendarOff,
        badge: t('ai.actionUpdateBreak'),
        color: '#f59e0b',
        title: action.patch.name || action.breakName || existingBreak?.name || action.breakId,
        detail: [
          existingBreak
            ? `${action.patch.from ?? existingBreak.from} → ${action.patch.to ?? existingBreak.to}`
            : '',
          action.patch.addTrackerIds?.length
            ? `+${action.patch.addTrackerIds.length} tracker`
            : '',
          action.patch.removeTrackerIds?.length
            ? `-${action.patch.removeTrackerIds.length} tracker`
            : ''
        ]
          .filter(Boolean)
          .join(' • ')
      };
    }

    if (action.type === 'create_break') {
      const segCount = action.segments?.length ?? 1;
      const rangeText =
        segCount > 1
          ? `${segCount} ranges (${action.from} → ${action.to})`
          : `${action.from} → ${action.to}`;
      return {
        icon: CalendarOff,
        badge: t('ai.actionCreateBreak'),
        color: '#f59e0b',
        title: action.name,
        detail: `${rangeText} • ${
          action.trackerIds === 'all'
            ? t('common.all')
            : `${action.trackerIds.length} ${t('nav.trackers').toLowerCase()}`
        }`
      };
    }

    if (action.type === 'delete_break') {
      return {
        icon: Trash2,
        badge: t('ai.actionDeleteBreak'),
        color: '#f43f5e',
        title: action.breakName || action.breakId,
        detail: ''
      };
    }

    if (action.type === 'create_holiday') {
      return {
        icon: Sparkles,
        badge: t('ai.actionCreateHoliday'),
        color: '#a855f7',
        title: action.name,
        detail: `${action.date}${action.annual ? ` • ${t('holidays.annual')}` : ''}`
      };
    }

    if (action.type === 'delete_holiday') {
      return {
        icon: Trash2,
        badge: t('ai.actionDeleteHoliday'),
        color: '#f43f5e',
        title: action.holidayName || action.holidayId,
        detail: ''
      };
    }

    if (action.type === 'log_entry') {
      const tr = data.trackers.find((x) => x.id === action.trackerId);
      const sw = (PALETTES[tr?.palette ?? 'sage'] ?? PALETTES.sage).swatch;
      const valText =
        tr?.mode === 'count'
          ? `${action.value}${tr.unit ? ` ${tr.unit}` : ''}`
          : action.value > 0
            ? 'Done'
            : '0';
      return {
        icon: CheckCircle2,
        badge: t('ai.actionLogEntry'),
        color: sw,
        title: action.trackerName || tr?.name || action.trackerId,
        detail: [action.date, valText, action.note].filter(Boolean).join(' • ')
      };
    }

    if (action.type === 'delete_entry') {
      const tr = data.trackers.find((x) => x.id === action.trackerId);
      return {
        icon: Undo2,
        badge: t('ai.actionDeleteEntry'),
        color: '#f43f5e',
        title: action.trackerName || tr?.name || action.trackerId,
        detail: action.date
      };
    }

    if (action.type === 'reorder_trackers') {
      return {
        icon: ArrowUpDown,
        badge: t('ai.actionReorderTrackers'),
        color: 'var(--accent)',
        title: (action.orderedNames ?? action.orderedIds).join(' → '),
        detail: ''
      };
    }

    if (action.type === 'update_profile') {
      return {
        icon: User,
        badge: t('ai.actionUpdateProfile'),
        color: action.patch.accentColor
          ? (PALETTES[action.patch.accentColor] ?? PALETTES.sage).swatch
          : 'var(--accent)',
        title: Object.entries(action.patch)
          .map(([k, v]) => `${k}: ${String(v)}`)
          .join(', '),
        detail: ''
      };
    }

    if (action.type === 'end_tracker') {
      const tr = data.trackers.find((x) => x.id === action.trackerId);
      return {
        icon: Flag,
        badge: t('ai.actionEndTracker'),
        color: '#f59e0b',
        title: action.trackerName || tr?.name || action.trackerId,
        detail: `End: ${action.endDate}`
      };
    }

    if (action.type === 'resume_tracker') {
      const tr = data.trackers.find((x) => x.id === action.trackerId);
      return {
        icon: PlayCircle,
        badge: t('ai.actionResumeTracker'),
        color: '#10b981',
        title: action.trackerName || tr?.name || action.trackerId,
        detail: `Resume: ${action.resumeDate}${action.newEndDate ? ` → ${action.newEndDate}` : ''}`
      };
    }

    if (action.type === 'duplicate_tracker') {
      const sw = (PALETTES[action.palette ?? 'sage'] ?? PALETTES.sage).swatch;
      return {
        icon: Copy,
        badge: t('ai.actionDuplicateTracker'),
        color: sw,
        title: action.newName,
        detail: `From ${action.sourceTrackerName || action.sourceTrackerId} • ${action.startDate}`
      };
    }

    if (action.type === 'batch_log_entries') {
      const sampleNames = Array.from(
        new Set(action.entries.map((e) => e.trackerName || e.trackerId))
      ).slice(0, 3);
      return {
        icon: Layers,
        badge: t('ai.actionBatchLogEntries'),
        color: '#10b981',
        title: `${action.entries.length} log(s)`,
        detail: sampleNames.join(', ')
      };
    }

    if (action.type === 'bulk_shift_tasks') {
      const shifts = [
        action.shiftDays
          ? `${action.shiftDays > 0 ? '+' : ''}${action.shiftDays}d`
          : '',
        action.shiftMinutes
          ? `${action.shiftMinutes > 0 ? '+' : ''}${action.shiftMinutes}m`
          : ''
      ]
        .filter(Boolean)
        .join(' / ');
      return {
        icon: MoveRight,
        badge: t('ai.actionBulkShiftTasks'),
        color: 'var(--accent)',
        title: `${action.matchedCount} task(s) (${shifts})`,
        detail: [action.title, action.from && action.to ? `${action.from} → ${action.to}` : action.from]
          .filter(Boolean)
          .join(' • ')
      };
    }

    if (action.type === 'clear_completed_tasks') {
      return {
        icon: Eraser,
        badge: t('ai.actionClearCompletedTasks'),
        color: '#f43f5e',
        title: `${action.matchedCount} completed task(s)`,
        detail:
          action.from || action.to
            ? `${action.from ?? '…'} → ${action.to ?? '…'}`
            : ''
      };
    }

    if (action.type === 'navigate_app') {
      return {
        icon: Compass,
        badge: t('ai.actionNavigateApp'),
        color: 'var(--accent)',
        title: action.label || action.page,
        detail: action.selectedDate || ''
      };
    }

    return {
      icon: Settings,
      badge: t('ai.actionUpdateSettings'),
      color: 'var(--accent)',
      title: Object.entries(action.patch)
        .map(([k, v]) => `${k}: ${String(v)}`)
        .join(', '),
      detail: ''
    };
  };

  const samples = [t('ai.sample1'), t('ai.sample2'), t('ai.sample3')];

  return (
    <>
      {/* Floating Right-Edge AI Tab (rounded left corners, anchored firmly to screen edge) */}
      {!open && (
        <div className="fixed top-1/2 right-0 -translate-y-1/2 z-40">
          <button
            type="button"
            onClick={onToggleOpen}
            className="group h-12 w-8 hover:w-12 rounded-l-2xl rounded-r-none text-white shadow-xl flex items-center justify-center transition-all duration-200 ease-out active:scale-95 hover:brightness-110"
            style={{
              backgroundColor: 'var(--accent)',
              boxShadow: '-2px 4px 16px var(--accent-glow)'
            }}
            title={(() => {
              const combo = getEffectiveShortcut(
                'ai.toggle',
                data.settings.shortcuts as Partial<Record<ShortcutId, string>> | undefined
              );
              const label = combo ? formatShortcutString(combo, 'other') : '';
              return label ? `${t('ai.title')} (${label})` : t('ai.title');
            })()}
          >
            <Bot className="w-5 h-5 transition-transform duration-200 ease-out group-hover:scale-105" />
          </button>
        </div>
      )}

      {/* Right-side Sliding AI Drawer */}
      {open && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/25 backdrop-blur-[1px] animate-modal-backdrop"
          onClick={onClose}
        >
          <aside
            onClick={(e) => e.stopPropagation()}
            className="surface-card h-full w-[460px] max-w-[92vw] border-l flex flex-col overflow-hidden shadow-2xl animate-drawer-in"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
          {/* Header */}
          <div
            className="px-4 py-3 border-b flex items-center justify-between shrink-0"
            style={{
              borderColor: 'var(--border-subtle)',
              backgroundColor: 'var(--bg-elevated)'
            }}
          >
            <div className="flex items-center gap-2 min-w-0">
              <span className="icon-chip !w-7 !h-7 shrink-0">
                <Sparkles className="w-3.5 h-3.5" />
              </span>
              <div className="min-w-0">
                <div className="font-display font-bold text-sm leading-tight truncate">
                  {t('ai.title')}
                </div>
                <div
                  className="ui-meta tabular-num truncate"
                  style={{ color: 'var(--text-muted)' }}
                >
                  {data.settings.ai?.model ?? 'gemini-3.5-flash-lite'}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => setShowSkillsBar((v) => !v)}
                className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)]"
                style={
                  showSkillsBar
                    ? { backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }
                    : undefined
                }
                title={t('ai.skillsButton')}
              >
                <Wand2 className="w-3.5 h-3.5" />
              </button>
              {messages.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setMessages([]);
                    setEditingMsgId(null);
                  }}
                  className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)]"
                  title={t('ai.reset')}
                >
                  <Trash2
                    className="w-3.5 h-3.5"
                    style={{ color: 'var(--text-secondary)' }}
                  />
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenAiSettings();
                }}
                className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)]"
                title={t('ai.openSettings')}
              >
                <Settings
                  className="w-3.5 h-3.5"
                  style={{ color: 'var(--text-secondary)' }}
                />
              </button>
              <button
                type="button"
                onClick={onClose}
                className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Messages */}
          <div className="flex-1 min-h-0 overflow-y-auto px-4 py-3 space-y-3">
            {isGemini && !hasKey && (
              <div
                className="p-2.5 rounded-xl border flex items-center justify-between gap-2 text-[11px]"
                style={{
                  backgroundColor: 'rgba(245, 158, 11, 0.12)',
                  borderColor: 'rgba(245, 158, 11, 0.4)'
                }}
              >
                <span>{t('ai.missingKeyHint')}</span>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenAiSettings();
                  }}
                  className="px-2 py-1 rounded-lg font-semibold accent-btn shrink-0"
                >
                  {t('nav.settings')}
                </button>
              </div>
            )}

            {showSkillsBar && messages.length > 0 && (
              <div
                className="p-2.5 rounded-2xl border space-y-2"
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-elevated)'
                }}
              >
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold">
                    {t('ai.skillsTitle')}
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowSkillsBar(false)}
                    className="p-0.5 rounded hover:bg-[var(--bg-hover)]"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {AI_SKILLS.map((skill) => (
                    <button
                      key={skill.id}
                      type="button"
                      disabled={loading}
                      onClick={() => handleSelectSkill(skill)}
                      className="p-2 rounded-xl text-left surface-card hover:bg-[var(--bg-hover)] transition-colors disabled:opacity-45"
                    >
                      <div className="text-[11px] font-semibold truncate">
                        {skill.label[lang]}
                      </div>
                      <div
                        className="ui-meta truncate"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        {skill.command}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {messages.length === 0 && !loading && (
              <div className="flex flex-col gap-3 py-2">
                <p
                  className="text-xs text-center px-2"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  {t('ai.subtitle')}
                </p>

                <div className="space-y-1.5">
                  <div
                    className="ui-meta font-semibold uppercase tracking-wider px-1"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    {t('ai.skillsTitle')}
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {AI_SKILLS.map((skill) => (
                      <button
                        key={skill.id}
                        type="button"
                        onClick={() => handleSelectSkill(skill)}
                        className="p-2.5 rounded-xl text-left elevated-box hover:bg-[var(--bg-hover)] transition-colors"
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[11px] font-semibold truncate">
                            {skill.label[lang]}
                          </span>
                          <span
                            className="ui-meta shrink-0"
                            style={{ color: 'var(--accent)' }}
                          >
                            {skill.command}
                          </span>
                        </div>
                        <div
                          className="ui-meta line-clamp-2 mt-0.5 leading-snug"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          {skill.description[lang]}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5 pt-1">
                  {samples.map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setInput(s)}
                      className="w-full px-3 py-2 rounded-xl text-xs elevated-box hover:bg-[var(--bg-hover)] text-left transition-colors"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {messages.map((msg) => {
              if (msg.role === 'user') {
                const isEditing = editingMsgId === msg.id;
                return (
                  <div key={msg.id} className="flex flex-col items-end gap-1 group">
                    {isEditing ? (
                      <div className="w-full space-y-1.5 p-2.5 rounded-2xl elevated-box border border-[var(--accent)]">
                        <textarea
                          rows={2}
                          autoFocus
                          value={editingText}
                          onChange={(e) => setEditingText(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && !e.shiftKey) {
                              e.preventDefault();
                              handleRepromptFromEdit(msg.id);
                            }
                            if (e.key === 'Escape') {
                              setEditingMsgId(null);
                            }
                          }}
                          className="w-full text-xs bg-transparent focus:outline-none resize-none"
                        />
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setEditingMsgId(null)}
                            className="px-2.5 py-1 rounded-lg text-[11px] font-semibold hover:bg-[var(--bg-hover)]"
                          >
                            {t('common.cancel')}
                          </button>
                          <button
                            type="button"
                            disabled={!editingText.trim() || loading}
                            onClick={() => handleRepromptFromEdit(msg.id)}
                            className="px-2.5 py-1 rounded-lg text-[11px] font-semibold accent-btn disabled:opacity-45"
                          >
                            {t('ai.generate')}
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-end gap-1.5 max-w-[90%]">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingMsgId(msg.id);
                            setEditingText(msg.text);
                          }}
                          className="opacity-0 group-hover:opacity-100 p-1 rounded-md hover:bg-[var(--bg-elevated)] transition-opacity shrink-0"
                          title={t('common.edit')}
                        >
                          <Pencil
                            className="w-3 h-3"
                            style={{ color: 'var(--text-muted)' }}
                          />
                        </button>
                        <div className="px-3.5 py-2 rounded-2xl rounded-br-sm text-xs leading-relaxed accent-btn break-words">
                          {msg.text}
                        </div>
                      </div>
                    )}
                  </div>
                );
              }

              // Assistant bubble
              const chosenCount = msg.selectedIdx?.length ?? 0;
              return (
                <div key={msg.id} className="flex flex-col items-start gap-1.5">
                  <div className="w-full p-3 rounded-2xl rounded-bl-sm elevated-box space-y-2.5">
                    {msg.text && (
                      <p className="text-xs leading-relaxed">{msg.text}</p>
                    )}

                    {msg.error && (
                      <div className="p-2 rounded-xl text-[11px] bg-rose-500/10 text-rose-500 border border-rose-500/30 flex items-start gap-1.5">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                        <span className="break-words">{msg.error}</span>
                      </div>
                    )}

                    {msg.plan &&
                      msg.plan.actions.length === 0 &&
                      !msg.plan.clarification &&
                      !msg.text &&
                      !msg.error && (
                        <div
                          className="p-2 rounded-xl text-[11px] border"
                          style={{
                            backgroundColor: 'rgba(245, 158, 11, 0.12)',
                            borderColor: 'rgba(245, 158, 11, 0.4)',
                            color: 'var(--text-secondary)'
                          }}
                        >
                          {t('ai.noActions')}
                        </div>
                      )}

                    {msg.plan && msg.plan.actions.length > 0 && (() => {
                      const chosenActions = msg.plan.actions.filter((_, idx) =>
                        (msg.selectedIdx ?? []).includes(idx)
                      );
                      const impact = !msg.applied
                        ? computeActionImpactWarnings(chosenActions, data)
                        : { totalRemovedCount: 0 };
                      return (
                      <div className="space-y-1.5">
                        {msg.plan.actions.map((action, idx) => {
                          const info = renderActionSummary(action);
                          const Icon = info.icon;
                          const checked = (msg.selectedIdx ?? []).includes(idx);
                          return (
                            <button
                              key={idx}
                              type="button"
                              disabled={msg.applied}
                              onClick={() => toggleAction(msg.id, idx)}
                              className="w-full p-2.5 rounded-xl border flex items-start justify-between gap-2 text-left transition-all disabled:cursor-default"
                              style={{
                                backgroundColor: checked
                                  ? 'var(--bg-surface)'
                                  : 'transparent',
                                borderColor: checked
                                  ? 'var(--accent-border)'
                                  : 'var(--border-subtle)',
                                opacity: checked ? 1 : 0.55
                              }}
                            >
                              <div className="flex items-start gap-2 min-w-0">
                                <Icon
                                  className="w-3.5 h-3.5 shrink-0 mt-0.5"
                                  style={{ color: info.color }}
                                />
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <span
                                      className="ui-meta font-semibold px-1.5 py-0.5 rounded elevated-box"
                                      style={{ color: info.color }}
                                    >
                                      {info.badge}
                                    </span>
                                    <span className="text-[11px] font-semibold truncate">
                                      {info.title}
                                    </span>
                                  </div>
                                  {info.detail && (
                                    <div
                                      className="ui-meta tabular-num mt-0.5"
                                      style={{ color: 'var(--text-muted)' }}
                                    >
                                      {info.detail}
                                    </div>
                                  )}
                                </div>
                              </div>

                              <span
                                className="w-4 h-4 rounded border flex items-center justify-center shrink-0 mt-0.5"
                                style={{
                                  backgroundColor: checked
                                    ? 'var(--accent)'
                                    : 'transparent',
                                  borderColor: checked
                                    ? 'var(--accent)'
                                    : 'var(--border-strong)',
                                  color: '#ffffff'
                                }}
                              >
                                {checked && <Check className="w-2.5 h-2.5" />}
                              </span>
                            </button>
                          );
                        })}

                        {impact.totalRemovedCount > 0 && (
                          <div
                            className="p-2 rounded-xl text-[11px] border flex items-start gap-1.5"
                            style={{
                              backgroundColor: 'rgba(245, 158, 11, 0.14)',
                              borderColor: 'rgba(245, 158, 11, 0.45)',
                              color: 'var(--text-primary)'
                            }}
                          >
                            <AlertTriangle className="w-3.5 h-3.5 text-amber-500 shrink-0 mt-0.5" />
                            <span>
                              {t('ai.impactDeleteWarning', {
                                count: impact.totalRemovedCount
                              })}
                            </span>
                          </div>
                        )}

                        <div className="flex items-center justify-end gap-2 pt-1">
                          {msg.applied ? (
                            <>
                              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-500">
                                <Check className="w-3.5 h-3.5" />
                                {t('common.done')}
                              </span>
                              {lastAppliedMsgId === msg.id && (
                                <button
                                  type="button"
                                  disabled={undoing}
                                  onClick={() => handleUndo(msg.id)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold surface-card hover:bg-[var(--bg-hover)] disabled:opacity-45"
                                >
                                  <RotateCcw className="w-3 h-3" />
                                  {t('ai.undo')}
                                </button>
                              )}
                            </>
                          ) : (
                            <>
                              {msg.undone && (
                                <span
                                  className="text-[11px] font-medium"
                                  style={{ color: 'var(--text-muted)' }}
                                >
                                  {t('ai.undone')}
                                </span>
                              )}
                              <button
                                type="button"
                                disabled={
                                  chosenCount === 0 || applyingMsgId === msg.id
                                }
                                onClick={() => handleApply(msg)}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-semibold accent-btn disabled:opacity-45"
                              >
                                {applyingMsgId === msg.id ? (
                                  <Loader2 className="w-3 h-3 animate-spin" />
                                ) : (
                                  <Check className="w-3 h-3" />
                                )}
                                {applyingMsgId === msg.id
                                  ? t('ai.applying')
                                  : t('ai.apply', { count: chosenCount })}
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                      );
                    })()}

                    {msg.plan && msg.plan.warnings.length > 0 && (
                      <div className="ui-meta text-amber-500 space-y-0.5">
                        {msg.plan.warnings.map((w, i) => (
                          <div key={i}>• {w}</div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}

            {loading && (
              <div className="flex items-center gap-2 px-3 py-2 rounded-2xl elevated-box w-fit text-xs">
                <Loader2
                  className="w-3.5 h-3.5 animate-spin"
                  style={{ color: 'var(--accent)' }}
                />
                <span style={{ color: 'var(--text-secondary)' }}>
                  {t('ai.generating')}
                </span>
              </div>
            )}

            <div ref={endRef} />
          </div>

          {/* Input Bar + Slash Command Popup */}
          <div
            className="relative p-3 border-t shrink-0"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            {slashMatches.length > 0 && (
              <div
                className="absolute bottom-full left-3 right-3 mb-1.5 p-1.5 rounded-xl surface-card border shadow-xl max-h-56 overflow-y-auto space-y-0.5 z-10"
                style={{ borderColor: 'var(--border-strong)' }}
              >
                {slashMatches.map((skill) => (
                  <button
                    key={skill.id}
                    type="button"
                    onClick={() => handleSelectSkill(skill)}
                    className="w-full px-2.5 py-1.5 rounded-lg text-left hover:bg-[var(--bg-hover)] flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold truncate">
                        {skill.label[lang]}
                      </div>
                      <div
                        className="ui-meta truncate"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        {skill.description[lang]}
                      </div>
                    </div>
                    <span
                      className="ui-meta font-semibold shrink-0"
                      style={{ color: 'var(--accent)' }}
                    >
                      {skill.command}
                    </span>
                  </button>
                ))}
              </div>
            )}

            <form onSubmit={handleSend} className="flex items-end gap-2">
              <textarea
                ref={textareaRef}
                rows={4}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    if (slashMatches.length === 1 && input.trim().startsWith('/')) {
                      handleSelectSkill(slashMatches[0]);
                      return;
                    }
                    handleSend();
                  }
                }}
                placeholder={t('ai.promptPlaceholder')}
                className="flex-1 min-h-[104px] max-h-56 px-3.5 py-2.5 rounded-xl text-sm elevated-box focus:outline-none resize-none"
              />
              <button
                type="submit"
                disabled={!input.trim() || loading}
                className="h-10 w-10 flex items-center justify-center rounded-xl accent-btn disabled:opacity-45 shrink-0"
                title={t('ai.generate')}
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </div>
          </aside>
        </div>
      )}
    </>
  );
};
