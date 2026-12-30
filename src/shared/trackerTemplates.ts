import { PALETTE_IDS } from './palettes';
import type {
  Language,
  PaletteId,
  StarterTemplatePackId,
  StoredTemplateItem,
  StoredTemplatePack,
  Thresholds,
  Tracker,
  TrackerMode
} from './types';

export type TemplatePackId = StarterTemplatePackId;

export const TEMPLATE_PACK_FORMAT = 'contrib-tracker-template-pack';
export const TEMPLATE_PACK_VERSION = 1;
export const MAX_IMPORTED_PACK_ITEMS = 30;

export type ExportedTemplateItem = StoredTemplateItem;

export interface PortableTemplatePack {
  format: typeof TEMPLATE_PACK_FORMAT;
  version: typeof TEMPLATE_PACK_VERSION;
  name: string;
  author?: string;
  exportedAt: string;
  items: ExportedTemplateItem[];
}

export interface TrackerTemplateItem {
  id: string;
  name: Record<Language, string>;
  description: Record<Language, string>;
  mode: TrackerMode;
  activeDays: number[]; // 0 (Sun) .. 6 (Sat)
  unit: Record<Language, string>;
  palette: PaletteId;
  thresholds: Thresholds;
  weeklyTarget: number | null;
  monthlyTarget: number | null;
}

export interface TrackerTemplatePack {
  id: TemplatePackId;
  titleKey: string;
  descKey: string;
  accent: PaletteId;
  items: TrackerTemplateItem[];
}

