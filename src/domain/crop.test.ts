import { describe, expect, it } from 'vitest';
import {
  DEFAULT_ZOOM,
  GUESSBOARD_CROP_TARGETS,
  MAX_ZOOM,
  MIN_ZOOM,
  calculateFraming,
  clampFocalPoint,
  clampZoom,
  cropOffsetToFocalPoint,
  deriveCropTargets,
  focalPointToCropOffset,
  getFramingAspect,
} from './crop';
import { GUESSBOARD_TEMPLATE } from './template';

const targets = GUESSBOARD_CROP_TARGETS;
const mainAspect = 25.5 / 23.2;
const secretAspect = 20.7 / 20.2;

function expectInside(
  rect: {
    x: number;
    y: number;
    width: number;
    height: number;
  },
  width: number,
  height: number,
) {
  expect(rect.x).toBeGreaterThanOrEqual(-1e-9);
  expect(rect.y).toBeGreaterThanOrEqual(-1e-9);
  expect(rect.x + rect.width).toBeLessThanOrEqual(width + 1e-9);
  expect(rect.y + rect.height).toBeLessThanOrEqual(height + 1e-9);
}

describe('crop targets and framing geometry', () => {
  it('derives both template aspects and nearest whole 300 DPI pixel targets', () => {
    expect(targets).toEqual(deriveCropTargets(GUESSBOARD_TEMPLATE));
    expect(targets.main.aspect).toBeCloseTo(mainAspect, 12);
    expect(targets.secret.aspect).toBeCloseTo(secretAspect, 12);
    expect(targets.main.widthMm).toBe(25.5);
    expect(targets.main.heightMm).toBe(23.2);
    expect(targets.secret.widthMm).toBe(20.7);
    expect(targets.secret.heightMm).toBe(20.2);
    expect(targets.main.requiredPixels).toEqual({ width: 301, height: 274 });
    expect(targets.secret.requiredPixels).toEqual({ width: 244, height: 239 });
  });

  it('calculates both source rectangles for a landscape image with one centre', () => {
    const source = { width: 1200, height: 800 };
    const framing = calculateFraming(source, targets, {
      focalPoint: { x: 0.5, y: 0.5 },
      zoom: 1,
    });

    expect(framing.aspect).toBeCloseTo(mainAspect, 12);
    expect(framing.main.width).toBeCloseTo(800 * mainAspect, 9);
    expect(framing.main.height).toBeCloseTo(800, 9);
    expect(framing.main.x).toBeCloseTo((1200 - 800 * mainAspect) / 2, 9);
    expect(framing.main.y).toBeCloseTo(0, 9);
    expect(framing.secret.width).toBeCloseTo(800 * secretAspect, 9);
    expect(framing.secret.height).toBeCloseTo(800, 9);
    expect(framing.secret.x).toBeCloseTo((1200 - 800 * secretAspect) / 2, 9);
    expect(framing.secret.y).toBeCloseTo(0, 9);
    expect(framing.main.x + framing.main.width / 2).toBeCloseTo(600, 9);
    expect(framing.main.y + framing.main.height / 2).toBeCloseTo(400, 9);
    expect(framing.secret.x + framing.secret.width / 2).toBeCloseTo(600, 9);
    expect(framing.secret.y + framing.secret.height / 2).toBeCloseTo(400, 9);
    expect(framing.main.width / framing.main.height).toBeCloseTo(mainAspect, 9);
    expect(framing.secret.width / framing.secret.height).toBeCloseTo(
      secretAspect,
      9,
    );
    expectInside(framing.main, source.width, source.height);
    expectInside(framing.secret, source.width, source.height);

    const zoomed = calculateFraming(source, targets, {
      focalPoint: { x: 0.5, y: 0.5 },
      zoom: 2,
    });
    expect(zoomed.main.width).toBeCloseTo(framing.main.width / 2, 9);
    expect(zoomed.main.height).toBeCloseTo(framing.main.height / 2, 9);
    expect(zoomed.secret.width).toBeCloseTo(framing.secret.width / 2, 9);
    expect(zoomed.secret.height).toBeCloseTo(framing.secret.height / 2, 9);
    expect(zoomed.main.x + zoomed.main.width / 2).toBeCloseTo(600, 9);
    expect(zoomed.secret.y + zoomed.secret.height / 2).toBeCloseTo(400, 9);
  });

  it('uses the secret aspect shared with the taller secret crop for a portrait image', () => {
    const source = { width: 600, height: 900 };
    const framing = calculateFraming(source, targets, {
      focalPoint: { x: 0.5, y: 0.5 },
      zoom: 1,
    });

    expect(framing.aspect).toBeCloseTo(secretAspect, 12);
    expect(framing.main.width).toBeCloseTo(600, 9);
    expect(framing.main.height).toBeCloseTo(600 / mainAspect, 9);
    expect(framing.main.x).toBeCloseTo(0, 9);
    expect(framing.main.y).toBeCloseTo((900 - 600 / mainAspect) / 2, 9);
    expect(framing.secret.width).toBeCloseTo(600, 9);
    expect(framing.secret.height).toBeCloseTo(600 / secretAspect, 9);
    expect(framing.secret.x).toBeCloseTo(0, 9);
    expect(framing.secret.y).toBeCloseTo((900 - 600 / secretAspect) / 2, 9);
    expectInside(framing.main, source.width, source.height);
    expectInside(framing.secret, source.width, source.height);
  });

  it('zooms below unit to contain the image with centered white margins', () => {
    const source = { width: 1200, height: 800 };

    expect(DEFAULT_ZOOM).toBe(1);
    expect(MIN_ZOOM).toBeLessThan(1);
    expect(MIN_ZOOM).toBeGreaterThan(0);

    const oneAxisOut = calculateFraming(source, targets, {
      focalPoint: { x: 0, y: 1 },
      zoom: 0.8,
    });

    expect(oneAxisOut.zoom).toBe(0.8);
    expect(oneAxisOut.focalPoint.y).toBeCloseTo(0.5, 12);
    expect(oneAxisOut.main.width).toBeCloseTo((800 * mainAspect) / 0.8, 9);
    expect(oneAxisOut.main.height).toBeCloseTo(1000, 9);
    expect(oneAxisOut.main.y).toBeCloseTo(-100, 9);
    expect(oneAxisOut.main.y + oneAxisOut.main.height / 2).toBeCloseTo(400, 9);
    expect(oneAxisOut.main.x).toBeCloseTo(0, 9);
    expect(oneAxisOut.secret.y).toBeCloseTo(-100, 9);
    expect(oneAxisOut.focalPoint.x).toBeGreaterThan(0);
    expect(oneAxisOut.focalPoint.x).toBeLessThan(0.5);

    const bothAxesOut = calculateFraming(source, targets, {
      focalPoint: { x: 0, y: 1 },
      zoom: 0.5,
    });

    expect(bothAxesOut.focalPoint).toEqual({ x: 0.5, y: 0.5 });
    expect(bothAxesOut.main.width).toBeCloseTo((800 * mainAspect) / 0.5, 9);
    expect(bothAxesOut.main.height).toBeCloseTo(1600, 9);
    expect(bothAxesOut.main.x).toBeLessThan(0);
    expect(bothAxesOut.main.y).toBeLessThan(0);
    expect(bothAxesOut.main.x + bothAxesOut.main.width).toBeGreaterThan(
      source.width,
    );
    expect(bothAxesOut.main.y + bothAxesOut.main.height).toBeGreaterThan(
      source.height,
    );
    expect(bothAxesOut.secret.x).toBeLessThan(0);
    expect(bothAxesOut.secret.y).toBeLessThan(0);
    expect(bothAxesOut.secret.x + bothAxesOut.secret.width).toBeGreaterThan(
      source.width,
    );
    expect(bothAxesOut.secret.y + bothAxesOut.secret.height).toBeGreaterThan(
      source.height,
    );
    expect(bothAxesOut.main.x + bothAxesOut.main.width / 2).toBeCloseTo(600, 9);
    expect(bothAxesOut.main.y + bothAxesOut.main.height / 2).toBeCloseTo(
      400,
      9,
    );

    const lowest = calculateFraming(source, targets, {
      focalPoint: { x: 1, y: 0 },
      zoom: MIN_ZOOM,
    });

    expect(lowest.zoom).toBe(MIN_ZOOM);
    expect(lowest.focalPoint).toEqual({ x: 0.5, y: 0.5 });
    expect(lowest.main.x + lowest.main.width).toBeGreaterThan(source.width);
    expect(lowest.main.y + lowest.main.height).toBeGreaterThan(source.height);
  });

  it('keeps an intermediate source aspect between the two template aspects', () => {
    const source = { width: 1050, height: 1000 };
    const framing = calculateFraming(source, targets, {
      focalPoint: { x: 0.5, y: 0.5 },
      zoom: 1,
    });

    expect(framing.aspect).toBeCloseTo(1.05, 12);
    expect(getFramingAspect(source, targets)).toBeCloseTo(1.05, 12);
    expect(framing.main.width).toBeCloseTo(1050, 9);
    expect(framing.main.height).toBeCloseTo(1050 / mainAspect, 9);
    expect(framing.main.x).toBeCloseTo(0, 9);
    expect(framing.main.y).toBeCloseTo((1000 - 1050 / mainAspect) / 2, 9);
    expect(framing.secret.width).toBeCloseTo(1000 * secretAspect, 9);
    expect(framing.secret.height).toBeCloseTo(1000, 9);
    expect(framing.secret.x).toBeCloseTo((1050 - 1000 * secretAspect) / 2, 9);
    expect(framing.secret.y).toBeCloseTo(0, 9);
    expectInside(framing.main, source.width, source.height);
    expectInside(framing.secret, source.width, source.height);
  });
});

