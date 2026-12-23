import type { SheetThemeId } from './sheetTheme';

export interface ThemeChooserSample {
  id: SheetThemeId;
  name: string;
  file: string;
  note: string | null;
}

export const THEME_CHOOSER_SAMPLE_ORDER: readonly SheetThemeId[] = [
  'mystery',
  'explorers',
  'stickers',
  'galaxy',
  'classic',
  'none',
];

export const THEME_CHOOSER_SAMPLES: Record<SheetThemeId, ThemeChooserSample> = {
  mystery: {
    id: 'mystery',
    name: 'Misterio',
    file: 'mystery.svg',
    note: null,
  },
  explorers: {
    id: 'explorers',
    name: 'Exploradores',
    file: 'explorers.svg',
    note: null,
  },
  stickers: {
    id: 'stickers',
    name: 'Stickers',
    file: 'stickers.svg',
    note: null,
  },
  galaxy: {
    id: 'galaxy',
    name: 'Galaxia',
    file: 'galaxy.svg',
    note: null,
  },
  classic: {
    id: 'classic',
    name: 'Clásico',
    file: 'classic.svg',
    note: 'Menos tinta',
  },
  none: {
    id: 'none',
    name: 'Sin tema',
    file: 'none.svg',
    note: 'Diseño original',
  },
};

export function getThemeChooserSampleFile(id: SheetThemeId): string {
  return `theme-samples/${THEME_CHOOSER_SAMPLES[id].file}`;
}