export const TRACKER_TEMPLATE_PACKS: TrackerTemplatePack[] = [
  {
    id: 'student',
    titleKey: 'templates.packStudent',
    descKey: 'templates.packStudentDesc',
    accent: 'cobalt',
    items: [
      {
        id: 'tpl-student-study',
        name: { vi: 'Tự học / Ôn bài', en: 'Deep Study' },
        description: {
          vi: 'Tập trung ôn tập kiến thức trọng tâm mỗi ngày',
          en: 'Focused study sessions on core subjects'
        },
        mode: 'count',
        activeDays: [1, 2, 3, 4, 5, 6],
        unit: { vi: 'phiên', en: 'sessions' },
        palette: 'cobalt',
        thresholds: { l1: 1, l2: 2, l3: 3, l4: 4 },
        weeklyTarget: 12,
        monthlyTarget: 48
      },
      {
        id: 'tpl-student-homework',
        name: { vi: 'Bài tập & Đồ án', en: 'Homework & Projects' },
        description: {
          vi: 'Hoàn thành bài tập về nhà và tiến độ đồ án đúng hạn',
          en: 'Stay ahead on assignments and group projects'
        },
        mode: 'boolean',
        activeDays: [1, 2, 3, 4, 5],
        unit: { vi: '', en: '' },
        palette: 'emerald',
        thresholds: { l1: 1, l2: 1, l3: 1, l4: 1 },
        weeklyTarget: 5,
        monthlyTarget: 20
      },
      {
        id: 'tpl-student-language',
        name: { vi: 'Luyện ngoại ngữ', en: 'Language Practice' },
        description: {
          vi: 'Từ vựng, nghe nói hoặc luyện đề IELTS/TOEIC',
          en: 'Daily vocabulary, listening, or speaking practice'
        },
        mode: 'count',
        activeDays: [0, 1, 2, 3, 4, 5, 6],
        unit: { vi: 'phút', en: 'mins' },
        palette: 'violet',
        thresholds: { l1: 15, l2: 30, l3: 45, l4: 60 },
        weeklyTarget: 180,
        monthlyTarget: 720
      },
      {
        id: 'tpl-student-notes',
        name: { vi: 'Đọc & Tóm tắt tài liệu', en: 'Reading & Notes' },
        description: {
          vi: 'Đọc giáo trình và hệ thống hoá ghi chú',
          en: 'Read textbooks and organize study notes'
        },
        mode: 'count',
        activeDays: [1, 3, 5, 0],
        unit: { vi: 'trang', en: 'pages' },
        palette: 'sky',
        thresholds: { l1: 5, l2: 15, l3: 25, l4: 40 },
        weeklyTarget: 60,
        monthlyTarget: 240
      }
    ]
  },
  {
    id: 'work',
    titleKey: 'templates.packWork',
    descKey: 'templates.packWorkDesc',
    accent: 'emerald',
    items: [
      {
        id: 'tpl-work-deep',
        name: { vi: 'Deep Work', en: 'Deep Work' },
        description: {
          vi: 'Khung giờ tập trung cao độ không bị gián đoạn',
          en: 'Distraction-free high-impact work blocks'
        },
        mode: 'count',
        activeDays: [1, 2, 3, 4, 5],
        unit: { vi: 'giờ', en: 'hrs' },
        palette: 'cobalt',
        thresholds: { l1: 1, l2: 2, l3: 3, l4: 4 },
        weeklyTarget: 15,
        monthlyTarget: 60
      },
      {
        id: 'tpl-work-skill',
        name: { vi: 'Học kỹ năng mới', en: 'Skill Building' },
        description: {
          vi: 'Nâng cấp chuyên môn và công cụ mới mỗi tuần',
          en: 'Upskill on new tools, frameworks, or craft'
        },
        mode: 'count',
        activeDays: [1, 3, 5],
        unit: { vi: 'phút', en: 'mins' },
        palette: 'violet',
        thresholds: { l1: 20, l2: 40, l3: 60, l4: 90 },
        weeklyTarget: 120,
        monthlyTarget: 480
      },
      {
        id: 'tpl-work-reading',
        name: { vi: 'Đọc sách', en: 'Reading' },
        description: {
          vi: 'Duy trì thói quen đọc sách mỗi ngày',
          en: 'Read books consistently every day'
        },
        mode: 'count',
        activeDays: [0, 1, 2, 3, 4, 5, 6],
        unit: { vi: 'trang', en: 'pages' },
        palette: 'amber',
        thresholds: { l1: 10, l2: 20, l3: 35, l4: 50 },
        weeklyTarget: 100,
        monthlyTarget: 400
      },
      {
        id: 'tpl-work-exercise',
        name: { vi: 'Tập thể dục', en: 'Exercise' },
        description: {
          vi: 'Giữ năng lượng và giảm căng thẳng sau giờ làm',
          en: 'Stay energized and recharge after work'
        },
        mode: 'boolean',
        activeDays: [1, 3, 5, 0],
        unit: { vi: '', en: '' },
        palette: 'coral',
        thresholds: { l1: 1, l2: 1, l3: 1, l4: 1 },
        weeklyTarget: 4,
        monthlyTarget: 16
      }
    ]
  },
  {
    id: 'wellness',
    titleKey: 'templates.packWellness',
    descKey: 'templates.packWellnessDesc',
    accent: 'coral',
    items: [
      {
        id: 'tpl-well-workout',
        name: { vi: 'Vận động / Gym', en: 'Workout' },
        description: {
          vi: 'Chạy bộ, tập gym hoặc giãn cơ 30+ phút',
          en: 'Run, gym, or active training 30+ mins'
        },
        mode: 'boolean',
        activeDays: [1, 2, 4, 6],
        unit: { vi: '', en: '' },
        palette: 'coral',
        thresholds: { l1: 1, l2: 1, l3: 1, l4: 1 },
        weeklyTarget: 4,
        monthlyTarget: 16
      },
      {
        id: 'tpl-well-water',
        name: { vi: 'Uống đủ nước', en: 'Hydration' },
        description: {
          vi: 'Theo dõi số ly nước mỗi ngày',
          en: 'Track daily glasses of water'
        },
        mode: 'count',
        activeDays: [0, 1, 2, 3, 4, 5, 6],
        unit: { vi: 'ly', en: 'glasses' },
        palette: 'cyan',
        thresholds: { l1: 2, l2: 4, l3: 6, l4: 8 },
        weeklyTarget: 50,
        monthlyTarget: 200
      },
      {
        id: 'tpl-well-sleep',
        name: { vi: 'Ngủ đúng giờ', en: 'Sleep on Time' },
        description: {
          vi: 'Đi ngủ trước 23:30 để phục hồi năng lượng',
          en: 'Wind down before 11:30 PM for solid rest'
        },
        mode: 'boolean',
        activeDays: [0, 1, 2, 3, 4, 5, 6],
        unit: { vi: '', en: '' },
        palette: 'indigo',
        thresholds: { l1: 1, l2: 1, l3: 1, l4: 1 },
        weeklyTarget: 6,
        monthlyTarget: 25
      },
      {
        id: 'tpl-well-break',
        name: { vi: 'Đi dạo / Nghỉ mắt', en: 'Mindful Break' },
        description: {
          vi: 'Rời màn hình đi dạo hoặc thở sâu 15 phút',
          en: 'Step away from screens for a 15m walk'
        },
        mode: 'boolean',
        activeDays: [0, 1, 2, 3, 4, 5, 6],
        unit: { vi: '', en: '' },
        palette: 'mint',
        thresholds: { l1: 1, l2: 1, l3: 1, l4: 1 },
        weeklyTarget: 7,
        monthlyTarget: 28
      }
    ]
  },
  {
    id: 'sprint',
    titleKey: 'templates.packSprint',
    descKey: 'templates.packSprintDesc',
    accent: 'magenta',
    items: [
      {
        id: 'tpl-sprint-dsa',
        name: { vi: 'Luyện Code / Thuật toán', en: 'Coding & DSA' },
        description: {
          vi: 'Giải bài tập lập trình / LeetCode đều đặn',
          en: 'Solve coding & algorithm problems consistently'
        },
        mode: 'count',
        activeDays: [1, 2, 3, 4, 5, 6],
        unit: { vi: 'bài', en: 'problems' },
        palette: 'emerald',
        thresholds: { l1: 1, l2: 2, l3: 3, l4: 5 },
        weeklyTarget: 12,
        monthlyTarget: 50
      },
      {
        id: 'tpl-sprint-project',
        name: { vi: 'Dự án cá nhân / Hackathon', en: 'Side Project / Build' },
        description: {
          vi: 'Ship tính năng nhỏ mỗi ngày cho dự án',
          en: 'Ship meaningful commits every weekday'
        },
        mode: 'boolean',
        activeDays: [1, 2, 3, 4, 5],
        unit: { vi: '', en: '' },
        palette: 'electric',
        thresholds: { l1: 1, l2: 1, l3: 1, l4: 1 },
        weeklyTarget: 5,
        monthlyTarget: 20
      },
      {
        id: 'tpl-sprint-theory',
        name: { vi: 'Ôn lý thuyết & Đề thi', en: 'Exam & Theory Review' },
        description: {
          vi: 'Ôn từng chương và làm đề thử',
          en: 'Review core chapters and practice tests'
        },
        mode: 'count',
        activeDays: [2, 4, 6],
        unit: { vi: 'chương', en: 'chapters' },
        palette: 'magenta',
        thresholds: { l1: 1, l2: 2, l3: 3, l4: 4 },
        weeklyTarget: 5,
        monthlyTarget: 20
      }
    ]
  }
];