describe('crop clamping', () => {
  it('limits landscape panning by the larger shared half-extents on each axis', () => {
    const source = { width: 1200, height: 800 };
    const atUnit = calculateFraming(source, targets, {
      focalPoint: { x: 0, y: 0 },
      zoom: 1,
    });
    const expectedMinX = (800 * mainAspect) / 2 / 1200;

    expect(atUnit.focalPoint.x).toBeCloseTo(expectedMinX, 12);
    expect(atUnit.focalPoint.y).toBeCloseTo(0.5, 12);
    expect(atUnit.main.x).toBeCloseTo(0, 9);
    expect(atUnit.secret.x).toBeGreaterThan(0);
    expectInside(atUnit.main, source.width, source.height);
    expectInside(atUnit.secret, source.width, source.height);

    const atRight = calculateFraming(source, targets, {
      focalPoint: { x: 1, y: 1 },
      zoom: 1,
    });
    expect(atRight.focalPoint.x).toBeCloseTo(1 - expectedMinX, 12);
    expect(atRight.focalPoint.y).toBeCloseTo(0.5, 12);
    expect(atRight.main.x + atRight.main.width).toBeCloseTo(1200, 9);
    expectInside(atRight.main, source.width, source.height);
    expectInside(atRight.secret, source.width, source.height);

    const zoomed = calculateFraming(source, targets, {
      focalPoint: { x: 0, y: 0 },
      zoom: 2,
    });
    const expectedMinXZoomed = (800 * mainAspect) / 4 / 1200;
    expect(zoomed.focalPoint.x).toBeCloseTo(expectedMinXZoomed, 12);
    expect(zoomed.focalPoint.y).toBeCloseTo(0.25, 12);
    expect(zoomed.main.x).toBeCloseTo(0, 9);
    expect(zoomed.main.y).toBeCloseTo(0, 9);
    expectInside(zoomed.main, source.width, source.height);
    expectInside(zoomed.secret, source.width, source.height);

    const zoomedRight = calculateFraming(source, targets, {
      focalPoint: { x: 1, y: 1 },
      zoom: 2,
    });
    expect(zoomedRight.focalPoint.x).toBeCloseTo(1 - expectedMinXZoomed, 12);
    expect(zoomedRight.focalPoint.y).toBeCloseTo(0.75, 12);
    expect(zoomedRight.main.x + zoomedRight.main.width).toBeCloseTo(1200, 9);
    expect(zoomedRight.main.y + zoomedRight.main.height).toBeCloseTo(800, 9);
    expectInside(zoomedRight.main, source.width, source.height);
    expectInside(zoomedRight.secret, source.width, source.height);
  });

  it('locks the horizontal axis and limits vertical panning for a portrait image', () => {
    const source = { width: 600, height: 900 };
    const atTop = calculateFraming(source, targets, {
      focalPoint: { x: 0, y: 0 },
      zoom: 1,
    });
    const secretHeight = 600 / secretAspect;

    expect(atTop.focalPoint.x).toBeCloseTo(0.5, 12);
    expect(atTop.focalPoint.y).toBeCloseTo(secretHeight / 2 / 900, 12);
    expect(atTop.secret.y).toBeCloseTo(0, 9);
    expect(atTop.main.y).toBeGreaterThan(0);
    expectInside(atTop.main, source.width, source.height);
    expectInside(atTop.secret, source.width, source.height);

    const atBottom = calculateFraming(source, targets, {
      focalPoint: { x: 1, y: 1 },
      zoom: 1,
    });
    expect(atBottom.focalPoint.x).toBeCloseTo(0.5, 12);
    expect(atBottom.focalPoint.y).toBeCloseTo(1 - secretHeight / 2 / 900, 12);
    expect(atBottom.secret.y + atBottom.secret.height).toBeCloseTo(900, 9);
    expectInside(atBottom.main, source.width, source.height);
    expectInside(atBottom.secret, source.width, source.height);
  });

  it('clamps invalid or out-of-range values safely', () => {
    const source = { width: 1200, height: 800 };
    const clamped = clampFocalPoint(
      { width: 600, height: 900 },
      targets,
      { x: Number.NaN, y: 5 },
      1,
    );
    expect(clamped.x).toBe(0.5);
    expect(clamped.y).toBeGreaterThan(0.5);
    expect(clamped.y).toBeLessThanOrEqual(1);
    expect(clampZoom(0)).toBe(1);
    expect(clampZoom(-3)).toBe(1);
    expect(clampZoom(MIN_ZOOM / 2)).toBe(MIN_ZOOM);
    expect(clampZoom(0.5)).toBe(0.5);
    expect(clampZoom(2.5)).toBe(2.5);
    expect(clampZoom(99)).toBe(MAX_ZOOM);
    expect(clampZoom(Number.NaN)).toBe(1);
    expect(clampZoom(Number.POSITIVE_INFINITY)).toBe(1);

    const framing = calculateFraming(source, targets, {
      focalPoint: { x: Number.NaN, y: Number.NaN },
      zoom: 0,
    });
    expect(framing.focalPoint).toEqual({ x: 0.5, y: 0.5 });
    expect(framing.zoom).toBe(1);
  });
});

