import { describe, expect, it, vi } from 'vitest';
import {
  CLASICO_SHEET_THEME,
  DEFAULT_SHEET_THEME,
  EXPLORADORES_SHEET_THEME,
  GALAXIA_SHEET_THEME,
  MISTERIO_SHEET_THEME,
  STICKERS_SHEET_THEME,
  THEMED_SHEET_THEMES,
} from '../domain/sheetTheme';
import {
  THEME_BROWSER_FONT_SAMPLE,
  ThemeBrowserFontError,
  getThemeBrowserFontFaces,
  loadThemeBrowserFonts,
  type BrowserFontSet,
} from './themeBrowserFonts';

function createFontSet(): BrowserFontSet & {
  load: ReturnType<typeof vi.fn>;
  check: ReturnType<typeof vi.fn>;
} {
  return {
    load: vi.fn(async () => [{}]),
    check: vi.fn(() => true),
  };
}

describe('theme browser font loading', () => {
  it('requests only the deduplicated local faces for each theme and none for Sin tema', () => {
    const expected: Record<string, string[]> = {
      mystery: ['fredoka-semibold', 'fredoka-bold'],
      explorers: ['nunito-extrabold', 'baloo2-extrabold'],
      stickers: ['fredoka-bold', 'lilita-one'],
      galaxy: ['barlow-semicondensed-bold', 'barlow-condensed-black-italic'],
      classic: ['atkinson-hyperlegible-bold', 'nunito-extrabold'],
    };

    for (const theme of THEMED_SHEET_THEMES) {
      const faces = getThemeBrowserFontFaces({ id: theme.id, revision: 1 });
      expect(faces.map((face) => face.fontId)).toEqual(expected[theme.id]);
      for (const face of faces) {
        expect(face.descriptor).toMatch(/^(?:italic )?\d+ 16px .+$/);
        expect(face.descriptor).toContain('16px');
      }
    }

    expect(getThemeBrowserFontFaces(MISTERIO_SHEET_THEME)).toEqual([
      {
        fontId: 'fredoka-semibold',
        descriptor: '600 16px Fredoka',
      },
      {
        fontId: 'fredoka-bold',
        descriptor: '700 16px Fredoka',
      },
    ]);
    expect(getThemeBrowserFontFaces(EXPLORADORES_SHEET_THEME)).toEqual([
      {
        fontId: 'nunito-extrabold',
        descriptor: '800 16px Nunito',
      },
      {
        fontId: 'baloo2-extrabold',
        descriptor: "800 16px 'Baloo 2'",
      },
    ]);
    expect(getThemeBrowserFontFaces(STICKERS_SHEET_THEME)).toEqual([
      {
        fontId: 'fredoka-bold',
        descriptor: '700 16px Fredoka',
      },
      {
        fontId: 'lilita-one',
        descriptor: "400 16px 'Lilita One'",
      },
    ]);
    expect(getThemeBrowserFontFaces(GALAXIA_SHEET_THEME)).toEqual([
      {
        fontId: 'barlow-semicondensed-bold',
        descriptor: "700 16px 'Barlow Semi Condensed'",
      },
      {
        fontId: 'barlow-condensed-black-italic',
        descriptor: "italic 900 16px 'Barlow Condensed'",
      },
    ]);
    expect(getThemeBrowserFontFaces(CLASICO_SHEET_THEME)).toEqual([
      {
        fontId: 'atkinson-hyperlegible-bold',
        descriptor: "700 16px 'Atkinson Hyperlegible'",
      },
      {
        fontId: 'nunito-extrabold',
        descriptor: '800 16px Nunito',
      },
    ]);
    expect(getThemeBrowserFontFaces(DEFAULT_SHEET_THEME)).toEqual([]);
  });

  it('loads and verifies each required face with the Spanish sample and skips Sin tema', async () => {
    const fontSet = createFontSet();

    await loadThemeBrowserFonts(
      GALAXIA_SHEET_THEME,
      fontSet as unknown as BrowserFontSet,
    );

    expect(fontSet.load).toHaveBeenCalledTimes(2);
    expect(fontSet.load).toHaveBeenCalledWith(
      "700 16px 'Barlow Semi Condensed'",
      THEME_BROWSER_FONT_SAMPLE,
    );
    expect(fontSet.load).toHaveBeenCalledWith(
      "italic 900 16px 'Barlow Condensed'",
      THEME_BROWSER_FONT_SAMPLE,
    );
    expect(fontSet.check).toHaveBeenCalledTimes(2);

    fontSet.load.mockClear();
    fontSet.check.mockClear();
    await loadThemeBrowserFonts(DEFAULT_SHEET_THEME, fontSet);
    expect(fontSet.load).not.toHaveBeenCalled();
    expect(fontSet.check).not.toHaveBeenCalled();
    await expect(
      loadThemeBrowserFonts(EXPLORADORES_SHEET_THEME, null),
    ).resolves.toBeUndefined();
  });

  it('fails when a face does not load and reports the unavailable font ids', async () => {
    const empty = createFontSet();
    empty.load.mockResolvedValue([]);
    await expect(
      loadThemeBrowserFonts(MISTERIO_SHEET_THEME, empty),
    ).rejects.toMatchObject({
      name: 'ThemeBrowserFontError',
      message:
        'No se pudieron cargar las fuentes del tema. Reintenta o elige Sin tema.',
      fontIds: ['fredoka-semibold'],
    });

    const unchecked = createFontSet();
    unchecked.check.mockReturnValue(false);
    await expect(
      loadThemeBrowserFonts(CLASICO_SHEET_THEME, unchecked),
    ).rejects.toBeInstanceOf(ThemeBrowserFontError);

    const rejected = createFontSet();
    rejected.load.mockRejectedValueOnce(new Error('network'));
    await expect(
      loadThemeBrowserFonts(STICKERS_SHEET_THEME, rejected),
    ).rejects.toBeInstanceOf(ThemeBrowserFontError);
  });
});
