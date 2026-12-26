export type ShortcutId =
  | 'nav.dashboard'
  | 'nav.schedule'
  | 'nav.calendar'
  | 'nav.settings'
  | 'nav.shortcuts'
  | 'schedule.today'
  | 'schedule.prev'
  | 'schedule.next'
  | 'ai.toggle'
  | 'action.newTask'
  | 'action.newTracker'
  | 'action.newBreak'
  | 'theme.cycle';

export type ShortcutCategory = 'navigation' | 'calendar' | 'actions' | 'appearance';

export interface ShortcutDef {
  id: ShortcutId;
  category: ShortcutCategory;
  defaultCombo: string; // Uses 'Mod' for Ctrl (Win/Linux) / Meta (macOS)
  allowInInput?: boolean;
}

export interface FixedInteractionDef {
  id: 'shiftClick' | 'ctrlWheel' | 'escape' | 'enter';
  keysWin: string[];
  keysMac: string[];
}

export const DEFAULT_SHORTCUTS: ShortcutDef[] = [
  { id: 'nav.dashboard', category: 'navigation', defaultCombo: 'Mod+1' },
  { id: 'nav.schedule', category: 'navigation', defaultCombo: 'Mod+2' },
  { id: 'nav.calendar', category: 'navigation', defaultCombo: 'Mod+3' },
  { id: 'nav.settings', category: 'navigation', defaultCombo: 'Mod+,' },
  { id: 'nav.shortcuts', category: 'navigation', defaultCombo: 'Mod+/' },

  { id: 'schedule.today', category: 'calendar', defaultCombo: 'T' },
  { id: 'schedule.prev', category: 'calendar', defaultCombo: 'Alt+ArrowLeft' },
  { id: 'schedule.next', category: 'calendar', defaultCombo: 'Alt+ArrowRight' },

  { id: 'ai.toggle', category: 'actions', defaultCombo: 'Mod+K', allowInInput: true },
  { id: 'action.newTask', category: 'actions', defaultCombo: 'Mod+N' },
  { id: 'action.newTracker', category: 'actions', defaultCombo: 'Mod+Shift+N' },
  { id: 'action.newBreak', category: 'actions', defaultCombo: 'Mod+Shift+B' },

  { id: 'theme.cycle', category: 'appearance', defaultCombo: 'Mod+Shift+T' }
];

export const SHORTCUT_BY_ID: Record<ShortcutId, ShortcutDef> = DEFAULT_SHORTCUTS.reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<ShortcutId, ShortcutDef>
);

export const VALID_SHORTCUT_IDS = new Set<string>(DEFAULT_SHORTCUTS.map((s) => s.id));

export const FIXED_INTERACTIONS: FixedInteractionDef[] = [
  {
    id: 'shiftClick',
    keysWin: ['Shift', 'Click'],
    keysMac: ['⇧', 'Click']
  },
  {
    id: 'ctrlWheel',
    keysWin: ['Ctrl', 'Scroll'],
    keysMac: ['⌘', 'Scroll']
  },
  {
    id: 'escape',
    keysWin: ['Esc'],
    keysMac: ['Esc']
  },
  {
    id: 'enter',
    keysWin: ['Enter'],
    keysMac: ['↵']
  }
];

const MODIFIER_KEYS = new Set(['control', 'ctrl', 'meta', 'cmd', 'command', 'alt', 'option', 'shift']);

const KEY_ALIASES: Record<string, string> = {
  ' ': 'Space',
  spacebar: 'Space',
  space: 'Space',
  esc: 'Escape',
  escape: 'Escape',
  return: 'Enter',
  enter: 'Enter',
  del: 'Delete',
  delete: 'Delete',
  backspace: 'Backspace',
  tab: 'Tab',
  arrowleft: 'ArrowLeft',
  left: 'ArrowLeft',
  arrowright: 'ArrowRight',
  right: 'ArrowRight',
  arrowup: 'ArrowUp',
  up: 'ArrowUp',
  arrowdown: 'ArrowDown',
  down: 'ArrowDown',
  plus: '+'
};

function normalizeKeyToken(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const lower = trimmed.toLowerCase();
  if (KEY_ALIASES[lower]) return KEY_ALIASES[lower];
  if (trimmed.length === 1) return trimmed.toUpperCase();
  if (/^f\d{1,2}$/i.test(trimmed)) return trimmed.toUpperCase();
  return trimmed[0].toUpperCase() + trimmed.slice(1);
}

/**
 * Normalizes a shortcut combo string into canonical order: Mod+Alt+Shift+Key.
 * Returns '' for empty/disabled combos.
 */
