import {
  Encodings,
  Font,
  FontNames,
  type EncodingType,
} from '@pdf-lib/standard-fonts';
import type { Rect } from './primitives';
import {
  findMissingThemedGlyphs,
  getThemedFontFace,
  isThemedFontId,
  measureThemedText,
  type PrintFontId,
  type ThemedFontId,
} from './printFonts';
import { GUESSBOARD_TEMPLATE, type BoardTemplate } from './template';

export type LabelShape = 'main' | 'secret';

export interface LabelTarget {
  widthMm: number;
  heightMm: number;
}

export interface LabelTargets {
  main: LabelTarget;
  secret: LabelTarget;
}

export type LabelFitBlockerKind = 'blank' | 'missing-glyphs' | 'overflow';

export interface LabelFitBlocker {
  kind: LabelFitBlockerKind;
  shortMessage: string;
  message: string;
}

export interface LabelFit {
  shape: LabelShape;
  text: string;
  fits: boolean;
  fontSizePt: number | null;
  shrunk: boolean;
  widthMm: number;
  heightMm: number;
  usableWidthMm: number;
  usableHeightMm: number;
  blocker: LabelFitBlocker | null;
  /** Set only for themed print faces; legacy Helvetica fits omit these fields. */
  font?: PrintFontId;
  advanceWidthMm?: number;
  ascentMm?: number;
  descentMm?: number;
}

export interface NameFit {
  raw: string;
  text: string;
  missingGlyphs: string[];
  main: LabelFit;
  secret: LabelFit;
  ready: boolean;
  blockers: string[];
}

export const PROVISIONAL_LABEL_FONT = 'Helvetica';
export const PROVISIONAL_FONT_NOTE =
  'Medición provisional con Helvetica; el tamaño final se comprobará al imprimir.';
export const LABEL_BASE_FONT_SIZE_PT = 10;
export const LABEL_MIN_FONT_SIZE_PT = 7;
export const LABEL_HORIZONTAL_PADDING_MM = 0.5;
export const LABEL_VERTICAL_PADDING_MM = 0.4;

const POINTS_PER_MM = 72 / 25.4;
const MM_PER_POINT = 25.4 / 72;
const labelFont = Font.load(FontNames.Helvetica);
const winAnsi: EncodingType = Encodings.WinAnsi;
const FALLBACK_ASCENDER = 718;
const FALLBACK_DESCENDER = -207;
export const PROVISIONAL_FONT_ASCENDER =
  labelFont.Ascender ?? FALLBACK_ASCENDER;
export const PROVISIONAL_FONT_DESCENDER =
  labelFont.Descender ?? FALLBACK_DESCENDER;
export const LABEL_LINE_HEIGHT_EM =
  (PROVISIONAL_FONT_ASCENDER - PROVISIONAL_FONT_DESCENDER) / 1000;

export interface CenteredTextLayout {
  centerX: number;
  baselineY: number;
  fontSizePt: number;
  fontSizeMm: number;
  ascentMm: number;
  descentMm: number;
  lineHeightMm: number;
}

const SHAPE_DESCRIPTIONS: Record<LabelShape, string> = {
  main: 'principal',
  secret: 'secreta',
};

export function deriveLabelTargets(template: BoardTemplate): LabelTargets {
  return {
    main: {
      widthMm: template.main.label.width,
      heightMm: template.main.label.height,
    },
    secret: {
      widthMm: template.secret.label.width,
      heightMm: template.secret.label.height,
    },
  };
}

export const GUESSBOARD_LABEL_TARGETS = deriveLabelTargets(GUESSBOARD_TEMPLATE);

/**
 * Shared screen/PDF typography model: horizontal centering plus the alphabetic
 * baseline that vertically centers the ascender-to-descender box in a rect.
 * All values use sheet millimeters.
 */
