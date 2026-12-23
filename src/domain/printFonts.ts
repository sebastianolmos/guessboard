import {
  ATKINSON_HYPERLEGIBLE_BOLD_METRICS,
  BALOO2_EXTRABOLD_METRICS,
  BARLOW_CONDENSED_BLACK_ITALIC_METRICS,
  BARLOW_SEMICONDENSED_BOLD_METRICS,
  FREDOKA_BOLD_METRICS,
  FREDOKA_SEMIBOLD_METRICS,
  LILITA_ONE_METRICS,
  NUNITO_EXTRABOLD_METRICS,
  type ThemedFontGlyphTuple,
  type ThemedFontMetricsData,
} from './themeFontMetrics';

export type PrintFontId =
  | 'helvetica'
  | 'fredoka-semibold'
  | 'fredoka-bold'
  | 'nunito-extrabold'
  | 'baloo2-extrabold'
  | 'lilita-one'
  | 'barlow-condensed-black-italic'
  | 'barlow-semicondensed-bold'
  | 'atkinson-hyperlegible-bold';
export type ThemedFontId = Exclude<PrintFontId, 'helvetica'>;

export interface ThemedFontFace {
  id: ThemedFontId;
  file: string;
  postscriptName: string;
  cssFamily: string;
  cssWeight: number;
  cssStyle: 'normal' | 'italic';
  metrics: ThemedFontMetricsData;
}

export const THEME_FONT_FACES: Record<ThemedFontId, ThemedFontFace> = {
  'fredoka-semibold': {
    id: 'fredoka-semibold',
    file: 'fredoka-semibold.ttf',
    postscriptName: 'Fredoka-SemiBold',
    cssFamily: 'Fredoka',
    cssWeight: 600,
    cssStyle: 'normal',
    metrics: FREDOKA_SEMIBOLD_METRICS,
  },
  'fredoka-bold': {
    id: 'fredoka-bold',
    file: 'fredoka-bold.ttf',
    postscriptName: 'Fredoka-Bold',
    cssFamily: 'Fredoka',
    cssWeight: 700,
    cssStyle: 'normal',
    metrics: FREDOKA_BOLD_METRICS,
  },
  'nunito-extrabold': {
    id: 'nunito-extrabold',
    file: 'nunito-extrabold.ttf',
    postscriptName: 'Nunito-ExtraBold',
    cssFamily: 'Nunito',
    cssWeight: 800,
    cssStyle: 'normal',
    metrics: NUNITO_EXTRABOLD_METRICS,
  },
  'baloo2-extrabold': {
    id: 'baloo2-extrabold',
    file: 'baloo2-extrabold.ttf',
    postscriptName: 'Baloo2-ExtraBold',
    cssFamily: 'Baloo 2',
    cssWeight: 800,
    cssStyle: 'normal',
    metrics: BALOO2_EXTRABOLD_METRICS,
  },
  'lilita-one': {
    id: 'lilita-one',
    file: 'lilita-one.ttf',
    postscriptName: 'LilitaOne',
    cssFamily: 'Lilita One',
    cssWeight: 400,
    cssStyle: 'normal',
    metrics: LILITA_ONE_METRICS,
  },
  'barlow-condensed-black-italic': {
    id: 'barlow-condensed-black-italic',
    file: 'barlow-condensed-black-italic.ttf',
    postscriptName: 'BarlowCondensed-BlackItalic',
    cssFamily: 'Barlow Condensed',
    cssWeight: 900,
    cssStyle: 'italic',
    metrics: BARLOW_CONDENSED_BLACK_ITALIC_METRICS,
  },
  'barlow-semicondensed-bold': {
    id: 'barlow-semicondensed-bold',
    file: 'barlow-semicondensed-bold.ttf',
    postscriptName: 'BarlowSemiCondensed-Bold',
    cssFamily: 'Barlow Semi Condensed',
    cssWeight: 700,
    cssStyle: 'normal',
    metrics: BARLOW_SEMICONDENSED_BOLD_METRICS,
  },
  'atkinson-hyperlegible-bold': {
    id: 'atkinson-hyperlegible-bold',
    file: 'atkinson-hyperlegible-bold.ttf',
    postscriptName: 'AtkinsonHyperlegible-Bold',
    cssFamily: 'Atkinson Hyperlegible',
    cssWeight: 700,
    cssStyle: 'normal',
    metrics: ATKINSON_HYPERLEGIBLE_BOLD_METRICS,
  },
};

export const THEME_FONT_IDS: readonly ThemedFontId[] = [
  'fredoka-semibold',
  'fredoka-bold',
  'nunito-extrabold',
  'baloo2-extrabold',
  'lilita-one',
  'barlow-condensed-black-italic',
  'barlow-semicondensed-bold',
  'atkinson-hyperlegible-bold',
];

/**
 * Reference glyphs from the stage 2 print rules. Their combined ink span is
 * merged with each string's ink extremes so labels and titles keep a stable
 * baseline across strings.
 */
export const THEMED_REFERENCE_SPAN_GLYPHS = 'ÁÉÓÜÑgjpq';

