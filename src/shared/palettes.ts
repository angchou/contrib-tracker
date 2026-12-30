import type { PaletteId } from './types';

export interface PaletteSpec {
  id: PaletteId;
  group: 'pastel' | 'vibrant' | 'classic';
  light: [string, string, string, string, string];
  dark: [string, string, string, string, string];
  accentLight: string;
  accentDark: string;
  accentSoftLight: string;
  accentSoftDark: string;
  swatch: string;
}

export const PALETTES: Record<PaletteId, PaletteSpec> = {
  // Soft, easy-on-the-eyes pastel palettes
  sage: {
    id: 'sage',
    group: 'pastel',
    light: ['#E9EDF2', '#CFE8D8', '#9BD1B2', '#6AB48B', '#468C66'],
    dark: ['#1D2633', '#1E3A2F', '#2C5A47', '#4B8E70', '#7FC4A0'],
    accentLight: '#4E8C6B',
    accentDark: '#7EC4A0',
    accentSoftLight: 'rgba(78, 140, 107, 0.14)',
    accentSoftDark: 'rgba(126, 196, 160, 0.16)',
    swatch: '#72B893'
  },
  sky: {
    id: 'sky',
    group: 'pastel',
    light: ['#E9EDF2', '#D2EAF9', '#99CEF0', '#63AEDF', '#3F86B8'],
    dark: ['#1D2633', '#193247', '#265070', '#4A89B8', '#83C0EB'],
    accentLight: '#4A89B8',
    accentDark: '#83C0EB',
    accentSoftLight: 'rgba(74, 137, 184, 0.14)',
    accentSoftDark: 'rgba(131, 192, 235, 0.16)',
    swatch: '#72B2DF'
  },
  lavender: {
    id: 'lavender',
    group: 'pastel',
    light: ['#E9EDF2', '#E4DCF9', '#C4B3F0', '#9E87DF', '#765EC0'],
    dark: ['#1D2633', '#2B2347', '#453875', '#7661B5', '#B5A0EB'],
    accentLight: '#7A63BE',
    accentDark: '#B5A0EB',
    accentSoftLight: 'rgba(122, 99, 190, 0.14)',
    accentSoftDark: 'rgba(181, 160, 235, 0.16)',
    swatch: '#A48EE2'
  },
  peach: {
    id: 'peach',
    group: 'pastel',
    light: ['#E9EDF2', '#FBE0D0', '#F5BE9E', '#E3956D', '#C06D47'],
    dark: ['#1D2633', '#42251C', '#6E3E2E', '#B56E52', '#F0A884'],
    accentLight: '#C6734D',
    accentDark: '#F0A884',
    accentSoftLight: 'rgba(198, 115, 77, 0.14)',
    accentSoftDark: 'rgba(240, 168, 132, 0.16)',
    swatch: '#E89B75'
  },
  blush: {
    id: 'blush',
    group: 'pastel',
    light: ['#E9EDF2', '#F8DCE4', '#EDB2C3', '#DA849E', '#B65B77'],
    dark: ['#1D2633', '#401F2B', '#6B3448', '#AD5E79', '#E69AB2'],
    accentLight: '#BC627E',
    accentDark: '#E69AB2',
    accentSoftLight: 'rgba(188, 98, 126, 0.14)',
    accentSoftDark: 'rgba(230, 154, 178, 0.16)',
    swatch: '#DF8CA6'
  },
  mint: {
    id: 'mint',
    group: 'pastel',
    light: ['#E9EDF2', '#CCF0EA', '#91DDD0', '#58C1B0', '#389989'],
    dark: ['#1D2633', '#163834', '#225953', '#3B8F85', '#76D1C4'],
    accentLight: '#3C998A',
    accentDark: '#76D1C4',
    accentSoftLight: 'rgba(60, 153, 138, 0.14)',
    accentSoftDark: 'rgba(118, 209, 196, 0.16)',
    swatch: '#63C4B5'
  },
  teal: {
    id: 'teal',
    group: 'pastel',
    light: ['#E9EDF2', '#CBE8EC', '#8ECAD4', '#56A4B3', '#357D8C'],
    dark: ['#1D2633', '#17343C', '#24525E', '#3E8494', '#7BC0CE'],
    accentLight: '#3B8291',
    accentDark: '#7BC0CE',
    accentSoftLight: 'rgba(59, 130, 145, 0.14)',
    accentSoftDark: 'rgba(123, 192, 206, 0.16)',
    swatch: '#64B0BF'
  },
  indigo: {
    id: 'indigo',
    group: 'pastel',
    light: ['#E9EDF2', '#DCE0FA', '#B4BEF2', '#8493E0', '#5C6CC2'],
    dark: ['#1D2633', '#22284A', '#37427A', '#5E6DB8', '#9BA8EE'],
    accentLight: '#6070C4',
    accentDark: '#9BA8EE',
    accentSoftLight: 'rgba(96, 112, 196, 0.14)',
    accentSoftDark: 'rgba(155, 168, 238, 0.16)',
    swatch: '#8B99E4'
  },
  amber: {
    id: 'amber',
    group: 'pastel',
    light: ['#E9EDF2', '#FAEBC8', '#F2D28B', '#DEB257', '#B88930'],
    dark: ['#1D2633', '#3E3016', '#664E23', '#A6803B', '#E8C574'],
    accentLight: '#B88930',
    accentDark: '#E8C574',
    accentSoftLight: 'rgba(184, 137, 48, 0.14)',
    accentSoftDark: 'rgba(232, 197, 116, 0.16)',
    swatch: '#DFB962'
  },
  coral: {
    id: 'coral',
    group: 'pastel',
    light: ['#E9EDF2', '#FADBD7', '#F2B0A7', '#DF8175', '#BD5B4F'],
    dark: ['#1D2633', '#42211E', '#6E3631', '#B05B53', '#ED9990'],
    accentLight: '#C25F53',
    accentDark: '#ED9990',
    accentSoftLight: 'rgba(194, 95, 83, 0.14)',
    accentSoftDark: 'rgba(237, 153, 144, 0.16)',
    swatch: '#E58A80'
  },
  slate: {
    id: 'slate',
    group: 'pastel',
    light: ['#E9EDF2', '#D8DFE9', '#B2C0D2', '#8396B0', '#5C6F8A'],
    dark: ['#1D2633', '#252E3D', '#3B4A61', '#637896', '#9BB0CC'],
    accentLight: '#5E728E',
    accentDark: '#9BB0CC',
    accentSoftLight: 'rgba(94, 114, 142, 0.14)',
    accentSoftDark: 'rgba(155, 176, 204, 0.16)',
    swatch: '#869BB8'
  },

  // Vibrant high-contrast palettes
  emerald: {
    id: 'emerald',
    group: 'vibrant',
    light: ['#E9EDF2', '#A7F3D0', '#34D399', '#10B981', '#047857'],
    dark: ['#1D2633', '#064E3B', '#047857', '#10B981', '#34D399'],
    accentLight: '#059669',
    accentDark: '#34D399',
    accentSoftLight: 'rgba(5, 150, 105, 0.14)',
    accentSoftDark: 'rgba(52, 211, 153, 0.17)',
    swatch: '#10B981'
  },
  cyan: {
    id: 'cyan',
    group: 'vibrant',
    light: ['#E9EDF2', '#A5F3FC', '#22D3EE', '#06B6D4', '#0E7490'],
    dark: ['#1D2633', '#164E63', '#0E7490', '#06B6D4', '#22D3EE'],
    accentLight: '#0891B2',
    accentDark: '#22D3EE',
    accentSoftLight: 'rgba(8, 145, 178, 0.14)',
    accentSoftDark: 'rgba(34, 211, 238, 0.17)',
    swatch: '#06B6D4'
  },
  cobalt: {
    id: 'cobalt',
    group: 'vibrant',
    light: ['#E9EDF2', '#BFDBFE', '#60A5FA', '#2563EB', '#1D4ED8'],
    dark: ['#1D2633', '#1E3A8A', '#1D4ED8', '#3B82F6', '#60A5FA'],
    accentLight: '#2563EB',
    accentDark: '#60A5FA',
    accentSoftLight: 'rgba(37, 99, 235, 0.14)',
    accentSoftDark: 'rgba(96, 165, 250, 0.17)',
    swatch: '#2563EB'
  },
  electric: {
    id: 'electric',
    group: 'vibrant',
    light: ['#E9EDF2', '#C7D2FE', '#818CF8', '#4F46E5', '#3730A3'],
    dark: ['#1D2633', '#312E81', '#4338CA', '#6366F1', '#818CF8'],
    accentLight: '#4F46E5',
    accentDark: '#818CF8',
    accentSoftLight: 'rgba(79, 70, 229, 0.14)',
    accentSoftDark: 'rgba(129, 140, 248, 0.17)',
    swatch: '#4F46E5'
  },
  violet: {
    id: 'violet',
    group: 'vibrant',
    light: ['#E9EDF2', '#E9D5FF', '#C084FC', '#9333EA', '#6B21A8'],
    dark: ['#1D2633', '#4C1D95', '#7E22CE', '#A855F7', '#C084FC'],
    accentLight: '#9333EA',
    accentDark: '#C084FC',
    accentSoftLight: 'rgba(147, 51, 234, 0.14)',
    accentSoftDark: 'rgba(192, 132, 252, 0.17)',
    swatch: '#9333EA'
  },
  magenta: {
    id: 'magenta',
    group: 'vibrant',
    light: ['#E9EDF2', '#F5D0FE', '#E879F9', '#D946EF', '#A21CAF'],
    dark: ['#1D2633', '#701A75', '#A21CAF', '#D946EF', '#E879F9'],
    accentLight: '#C026D3',
    accentDark: '#E879F9',
    accentSoftLight: 'rgba(192, 38, 211, 0.14)',
    accentSoftDark: 'rgba(232, 121, 249, 0.17)',
    swatch: '#D946EF'
  },
  crimson: {
    id: 'crimson',
    group: 'vibrant',
    light: ['#E9EDF2', '#FECACA', '#F87171', '#EF4444', '#B91C1C'],
    dark: ['#1D2633', '#7F1D1D', '#B91C1C', '#EF4444', '#F87171'],
    accentLight: '#DC2626',
    accentDark: '#F87171',
    accentSoftLight: 'rgba(220, 38, 38, 0.14)',
    accentSoftDark: 'rgba(248, 113, 113, 0.17)',
    swatch: '#EF4444'
  },
  gold: {
    id: 'gold',
    group: 'vibrant',
    light: ['#E9EDF2', '#FEF08A', '#FACC15', '#EAB308', '#A16207'],
    dark: ['#1D2633', '#713F12', '#A16207', '#EAB308', '#FACC15'],
    accentLight: '#CA8A04',
    accentDark: '#FACC15',
    accentSoftLight: 'rgba(202, 138, 4, 0.15)',
    accentSoftDark: 'rgba(250, 204, 21, 0.18)',
    swatch: '#EAB308'
  },
  lime: {
    id: 'lime',
    group: 'vibrant',
    light: ['#E9EDF2', '#D9F99D', '#A3E635', '#65A30D', '#3F6212'],
    dark: ['#1D2633', '#365314', '#4D7C0F', '#84CC16', '#A3E635'],
    accentLight: '#65A30D',
    accentDark: '#A3E635',
    accentSoftLight: 'rgba(101, 163, 13, 0.14)',
    accentSoftDark: 'rgba(163, 230, 53, 0.17)',
    swatch: '#84CC16'
  },

  // Classic palettes
  green: {
    id: 'green',
    group: 'classic',
    light: ['#EBEDF0', '#9BE9A8', '#40C463', '#30A14E', '#216E39'],
    dark: ['#1D2633', '#0E4429', '#006D32', '#26A641', '#39D353'],
    accentLight: '#16A34A',
    accentDark: '#22C55E',
    accentSoftLight: 'rgba(22, 163, 74, 0.12)',
    accentSoftDark: 'rgba(34, 197, 94, 0.16)',
    swatch: '#22C55E'
  },
  blue: {
    id: 'blue',
    group: 'classic',
    light: ['#EBEDF0', '#BAE6FD', '#38BDF8', '#0284C7', '#0369A1'],
    dark: ['#1D2633', '#0C4A6E', '#0369A1', '#0EA5E9', '#38BDF8'],
    accentLight: '#0284C7',
    accentDark: '#38BDF8',
    accentSoftLight: 'rgba(2, 132, 199, 0.12)',
    accentSoftDark: 'rgba(56, 189, 248, 0.16)',
    swatch: '#0EA5E9'
  },
  purple: {
    id: 'purple',
    group: 'classic',
    light: ['#EBEDF0', '#DDD6FE', '#A78BFA', '#7C3AED', '#5B21B6'],
    dark: ['#1D2633', '#3B0764', '#6D28D9', '#8B5CF6', '#A78BFA'],
    accentLight: '#7C3AED',
    accentDark: '#A78BFA',
    accentSoftLight: 'rgba(124, 58, 237, 0.12)',
    accentSoftDark: 'rgba(167, 139, 250, 0.16)',
    swatch: '#8B5CF6'
  },
  orange: {
    id: 'orange',
    group: 'classic',
    light: ['#EBEDF0', '#FED7AA', '#FB923C', '#EA580C', '#9A3412'],
    dark: ['#1D2633', '#431407', '#9A3412', '#EA580C', '#FB923C'],
    accentLight: '#EA580C',
    accentDark: '#FB923C',
    accentSoftLight: 'rgba(234, 88, 12, 0.12)',
    accentSoftDark: 'rgba(251, 146, 60, 0.16)',
    swatch: '#F97316'
  },
  rose: {
    id: 'rose',
    group: 'classic',
    light: ['#EBEDF0', '#FECDD3', '#FB7185', '#E11D48', '#9F1239'],
    dark: ['#1D2633', '#4C0519', '#9F1239', '#E11D48', '#FB7185'],
    accentLight: '#E11D48',
    accentDark: '#FB7185',
    accentSoftLight: 'rgba(225, 29, 72, 0.12)',
    accentSoftDark: 'rgba(251, 113, 133, 0.16)',
    swatch: '#F43F5E'
  }
};

