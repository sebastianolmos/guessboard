import { describe, expect, it } from 'vitest';
import { deriveGridGeometry } from './geometry';
import type { LineSegment, Point, Rect } from './primitives';
import { GUESSBOARD_TEMPLATE } from './template';

const EPS = 0.000001;

function expectClose(actual: number, expected: number, tolerance = EPS) {
  expect(Math.abs(actual - expected)).toBeLessThanOrEqual(tolerance);
}

function expectPointClose(actual: Point, expected: Point) {
  expectClose(actual.x, expected.x);
  expectClose(actual.y, expected.y);
}

function expectRectClose(actual: Rect, expected: Rect) {
  expectClose(actual.x, expected.x);
  expectClose(actual.y, expected.y);
  expectClose(actual.width, expected.width);
  expectClose(actual.height, expected.height);
}

function expectNoPositiveOverlap(a: Rect, b: Rect) {
  const overlapWidth =
    Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const overlapHeight =
    Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  expect(overlapWidth > EPS && overlapHeight > EPS).toBe(false);
}

function expectContained(inner: Rect, outer: Rect) {
  expect(inner.x).toBeGreaterThanOrEqual(outer.x - EPS);
  expect(inner.y).toBeGreaterThanOrEqual(outer.y - EPS);
  expect(inner.x + inner.width).toBeLessThanOrEqual(
    outer.x + outer.width + EPS,
  );
  expect(inner.y + inner.height).toBeLessThanOrEqual(
    outer.y + outer.height + EPS,
  );
}

