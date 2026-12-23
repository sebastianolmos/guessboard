import type { RgbColor } from './calibrationDrawing';
import {
  GUESSBOARD_CROP_TARGETS,
  calculateFraming,
  deriveCropTargets,
  type CropTargets,
} from './crop';
import { deriveGridGeometry } from './geometry';
import {
  LABEL_BASE_FONT_SIZE_PT,
  LABEL_LINE_HEIGHT_EM,
  LABEL_MIN_FONT_SIZE_PT,
  PROVISIONAL_FONT_ASCENDER,
  PROVISIONAL_FONT_DESCENDER,
  evaluateNameFit,
  findMissingGlyphs,
  formatMeasurement,
  layoutCenteredText,
  layoutLabelText,
  measureLabelTextWidthUnits,
  normalizeNameForLabel,
  type LabelFit,
  type LabelShape,
  type LabelTargets,
} from './nameFit';
import type { PdfPoint, PdfRect, PdfTransform } from './pdfTransform';
import {
  getThemedFontFace,
  isThemedFontId,
  measureThemedText,
  type PrintFontId,
} from './printFonts';
import type { LineSegment, Rect, Size } from './primitives';
import type { ReadinessSummary } from './readiness';
import type { SceneCell, SheetScene } from './scene';
import type { CharacterRecord, ImageRecord } from './session';
import {
  GUESSBOARD_TEMPLATE,
  type BoardTemplate,
  type SheetSide,
} from './template';

export const SHEET_EXPORT_SIDES: readonly SheetSide[] = ['blue', 'red'];
export const SHEET_BORDER_THICKNESS_MM = 0.2;
export const SHEET_CELL_BORDER_THICKNESS_MM = 0.35;
export const CUT_MARK_GAP_MM = 1.5;
export const CUT_MARK_LENGTH_MM = 4.5;
export const CUT_MARK_THICKNESS_MM = 0.2;
export const TITLE_BAR_WIDTH_MM = 8;
export const TITLE_BAR_LENGTH_PADDING_MM = 1.2;
export const TITLE_BAR_WIDTH_PADDING_MM = 1;
export const DEFAULT_SHEET_TITLE = 'GuessBoard';
export const DEFAULT_INCLUDE_TITLE_BAR = true;
export const DEFAULT_COLOR_GRID_LINES = true;
export const SHEET_SIDE_COLORS: Record<SheetSide, RgbColor> = {
  blue: { r: 37 / 255, g: 99 / 255, b: 235 / 255 },
  red: { r: 220 / 255, g: 38 / 255, b: 38 / 255 },
};
export const SHEET_TITLE_TEXT_COLOR: RgbColor = { r: 1, g: 1, b: 1 };
export const SHEET_CREDIT_AUTHOR = 'solmos.dev';
export const SHEET_CREDIT_URL = 'https://solmos.dev';
export const CREDIT_FONT_SIZE_PT = 6.5;
export const CREDIT_LINE_WIDTH_MM = 3.6;
export const CREDIT_GRID_GAP_MM = 1.2;
export const CREDIT_LINK_PADDING_PT = 1;

export function createSheetCreditText(
  year: number = new Date().getFullYear(),
): string {
  return `© ${year} · Creado por ${SHEET_CREDIT_AUTHOR}`;
}
const POINTS_PER_MM = 72 / 25.4;
const MM_PER_POINT = 25.4 / 72;

export interface SheetDrawingStyle {
  sheetBorderThickness: number;
  cellBorderThickness: number;
  cutMarkGap: number;
  cutMarkLength: number;
  cutMarkThickness: number;
  colors: {
    ink: RgbColor;
  };
}

export const SHEET_DRAWING_STYLE: SheetDrawingStyle = {
  sheetBorderThickness: SHEET_BORDER_THICKNESS_MM,
  cellBorderThickness: SHEET_CELL_BORDER_THICKNESS_MM,
  cutMarkGap: CUT_MARK_GAP_MM,
  cutMarkLength: CUT_MARK_LENGTH_MM,
  cutMarkThickness: CUT_MARK_THICKNESS_MM,
  colors: {
    ink: { r: 0, g: 0, b: 0 },
  },
};