export function buildTrackerInputFromTemplate(
  item: TrackerTemplateItem,
  lang: Language,
  startDate: string
): Omit<Tracker, 'id' | 'createdAt'> {
  return {
    name: item.name[lang],
    description: item.description[lang],
    mode: item.mode,
    activeDays: [...item.activeDays],
    startDate,
    endDate: null,
    unit: item.unit[lang],
    palette: item.palette,
    thresholds: { ...item.thresholds },
    weeklyTarget: item.weeklyTarget,
    monthlyTarget: item.monthlyTarget
  };
}

/**
 * Filters out template items whose localized name already exists (case-insensitive)
 * among non-archived trackers so adding a pack never creates duplicates.
 */
export function filterNewTemplateItems(
  items: TrackerTemplateItem[],
  existingTrackers: Tracker[],
  lang: Language
): TrackerTemplateItem[] {
  const existingNames = new Set(
    existingTrackers
      .filter((tr) => !tr.archived)
      .map((tr) => tr.name.trim().toLowerCase())
  );
  return items.filter(
    (item) => !existingNames.has(item.name[lang].trim().toLowerCase())
  );
}

export function exportTrackersToTemplatePack(
  trackers: Tracker[],
  meta: { name: string; author?: string; nowIso?: string }
): PortableTemplatePack {
  const name = meta.name.trim() || 'Custom Pack';
  const author = meta.author?.trim() || undefined;
  return {
    format: TEMPLATE_PACK_FORMAT,
    version: TEMPLATE_PACK_VERSION,
    name,
    ...(author ? { author } : {}),
    exportedAt: meta.nowIso ?? new Date().toISOString(),
    items: trackers.map((tr) => ({
      name: tr.name.trim(),
      ...(tr.description?.trim() ? { description: tr.description.trim() } : {}),
      mode: tr.mode === 'count' ? 'count' : 'boolean',
      activeDays: Array.from(
        new Set(tr.activeDays.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))
      ).sort((a, b) => a - b),
      ...(tr.unit?.trim() ? { unit: tr.unit.trim() } : {}),
      palette: PALETTE_IDS.includes(tr.palette) ? tr.palette : 'sage',
      thresholds: { ...tr.thresholds },
      weeklyTarget:
        typeof tr.weeklyTarget === 'number' && Number.isFinite(tr.weeklyTarget) && tr.weeklyTarget > 0
          ? Math.round(tr.weeklyTarget)
          : null,
      monthlyTarget:
        typeof tr.monthlyTarget === 'number' && Number.isFinite(tr.monthlyTarget) && tr.monthlyTarget > 0
          ? Math.round(tr.monthlyTarget)
          : null
    }))
  };
}

