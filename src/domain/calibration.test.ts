import { describe, expect, it } from 'vitest';
import {
  CALIBRATION_SPAN_MM,
  buildCalibrationScene,
  type CalibrationSpan,
} from './calibration';
import type { Rect } from './primitives';
import { GUESSBOARD_TEMPLATE } from './template';

const EPS = 0.000001;

function expectClose(actual: number, expected: number) {
  expect(Math.abs(actual - expected)).toBeLessThanOrEqual(EPS);
}

function spanLength(span: CalibrationSpan): number {
  return Math.hypot(span.end.x - span.start.x, span.end.y - span.start.y);
}

function expectNoPositiveOverlap(a: Rect, b: Rect) {
  const overlapWidth =
    Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const overlapHeight =
    Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  expect(overlapWidth > EPS && overlapHeight > EPS).toBe(false);
}

describe('calibration scene', () => {
  const scene = buildCalibrationScene(GUESSBOARD_TEMPLATE);

  it('uses an independent A4 landscape page and the physical sheet', () => {
    expect(scene.paper).toEqual({
      width: 297,
      height: 210,
      orientation: 'landscape',
    });
    expect(scene.sheet).toEqual({ x: 0, y: 0, width: 271, height: 192 });
  });

  it('numbers every main and secret cell row-major and places selectors', () => {
    for (const grid of [scene.main, scene.secret]) {
      expect(grid.cells).toHaveLength(24);
      expect(grid.borderSegments.length).toBeGreaterThan(0);
      expect(grid.sharedEdges).toHaveLength(grid.kind === 'secret' ? 22 : 0);

      grid.cells.forEach((cell, index) => {
        expect(cell.kind).toBe(grid.kind);
        expect(cell.index).toBe(index);
        expect(cell.number).toBe(index + 1);
        expect(cell.row).toBe(
          Math.floor(index / (grid.kind === 'main' ? 8 : 12)),
        );
        expect(cell.column).toBe(index % (grid.kind === 'main' ? 8 : 12));
        expectClose(
          cell.selector.center.x,
          cell.label.x + cell.label.width / 2,
        );
        expectClose(
          cell.selector.center.y,
          cell.label.y + cell.label.height / 2,
        );
        const expectedCell =
          grid.kind === 'main' ? mainCell(index).cell : secretCell(index).cell;
        expectClose(cell.cell.x, expectedCell.x);
        expectClose(cell.cell.y, expectedCell.y);
        expectClose(cell.cell.width, expectedCell.width);
        expectClose(cell.cell.height, expectedCell.height);
      });
    }

    expect(scene.main.cells.map((cell) => cell.number)).toEqual(
      Array.from({ length: 24 }, (_, index) => index + 1),
    );
    expect(scene.secret.cells.map((cell) => cell.number)).toEqual(
      Array.from({ length: 24 }, (_, index) => index + 1),
    );
    expect(scene.secret.cells.map((cell) => cell.mainPosition)).toEqual([
      ...GUESSBOARD_TEMPLATE.sides.blue.secretOrder,
    ]);
  });

  it('draws dashed reference lines through the sheet center', () => {
    expect(scene.referenceLines).toHaveLength(2);
    expect(scene.referenceLines[0]).toEqual({
      start: { x: 0, y: 96 },
      end: { x: 271, y: 96 },
    });
    expect(scene.referenceLines[1]).toEqual({
      start: { x: 135.5, y: 0 },
      end: { x: 135.5, y: 192 },
    });
  });

  it('includes horizontal and vertical 100 mm spans with labels', () => {
    const horizontal = scene.spans.horizontal;
    const vertical = scene.spans.vertical;

    expect(horizontal.axis).toBe('horizontal');
    expect(horizontal.label).toBe('100 mm');
    expect(horizontal.labelRotation).toBe(0);
    expect(horizontal.lengthMm).toBe(CALIBRATION_SPAN_MM);
    expect(horizontal.start).toEqual({ x: 85.5, y: 70 });
    expect(horizontal.end).toEqual({ x: 185.5, y: 70 });
    expectClose(spanLength(horizontal), 100);
    expectClose(horizontal.labelPosition.y, 73.8);

    expect(vertical.axis).toBe('vertical');
    expect(vertical.label).toBe('100 mm');
    expect(vertical.labelRotation).toBe(90);
    expect(vertical.lengthMm).toBe(CALIBRATION_SPAN_MM);
    expect(vertical.start).toEqual({ x: 7, y: 46 });
    expect(vertical.end).toEqual({ x: 7, y: 146 });
    expectClose(spanLength(vertical), 100);
    expectClose(vertical.labelPosition.x, 11.4);

    for (const cell of [...scene.main.cells, ...scene.secret.cells]) {
      expectNoPositiveOverlap(
        {
          x: Math.min(horizontal.start.x, horizontal.end.x),
          y: horizontal.start.y,
          width: Math.abs(horizontal.end.x - horizontal.start.x),
          height: 0,
        },
        cell.cell,
      );
      expectNoPositiveOverlap(
        {
          x: vertical.start.x,
          y: Math.min(vertical.start.y, vertical.end.y),
          width: 0,
          height: Math.abs(vertical.end.y - vertical.start.y),
        },
        cell.cell,
      );
    }
  });

  it('is deterministic and requires no session content', () => {
    expect(buildCalibrationScene(GUESSBOARD_TEMPLATE)).toEqual(scene);
  });
});

function mainCell(index: number) {
  const pitch = { x: 31.5, y: 39.35 };
  const row = Math.floor(index / 8);
  const column = index % 8;
  return {
    cell: {
      x: 18 + column * pitch.x,
      y: 78 + row * pitch.y,
      width: 25.5,
      height: 27.9,
    },
  };
}

function secretCell(index: number) {
  const pitch = { x: 20.7, y: 29.85 };
  const row = Math.floor(index / 12);
  const column = index % 12;
  return {
    cell: {
      x: 15.7 + column * pitch.x,
      y: 7.7 + row * pitch.y,
      width: 20.7,
      height: 24.9,
    },
  };
}