export interface SheetExportImageTask {
  key: string;
  characterId: string;
  imageId: string;
  shape: LabelShape;
  sourceWidth: number;
  sourceHeight: number;
  cropRect: Rect;
  targetPixels: Size;
  outputPixels: Size;
}

export interface SheetLineOperation {
  kind: 'line';
  start: PdfPoint;
  end: PdfPoint;
  thickness: number;
  color: RgbColor;
}

export interface SheetRectangleOperation {
  kind: 'rectangle';
  rect: PdfRect;
  borderThickness: number;
  borderColor: RgbColor;
  fillColor?: RgbColor;
}

export interface SheetImageOperation {
  kind: 'image';
  key: string;
  characterId: string;
  shape: LabelShape;
  mainPosition: number;
  cellIndex: number;
  rect: PdfRect;
  cropRect: Rect;
  sourceWidth: number;
  sourceHeight: number;
  targetPixels: Size;
  outputPixels: Size;
}

export interface SheetLabelOperation {
  kind: 'label';
  text: string;
  center: PdfPoint;
  size: number;
  color: RgbColor;
  characterId: string;
  shape: LabelShape;
  mainPosition: number;
  cellIndex: number;
}

export interface SheetTitleOperation {
  kind: 'title';
  text: string;
  /** Center of the rotated baseline in PDF coordinates. */
  center: PdfPoint;
  size: number;
  color: RgbColor;
  rotation: number;
  side: SheetSide;
}

export interface SheetCreditOperation {
  kind: 'credit';
  text: string;
  url: string;
  /** Center of the rotated baseline in PDF coordinates. */
  center: PdfPoint;
  size: number;
  color: RgbColor;
  rotation: number;
  linkRect: PdfRect;
}

export type SheetDrawingOperation =
  | SheetLineOperation
  | SheetRectangleOperation
  | SheetImageOperation
  | SheetLabelOperation
  | SheetTitleOperation
  | SheetCreditOperation;

export interface SheetDrawingContent {
  characters: Record<string, CharacterRecord>;
  images: Record<string, ImageRecord>;
  includeCutMarks?: boolean;
  includeTitleBar?: boolean;
  colorGridLines?: boolean;
  title?: string;
  cropTargets?: CropTargets;
  labelTargets?: LabelTargets;
  style?: SheetDrawingStyle;
}

export interface SheetTitleFit {
  raw: string;
  text: string;
  missingGlyphs: string[];
  fits: boolean;
  fontSizePt: number | null;
  shrunk: boolean;
  widthMm: number;
  heightMm: number;
  usableLengthMm: number;
  usableWidthMm: number;
  blocker: string | null;
  /** Set only when evaluated with a themed print face. */
  font?: PrintFontId;
  advanceWidthMm?: number;
}

export interface VerticalTitleLayout {
  centerX: number;
  centerY: number;
  virtualBaselineY: number;
  baselineOffsetMm: number;
  fontSizePt: number;
  fontSizeMm: number;
  ascentMm: number;
  descentMm: number;
  lineHeightMm: number;
}

export class SheetExportNotReadyError extends Error {
  readonly readiness: ReadinessSummary;

  constructor(readiness: ReadinessSummary) {
    super(
      'La lámina final necesita los 24 personajes completos, con imágenes y nombres imprimibles.',
    );
    this.name = 'SheetExportNotReadyError';
    this.readiness = readiness;
  }
}

export class SheetTitleNotReadyError extends Error {
  readonly fit: SheetTitleFit;

  constructor(fit: SheetTitleFit) {
    super(fit.blocker ?? 'El título de la lámina no se puede imprimir.');
    this.name = 'SheetTitleNotReadyError';
    this.fit = fit;
  }
}