function sanitizeThresholds(raw: unknown, mode: TrackerMode): Thresholds {
  if (mode === 'boolean') return { l1: 1, l2: 1, l3: 1, l4: 1 };
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const toPosInt = (v: unknown, fallback: number) => {
    const n = typeof v === 'number' ? Math.round(v) : Number(v);
    return Number.isFinite(n) && n >= 1 ? n : fallback;
  };
  const l1 = toPosInt(obj.l1, 1);
  const l2 = Math.max(l1, toPosInt(obj.l2, Math.max(l1, 3)));
  const l3 = Math.max(l2, toPosInt(obj.l3, Math.max(l2, 5)));
  const l4 = Math.max(l3, toPosInt(obj.l4, Math.max(l3, 8)));
  return { l1, l2, l3, l4 };
}

function sanitizeOptionalTarget(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === '') return null;
  const n = Math.round(Number(raw));
  return Number.isFinite(n) && n > 0 ? n : null;
}

export function parsePortableTemplatePack(
  rawJson: string
): { ok: true; pack: PortableTemplatePack } | { ok: false; error: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return { ok: false, error: 'INVALID_JSON' };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: 'INVALID_FORMAT' };
  }

  const obj = parsed as Record<string, unknown>;
  if (obj.format !== TEMPLATE_PACK_FORMAT || obj.version !== TEMPLATE_PACK_VERSION) {
    return { ok: false, error: 'INVALID_FORMAT' };
  }

  const packName = typeof obj.name === 'string' ? obj.name.trim() : '';
  if (!packName) {
    return { ok: false, error: 'MISSING_NAME' };
  }

  if (!Array.isArray(obj.items) || obj.items.length === 0) {
    return { ok: false, error: 'EMPTY_ITEMS' };
  }

  const items: ExportedTemplateItem[] = [];
  for (const rawItem of obj.items.slice(0, MAX_IMPORTED_PACK_ITEMS)) {
    if (!rawItem || typeof rawItem !== 'object') continue;
    const it = rawItem as Record<string, unknown>;
    const name = typeof it.name === 'string' ? it.name.trim() : '';
    if (!name) continue;
    const mode: TrackerMode = it.mode === 'count' ? 'count' : 'boolean';
    const rawDays = Array.isArray(it.activeDays)
      ? Array.from(
          new Set(
            it.activeDays
              .map((d) => Number(d))
              .filter((d) => Number.isInteger(d) && d >= 0 && d <= 6)
          )
        ).sort((a, b) => a - b)
      : [];
    const activeDays = rawDays.length > 0 ? rawDays : [0, 1, 2, 3, 4, 5, 6];
    const palette: PaletteId =
      typeof it.palette === 'string' && PALETTE_IDS.includes(it.palette as PaletteId)
        ? (it.palette as PaletteId)
        : 'sage';
    const description =
      typeof it.description === 'string' && it.description.trim()
        ? it.description.trim()
        : undefined;
    const unit =
      mode === 'count' && typeof it.unit === 'string' && it.unit.trim()
        ? it.unit.trim()
        : undefined;

    items.push({
      name,
      ...(description ? { description } : {}),
      mode,
      activeDays,
      ...(unit ? { unit } : {}),
      palette,
      thresholds: sanitizeThresholds(it.thresholds, mode),
      weeklyTarget: sanitizeOptionalTarget(it.weeklyTarget),
      monthlyTarget: sanitizeOptionalTarget(it.monthlyTarget)
    });
  }

  if (items.length === 0) {
    return { ok: false, error: 'EMPTY_ITEMS' };
  }

  const author =
    typeof obj.author === 'string' && obj.author.trim() ? obj.author.trim() : undefined;

  return {
    ok: true,
    pack: {
      format: TEMPLATE_PACK_FORMAT,
      version: TEMPLATE_PACK_VERSION,
      name: packName,
      ...(author ? { author } : {}),
      exportedAt:
        typeof obj.exportedAt === 'string' ? obj.exportedAt : new Date().toISOString(),
      items
    }
  };
}