export function layoutCenteredText(
  rect: Rect,
  fontSizePt: number,
): CenteredTextLayout {
  const fontSizeMm = fontSizePt * MM_PER_POINT;
  const ascentMm = (PROVISIONAL_FONT_ASCENDER / 1000) * fontSizeMm;
  const descentMm = (PROVISIONAL_FONT_DESCENDER / 1000) * fontSizeMm;

  return {
    centerX: rect.x + rect.width / 2,
    baselineY: rect.y + rect.height / 2 + (ascentMm + descentMm) / 2,
    fontSizePt,
    fontSizeMm,
    ascentMm,
    descentMm,
    lineHeightMm: LABEL_LINE_HEIGHT_EM * fontSizeMm,
  };
}

export function layoutLabelText(
  fit: LabelFit,
  labelRect: Rect,
): CenteredTextLayout | null {
  if (!fit.fits || fit.fontSizePt === null) {
    return null;
  }

  if (fit.font && isThemedFontId(fit.font)) {
    const fontSizeMm = fit.fontSizePt * MM_PER_POINT;
    const ascentMm = fit.ascentMm ?? 0;
    const descentMm = fit.descentMm ?? 0;
    const centerX = labelRect.x + labelRect.width / 2;
    const centerY = labelRect.y + labelRect.height / 2;

    return {
      centerX,
      baselineY: centerY + (ascentMm + descentMm) / 2,
      fontSizePt: fit.fontSizePt,
      fontSizeMm,
      ascentMm,
      descentMm,
      lineHeightMm: ascentMm - descentMm,
    };
  }

  return layoutCenteredText(labelRect, fit.fontSizePt);
}

export function formatMeasurement(value: number, digits = 1): string {
  return value.toFixed(digits).replace('.', ',');
}

export function normalizeNameForLabel(raw: string): string {
  return raw
    .normalize('NFC')
    .trim()
    .replace(/[\t\n\r]+/g, ' ');
}

export function measureLabelTextWidthUnits(text: string): number {
  let widthUnits = 0;
  let previousGlyphName: string | null = null;

  for (const character of text) {
    const codePoint = character.codePointAt(0);

    if (
      codePoint === undefined ||
      !winAnsi.canEncodeUnicodeCodePoint(codePoint)
    ) {
      continue;
    }

    const { name } = winAnsi.encodeUnicodeCodePoint(codePoint);
    const width = labelFont.getWidthOfGlyph(name) ?? 0;
    const kerning = previousGlyphName
      ? (labelFont.getXAxisKerningForPair(previousGlyphName, name) ?? 0)
      : 0;

    widthUnits += width + kerning;
    previousGlyphName = name;
  }

  return widthUnits;
}

export function findMissingGlyphs(
  text: string,
  font: PrintFontId = 'helvetica',
): string[] {
  if (isThemedFontId(font)) {
    return findMissingThemedGlyphs(text, font);
  }

  const missing: string[] = [];

  for (const character of text) {
    const codePoint = character.codePointAt(0);

    if (
      codePoint === undefined ||
      !winAnsi.canEncodeUnicodeCodePoint(codePoint)
    ) {
      if (!missing.includes(character)) {
        missing.push(character);
      }
    }
  }

  return missing;
}

function createBlocker(
  kind: LabelFitBlockerKind,
  shortMessage: string,
  message: string,
): LabelFitBlocker {
  return { kind, shortMessage, message };
}