export function deriveTitleBarRect(
  template: BoardTemplate = GUESSBOARD_TEMPLATE,
): Rect {
  const secretGeometry = deriveGridGeometry(template.secret, template.sheet);
  const width = TITLE_BAR_WIDTH_MM;
  return {
    x: Math.max(0, (secretGeometry.margins.left - width) / 2),
    y: secretGeometry.margins.top,
    width,
    height: secretGeometry.extent.height,
  };
}

export function deriveSceneTitleBarRect(scene: SheetScene): Rect {
  const geometry = scene.secret.geometry;
  const width = TITLE_BAR_WIDTH_MM;
  return {
    x: Math.max(0, (geometry.margins.left - width) / 2),
    y: geometry.margins.top,
    width,
    height: geometry.extent.height,
  };
}

export function deriveCreditTextRect(
  template: BoardTemplate = GUESSBOARD_TEMPLATE,
): Rect {
  const mainGeometry = deriveGridGeometry(template.main, template.sheet);
  const width = Math.min(
    CREDIT_LINE_WIDTH_MM,
    Math.max(0, mainGeometry.margins.left - CREDIT_GRID_GAP_MM),
  );
  return {
    x: mainGeometry.margins.left - CREDIT_GRID_GAP_MM - width,
    y: mainGeometry.margins.top,
    width,
    height: mainGeometry.extent.height,
  };
}

export function deriveSceneCreditTextRect(scene: SheetScene): Rect {
  const geometry = scene.main.geometry;
  const width = Math.min(
    CREDIT_LINE_WIDTH_MM,
    Math.max(0, geometry.margins.left - CREDIT_GRID_GAP_MM),
  );
  return {
    x: geometry.margins.left - CREDIT_GRID_GAP_MM - width,
    y: geometry.margins.top,
    width,
    height: geometry.extent.height,
  };
}

export const THEMED_TITLE_BASE_FONT_SIZE_PT = 14;

export function evaluateSheetTitle(
  raw: string,
  barRect: Rect = deriveTitleBarRect(),
  font: PrintFontId = 'helvetica',
): SheetTitleFit {
  const text = normalizeNameForLabel(raw);
  const missingGlyphs = findMissingGlyphs(text, font);
  const usableLengthMm = Math.max(
    0,
    barRect.height - TITLE_BAR_LENGTH_PADDING_MM * 2,
  );
  const usableWidthMm = Math.max(
    0,
    barRect.width - TITLE_BAR_WIDTH_PADDING_MM * 2,
  );

  if (text.length === 0) {
    return {
      raw,
      text,
      missingGlyphs,
      fits: false,
      fontSizePt: null,
      shrunk: false,
      widthMm: 0,
      heightMm: 0,
      usableLengthMm,
      usableWidthMm,
      blocker:
        'El título de la lámina está vacío. Escribe un título para la barra.',
    };
  }

  if (missingGlyphs.length > 0) {
    return {
      raw,
      text,
      missingGlyphs,
      fits: false,
      fontSizePt: null,
      shrunk: false,
      widthMm: 0,
      heightMm: 0,
      usableLengthMm,
      usableWidthMm,
      blocker: `El título contiene caracteres que no se pueden imprimir: ${missingGlyphs.join(' ')}.`,
    };
  }

  if (isThemedFontId(font)) {
    return evaluateThemedSheetTitle(
      raw,
      text,
      missingGlyphs,
      font,
      usableLengthMm,
      usableWidthMm,
    );
  }

  const widthUnits = measureLabelTextWidthUnits(text);
  const heightFitPt = (usableWidthMm * POINTS_PER_MM) / LABEL_LINE_HEIGHT_EM;
  const widthFitPt =
    widthUnits > 0
      ? (usableLengthMm * POINTS_PER_MM) / (widthUnits / 1000)
      : Number.POSITIVE_INFINITY;
  const fittedPt = Math.min(LABEL_BASE_FONT_SIZE_PT, widthFitPt, heightFitPt);

  if (fittedPt >= LABEL_MIN_FONT_SIZE_PT) {
    return {
      raw,
      text,
      missingGlyphs,
      fits: true,
      fontSizePt: fittedPt,
      shrunk: fittedPt < LABEL_BASE_FONT_SIZE_PT - 1e-6,
      widthMm: (widthUnits / 1000) * fittedPt * MM_PER_POINT,
      heightMm: LABEL_LINE_HEIGHT_EM * fittedPt * MM_PER_POINT,
      usableLengthMm,
      usableWidthMm,
      blocker: null,
    };
  }

  const widthMm = (widthUnits / 1000) * LABEL_MIN_FONT_SIZE_PT * MM_PER_POINT;
  const heightMm = LABEL_LINE_HEIGHT_EM * LABEL_MIN_FONT_SIZE_PT * MM_PER_POINT;

  return {
    raw,
    text,
    missingGlyphs,
    fits: false,
    fontSizePt: LABEL_MIN_FONT_SIZE_PT,
    shrunk: false,
    widthMm,
    heightMm,
    usableLengthMm,
    usableWidthMm,
    blocker: `El título no cabe en la barra al tamaño mínimo de ${formatMeasurement(LABEL_MIN_FONT_SIZE_PT)} pt: ocupa ${formatMeasurement(widthMm)} × ${formatMeasurement(heightMm)} mm y el espacio útil es ${formatMeasurement(usableLengthMm)} × ${formatMeasurement(usableWidthMm)} mm.`,
  };
}