export function buildTrackerInputFromExported(
  item: ExportedTemplateItem,
  startDate: string
): Omit<Tracker, 'id' | 'createdAt'> {
  return {
    name: item.name,
    description: item.description ?? '',
    mode: item.mode,
    activeDays: [...item.activeDays],
    startDate,
    endDate: null,
    unit: item.unit ?? '',
    palette: item.palette,
    thresholds: { ...item.thresholds },
    weeklyTarget: item.weeklyTarget,
    monthlyTarget: item.monthlyTarget
  };
}

export function filterNewExportedItems(
  items: ExportedTemplateItem[],
  existingTrackers: Tracker[]
): ExportedTemplateItem[] {
  const existingNames = new Set(
    existingTrackers
      .filter((tr) => !tr.archived)
      .map((tr) => tr.name.trim().toLowerCase())
  );
  return items.filter((item) => !existingNames.has(item.name.trim().toLowerCase()));
}

export function slugifyPackFileName(name: string): string {
  const slug = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `${slug || 'template-pack'}.contrib-pack.json`;
}

const STARTER_PACK_FALLBACK_NAMES: Record<
  StarterTemplatePackId,
  Record<Language, string>
> = {
  student: { vi: 'HSSV & Ôn thi', en: 'Student & Exam' },
  work: { vi: 'Đi làm & Deep Work', en: 'Work & Deep Focus' },
  wellness: { vi: 'Sức khoẻ & Cân bằng', en: 'Health & Balance' },
  sprint: { vi: 'Dự án / Hackathon', en: 'Project / Hackathon' }
};

export function createStarterTemplatePacks(
  lang: Language = 'en',
  createdAt: string = new Date().toISOString()
): StoredTemplatePack[] {
  return TRACKER_TEMPLATE_PACKS.map((pack) => ({
    id: `starter-${pack.id}`,
    name: STARTER_PACK_FALLBACK_NAMES[pack.id][lang],
    accent: pack.accent,
    starterId: pack.id,
    createdAt,
    items: pack.items.map((item) => ({
      name: item.name[lang],
      ...(item.description[lang] ? { description: item.description[lang] } : {}),
      mode: item.mode,
      activeDays: [...item.activeDays],
      ...(item.mode === 'count' && item.unit[lang] ? { unit: item.unit[lang] } : {}),
      palette: item.palette,
      thresholds: { ...item.thresholds },
      weeklyTarget: item.weeklyTarget,
      monthlyTarget: item.monthlyTarget
    }))
  }));
}