describe('crop quality thresholds', () => {
  it('warns per shape only when the available crop pixels fall short', () => {
    const source = { width: 600, height: 500 };
    const atUnit = calculateFraming(source, targets, {
      focalPoint: { x: 0.5, y: 0.5 },
      zoom: 1,
    });

    expect(atUnit.quality.main.lowResolution).toBe(false);
    expect(atUnit.quality.secret.lowResolution).toBe(false);

    const atDouble = calculateFraming(source, targets, {
      focalPoint: { x: 0.5, y: 0.5 },
      zoom: 2,
    });
    expect(atDouble.quality.main.available.width).toBeCloseTo(
      (500 * mainAspect) / 2,
      9,
    );
    expect(atDouble.quality.main.available.height).toBeCloseTo(250, 9);
    expect(atDouble.quality.main.required).toEqual({ width: 301, height: 274 });
    expect(atDouble.quality.main.lowResolution).toBe(true);
    expect(atDouble.quality.secret.available.width).toBeCloseTo(
      (500 * secretAspect) / 2,
      9,
    );
    expect(atDouble.quality.secret.available.height).toBeCloseTo(250, 9);
    expect(atDouble.quality.secret.required).toEqual({
      width: 244,
      height: 239,
    });
    expect(atDouble.quality.secret.lowResolution).toBe(false);

    const atTriple = calculateFraming(source, targets, {
      focalPoint: { x: 0.5, y: 0.5 },
      zoom: 3,
    });
    expect(atTriple.quality.main.lowResolution).toBe(true);
    expect(atTriple.quality.secret.lowResolution).toBe(true);
  });

  it('allows zooming out below unit to clear low-resolution warnings', () => {
    const source = { width: 300, height: 200 };
    const atUnit = calculateFraming(source, targets, {
      focalPoint: { x: 0.5, y: 0.5 },
      zoom: 1,
    });

    expect(atUnit.quality.main.lowResolution).toBe(true);
    expect(atUnit.quality.secret.lowResolution).toBe(true);

    const zoomedOut = calculateFraming(source, targets, {
      focalPoint: { x: 0.5, y: 0.5 },
      zoom: 0.5,
    });

    expect(zoomedOut.quality.main.available.width).toBeCloseTo(
      (200 * mainAspect) / 0.5,
      9,
    );
    expect(zoomedOut.quality.main.available.height).toBeCloseTo(400, 9);
    expect(zoomedOut.quality.main.lowResolution).toBe(false);
    expect(zoomedOut.quality.secret.lowResolution).toBe(false);
  });

  it('compares floating crop pixels against nearest whole pixel targets', () => {
    const justShort = calculateFraming({ width: 301, height: 274 }, targets, {
      focalPoint: { x: 0.5, y: 0.5 },
      zoom: 1,
    });
    expect(justShort.quality.main.available.width).toBeCloseTo(301, 9);
    expect(justShort.quality.main.available.height).toBeLessThan(274);
    expect(justShort.quality.main.lowResolution).toBe(true);
    expect(justShort.quality.secret.lowResolution).toBe(false);

    const sufficient = calculateFraming({ width: 302, height: 275 }, targets, {
      focalPoint: { x: 0.5, y: 0.5 },
      zoom: 1,
    });
    expect(sufficient.quality.main.lowResolution).toBe(false);
    expect(sufficient.quality.secret.lowResolution).toBe(false);
  });
});

