import type { RgbColor } from './calibrationDrawing';
import {
  GUESSBOARD_CROP_TARGETS,
  calculateFraming,
  deriveCropTargets,
  type CropTargets,
} from './crop';
import {
  evaluateNameFit,
  layoutLabelText,
  type LabelFit,
  type LabelShape,
  type LabelTargets,
} from './nameFit';
import type { PdfPoint, PdfRect, PdfTransform } from './pdfTransform';
import type { LineSegment, Rect, Size } from './primitives';
import type { ReadinessSummary } from './readiness';
import type { SceneCell, SheetScene } from './scene';
import type { CharacterRecord, ImageRecord } from './session';
import type { BoardTemplate, SheetSide } from './template';

export const SHEET_EXPORT_SIDES: readonly SheetSide[] = ['blue', 'red'];
export const SHEET_BORDER_THICKNESS_MM = 0.2;
export const SHEET_CELL_BORDER_THICKNESS_MM = 0.35;
export const CUT_MARK_GAP_MM = 1.5;
export const CUT_MARK_LENGTH_MM = 4.5;
export const CUT_MARK_THICKNESS_MM = 0.2;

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

export type SheetDrawingOperation =
  | SheetLineOperation
  | SheetRectangleOperation
  | SheetImageOperation
  | SheetLabelOperation;

export interface SheetDrawingContent {
  characters: Record<string, CharacterRecord>;
  images: Record<string, ImageRecord>;
  includeCutMarks?: boolean;
  cropTargets?: CropTargets;
  labelTargets?: LabelTargets;
  style?: SheetDrawingStyle;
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

  addGridBorders(operations, scene, transform, style);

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
      color: style.colors.ink,
    });
  }
}
