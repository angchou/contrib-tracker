import { describe, expect, it } from 'vitest';
import { PALETTE_IDS } from '../src/shared/palettes';
import {
  buildTrackerInputFromExported,
  buildTrackerInputFromTemplate,
  createStarterTemplatePacks,
  exportTrackersToTemplatePack,
  filterNewExportedItems,
  filterNewTemplateItems,
  parsePortableTemplatePack,
  portablePackToStoredInput,
  slugifyPackFileName,
  storedPackToPortable,
  TEMPLATE_PACK_FORMAT,
  TRACKER_TEMPLATE_PACKS
} from '../src/shared/trackerTemplates';
import type { Tracker } from '../src/shared/types';

describe('trackerTemplates', () => {
  it('defines 4 valid bilingual packs with unique names and valid palettes', () => {
    expect(TRACKER_TEMPLATE_PACKS).toHaveLength(4);
    for (const pack of TRACKER_TEMPLATE_PACKS) {
      expect(PALETTE_IDS).toContain(pack.accent);
      expect(pack.items.length).toBeGreaterThanOrEqual(3);
      for (const item of pack.items) {
        expect(PALETTE_IDS).toContain(item.palette);
        expect(item.activeDays.length).toBeGreaterThan(0);
        expect(item.name.vi.trim().length).toBeGreaterThan(0);
        expect(item.name.en.trim().length).toBeGreaterThan(0);
        expect(item.thresholds.l1).toBeLessThanOrEqual(item.thresholds.l2);
        expect(item.thresholds.l2).toBeLessThanOrEqual(item.thresholds.l3);
        expect(item.thresholds.l3).toBeLessThanOrEqual(item.thresholds.l4);
      }
    }
  });

  it('builds localized tracker input and deduplicates against existing trackers', () => {
    const studentPack = TRACKER_TEMPLATE_PACKS[0];
    const inputEn = buildTrackerInputFromTemplate(
      studentPack.items[0],
      'en',
      '2026-12-30'
    );
    expect(inputEn.name).toBe('Deep Study');
    expect(inputEn.startDate).toBe('2026-12-30');
    expect(inputEn.mode).toBe('count');

    const existing: Tracker[] = [
      {
        id: 't-1',
        createdAt: '2026-12-30T00:00:00.000Z',
        ...inputEn,
        name: 'deep study' // case-insensitive match
      }
    ];
    const remaining = filterNewTemplateItems(studentPack.items, existing, 'en');
    expect(remaining).toHaveLength(studentPack.items.length - 1);
    expect(remaining.some((i) => i.id === studentPack.items[0].id)).toBe(false);
  });

  it('exports, parses, validates, and deduplicates portable custom packs', () => {
    const baseTracker: Tracker = {
      id: 't-10',
      createdAt: '2026-12-01T00:00:00.000Z',
      name: 'Morning Run',
      description: 'Run 5km',
      mode: 'count',
      activeDays: [1, 3, 5],
      startDate: '2026-12-01',
      endDate: null,
      unit: 'km',
      palette: 'coral',
      thresholds: { l1: 2, l2: 4, l3: 6, l4: 10 },
      weeklyTarget: 15,
      monthlyTarget: 60
    };

    const exported = exportTrackersToTemplatePack([baseTracker], {
      name: 'Ôn thi & Chạy bộ',
      author: 'Ciigan',
      nowIso: '2026-12-30T14:00:00.000Z'
    });
    expect(exported.format).toBe(TEMPLATE_PACK_FORMAT);
    expect(exported.items[0]).not.toHaveProperty('id');
    expect(slugifyPackFileName(exported.name)).toBe('on-thi-chay-bo.contrib-pack.json');

    const parsed = parsePortableTemplatePack(JSON.stringify(exported));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.pack.name).toBe('Ôn thi & Chạy bộ');
    expect(parsed.pack.author).toBe('Ciigan');

    const built = buildTrackerInputFromExported(parsed.pack.items[0], '2026-12-31');
    expect(built.name).toBe('Morning Run');
    expect(built.startDate).toBe('2026-12-31');

    expect(filterNewExportedItems(parsed.pack.items, [baseTracker])).toHaveLength(0);
    expect(filterNewExportedItems(parsed.pack.items, [])).toHaveLength(1);

    expect(parsePortableTemplatePack('not json').ok).toBe(false);
    expect(parsePortableTemplatePack(JSON.stringify({ format: 'wrong', version: 1 })).ok).toBe(false);
  });

  it('seeds 4 starter packs and round-trips stored <-> portable packs', () => {
    const starters = createStarterTemplatePacks('vi', '2026-12-30T00:00:00.000Z');
    expect(starters).toHaveLength(4);
    expect(starters.every((p) => Boolean(p.starterId))).toBe(true);

    const portable = storedPackToPortable(starters[0], 'en');
    expect(portable.format).toBe(TEMPLATE_PACK_FORMAT);
    expect(portable.name).toBe('Student & Exam');
    expect(portable.items.length).toBeGreaterThanOrEqual(3);

    const storedInput = portablePackToStoredInput(portable);
    expect(storedInput.name).toBe('Student & Exam');
    expect(storedInput.starterId).toBeUndefined();
    expect(storedInput.items).toHaveLength(portable.items.length);
  });
});