function evaluateThemedSheetTitle(
  raw: string,
  text: string,
  missingGlyphs: string[],
  font: Exclude<PrintFontId, 'helvetica'>,
  usableLengthMm: number,
  usableWidthMm: number,
): SheetTitleFit {
  const { unitsPerEm } = getThemedFontFace(font).metrics;
  const measurement = measureThemedText(text, font);
  const heightFitPt =
    measurement.spanHeightUnits > 0
      ? (usableWidthMm * POINTS_PER_MM * unitsPerEm) /
        measurement.spanHeightUnits
      : Number.POSITIVE_INFINITY;
  const widthFitPt =
    measurement.requiredWidthUnits > 0
      ? (usableLengthMm * POINTS_PER_MM * unitsPerEm) /
        measurement.requiredWidthUnits
      : Number.POSITIVE_INFINITY;
  const rawFittedPt = Math.min(
    THEMED_TITLE_BASE_FONT_SIZE_PT,
    widthFitPt,
    heightFitPt,
  );
  const fittedPt = Math.floor(rawFittedPt * 10 + 1e-9) / 10;

  if (fittedPt >= LABEL_MIN_FONT_SIZE_PT) {
    return {
      raw,
      text,
      missingGlyphs,
      fits: true,
      fontSizePt: fittedPt,
      shrunk: fittedPt < THEMED_TITLE_BASE_FONT_SIZE_PT - 1e-6,
      widthMm:
        (measurement.requiredWidthUnits / unitsPerEm) * fittedPt * MM_PER_POINT,
      heightMm:
        (measurement.spanHeightUnits / unitsPerEm) * fittedPt * MM_PER_POINT,
      usableLengthMm,
      usableWidthMm,
      blocker: null,
      font,
      advanceWidthMm:
        (measurement.advanceWidthUnits / unitsPerEm) * fittedPt * MM_PER_POINT,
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
    raw,
    text,
    missingGlyphs,
    fits: false,
    fontSizePt: LABEL_MIN_FONT_SIZE_PT,
    shrunk: false,
    widthMm,
    heightMm,
    usableLengthMm,
    usableWidthMm,
    blocker: `El título no cabe en la barra al tamaño mínimo de ${formatMeasurement(LABEL_MIN_FONT_SIZE_PT)} pt: ocupa ${formatMeasurement(widthMm)} × ${formatMeasurement(heightMm)} mm y el espacio útil es ${formatMeasurement(usableLengthMm)} × ${formatMeasurement(usableWidthMm)} mm.`,
    font,
  };
}

export function layoutTitleText(
  barRect: Rect,
  fontSizePt: number,
  font: PrintFontId = 'helvetica',
  text = '',
): VerticalTitleLayout {
  const centerX = barRect.x + barRect.width / 2;
  const centerY = barRect.y + barRect.height / 2;

  if (isThemedFontId(font)) {
    const { unitsPerEm } = getThemedFontFace(font).metrics;
    const measurement = measureThemedText(text, font);
    const fontSizeMm = fontSizePt * MM_PER_POINT;
    const ascentMm = (measurement.spanMaxYUnits / unitsPerEm) * fontSizeMm;
    const descentMm = (measurement.spanMinYUnits / unitsPerEm) * fontSizeMm;
    const baselineOffsetMm = (ascentMm + descentMm) / 2;

    return {
      centerX,
      centerY,
      virtualBaselineY: centerY + baselineOffsetMm,
      baselineOffsetMm,
      fontSizePt,
      fontSizeMm,
      ascentMm,
      descentMm,
      lineHeightMm: ascentMm - descentMm,
    };
  }

  const virtualRect: Rect = {
    x: centerX - barRect.height / 2,
    y: centerY - barRect.width / 2,
    width: barRect.height,
    height: barRect.width,
  };
  const layout = layoutCenteredText(virtualRect, fontSizePt);

  return {
    centerX: layout.centerX,
    centerY,
    virtualBaselineY: layout.baselineY,
    baselineOffsetMm: layout.baselineY - centerY,
    fontSizePt: layout.fontSizePt,
    fontSizeMm: layout.fontSizeMm,
    ascentMm: layout.ascentMm,
    descentMm: layout.descentMm,
    lineHeightMm: layout.lineHeightMm,
  };
}

export function deriveExportPixelSize(
  cropRect: Rect,
  targetPixels: Size,
): Size {
  const targetWidth = Math.max(1, targetPixels.width);
  const targetHeight = Math.max(1, targetPixels.height);

  if (!(cropRect.width > 0) || !(cropRect.height > 0)) {
    return { width: targetWidth, height: targetHeight };
  }

  if (cropRect.width >= targetWidth && cropRect.height >= targetHeight) {
    return { width: targetWidth, height: targetHeight };
  }

  const scale = Math.min(
    1,
    targetWidth / cropRect.width,
    targetHeight / cropRect.height,
  );

  return {
    width: Math.max(1, Math.round(cropRect.width * scale)),
    height: Math.max(1, Math.round(cropRect.height * scale)),
  };
}

export function deriveSheetExportTask(
  character: CharacterRecord,
  image: ImageRecord,
  shape: LabelShape,
  cropTargets: CropTargets,
): SheetExportImageTask {
  const framing = calculateFraming(
    { width: image.width, height: image.height },
    cropTargets,
    { focalPoint: character.focalPoint, zoom: character.zoom },
  );
  const targetPixels = cropTargets[shape].requiredPixels;

  return {
    key: `${character.id}:${shape}`,
    characterId: character.id,
    imageId: image.id,
    shape,
    sourceWidth: image.width,
    sourceHeight: image.height,
    cropRect: { ...framing[shape] },
    targetPixels: { ...targetPixels },
    outputPixels: deriveExportPixelSize(framing[shape], targetPixels),
  };
}

export function collectSheetExportTasks(
  template: BoardTemplate,
  slots: readonly (string | null)[],
  characters: Record<string, CharacterRecord>,
  images: Record<string, ImageRecord>,
): SheetExportImageTask[] {
  const cropTargets = deriveCropTargets(template);
  const seen = new Set<string>();
  const tasks: SheetExportImageTask[] = [];

  for (const characterId of slots) {
    if (!characterId || seen.has(characterId)) {
      continue;
    }

    const character = characters[characterId];
    const image = character ? images[character.imageId] : undefined;

    if (!character || !image) {
      continue;
    }

    seen.add(characterId);

    for (const shape of ['main', 'secret'] as const) {
      tasks.push(deriveSheetExportTask(character, image, shape, cropTargets));
    }
  }

  return tasks;
}

export function buildCutMarkSegments(
  sheet: Size,
  gap: number = CUT_MARK_GAP_MM,
  length: number = CUT_MARK_LENGTH_MM,
): LineSegment[] {
  if (!(length > 0) || !(gap >= 0)) {
    return [];
  }

  const segments: LineSegment[] = [];
  const corners = [
    { x: 0, y: 0, directionX: -1, directionY: -1 },
    { x: sheet.width, y: 0, directionX: 1, directionY: -1 },
    { x: 0, y: sheet.height, directionX: -1, directionY: 1 },
    { x: sheet.width, y: sheet.height, directionX: 1, directionY: 1 },
  ];

  for (const corner of corners) {
    segments.push({
      start: {
        x: corner.x + corner.directionX * gap,
        y: corner.y,
      },
      end: {
        x: corner.x + corner.directionX * (gap + length),
        y: corner.y,
      },
    });
    segments.push({
      start: {
        x: corner.x,
        y: corner.y + corner.directionY * gap,
      },
      end: {
        x: corner.x,
        y: corner.y + corner.directionY * (gap + length),
      },
    });
  }

  return segments;
}

export function buildSheetDrawing(
  scene: SheetScene,
  transform: PdfTransform,
  content: SheetDrawingContent,
): SheetDrawingOperation[] {
  const cropTargets = content.cropTargets ?? GUESSBOARD_CROP_TARGETS;
  const style = content.style ?? SHEET_DRAWING_STYLE;
  const sideColor = SHEET_SIDE_COLORS[scene.side];
  const colorGridLines = content.colorGridLines ?? DEFAULT_COLOR_GRID_LINES;
  const includeTitleBar = content.includeTitleBar ?? DEFAULT_INCLUDE_TITLE_BAR;
  const operations: SheetDrawingOperation[] = [];

  operations.push({
    kind: 'rectangle',
    rect: transform.toPdfRect(scene.sheet),
    borderThickness: transform.toPdfLength(style.sheetBorderThickness),
    borderColor: style.colors.ink,
  });

  addGridCells(
    operations,
    scene.main.cells,
    transform,
    content,
    cropTargets,
    style,
  );
  addGridCells(
    operations,
    scene.secret.cells,
    transform,
    content,
    cropTargets,
    style,
  );

  addGridBorders(
    operations,
    scene,
    transform,
    style,
    colorGridLines ? sideColor : style.colors.ink,
  );

  if (includeTitleBar) {
    const titleBarRect = deriveSceneTitleBarRect(scene);
    const titleFit = evaluateSheetTitle(
      content.title ?? DEFAULT_SHEET_TITLE,
      titleBarRect,
    );

    if (!titleFit.fits || titleFit.fontSizePt === null) {
      throw new SheetTitleNotReadyError(titleFit);
    }

    const titleLayout = layoutTitleText(titleBarRect, titleFit.fontSizePt);
    const baselineCenter = transform.toPdfPoint({
      x: titleLayout.centerX + titleLayout.baselineOffsetMm,
      y: titleLayout.centerY,
    });

    operations.push({
      kind: 'rectangle',
      rect: transform.toPdfRect(titleBarRect),
      borderThickness: 0,
      borderColor: sideColor,
      fillColor: sideColor,
    });
    operations.push({
      kind: 'title',
      text: titleFit.text,
      center: baselineCenter,
      size: titleFit.fontSizePt,
      color: SHEET_TITLE_TEXT_COLOR,
      rotation: 90,
      side: scene.side,
    });
  }

  const creditRect = deriveSceneCreditTextRect(scene);
  const creditText = createSheetCreditText();
  const creditLayout = layoutTitleText(creditRect, CREDIT_FONT_SIZE_PT);
  const creditBaselineCenter = transform.toPdfPoint({
    x: creditLayout.centerX + creditLayout.baselineOffsetMm,
    y: creditLayout.centerY,
  });
  const creditWidthPt =
    (measureLabelTextWidthUnits(creditText) / 1000) * CREDIT_FONT_SIZE_PT;
  const creditAscentPt =
    (PROVISIONAL_FONT_ASCENDER / 1000) * CREDIT_FONT_SIZE_PT;
  const creditDescentPt =
    (Math.abs(PROVISIONAL_FONT_DESCENDER) / 1000) * CREDIT_FONT_SIZE_PT;

  operations.push({
    kind: 'credit',
    text: creditText,
    url: SHEET_CREDIT_URL,
    center: creditBaselineCenter,
    size: CREDIT_FONT_SIZE_PT,
    color: style.colors.ink,
    rotation: 90,
    linkRect: {
      x: creditBaselineCenter.x - creditAscentPt - CREDIT_LINK_PADDING_PT,
      y: creditBaselineCenter.y - creditWidthPt / 2 - CREDIT_LINK_PADDING_PT,
      width: creditAscentPt + creditDescentPt + CREDIT_LINK_PADDING_PT * 2,
      height: creditWidthPt + CREDIT_LINK_PADDING_PT * 2,
    },
  });

  if (content.includeCutMarks) {
    for (const segment of buildCutMarkSegments(
      { width: scene.sheet.width, height: scene.sheet.height },
      style.cutMarkGap,
      style.cutMarkLength,
    )) {
      operations.push({
        kind: 'line',
        start: transform.toPdfPoint(segment.start),
        end: transform.toPdfPoint(segment.end),
        thickness: transform.toPdfLength(style.cutMarkThickness),
        color: style.colors.ink,
      });
    }
  }

  return operations;
}

function addGridCells(
  operations: SheetDrawingOperation[],
  cells: readonly SceneCell[],
  transform: PdfTransform,
  content: SheetDrawingContent,
  cropTargets: CropTargets,
  style: SheetDrawingStyle,
) {
  for (const cell of cells) {
    const character = cell.characterId
      ? content.characters[cell.characterId]
      : undefined;

    if (!character) {
      throw new Error(
        `Missing character for ${cell.kind} position ${cell.mainPosition}.`,
      );
    }

    const image = content.images[character.imageId];

    if (!image) {
      throw new Error(
        `Missing image for character ${character.id} at ${cell.kind} position ${cell.mainPosition}.`,
      );
    }

    const nameFit = evaluateNameFit(character.name, content.labelTargets);
    const labelFit: LabelFit =
      cell.kind === 'main' ? nameFit.main : nameFit.secret;

    if (!labelFit.fits || labelFit.fontSizePt === null) {
      throw new Error(
        `Character ${character.id} has a blocked label at ${cell.kind} position ${cell.mainPosition}.`,
      );
    }

    const task = deriveSheetExportTask(
      character,
      image,
      cell.kind,
      cropTargets,
    );

    operations.push({
      kind: 'image',
      key: task.key,
      characterId: character.id,
      shape: cell.kind,
      mainPosition: cell.mainPosition,
      cellIndex: cell.index,
      rect: transform.toPdfRect(cell.image),
      cropRect: task.cropRect,
      sourceWidth: task.sourceWidth,
      sourceHeight: task.sourceHeight,
      targetPixels: task.targetPixels,
      outputPixels: task.outputPixels,
    });

    const layout = layoutLabelText(labelFit, cell.label);

    if (!layout) {
      throw new Error(
        `Missing label layout for character ${character.id} at ${cell.kind} position ${cell.mainPosition}.`,
      );
    }

    operations.push({
      kind: 'label',
      text: labelFit.text,
      center: transform.toPdfPoint({
        x: layout.centerX,
        y: layout.baselineY,
      }),
      size: labelFit.fontSizePt,
      color: style.colors.ink,
      characterId: character.id,
      shape: cell.kind,
      mainPosition: cell.mainPosition,
      cellIndex: cell.index,
    });
  }
}

function addGridBorders(
  operations: SheetDrawingOperation[],
  scene: SheetScene,
  transform: PdfTransform,
  style: SheetDrawingStyle,
  color: RgbColor,
) {
  for (const segment of [
    ...scene.main.borderSegments,
    ...scene.secret.borderSegments,
  ]) {
    operations.push({
      kind: 'line',
      start: transform.toPdfPoint(segment.start),
      end: transform.toPdfPoint(segment.end),
      thickness: transform.toPdfLength(style.cellBorderThickness),
      color,
    });
  }
}
