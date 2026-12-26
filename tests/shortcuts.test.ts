import { describe, expect, it } from 'vitest';
import {
  eventToShortcutCombo,
  findShortcutConflict,
  formatShortcutLabel,
  getEffectiveShortcut,
  matchesShortcutEvent,
  normalizeCombo
} from '../src/shared/shortcuts';
import {
  createDefaultAppData,
  validateAndNormalizeAppData
} from '../src/shared/validation';

describe('keyboard shortcuts', () => {
  it('normalizes modifier order and key casing', () => {
    expect(normalizeCombo('shift+ctrl+n')).toBe('Mod+Shift+N');
    expect(normalizeCombo('cmd+k')).toBe('Mod+K');
    expect(normalizeCombo('alt+arrowleft')).toBe('Alt+ArrowLeft');
    expect(normalizeCombo('  ')).toBe('');
  });

  it('converts KeyboardEvent-like objects and ignores standalone modifiers', () => {
    expect(
      eventToShortcutCombo({
        key: 'Control',
        ctrlKey: true,
        metaKey: false,
        altKey: false,
        shiftKey: false
      })
    ).toBeNull();

    expect(
      eventToShortcutCombo({
        key: 'k',
        ctrlKey: true,
        metaKey: false,
        altKey: false,
        shiftKey: false
      })
    ).toBe('Mod+K');

    expect(
      matchesShortcutEvent(
        {
          key: 'N',
          ctrlKey: false,
          metaKey: true,
          altKey: false,
          shiftKey: true
        },
        'Mod+Shift+N'
      )
    ).toBe(true);
  });

  it('detects conflicts and ignores disabled shortcuts', () => {
    expect(findShortcutConflict('action.newTask', 'Mod+K')).toBe('ai.toggle');
    expect(
      findShortcutConflict('action.newTask', 'Mod+K', { 'ai.toggle': '' })
    ).toBeNull();
    expect(getEffectiveShortcut('ai.toggle', { 'ai.toggle': '' })).toBe('');
  });

  it('formats labels for Win/Linux and macOS', () => {
    expect(formatShortcutLabel('Mod+Shift+N', 'other')).toEqual([
      'Ctrl',
      'Shift',
      'N'
    ]);
    expect(formatShortcutLabel('Mod+Shift+N', 'mac')).toEqual(['⌘', '⇧', 'N']);
  });

  it('persists valid shortcuts and strips unknown keys during normalizeAppData', () => {
    const base = createDefaultAppData();
    const raw = {
      ...base,
      settings: {
        ...base.settings,
        shortcuts: {
          'ai.toggle': 'ctrl+shift+a',
          'schedule.today': '',
          'unknown.id': 'Mod+Z'
        }
      }
    };
    const res = validateAndNormalizeAppData(raw);
    expect(res.data?.settings.shortcuts).toEqual({
      'ai.toggle': 'Mod+Shift+A',
      'schedule.today': ''
    });
  });
});
