import type { LineSegment, Point, Rect } from './primitives';
import { A4_LANDSCAPE, type PaperSettings } from './pdfTransform';
import { createSheetScene } from './scene';
import type { BoardTemplate } from './template';

export const CALIBRATION_SPAN_MM = 100;

export interface CalibrationSelector {
  center: Point;
}

export interface CalibrationCell {
  kind: 'main' | 'secret';
  index: number;
  row: number;
  column: number;
  mainPosition: number;
  /** Row-major slot number displayed inside this grid. */
  number: number;
  cell: Rect;
  image: Rect;
  label: Rect;
  selector: CalibrationSelector;
}

export interface CalibrationGrid {
  kind: 'main' | 'secret';
  cells: CalibrationCell[];
  borderSegments: LineSegment[];
  sharedEdges: LineSegment[];
}

export interface CalibrationSpan {
  axis: 'horizontal' | 'vertical';
  start: Point;
  end: Point;
  lengthMm: number;
  label: string;
  labelPosition: Point;
  labelRotation: number;
}

export interface CalibrationScene {
  paper: PaperSettings;
  sheet: Rect;
  main: CalibrationGrid;
  secret: CalibrationGrid;
  referenceLines: LineSegment[];
  spans: {
    horizontal: CalibrationSpan;
    vertical: CalibrationSpan;
  };
}

export function buildCalibrationScene(
  template: BoardTemplate,
): CalibrationScene {
  const scene = createSheetScene(template, 'blue');
  const centerX = template.sheet.width / 2;
  const centerY = template.sheet.height / 2;
  const spanOffset = CALIBRATION_SPAN_MM / 2;
  const horizontalY = 70;
  const verticalX = 7;

  const horizontalSpan: CalibrationSpan = {
    axis: 'horizontal',
    start: { x: centerX - spanOffset, y: horizontalY },
    end: { x: centerX + spanOffset, y: horizontalY },
    lengthMm: CALIBRATION_SPAN_MM,
    label: `${CALIBRATION_SPAN_MM} mm`,
    labelPosition: { x: centerX, y: horizontalY + 3.8 },
    labelRotation: 0,
  };

  const verticalSpan: CalibrationSpan = {
    axis: 'vertical',
    start: { x: verticalX, y: centerY - spanOffset },
    end: { x: verticalX, y: centerY + spanOffset },
    lengthMm: CALIBRATION_SPAN_MM,
    label: `${CALIBRATION_SPAN_MM} mm`,
    labelPosition: { x: verticalX + 4.4, y: centerY },
    labelRotation: 90,
  };

  return {
    paper: A4_LANDSCAPE,
    sheet: { ...scene.sheet },
    main: toCalibrationGrid(
      'main',
      scene.main.cells,
      scene.main.borderSegments,
      scene.main.sharedEdges,
    ),
    secret: toCalibrationGrid(
      'secret',
      scene.secret.cells,
      scene.secret.borderSegments,
      scene.secret.sharedEdges,
    ),
    referenceLines: [
      {
        start: { x: 0, y: centerY },
        end: { x: template.sheet.width, y: centerY },
      },
      {
        start: { x: centerX, y: 0 },
        end: { x: centerX, y: template.sheet.height },
      },
    ],
    spans: {
      horizontal: horizontalSpan,
      vertical: verticalSpan,
    },
  };
}

function toCalibrationGrid(
  kind: 'main' | 'secret',
  cells: ReturnType<typeof createSheetScene>['main']['cells'],
  borderSegments: LineSegment[],
  sharedEdges: LineSegment[],
): CalibrationGrid {
  return {
    kind,
    cells: cells.map((cell) => ({
      kind: cell.kind,
      index: cell.index,
      row: cell.row,
      column: cell.column,
      mainPosition: cell.mainPosition,
      number: cell.index + 1,
      cell: { ...cell.cell },
      image: { ...cell.image },
      label: { ...cell.label },
      selector: {
        center: {
          x: cell.label.x + cell.label.width / 2,
          y: cell.label.y + cell.label.height / 2,
        },
      },
    })),
    borderSegments: borderSegments.map(cloneSegment),
    sharedEdges: sharedEdges.map(cloneSegment),
  };
}

function cloneSegment(segment: LineSegment): LineSegment {
  return {
    start: { ...segment.start },
    end: { ...segment.end },
  };
}