function evaluateLabelFit(
  shape: LabelShape,
  text: string,
  missingGlyphs: readonly string[],
  target: LabelTarget,
  font: PrintFontId = 'helvetica',
): LabelFit {
  const usableWidthMm = Math.max(
    0,
    target.widthMm - LABEL_HORIZONTAL_PADDING_MM * 2,
  );
  const usableHeightMm = Math.max(
    0,
    target.heightMm - LABEL_VERTICAL_PADDING_MM * 2,
  );

  if (text.length === 0) {
    return {
      shape,
      text,
      fits: false,
      fontSizePt: null,
      shrunk: false,
      widthMm: 0,
      heightMm: 0,
      usableWidthMm,
      usableHeightMm,
      blocker: createBlocker(
        'blank',
        'Nombre vacío',
        'El nombre está vacío. Escribe un nombre para el personaje.',
      ),
    };
  }

  if (missingGlyphs.length > 0) {
    return {
      shape,
      text,
      fits: false,
      fontSizePt: null,
      shrunk: false,
      widthMm: 0,
      heightMm: 0,
      usableWidthMm,
      usableHeightMm,
      blocker: createBlocker(
        'missing-glyphs',
        'Caracteres no imprimibles',
        `El nombre contiene caracteres que no se pueden imprimir: ${missingGlyphs.join(' ')}.`,
      ),
    };
  }

  if (isThemedFontId(font)) {
    return evaluateThemedLabelFit(
      shape,
      text,
      font,
      usableWidthMm,
      usableHeightMm,
    );
  }

  const widthUnits = measureLabelTextWidthUnits(text);
  const heightFitPt = (usableHeightMm * POINTS_PER_MM) / LABEL_LINE_HEIGHT_EM;
  const widthFitPt =
    widthUnits > 0
      ? (usableWidthMm * POINTS_PER_MM) / (widthUnits / 1000)
      : Number.POSITIVE_INFINITY;
  const fittedPt = Math.min(LABEL_BASE_FONT_SIZE_PT, widthFitPt, heightFitPt);

  if (fittedPt >= LABEL_MIN_FONT_SIZE_PT) {
    return {
      shape,
      text,
      fits: true,
      fontSizePt: fittedPt,
      shrunk: fittedPt < LABEL_BASE_FONT_SIZE_PT - 1e-6,
      widthMm: (widthUnits / 1000) * fittedPt * MM_PER_POINT,
      heightMm: LABEL_LINE_HEIGHT_EM * fittedPt * MM_PER_POINT,
      usableWidthMm,
      usableHeightMm,
      blocker: null,
    };
  }

  const widthMm = (widthUnits / 1000) * LABEL_MIN_FONT_SIZE_PT * MM_PER_POINT;
  const heightMm = LABEL_LINE_HEIGHT_EM * LABEL_MIN_FONT_SIZE_PT * MM_PER_POINT;

  return {
    shape,
    text,
    fits: false,
    fontSizePt: LABEL_MIN_FONT_SIZE_PT,
    shrunk: false,
    widthMm,
    heightMm,
    usableWidthMm,
    usableHeightMm,
    blocker: createBlocker(
      'overflow',
      'No cabe en la etiqueta',
      `No cabe en la etiqueta ${SHAPE_DESCRIPTIONS[shape]} al tamaño mínimo de ${formatMeasurement(LABEL_MIN_FONT_SIZE_PT)} pt: ocupa ${formatMeasurement(widthMm)} × ${formatMeasurement(heightMm)} mm y el espacio útil es ${formatMeasurement(usableWidthMm)} × ${formatMeasurement(usableHeightMm)} mm.`,
    ),
  };
}

