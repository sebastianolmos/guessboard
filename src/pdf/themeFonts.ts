import {
  THEME_FONT_FACES,
  THEME_FONT_IDS,
  type ThemedFontId,
} from '../domain/printFonts';
import type { MysterySheetThemeDefinition } from '../domain/sheetTheme';

export type ThemeFontAssets = Record<ThemedFontId, Uint8Array>;

export class ThemeFontUnavailableError extends Error {
  readonly fontIds: ThemedFontId[];

  constructor(fontIds: ThemedFontId[] = [...THEME_FONT_IDS], cause?: unknown) {
    super(
      'No se pudieron cargar las fuentes del tema. Reintenta o elige Sin tema.',
    );
    this.name = 'ThemeFontUnavailableError';
    this.fontIds = fontIds;

    if (cause !== undefined) {
      this.cause = cause;
    }
  }
}

export function resolveThemeFontUrl(fontId: ThemedFontId): string {
  const base = import.meta.env.BASE_URL || '/';
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  return `${normalizedBase}fonts/${THEME_FONT_FACES[fontId].file}`;
}

export async function loadThemeFontAssets(
  _theme: MysterySheetThemeDefinition,
  fetchImpl: typeof fetch = fetch,
): Promise<ThemeFontAssets> {
  try {
    const entries = await Promise.all(
      THEME_FONT_IDS.map(async (fontId) => {
        const response = await fetchImpl(resolveThemeFontUrl(fontId));

        if (!response.ok) {
          throw new ThemeFontUnavailableError([fontId]);
        }

        const bytes = new Uint8Array(await response.arrayBuffer());
        return [fontId, bytes] as const;
      }),
    );

    return validateThemeFontAssets(Object.fromEntries(entries));
  } catch (error) {
    if (error instanceof ThemeFontUnavailableError) {
      throw error;
    }

    throw new ThemeFontUnavailableError([...THEME_FONT_IDS], error);
  }
}

export function validateThemeFontAssets(
  assets: Partial<ThemeFontAssets> | null | undefined,
): ThemeFontAssets {
  const missing: ThemedFontId[] = [];
  const validated = {} as ThemeFontAssets;

  for (const fontId of THEME_FONT_IDS) {
    const bytes = assets?.[fontId];

    if (!bytes || bytes.byteLength < 12 || !looksLikeFontBytes(bytes)) {
      missing.push(fontId);
      continue;
    }

    validated[fontId] = bytes;
  }

  if (missing.length > 0) {
    throw new ThemeFontUnavailableError(missing);
  }

  return validated;
}

function looksLikeFontBytes(bytes: Uint8Array): boolean {
  const signature = Array.from(bytes.slice(0, 4));
  return (
    (signature[0] === 0x00 &&
      signature[1] === 0x01 &&
      signature[2] === 0x00 &&
      signature[3] === 0x00) ||
    (signature[0] === 0x4f &&
      signature[1] === 0x54 &&
      signature[2] === 0x54 &&
      signature[3] === 0x4f) ||
    (signature[0] === 0x74 &&
      signature[1] === 0x72 &&
      signature[2] === 0x75 &&
      signature[3] === 0x65)
  );
}
