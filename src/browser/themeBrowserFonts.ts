import { getThemedFontFace, type ThemedFontId } from '../domain/printFonts';
import {
  resolveSheetTheme,
  type SheetThemeSelection,
  type ThemedSheetThemeDefinition,
} from '../domain/sheetTheme';

export interface ThemeBrowserFontFaceRequest {
  fontId: ThemedFontId;
  descriptor: string;
}

export interface BrowserFontSet {
  load(font: string, text?: string): Promise<readonly unknown[]>;
  check(font: string, text?: string): boolean;
}

export class ThemeBrowserFontError extends Error {
  readonly fontIds: ThemedFontId[];

  constructor(
    fontIds: ThemedFontId[],
    cause?: unknown,
    message = 'No se pudieron cargar las fuentes del tema. Reintenta o elige Sin tema.',
  ) {
    super(message);
    this.name = 'ThemeBrowserFontError';
    this.fontIds = fontIds;

    if (cause !== undefined) {
      this.cause = cause;
    }
  }
}

export const THEME_BROWSER_FONT_SAMPLE = 'ÁÉÍÓÚÜÑáéíóúüñgjpq Personaje 24';

function getRequiredFontIds(theme: ThemedSheetThemeDefinition): ThemedFontId[] {
  const ids: ThemedFontId[] = [theme.nameFont, theme.titleFont];
  return ids.filter((fontId, index) => ids.indexOf(fontId) === index);
}

export function getThemeBrowserFontFaces(
  selection: SheetThemeSelection,
): ThemeBrowserFontFaceRequest[] {
  const theme = resolveSheetTheme(selection);

  if (theme.kind === 'legacy') {
    return [];
  }

  return getRequiredFontIds(theme).map((fontId) => {
    const face = getThemedFontFace(fontId);
    const family = /\s/.test(face.cssFamily)
      ? `'${face.cssFamily}'`
      : face.cssFamily;

    return {
      fontId,
      descriptor: `${face.cssStyle === 'italic' ? 'italic ' : ''}${face.cssWeight} 16px ${family}`,
    };
  });
}

export function requiresThemeBrowserFonts(
  selection: SheetThemeSelection,
): boolean {
  return getThemeBrowserFontFaces(selection).length > 0;
}

export function getDefaultBrowserFontSet(): BrowserFontSet | null {
  if (typeof document === 'undefined') {
    return null;
  }

  const fonts = (document as Document & { fonts?: BrowserFontSet }).fonts;

  if (!fonts || typeof fonts.load !== 'function') {
    return null;
  }

  return fonts;
}

export async function loadThemeBrowserFonts(
  selection: SheetThemeSelection,
  fontSet: BrowserFontSet | null = getDefaultBrowserFontSet(),
): Promise<void> {
  const faces = getThemeBrowserFontFaces(selection);

  if (faces.length === 0 || fontSet === null) {
    return;
  }

  const fontIds = faces.map((face) => face.fontId);

  try {
    await Promise.all(
      faces.map(async (face) => {
        const loaded = await fontSet.load(
          face.descriptor,
          THEME_BROWSER_FONT_SAMPLE,
        );

        if (!Array.isArray(loaded) || loaded.length === 0) {
          throw new ThemeBrowserFontError([face.fontId]);
        }

        if (
          typeof fontSet.check === 'function' &&
          !fontSet.check(face.descriptor, THEME_BROWSER_FONT_SAMPLE)
        ) {
          throw new ThemeBrowserFontError([face.fontId]);
        }
      }),
    );
  } catch (error) {
    if (error instanceof ThemeBrowserFontError) {
      throw error;
    }

    throw new ThemeBrowserFontError(fontIds, error);
  }
}