export const PASTEL_PALETTE_IDS: PaletteId[] = [
  'sage',
  'sky',
  'lavender',
  'peach',
  'blush',
  'mint',
  'teal',
  'indigo',
  'amber',
  'coral',
  'slate'
];
export const VIBRANT_PALETTE_IDS: PaletteId[] = [
  'emerald',
  'cyan',
  'cobalt',
  'electric',
  'violet',
  'magenta',
  'crimson',
  'gold',
  'lime'
];
export const CLASSIC_PALETTE_IDS: PaletteId[] = ['green', 'blue', 'purple', 'orange', 'rose'];
export const PALETTE_IDS: PaletteId[] = [
  ...VIBRANT_PALETTE_IDS,
  ...PASTEL_PALETTE_IDS,
  ...CLASSIC_PALETTE_IDS
];

export function getLevelColor(
  palette: PaletteId,
  level: 0 | 1 | 2 | 3 | 4,
  isDark: boolean
): string {
  const spec = PALETTES[palette] ?? PALETTES.sage;
  return isDark ? spec.dark[level] : spec.light[level];
}

export function getTaskCssVars(palette: PaletteId, isDark: boolean): Record<string, string> {
  const spec = PALETTES[palette] ?? PALETTES.sage;
  const accent = isDark ? spec.accentDark : spec.accentLight;
  const accentSoft = isDark ? spec.accentSoftDark : spec.accentSoftLight;
  return {
    '--accent': accent,
    '--accent-soft': accentSoft,
    '--accent-border': `${accent}55`,
    '--accent-glow': `${accent}2b`
  };
}

const GREEN_FAMILY_PALETTES = new Set<PaletteId>([
  'sage',
  'mint',
  'teal',
  'emerald',
  'green',
  'lime',
  'cyan'
]);

/**
 * Picks a high-contrast accent color for Focus Time visuals so it never blends
 * into the user's primary theme accent (switches to warm amber on green/teal themes).
 */
export function getContrastFocusColor(accentPalette: PaletteId): string {
  return GREEN_FAMILY_PALETTES.has(accentPalette) ? '#f59e0b' : '#10b981';
}
