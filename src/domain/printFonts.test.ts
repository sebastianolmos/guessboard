import { describe, expect, it } from 'vitest';
import {
  THEME_FONT_FACES,
  THEME_FONT_IDS,
  THEMED_REFERENCE_SPAN_GLYPHS,
  findMissingThemedGlyphs,
  getThemedFontCss,
  getThemedFontFace,
  isThemedFontId,
  measureThemedText,
  type ThemedFontId,
} from './printFonts';

const EXPECTED_FACES: Record<
  ThemedFontId,
  {
    file: string;
    postscriptName: string;
    cssFamily: string;
    cssWeight: number;
    cssStyle: 'normal' | 'italic';
  }
> = {
  'fredoka-semibold': {
    file: 'fredoka-semibold.ttf',
    postscriptName: 'Fredoka-SemiBold',
    cssFamily: 'Fredoka',
    cssWeight: 600,
    cssStyle: 'normal',
  },
  'fredoka-bold': {
    file: 'fredoka-bold.ttf',
    postscriptName: 'Fredoka-Bold',
    cssFamily: 'Fredoka',
    cssWeight: 700,
    cssStyle: 'normal',
  },
  'nunito-extrabold': {
    file: 'nunito-extrabold.ttf',
    postscriptName: 'Nunito-ExtraBold',
    cssFamily: 'Nunito',
    cssWeight: 800,
    cssStyle: 'normal',
  },
  'baloo2-extrabold': {
    file: 'baloo2-extrabold.ttf',
    postscriptName: 'Baloo2-ExtraBold',
    cssFamily: 'Baloo 2',
    cssWeight: 800,
    cssStyle: 'normal',
  },
  'lilita-one': {
    file: 'lilita-one.ttf',
    postscriptName: 'LilitaOne',
    cssFamily: 'Lilita One',
    cssWeight: 400,
    cssStyle: 'normal',
  },
  'barlow-condensed-black-italic': {
    file: 'barlow-condensed-black-italic.ttf',
    postscriptName: 'BarlowCondensed-BlackItalic',
    cssFamily: 'Barlow Condensed',
    cssWeight: 900,
    cssStyle: 'italic',
  },
  'barlow-semicondensed-bold': {
    file: 'barlow-semicondensed-bold.ttf',
    postscriptName: 'BarlowSemiCondensed-Bold',
    cssFamily: 'Barlow Semi Condensed',
    cssWeight: 700,
    cssStyle: 'normal',
  },
  'atkinson-hyperlegible-bold': {
    file: 'atkinson-hyperlegible-bold.ttf',
    postscriptName: 'AtkinsonHyperlegible-Bold',
    cssFamily: 'Atkinson Hyperlegible',
    cssWeight: 700,
    cssStyle: 'normal',
  },
};

describe('themed print fonts', () => {
  it('pins all eight local faces with weights, styles and complete Spanish coverage', () => {
    expect(THEME_FONT_IDS).toHaveLength(8);
    expect(Object.keys(THEME_FONT_FACES)).toEqual([...THEME_FONT_IDS]);

    for (const fontId of THEME_FONT_IDS) {
      const face = getThemedFontFace(fontId);
      expect(face).toMatchObject({ id: fontId, ...EXPECTED_FACES[fontId] });
      expect(face.metrics.unitsPerEm).toBe(1000);
      expect(Object.keys(face.metrics.glyphs).length).toBeGreaterThan(200);
      expect(isThemedFontId(fontId)).toBe(true);
      expect(
        findMissingThemedGlyphs(
          `ÁÉÍÓÚÜÑáéíóúüñ · ${THEMED_REFERENCE_SPAN_GLYPHS}`,
          fontId,
        ),
      ).toEqual([]);
      expect(findMissingThemedGlyphs('Ana 😀', fontId)).toEqual(['😀']);
    }

    expect(isThemedFontId('helvetica')).toBe(false);
  });

  it('maps theme faces to CSS families, weights and title italics', () => {
    expect(getThemedFontCss('fredoka-semibold')).toEqual({
      fontFamily: 'Fredoka, sans-serif',
      fontWeight: 600,
      fontStyle: undefined,
    });
    expect(getThemedFontCss('nunito-extrabold')).toEqual({
      fontFamily: 'Nunito, sans-serif',
      fontWeight: 800,
      fontStyle: undefined,
    });
    expect(getThemedFontCss('baloo2-extrabold').fontFamily).toBe(
      "'Baloo 2', sans-serif",
    );
    expect(getThemedFontCss('lilita-one').fontFamily).toBe(
      "'Lilita One', sans-serif",
    );
    expect(getThemedFontCss('barlow-condensed-black-italic')).toEqual({
      fontFamily: "'Barlow Condensed', sans-serif",
      fontWeight: 900,
      fontStyle: 'italic',
    });
    expect(getThemedFontCss('barlow-semicondensed-bold').fontFamily).toBe(
      "'Barlow Semi Condensed', sans-serif",
    );
    expect(getThemedFontCss('atkinson-hyperlegible-bold').fontFamily).toBe(
      "'Atkinson Hyperlegible', sans-serif",
    );
  });

  it('measures advances, ink overhang and a stable vertical reference span', () => {
    for (const fontId of THEME_FONT_IDS) {
      const measurement = measureThemedText('José Peña', fontId);
      const luna = measureThemedText('Luna', fontId);
      expect(measurement.unitsPerEm).toBe(1000);
      expect(measurement.advanceWidthUnits).toBeGreaterThan(0);
      expect(measurement.requiredWidthUnits).toBeGreaterThanOrEqual(
        measurement.advanceWidthUnits,
      );
      expect(measurement.spanHeightUnits).toBeGreaterThan(0);
      expect(measurement.spanMinYUnits).toBeLessThanOrEqual(
        measurement.inkMinYUnits,
      );
      expect(measurement.spanMaxYUnits).toBeGreaterThanOrEqual(
        measurement.inkMaxYUnits,
      );
      expect(luna.spanMinYUnits).toBe(measurement.spanMinYUnits);
      expect(luna.spanMaxYUnits).toBe(measurement.spanMaxYUnits);
    }
  });
});
