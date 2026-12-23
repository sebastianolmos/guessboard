import { readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { THEME_FONT_FACES, type ThemedFontId } from '../domain/printFonts';
import {
  CLASICO_THEME,
  EXPLORADORES_THEME,
  EXPLORADORES_SHEET_THEME,
  GALAXIA_THEME,
  MISTERIO_THEME,
  STICKERS_THEME,
  THEMED_SHEET_THEMES,
  type ThemedSheetThemeDefinition,
} from '../domain/sheetTheme';
import {
  ThemeFontUnavailableError,
  getRequiredThemeFontIds,
  loadThemeFontAssets,
  resolveThemeFontUrl,
  validateThemeFontAssets,
  type ThemeFontAssets,
} from './themeFonts';

const PUBLIC_FONTS = resolve(process.cwd(), 'public/fonts');

function makeFetch(options: { failFile?: string; throwOnFile?: string } = {}) {
  const calls: string[] = [];
  const fetchImpl = (async (input: RequestInfo | URL) => {
    const url = String(input);
    calls.push(url);
    const file = url.split('/').pop() ?? '';

    if (options.throwOnFile === file) {
      throw new Error(`network error for ${file}`);
    }

    if (options.failFile === file) {
      return { ok: false, status: 404 } as Response;
    }

    const bytes = readFileSync(resolve(PUBLIC_FONTS, file));
    return {
      ok: true,
      status: 200,
      async arrayBuffer() {
        return bytes.buffer.slice(
          bytes.byteOffset,
          bytes.byteOffset + bytes.byteLength,
        );
      },
    } as Response;
  }) as typeof fetch;

  return { calls, fetchImpl };
}

function themeFontFiles(theme: ThemedSheetThemeDefinition): string[] {
  return getRequiredThemeFontIds(theme).map(
    (fontId) => THEME_FONT_FACES[fontId].file,
  );
}

const THEME_FONT_EXPECTATIONS: {
  theme: ThemedSheetThemeDefinition;
  fonts: ThemedFontId[];
}[] = [
  {
    theme: MISTERIO_THEME,
    fonts: ['fredoka-semibold', 'fredoka-bold'],
  },
  {
    theme: EXPLORADORES_THEME,
    fonts: ['nunito-extrabold', 'baloo2-extrabold'],
  },
  {
    theme: STICKERS_THEME,
    fonts: ['fredoka-bold', 'lilita-one'],
  },
  {
    theme: GALAXIA_THEME,
    fonts: ['barlow-semicondensed-bold', 'barlow-condensed-black-italic'],
  },
  {
    theme: CLASICO_THEME,
    fonts: ['atkinson-hyperlegible-bold', 'nunito-extrabold'],
  },
];

describe('theme font asset loading', () => {
  it('requests only the selected theme name and title faces', async () => {
    expect(THEME_FONT_EXPECTATIONS.map(({ theme }) => theme)).toEqual([
      ...THEMED_SHEET_THEMES,
    ]);
    expect(EXPLORADORES_SHEET_THEME).toEqual({ id: 'explorers', revision: 1 });

    for (const { theme, fonts } of THEME_FONT_EXPECTATIONS) {
      expect(getRequiredThemeFontIds(theme)).toEqual(fonts);
      const { calls, fetchImpl } = makeFetch();
      const assets = await loadThemeFontAssets(theme, fetchImpl);
      const fontBase = resolveThemeFontUrl('fredoka-bold').replace(
        /fredoka-bold\.ttf$/,
        '',
      );

      expect(calls).toEqual(
        themeFontFiles(theme).map((file) => `${fontBase}${file}`),
      );
      expect(calls).toHaveLength(fonts.length);
      expect(calls.every((url) => url.includes('/fonts/'))).toBe(true);
      expect(Object.keys(assets).sort()).toEqual([...fonts].sort());

      for (const fontId of fonts) {
        const bytes = assets[fontId]!;
        const expected = new Uint8Array(
          readFileSync(resolve(PUBLIC_FONTS, THEME_FONT_FACES[fontId].file)),
        );
        expect(bytes).toEqual(expected);
      }
    }
  });

  it('fails with the missing face when a required download is unavailable', async () => {
    for (const { theme, fonts } of THEME_FONT_EXPECTATIONS) {
      const failingFile = THEME_FONT_FACES[fonts[1]!].file;
      const { fetchImpl } = makeFetch({ failFile: failingFile });

      await expect(loadThemeFontAssets(theme, fetchImpl)).rejects.toMatchObject(
        {
          name: 'ThemeFontUnavailableError',
          fontIds: [fonts[1]!],
        },
      );

      const throwing = makeFetch({ throwOnFile: failingFile });
      await expect(
        loadThemeFontAssets(theme, throwing.fetchImpl),
      ).rejects.toMatchObject({
        name: 'ThemeFontUnavailableError',
        fontIds: fonts,
      });
    }
  });

  it('validates only the faces required by the theme and rejects missing or invalid bytes', () => {
    const allAssets: ThemeFontAssets = {};

    for (const fontId of Object.keys(THEME_FONT_FACES) as ThemedFontId[]) {
      allAssets[fontId] = new Uint8Array(
        readFileSync(resolve(PUBLIC_FONTS, THEME_FONT_FACES[fontId].file)),
      );
    }

    expect(validateThemeFontAssets(allAssets, ['fredoka-semibold'])).toEqual({
      'fredoka-semibold': allAssets['fredoka-semibold'],
    });

    for (const { fonts } of THEME_FONT_EXPECTATIONS) {
      const subset: ThemeFontAssets = {
        [fonts[0]!]: allAssets[fonts[0]!],
        [fonts[1]!]: allAssets[fonts[1]!],
      };
      expect(validateThemeFontAssets(subset, fonts)).toEqual(subset);
      expect(() =>
        validateThemeFontAssets({ [fonts[0]!]: allAssets[fonts[0]!] }, fonts),
      ).toThrow(ThemeFontUnavailableError);
      expect(() =>
        validateThemeFontAssets(
          {
            [fonts[0]!]: allAssets[fonts[0]!],
            [fonts[1]!]: new Uint8Array([
              1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12,
            ]),
          },
          fonts,
        ),
      ).toThrow(ThemeFontUnavailableError);
    }
  });

  it('bundles every pinned print face and its OFL license locally', () => {
    const licenseFiles = [
      'OFL-Fredoka.txt',
      'OFL-Nunito.txt',
      'OFL-Baloo2.txt',
      'OFL-LilitaOne.txt',
      'OFL-BarlowCondensed.txt',
      'OFL-BarlowSemiCondensed.txt',
      'OFL-AtkinsonHyperlegible.txt',
    ];

    for (const face of Object.values(THEME_FONT_FACES)) {
      const filePath = resolve(PUBLIC_FONTS, face.file);
      expect(statSync(filePath).size).toBeGreaterThan(10_000);
      expect(statSync(filePath).size).toBeLessThan(150_000);
    }

    for (const licenseFile of licenseFiles) {
      const text = readFileSync(resolve(PUBLIC_FONTS, licenseFile), 'utf8');
      expect(text).toContain('SIL OPEN FONT LICENSE Version 1.1');
    }
  });
});