function segmentKey(segment: LineSegment): string {
  const a = `${segment.start.x.toFixed(6)},${segment.start.y.toFixed(6)}`;
  const b = `${segment.end.x.toFixed(6)},${segment.end.y.toFixed(6)}`;
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

describe('physical grid geometry', () => {
  const template = GUESSBOARD_TEMPLATE;
  const main = deriveGridGeometry(template.main, template.sheet);
  const secret = deriveGridGeometry(template.secret, template.sheet);

  it('matches the main regression expectations', () => {
    expect(main.count).toBe(24);
    expect(main.rows).toBe(3);
    expect(main.columns).toBe(8);
    expectPointClose(main.pitch, { x: 31.5, y: 39.35 });
    expectRectClose(
      { x: 0, y: 0, ...main.extent },
      { x: 0, y: 0, width: 246, height: 106.6 },
    );
    expectRectClose(
      {
        x: main.margins.left,
        y: main.margins.top,
        width: main.margins.right,
        height: main.margins.bottom,
      },
      { x: 18, y: 78, width: 7, height: 7.4 },
    );

    const first = main.cells[0];
    const last = main.cells[main.cells.length - 1];
    expect(first).toBeDefined();
    expect(last).toBeDefined();
    expectRectClose(first!.cell, {
      x: 18,
      y: 78,
      width: 25.5,
      height: 27.9,
    });
    expectRectClose(last!.cell, {
      x: 238.5,
      y: 156.7,
      width: 25.5,
      height: 27.9,
    });
    expectRectClose(first!.label, {
      x: 20,
      y: 101.2,
      width: 21.5,
      height: 4.7,
    });
    expectRectClose(last!.label, {
      x: 240.5,
      y: 179.9,
      width: 21.5,
      height: 4.7,
    });
    expectRectClose(first!.image, {
      x: 18,
      y: 78,
      width: 25.5,
      height: 23.2,
    });
    expectRectClose(last!.image, {
      x: 238.5,
      y: 156.7,
      width: 25.5,
      height: 23.2,
    });
    expect(Math.round((25.5 / 23.2) * 10000) / 10000).toBe(1.0991);
    expect(Math.round((25.5 / 25.4) * 300)).toBe(301);
    expect(Math.round((23.2 / 25.4) * 300)).toBe(274);
  });

  it('matches the secret regression expectations', () => {
    expect(secret.count).toBe(24);
    expect(secret.rows).toBe(2);
    expect(secret.columns).toBe(12);
    expectPointClose(secret.pitch, { x: 20.7, y: 29.85 });
    expectRectClose(
      { x: 0, y: 0, ...secret.extent },
      { x: 0, y: 0, width: 248.4, height: 54.75 },
    );
    expectRectClose(
      {
        x: secret.margins.left,
        y: secret.margins.top,
        width: secret.margins.right,
        height: secret.margins.bottom,
      },
      { x: 15.7, y: 7.7, width: 6.9, height: 129.55 },
    );

    const first = secret.cells[0];
    const last = secret.cells[secret.cells.length - 1];
    expect(first).toBeDefined();
    expect(last).toBeDefined();
    expectRectClose(first!.cell, {
      x: 15.7,
      y: 7.7,
      width: 20.7,
      height: 24.9,
    });
    expectRectClose(last!.cell, {
      x: 243.4,
      y: 37.55,
      width: 20.7,
      height: 24.9,
    });
    expectRectClose(first!.label, {
      x: 16.3,
      y: 27.9,
      width: 19.5,
      height: 4.7,
    });
    expectRectClose(last!.label, {
      x: 244,
      y: 57.75,
      width: 19.5,
      height: 4.7,
    });
    expectRectClose(first!.image, {
      x: 15.7,
      y: 7.7,
      width: 20.7,
      height: 20.2,
    });
    expectRectClose(last!.image, {
      x: 243.4,
      y: 37.55,
      width: 20.7,
      height: 20.2,
    });
    expect(Math.round((20.7 / 20.2) * 10000) / 10000).toBe(1.0248);
    expect(Math.round((20.7 / 25.4) * 300)).toBe(244);
    expect(Math.round((20.2 / 25.4) * 300)).toBe(239);
  });

  it('keeps cells, image windows and labels contained and non-overlapping', () => {
    const sheet = { x: 0, y: 0, ...template.sheet };
    const allCells = [...main.cells, ...secret.cells];

    for (const geometry of allCells) {
      expectContained(geometry.cell, sheet);
      expectContained(geometry.image, geometry.cell);
      expectContained(geometry.label, geometry.cell);
      expectNoPositiveOverlap(geometry.image, geometry.label);
    }

    for (let i = 0; i < allCells.length; i += 1) {
      for (let j = i + 1; j < allCells.length; j += 1) {
        expectNoPositiveOverlap(allCells[i]!.cell, allCells[j]!.cell);
      }
    }
  });

  it('derives unique border segments and shared vertical secret borders', () => {
    expect(main.sharedEdges).toHaveLength(0);
    expect(secret.sharedEdges).toHaveLength(22);
    expect(secret.borderSegments).toHaveLength(74);
    expect(main.borderSegments).toHaveLength(96);

    for (const geometry of [main, secret]) {
      const keys = geometry.borderSegments.map(segmentKey);
      expect(new Set(keys).size).toBe(keys.length);
    }

    const secretBorderKeys = new Set(secret.borderSegments.map(segmentKey));
    for (const shared of secret.sharedEdges) {
      expect(shared.start.x).toBeCloseTo(shared.end.x, 9);
      expect(secretBorderKeys.has(segmentKey(shared))).toBe(true);
    }

    const sharedIndices = secret.cells.map((cell) => ({
      row: cell.row,
      column: cell.column,
    }));
    expect(sharedIndices[0]).toEqual({ row: 0, column: 0 });
    expect(sharedIndices[23]).toEqual({ row: 1, column: 11 });
  });

  it('uses only template inputs as runtime configuration', () => {
    const expected = deriveGridGeometry(template.main, template.sheet);
    const repeated = deriveGridGeometry(
      {
        rows: template.main.rows,
        columns: template.main.columns,
        origin: { ...template.main.origin },
        cell: { ...template.main.cell },
        gap: { ...template.main.gap },
        label: { ...template.main.label },
      },
      { ...template.sheet },
    );

    expect(repeated).toEqual(expected);
    expect('pitch' in GUESSBOARD_TEMPLATE.main).toBe(false);
  });
});