export function resolveStoredPackItems(
  pack: StoredTemplatePack,
  lang: Language
): StoredTemplateItem[] {
  if (pack.starterId) {
    const builtIn = TRACKER_TEMPLATE_PACKS.find((p) => p.id === pack.starterId);
    if (builtIn) {
      return builtIn.items.map((item) => ({
        name: item.name[lang],
        ...(item.description[lang] ? { description: item.description[lang] } : {}),
        mode: item.mode,
        activeDays: [...item.activeDays],
        ...(item.mode === 'count' && item.unit[lang]
          ? { unit: item.unit[lang] }
          : {}),
        palette: item.palette,
        thresholds: { ...item.thresholds },
        weeklyTarget: item.weeklyTarget,
        monthlyTarget: item.monthlyTarget
      }));
    }
  }
  return pack.items;
}

export function resolveStoredPackName(
  pack: StoredTemplatePack,
  lang: Language
): string {
  if (pack.starterId) {
    return STARTER_PACK_FALLBACK_NAMES[pack.starterId][lang];
  }
  return pack.name;
}

export function storedPackToPortable(
  pack: StoredTemplatePack,
  lang: Language,
  nowIso?: string
): PortableTemplatePack {
  const name = resolveStoredPackName(pack, lang);
  const items = resolveStoredPackItems(pack, lang).map((item) => ({
    ...item,
    activeDays: [...item.activeDays],
    thresholds: { ...item.thresholds }
  }));
  return {
    format: TEMPLATE_PACK_FORMAT,
    version: TEMPLATE_PACK_VERSION,
    name,
    ...(pack.author?.trim() ? { author: pack.author.trim() } : {}),
    exportedAt: nowIso ?? new Date().toISOString(),
    items
  };
}

export function portablePackToStoredInput(
  pack: PortableTemplatePack
): Omit<StoredTemplatePack, 'id' | 'createdAt'> {
  return {
    name: pack.name.trim(),
    ...(pack.author?.trim() ? { author: pack.author.trim() } : {}),
    accent: pack.items[0]?.palette ?? 'sage',
    items: pack.items.map((item) => ({
      ...item,
      activeDays: [...item.activeDays],
      thresholds: { ...item.thresholds }
    }))
  };
}

export function sanitizeStoredTemplateItem(
  rawItem: unknown
): StoredTemplateItem | null {
  if (!rawItem || typeof rawItem !== 'object') return null;
  const it = rawItem as Record<string, unknown>;
  const name = typeof it.name === 'string' ? it.name.trim() : '';
  if (!name) return null;
  const mode: TrackerMode = it.mode === 'count' ? 'count' : 'boolean';
  const rawDays = Array.isArray(it.activeDays)
    ? Array.from(
        new Set(
          it.activeDays
            .map((d) => Number(d))
            .filter((d) => Number.isInteger(d) && d >= 0 && d <= 6)
        )
      ).sort((a, b) => a - b)
    : [];
  const activeDays = rawDays.length > 0 ? rawDays : [0, 1, 2, 3, 4, 5, 6];
  const palette: PaletteId =
    typeof it.palette === 'string' && PALETTE_IDS.includes(it.palette as PaletteId)
      ? (it.palette as PaletteId)
      : 'sage';
  const description =
    typeof it.description === 'string' && it.description.trim()
      ? it.description.trim()
      : undefined;
  const unit =
    mode === 'count' && typeof it.unit === 'string' && it.unit.trim()
      ? it.unit.trim()
      : undefined;

  return {
    name,
    ...(description ? { description } : {}),
    mode,
    activeDays,
    ...(unit ? { unit } : {}),
    palette,
    thresholds: sanitizeThresholds(it.thresholds, mode),
    weeklyTarget: sanitizeOptionalTarget(it.weeklyTarget),
    monthlyTarget: sanitizeOptionalTarget(it.monthlyTarget)
  };
}
