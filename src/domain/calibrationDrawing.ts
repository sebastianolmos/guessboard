import type {
  CalibrationGrid,
  CalibrationScene,
  CalibrationSpan,
} from './calibration';
import type { PdfTransform } from './pdfTransform';
import type { Point, Rect } from './primitives';

export interface RgbColor {
  r: number;
  g: number;
  b: number;
}

export interface CalibrationDrawingStyle {
  sheetBorderThickness: number;
  cellBorderThickness: number;
  guideThickness: number;
  referenceThickness: number;
  referenceDash: readonly number[];
  spanThickness: number;
  spanTickLength: number;
  selectorThickness: number;
  selectorRadius: number;
  cellNumberSize: number;
  spanLabelSize: number;
  colors: {
    ink: RgbColor;
    guide: RgbColor;
    reference: RgbColor;
  };
}

export const CALIBRATION_DRAWING_STYLE: CalibrationDrawingStyle = {
  sheetBorderThickness: 0.2,
  cellBorderThickness: 0.35,
  guideThickness: 0.15,
  referenceThickness: 0.2,
  referenceDash: [2.5, 1.8],
  spanThickness: 0.5,
  spanTickLength: 1.8,
  selectorThickness: 0.2,
  selectorRadius: 1.1,
  cellNumberSize: 4.5,
  spanLabelSize: 3.2,
  colors: {
    ink: { r: 0, g: 0, b: 0 },
    guide: { r: 0.62, g: 0.62, b: 0.62 },
    reference: { r: 0.45, g: 0.45, b: 0.45 },
  },
};

export interface LineDrawingOperation {
  kind: 'line';
  start: Point;
  end: Point;
  thickness: number;
  color: RgbColor;
  dashArray?: number[];
}

export interface RectangleDrawingOperation {
  kind: 'rectangle';
  rect: Rect;
  borderThickness: number;
  borderColor: RgbColor;
  dashArray?: number[];
}

export interface CircleDrawingOperation {
  kind: 'circle';
  center: Point;
  radius: number;
  borderThickness: number;
  borderColor: RgbColor;
}

export interface TextDrawingOperation {
  kind: 'text';
  text: string;
  center: Point;
  size: number;
  color: RgbColor;
  rotation: number;
}

export type CalibrationDrawingOperation =
  | LineDrawingOperation
  | RectangleDrawingOperation
  | CircleDrawingOperation
  | TextDrawingOperation;

export function buildCalibrationDrawing(
  scene: CalibrationScene,
  transform: PdfTransform,
  style: CalibrationDrawingStyle = CALIBRATION_DRAWING_STYLE,
): CalibrationDrawingOperation[] {
  const operations: CalibrationDrawingOperation[] = [];

  operations.push({
    kind: 'rectangle',
    rect: transform.toPdfRect(scene.sheet),
    borderThickness: transform.toPdfLength(style.sheetBorderThickness),
    borderColor: style.colors.ink,
  });

  for (const referenceLine of scene.referenceLines) {
    operations.push({
      kind: 'line',
      start: transform.toPdfPoint(referenceLine.start),
      end: transform.toPdfPoint(referenceLine.end),
      thickness: transform.toPdfLength(style.referenceThickness),
      color: style.colors.reference,
      dashArray: style.referenceDash.map((value) =>
        transform.toPdfLength(value),
      ),
    });
  }

  addGridOperations(operations, scene.main, transform, style);
  addGridOperations(operations, scene.secret, transform, style);
  addSpanOperations(operations, scene.spans.horizontal, transform, style);
  addSpanOperations(operations, scene.spans.vertical, transform, style);

  return operations;
}

function addGridOperations(
  operations: CalibrationDrawingOperation[],
  grid: CalibrationGrid,
  transform: PdfTransform,
  style: CalibrationDrawingStyle,
) {
  for (const segment of grid.borderSegments) {
    operations.push({
      kind: 'line',
      start: transform.toPdfPoint(segment.start),
      end: transform.toPdfPoint(segment.end),
      thickness: transform.toPdfLength(style.cellBorderThickness),
      color: style.colors.ink,
    });
  }

  for (const cell of grid.cells) {
    for (const guide of [cell.image, cell.label]) {
      operations.push({
        kind: 'rectangle',
        rect: transform.toPdfRect(guide),
        borderThickness: transform.toPdfLength(style.guideThickness),
        borderColor: style.colors.guide,
      });
    }

    operations.push({
      kind: 'circle',
      center: transform.toPdfPoint(cell.selector.center),
      radius: transform.toPdfLength(style.selectorRadius),
      borderThickness: transform.toPdfLength(style.selectorThickness),
      borderColor: style.colors.ink,
    });

    operations.push({
      kind: 'text',
      text: String(cell.number),
      center: transform.toPdfPoint(centerOf(cell.image)),
      size: transform.toPdfLength(style.cellNumberSize),
      color: style.colors.ink,
      rotation: 0,
    });
  }
}

function addSpanOperations(
  operations: CalibrationDrawingOperation[],
  span: CalibrationSpan,
  transform: PdfTransform,
  style: CalibrationDrawingStyle,
) {
  operations.push({
    kind: 'line',
    start: transform.toPdfPoint(span.start),
    end: transform.toPdfPoint(span.end),
    thickness: transform.toPdfLength(style.spanThickness),
    color: style.colors.ink,
  });

  const length = Math.hypot(
    span.end.x - span.start.x,
    span.end.y - span.start.y,
  );
  const direction = {
    x: (span.end.x - span.start.x) / length,
    y: (span.end.y - span.start.y) / length,
  };
  const perpendicular = { x: -direction.y, y: direction.x };

  for (const endpoint of [span.start, span.end]) {
    operations.push({
      kind: 'line',
      start: transform.toPdfPoint(
        offsetPoint(endpoint, perpendicular, style.spanTickLength),
      ),
      end: transform.toPdfPoint(
        offsetPoint(endpoint, perpendicular, -style.spanTickLength),
      ),
      thickness: transform.toPdfLength(style.spanThickness),
      color: style.colors.ink,
    });
  }

  operations.push({
    kind: 'text',
    text: span.label,
    center: transform.toPdfPoint(span.labelPosition),
    size: transform.toPdfLength(style.spanLabelSize),
    color: style.colors.ink,
    rotation: span.labelRotation,
  });
}

function centerOf(rect: Rect): Point {
  return {
    x: rect.x + rect.width / 2,
    y: rect.y + rect.height / 2,
  };
}

function offsetPoint(point: Point, direction: Point, distance: number): Point {
  return {
    x: point.x + direction.x * distance,
    y: point.y + direction.y * distance,
  };
}
