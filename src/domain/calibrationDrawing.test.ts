import { describe, expect, it } from 'vitest';
import { buildCalibrationScene } from './calibration';
import {
  CALIBRATION_DRAWING_STYLE,
  buildCalibrationDrawing,
  type CalibrationDrawingOperation,
  type LineDrawingOperation,
  type TextDrawingOperation,
} from './calibrationDrawing';
import { A4_LANDSCAPE, createPdfTransform, mmToPt } from './pdfTransform';
import type { Point } from './primitives';
import { GUESSBOARD_TEMPLATE } from './template';

const EPS = 0.000001;

function expectClose(actual: number, expected: number) {
  expect(Math.abs(actual - expected)).toBeLessThanOrEqual(EPS);
}

function isPointClose(a: Point, b: Point) {
  return Math.abs(a.x - b.x) <= EPS && Math.abs(a.y - b.y) <= EPS;
}

function lineKey(line: LineDrawingOperation): string {
  const a = `${line.start.x.toFixed(3)},${line.start.y.toFixed(3)}`;
  const b = `${line.end.x.toFixed(3)},${line.end.y.toFixed(3)}`;
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

describe('calibration drawing operations', () => {
  const scene = buildCalibrationScene(GUESSBOARD_TEMPLATE);
  const transform = createPdfTransform(GUESSBOARD_TEMPLATE.sheet, A4_LANDSCAPE);
  const operations = buildCalibrationDrawing(scene, transform);

  it('draws the sheet outline at the centered PDF position', () => {
    const sheet = operations.find(
      (operation) =>
        operation.kind === 'rectangle' &&
        operation.rect.width === transform.toPdfLength(271),
    );
    expect(sheet).toBeDefined();
    if (!sheet || sheet.kind !== 'rectangle') {
      throw new Error('Missing sheet rectangle');
    }

    expectClose(sheet.rect.x, mmToPt(13));
    expectClose(sheet.rect.y, mmToPt(9));
    expectClose(sheet.rect.width, mmToPt(271));
    expectClose(sheet.rect.height, mmToPt(192));
    expectClose(
      sheet.borderThickness,
      transform.toPdfLength(CALIBRATION_DRAWING_STYLE.sheetBorderThickness),
    );
  });

  it('draws dashed reference lines distinct from borders', () => {
    const referenceLines = operations.filter(
      (operation): operation is LineDrawingOperation =>
        operation.kind === 'line' &&
        operation.dashArray !== undefined &&
        operation.dashArray.length > 0,
    );
    expect(referenceLines).toHaveLength(2);

    const horizontal = referenceLines.find((line) =>
      isPointClose(line.start, transform.toPdfPoint({ x: 0, y: 96 })),
    );
    const vertical = referenceLines.find((line) =>
      isPointClose(line.start, transform.toPdfPoint({ x: 135.5, y: 0 })),
    );
    expect(horizontal).toBeDefined();
    expect(vertical).toBeDefined();
    expect(
      isPointClose(horizontal!.end, transform.toPdfPoint({ x: 271, y: 96 })),
    ).toBe(true);
    expect(
      isPointClose(vertical!.end, transform.toPdfPoint({ x: 135.5, y: 192 })),
    ).toBe(true);
    expect(horizontal!.thickness).toBeLessThan(
      transform.toPdfLength(CALIBRATION_DRAWING_STYLE.cellBorderThickness),
    );
  });

  it('draws shared secret borders once and uses distinct guide strokes', () => {
    const solidLines = operations.filter(
      (operation): operation is LineDrawingOperation =>
        operation.kind === 'line' && operation.dashArray === undefined,
    );
    const cellBorderThickness = transform.toPdfLength(
      CALIBRATION_DRAWING_STYLE.cellBorderThickness,
    );
    const cellBorderLines = solidLines.filter(
      (line) => Math.abs(line.thickness - cellBorderThickness) <= EPS,
    );

    expect(cellBorderLines).toHaveLength(96 + 74);

    const uniqueKeys = new Set(cellBorderLines.map(lineKey));
    expect(uniqueKeys.size).toBe(cellBorderLines.length);

    for (const shared of scene.secret.sharedEdges) {
      const start = transform.toPdfPoint(shared.start);
      const end = transform.toPdfPoint(shared.end);
      const matches = cellBorderLines.filter(
        (line) =>
          (isPointClose(line.start, start) && isPointClose(line.end, end)) ||
          (isPointClose(line.start, end) && isPointClose(line.end, start)),
      );
      expect(matches).toHaveLength(1);
    }

    const guideRectangles = operations.filter(
      (operation) =>
        operation.kind === 'rectangle' &&
        operation.borderThickness ===
          transform.toPdfLength(CALIBRATION_DRAWING_STYLE.guideThickness),
    );
    expect(guideRectangles).toHaveLength(48 * 2);
    expect(
      transform.toPdfLength(CALIBRATION_DRAWING_STYLE.guideThickness),
    ).toBeLessThan(
      transform.toPdfLength(CALIBRATION_DRAWING_STYLE.cellBorderThickness),
    );
  });

  it('draws numbered cells, selectors and both 100 mm spans', () => {
    const circles = operations.filter(
      (operation) => operation.kind === 'circle',
    );
    expect(circles).toHaveLength(48);
    expectClose(
      circles[0]!.radius,
      transform.toPdfLength(CALIBRATION_DRAWING_STYLE.selectorRadius),
    );
    expect(
      isPointClose(
        circles[0]!.center,
        transform.toPdfPoint(scene.main.cells[0]!.selector.center),
      ),
    ).toBe(true);

    const texts = operations.filter(
      (operation): operation is TextDrawingOperation =>
        operation.kind === 'text',
    );
    expect(texts).toHaveLength(48 + 2);
    expect(texts.filter((text) => text.text === '100 mm')).toHaveLength(2);

    for (let number = 1; number <= 24; number += 1) {
      expect(texts.filter((text) => text.text === String(number))).toHaveLength(
        2,
      );
    }

    const firstNumber = texts.find((text) => text.text === '1');
    expect(firstNumber).toBeDefined();
    expect(
      isPointClose(
        firstNumber!.center,
        transform.toPdfPoint({
          x: scene.main.cells[0]!.image.x + 25.5 / 2,
          y: scene.main.cells[0]!.image.y + 23.2 / 2,
        }),
      ),
    ).toBe(true);

    const solidLines = operations.filter(
      (operation): operation is LineDrawingOperation =>
        operation.kind === 'line' && operation.dashArray === undefined,
    );

    for (const [axis, expectedThickness] of [
      ['horizontal', CALIBRATION_DRAWING_STYLE.spanThickness],
      ['vertical', CALIBRATION_DRAWING_STYLE.spanThickness],
    ] as const) {
      const span = scene.spans[axis];
      const start = transform.toPdfPoint(span.start);
      const end = transform.toPdfPoint(span.end);
      const spanLines = solidLines.filter(
        (line) =>
          isPointClose(line.start, start) &&
          isPointClose(line.end, end) &&
          Math.abs(line.thickness - transform.toPdfLength(expectedThickness)) <=
            EPS,
      );
      expect(spanLines).toHaveLength(1);
      const distance = Math.hypot(
        spanLines[0]!.end.x - spanLines[0]!.start.x,
        spanLines[0]!.end.y - spanLines[0]!.start.y,
      );
      expectClose(distance, transform.toPdfLength(100));
      expect(distance).toBeCloseTo(mmToPt(100), 6);
    }

    const verticalLabel = texts.find(
      (text) => text.text === '100 mm' && text.rotation === 90,
    );
    const horizontalLabel = texts.find(
      (text) => text.text === '100 mm' && text.rotation === 0,
    );
    expect(verticalLabel).toBeDefined();
    expect(horizontalLabel).toBeDefined();
    expect(
      isPointClose(
        horizontalLabel!.center,
        transform.toPdfPoint(scene.spans.horizontal.labelPosition),
      ),
    ).toBe(true);
    expect(
      isPointClose(
        verticalLabel!.center,
        transform.toPdfPoint(scene.spans.vertical.labelPosition),
      ),
    ).toBe(true);
  });

  it('keeps every drawing operation inside the A4 page', () => {
    const pageWidth = transform.toPdfLength(scene.paper.width);
    const pageHeight = transform.toPdfLength(scene.paper.height);

    const checkPoint = (point: Point) => {
      expect(point.x).toBeGreaterThanOrEqual(-EPS);
      expect(point.x).toBeLessThanOrEqual(pageWidth + EPS);
      expect(point.y).toBeGreaterThanOrEqual(-EPS);
      expect(point.y).toBeLessThanOrEqual(pageHeight + EPS);
    };

    for (const operation of operations) {
      assertOperationWithinPage(operation, checkPoint);
    }
  });
});

function assertOperationWithinPage(
  operation: CalibrationDrawingOperation,
  checkPoint: (point: Point) => void,
) {
  if (operation.kind === 'line') {
    checkPoint(operation.start);
    checkPoint(operation.end);
  } else if (operation.kind === 'rectangle') {
    checkPoint({ x: operation.rect.x, y: operation.rect.y });
    checkPoint({
      x: operation.rect.x + operation.rect.width,
      y: operation.rect.y + operation.rect.height,
    });
  } else if (operation.kind === 'circle') {
    checkPoint({
      x: operation.center.x - operation.radius,
      y: operation.center.y - operation.radius,
    });
    checkPoint({
      x: operation.center.x + operation.radius,
      y: operation.center.y + operation.radius,
    });
  } else {
    checkPoint(operation.center);
  }
}