export function normalizeCombo(combo: string): string {
  const trimmed = combo.trim();
  if (!trimmed) return '';

  // Support '+' as the actual key (e.g. 'Mod++')
  const parts: string[] = [];
  let i = 0;
  while (i < trimmed.length) {
    const nextPlus = trimmed.indexOf('+', i);
    if (nextPlus === -1) {
      parts.push(trimmed.slice(i));
      break;
    }
    if (nextPlus === i) {
      parts.push('+');
      i = nextPlus + 1;
    } else {
      parts.push(trimmed.slice(i, nextPlus));
      i = nextPlus + 1;
    }
  }

  let hasMod = false;
  let hasAlt = false;
  let hasShift = false;
  let mainKey = '';

  for (const raw of parts) {
    const token = raw.trim();
    if (!token) continue;
    const lower = token.toLowerCase();
    if (lower === 'mod' || lower === 'ctrl' || lower === 'control' || lower === 'meta' || lower === 'cmd' || lower === 'command') {
      hasMod = true;
    } else if (lower === 'alt' || lower === 'option') {
      hasAlt = true;
    } else if (lower === 'shift') {
      hasShift = true;
    } else {
      mainKey = normalizeKeyToken(token);
    }
  }

  if (!mainKey) return '';

  const out: string[] = [];
  if (hasMod) out.push('Mod');
  if (hasAlt) out.push('Alt');
  if (hasShift) out.push('Shift');
  out.push(mainKey);
  return out.join('+');
}

export interface KeyEventLike {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
}

/**
 * Converts a KeyboardEvent into a normalized combo string, or null if only a modifier was pressed.
 */
export function eventToShortcutCombo(e: KeyEventLike): string | null {
  const rawKey = e.key || '';
  if (!rawKey) return null;
  if (MODIFIER_KEYS.has(rawKey.toLowerCase())) return null;

  const mainKey = normalizeKeyToken(rawKey);
  if (!mainKey) return null;

  const parts: string[] = [];
  if (e.ctrlKey || e.metaKey) parts.push('Mod');
  if (e.altKey) parts.push('Alt');
  if (e.shiftKey) parts.push('Shift');
  parts.push(mainKey);
  return normalizeCombo(parts.join('+'));
}

export function matchesShortcutEvent(e: KeyEventLike, combo: string): boolean {
  const target = normalizeCombo(combo);
  if (!target) return false;
  const actual = eventToShortcutCombo(e);
  if (!actual) return false;
  return actual === target;
}

export function comboHasModifier(combo: string): boolean {
  const norm = normalizeCombo(combo);
  return norm.startsWith('Mod+') || norm.startsWith('Alt+');
}

export function getEffectiveShortcut(
  id: ShortcutId,
  customShortcuts?: Partial<Record<ShortcutId, string>>
): string {
  if (customShortcuts && Object.prototype.hasOwnProperty.call(customShortcuts, id)) {
    const val = customShortcuts[id];
    if (val === '') return '';
    if (typeof val === 'string') return normalizeCombo(val);
  }
  return SHORTCUT_BY_ID[id].defaultCombo;
}

export function findShortcutConflict(
  id: ShortcutId,
  combo: string,
  customShortcuts?: Partial<Record<ShortcutId, string>>
): ShortcutId | null {
  const normalized = normalizeCombo(combo);
  if (!normalized) return null;
  for (const def of DEFAULT_SHORTCUTS) {
    if (def.id === id) continue;
    const other = getEffectiveShortcut(def.id, customShortcuts);
    if (other && other === normalized) {
      return def.id;
    }
  }
  return null;
}

const DISPLAY_KEY_MAP_OTHER: Record<string, string> = {
  Mod: 'Ctrl',
  Alt: 'Alt',
  Shift: 'Shift',
  ArrowLeft: '←',
  ArrowRight: '→',
  ArrowUp: '↑',
  ArrowDown: '↓',
  Escape: 'Esc',
  Space: 'Space',
  Enter: 'Enter',
  Backspace: '⌫',
  Delete: 'Del'
};

const DISPLAY_KEY_MAP_MAC: Record<string, string> = {
  Mod: '⌘',
  Alt: '⌥',
  Shift: '⇧',
  ArrowLeft: '←',
  ArrowRight: '→',
  ArrowUp: '↑',
  ArrowDown: '↓',
  Escape: 'Esc',
  Space: 'Space',
  Enter: '↵',
  Backspace: '⌫',
  Delete: '⌦'
};

export function formatShortcutLabel(
  combo: string,
  platform: 'mac' | 'other' = 'other'
): string[] {
  const norm = normalizeCombo(combo);
  if (!norm) return [];
  const map = platform === 'mac' ? DISPLAY_KEY_MAP_MAC : DISPLAY_KEY_MAP_OTHER;
  return norm.split('+').map((part) => map[part] ?? part);
}

export function formatShortcutString(
  combo: string,
  platform: 'mac' | 'other' = 'other'
): string {
  return formatShortcutLabel(combo, platform).join('+');
}