describe('react-easy-crop coordinate adaptation', () => {
  it('round trips focal fractions through rendered media offsets', () => {
    const renderedMediaSize = { width: 320, height: 240 };
    const focalPoint = { x: 0.25, y: 0.7 };
    const crop = focalPointToCropOffset(focalPoint, 2, renderedMediaSize);

    expect(crop.x).toBeCloseTo(160, 9);
    expect(crop.y).toBeCloseTo(-96, 9);
    const restoredFocal = cropOffsetToFocalPoint(crop, 2, renderedMediaSize);
    expect(restoredFocal.x).toBeCloseTo(focalPoint.x, 12);
    expect(restoredFocal.y).toBeCloseTo(focalPoint.y, 12);

    const secondFocal = { x: 0.4, y: 0.6 };
    const secondCrop = focalPointToCropOffset(secondFocal, 1.5, {
      width: 400,
      height: 300,
    });
    const restored = cropOffsetToFocalPoint(secondCrop, 1.5, {
      width: 400,
      height: 300,
    });
    expect(restored.x).toBeCloseTo(secondFocal.x, 12);
    expect(restored.y).toBeCloseTo(secondFocal.y, 12);
  });

  it('clamps converted focal fractions and handles empty media sizes', () => {
    expect(
      cropOffsetToFocalPoint({ x: -9999, y: 9999 }, 1, {
        width: 300,
        height: 200,
      }),
    ).toEqual({ x: 1, y: 0 });
    expect(
      cropOffsetToFocalPoint({ x: 9999, y: -9999 }, 1, {
        width: 300,
        height: 200,
      }),
    ).toEqual({ x: 0, y: 1 });
    expect(
      focalPointToCropOffset({ x: 0.2, y: 0.8 }, 2, { width: 0, height: 0 }),
    ).toEqual({ x: 0, y: 0 });
    expect(
      cropOffsetToFocalPoint({ x: 50, y: 50 }, 2, { width: 0, height: 0 }),
    ).toEqual({ x: 0.5, y: 0.5 });
  });
});