export interface ThemedTextMeasurement {
  font: ThemedFontId;
  unitsPerEm: number;
  /** Untracked advance width in font units. */
  advanceWidthUnits: number;
  leftmostInkUnits: number;
  rightmostInkUnits: number;
  inkMinYUnits: number;
  inkMaxYUnits: number;
  referenceMinYUnits: number;
  referenceMaxYUnits: number;
  spanMinYUnits: number;
  spanMaxYUnits: number;
  /** Horizontal room needed around a centered advance box, including ink overhang. */
  requiredWidthUnits: number;
  spanHeightUnits: number;
}

export function isThemedFontId(font: PrintFontId): font is ThemedFontId {
  return font !== 'helvetica';
}

export function getThemedFontFace(font: ThemedFontId): ThemedFontFace {
  return THEME_FONT_FACES[font];
}

export function getThemedFontCss(font: ThemedFontId): {
  fontFamily: string;
  fontWeight: number;
  fontStyle: 'italic' | undefined;
} {
  const face = getThemedFontFace(font);
  const family = /\s/.test(face.cssFamily)
    ? `'${face.cssFamily}'`
    : face.cssFamily;

  return {
    fontFamily: `${family}, sans-serif`,
    fontWeight: face.cssWeight,
    fontStyle: face.cssStyle === 'italic' ? 'italic' : undefined,
  };
}

export function findMissingThemedGlyphs(
  text: string,
  font: ThemedFontId,
): string[] {
  const { glyphs } = getThemedFontFace(font).metrics;
  const missing: string[] = [];

  for (const character of text) {
    const codePoint = character.codePointAt(0);

    if (codePoint === undefined || glyphs[codePoint] === undefined) {
      if (!missing.includes(character)) {
        missing.push(character);
      }
    }
  }

  return missing;
}

function hasInk(metric: ThemedFontGlyphTuple): metric is ThemedFontGlyphTuple {
  return (
    metric[1] !== 0 || metric[2] !== 0 || metric[3] !== 0 || metric[4] !== 0
  );
}

const referenceSpanCache = new Map<
  ThemedFontId,
  { minY: number; maxY: number }
>();

function getReferenceSpan(font: ThemedFontId): { minY: number; maxY: number } {
  const cached = referenceSpanCache.get(font);

  if (cached) {
    return cached;
  }

  const { glyphs, unitsPerEm } = getThemedFontFace(font).metrics;
  let minY = Number.POSITIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;

  for (const character of THEMED_REFERENCE_SPAN_GLYPHS) {
    const metric = glyphs[character.codePointAt(0) ?? -1];

    if (!metric || !hasInk(metric)) {
      continue;
    }

    minY = Math.min(minY, metric[2]);
    maxY = Math.max(maxY, metric[4]);
  }

  const span = {
    minY: Number.isFinite(minY) ? minY : -unitsPerEm * 0.2,
    maxY: Number.isFinite(maxY) ? maxY : unitsPerEm * 0.8,
  };
  referenceSpanCache.set(font, span);
  return span;
}

export function measureThemedText(
  text: string,
  font: ThemedFontId,
): ThemedTextMeasurement {
  const { glyphs, unitsPerEm } = getThemedFontFace(font).metrics;
  const reference = getReferenceSpan(font);
  let pen = 0;
  let leftmost = Number.POSITIVE_INFINITY;
  let rightmost = Number.NEGATIVE_INFINITY;
  let inkMinY = Number.POSITIVE_INFINITY;
  let inkMaxY = Number.NEGATIVE_INFINITY;

  for (const character of text) {
    const codePoint = character.codePointAt(0);

    if (codePoint === undefined) {
      continue;
    }

    const metric = glyphs[codePoint];

    if (!metric) {
      continue;
    }

    if (hasInk(metric)) {
      leftmost = Math.min(leftmost, pen + metric[1]);
      rightmost = Math.max(rightmost, pen + metric[3]);
      inkMinY = Math.min(inkMinY, metric[2]);
      inkMaxY = Math.max(inkMaxY, metric[4]);
    }

    pen += metric[0];
  }

  const advanceWidthUnits = pen;
  const hasStringInk = Number.isFinite(leftmost) && Number.isFinite(rightmost);
  const resolvedLeft = hasStringInk ? leftmost : 0;
  const resolvedRight = hasStringInk ? rightmost : 0;
  const resolvedInkMinY = hasStringInk ? inkMinY : reference.minY;
  const resolvedInkMaxY = hasStringInk ? inkMaxY : reference.maxY;
  const spanMinY = Math.min(reference.minY, resolvedInkMinY);
  const spanMaxY = Math.max(reference.maxY, resolvedInkMaxY);
  const requiredWidthUnits = Math.max(
    advanceWidthUnits,
    advanceWidthUnits - 2 * resolvedLeft,
    2 * resolvedRight - advanceWidthUnits,
  );

  return {
    font,
    unitsPerEm,
    advanceWidthUnits,
    leftmostInkUnits: resolvedLeft,
    rightmostInkUnits: resolvedRight,
    inkMinYUnits: resolvedInkMinY,
    inkMaxYUnits: resolvedInkMaxY,
    referenceMinYUnits: reference.minY,
    referenceMaxYUnits: reference.maxY,
    spanMinYUnits: spanMinY,
    spanMaxYUnits: spanMaxY,
    requiredWidthUnits,
    spanHeightUnits: spanMaxY - spanMinY,
  };
}
