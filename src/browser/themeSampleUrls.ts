import { getThemeChooserSampleFile } from '../domain/themeChooserSamples';
import type { SheetThemeId } from '../domain/sheetTheme';

export function resolveThemeSampleUrl(id: SheetThemeId): string {
  const base = import.meta.env.BASE_URL || '/';
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  return `${normalizedBase}${getThemeChooserSampleFile(id)}`;
}