function evaluateThemedLabelFit(
  shape: LabelShape,
  text: string,
  font: ThemedFontId,
  usableWidthMm: number,
  usableHeightMm: number,
): LabelFit {
  const face = getThemedFontFace(font);
  const { unitsPerEm } = face.metrics;
  const measurement = measureThemedText(text, font);
  const pointsPerMm = POINTS_PER_MM;
  const widthFitPt =
    measurement.requiredWidthUnits > 0
      ? (usableWidthMm * pointsPerMm * unitsPerEm) /
        measurement.requiredWidthUnits
      : Number.POSITIVE_INFINITY;
  const heightFitPt =
    measurement.spanHeightUnits > 0
      ? (usableHeightMm * pointsPerMm * unitsPerEm) /
        measurement.spanHeightUnits
      : Number.POSITIVE_INFINITY;
  const rawFittedPt = Math.min(
    LABEL_BASE_FONT_SIZE_PT,
    widthFitPt,
    heightFitPt,
  );
  const fittedPt = Math.floor(rawFittedPt * 10 + 1e-9) / 10;

  if (fittedPt >= LABEL_MIN_FONT_SIZE_PT) {
    const widthMm =
      (measurement.requiredWidthUnits / unitsPerEm) * fittedPt * MM_PER_POINT;
    const heightMm =
      (measurement.spanHeightUnits / unitsPerEm) * fittedPt * MM_PER_POINT;

    return {
      shape,
      text,
      fits: true,
      fontSizePt: fittedPt,
      shrunk: fittedPt < LABEL_BASE_FONT_SIZE_PT - 1e-6,
      widthMm,
      heightMm,
      usableWidthMm,
      usableHeightMm,
      blocker: null,
      font,
      advanceWidthMm:
        (measurement.advanceWidthUnits / unitsPerEm) * fittedPt * MM_PER_POINT,
      ascentMm:
        (measurement.spanMaxYUnits / unitsPerEm) * fittedPt * MM_PER_POINT,
      descentMm:
        (measurement.spanMinYUnits / unitsPerEm) * fittedPt * MM_PER_POINT,
    };
  }

  const widthMm =
    (measurement.requiredWidthUnits / unitsPerEm) *
    LABEL_MIN_FONT_SIZE_PT *
    MM_PER_POINT;
  const heightMm =
    (measurement.spanHeightUnits / unitsPerEm) *
    LABEL_MIN_FONT_SIZE_PT *
    MM_PER_POINT;

  return {
    shape,
    text,
    fits: false,
    fontSizePt: LABEL_MIN_FONT_SIZE_PT,
    shrunk: false,
    widthMm,
    heightMm,
    usableWidthMm,
    usableHeightMm,
    blocker: createBlocker(
      'overflow',
      'No cabe en la etiqueta',
      `No cabe en la etiqueta ${SHAPE_DESCRIPTIONS[shape]} al tamaño mínimo de ${formatMeasurement(LABEL_MIN_FONT_SIZE_PT)} pt: ocupa ${formatMeasurement(widthMm)} × ${formatMeasurement(heightMm)} mm y el espacio útil es ${formatMeasurement(usableWidthMm)} × ${formatMeasurement(usableHeightMm)} mm.`,
    ),
    font,
  };
}

export function evaluateNameFit(
  raw: string,
  targets: LabelTargets = GUESSBOARD_LABEL_TARGETS,
  font: PrintFontId = 'helvetica',
): NameFit {
  const text = normalizeNameForLabel(raw);
  const missingGlyphs = findMissingGlyphs(text, font);
  const main = evaluateLabelFit(
    'main',
    text,
    missingGlyphs,
    targets.main,
    font,
  );
  const secret = evaluateLabelFit(
    'secret',
    text,
    missingGlyphs,
    targets.secret,
    font,
  );
  const blockers: string[] = [];

  for (const fit of [main, secret]) {
    if (fit.blocker && !blockers.includes(fit.blocker.message)) {
      blockers.push(fit.blocker.message);
    }
  }

  return {
    raw,
    text,
    missingGlyphs,
    main,
    secret,
    ready:
      text.length > 0 && missingGlyphs.length === 0 && main.fits && secret.fits,
    blockers,
  };
}

/**
 * Short, localized field message used beside inline name fields on cards.
 * Invalid edits stay editable and block export through the shared readiness.
 */
export function getInlineNameIssue(fit: NameFit): string | null {
  if (fit.ready) {
    return null;
  }

  if (fit.missingGlyphs.length > 0) {
    return `Este símbolo no se puede imprimir: ${fit.missingGlyphs.join(' ')}. Prueba otro.`;
  }

  if (
    fit.main.blocker?.kind === 'blank' ||
    fit.secret.blocker?.kind === 'blank'
  ) {
    return 'Escribe un nombre.';
  }

  return 'El nombre es muy largo. Prueba uno más corto.';
}
