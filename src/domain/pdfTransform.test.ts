import { describe, expect, it } from 'vitest';
import { A4_LANDSCAPE, createPdfTransform, mmToPt } from './pdfTransform';
import { GUESSBOARD_TEMPLATE } from './template';

const EPS = 0.000001;

function expectClose(actual: number, expected: number) {
  expect(Math.abs(actual - expected)).toBeLessThanOrEqual(EPS);
}

describe('PDF transform', () => {
  const transform = createPdfTransform(GUESSBOARD_TEMPLATE.sheet, A4_LANDSCAPE);

  it('converts millimeters to points and sizes A4 landscape', () => {
    expectClose(mmToPt(25.4), 72);
    expectClose(mmToPt(1), 72 / 25.4);
    expectClose(transform.toPdfLength(297), 297 * (72 / 25.4));
    expectClose(transform.toPdfLength(210), 210 * (72 / 25.4));
    expectClose(transform.toPdfLength(100), 100 * (72 / 25.4));
    expectClose(mmToPt(297), 841.8897637795276);
    expectClose(mmToPt(210), 595.2755905511812);
  });

  it('centers the sheet with offsets derived once', () => {
    expectClose(transform.offsetX, 13);
    expectClose(transform.offsetY, 9);
    expect(transform.offsetX).toBe(13);
    expect(transform.offsetY).toBe(9);

    const sheet = transform.toPdfRect({
      x: 0,
      y: 0,
      width: 271,
      height: 192,
    });
    expectClose(sheet.x, mmToPt(13));
    expectClose(sheet.y, mmToPt(9));
    expectClose(sheet.width, mmToPt(271));
    expectClose(sheet.height, mmToPt(192));
  });

  it('transforms top and bottom rectangles including height exactly once', () => {
    const firstMain = transform.toPdfRect({
      x: 18,
      y: 78,
      width: 25.5,
      height: 27.9,
    });
    expectClose(firstMain.x, mmToPt(13 + 18));
    expectClose(firstMain.y, mmToPt(210 - 9 - 78 - 27.9));
    expectClose(firstMain.width, mmToPt(25.5));
    expectClose(firstMain.height, mmToPt(27.9));
    expectClose(firstMain.x, mmToPt(31));
    expectClose(firstMain.y, mmToPt(95.1));

    const lastMain = transform.toPdfRect({
      x: 238.5,
      y: 156.7,
      width: 25.5,
      height: 27.9,
    });
    expectClose(lastMain.x, mmToPt(251.5));
    expectClose(lastMain.y, mmToPt(16.4));
    expectClose(lastMain.y + lastMain.height, mmToPt(44.3));

    const firstSecret = transform.toPdfRect({
      x: 15.7,
      y: 7.7,
      width: 20.7,
      height: 24.9,
    });
    expectClose(firstSecret.x, mmToPt(28.7));
    expectClose(firstSecret.y, mmToPt(210 - 9 - 7.7 - 24.9));
    expectClose(firstSecret.width, mmToPt(20.7));
    expectClose(firstSecret.height, mmToPt(24.9));
  });

  it('transforms points with the sheet top-left at the centered origin', () => {
    const topLeft = transform.toPdfPoint({ x: 0, y: 0 });
    expectClose(topLeft.x, mmToPt(13));
    expectClose(topLeft.y, mmToPt(201));

    const bottomRight = transform.toPdfPoint({ x: 271, y: 192 });
    expectClose(bottomRight.x, mmToPt(284));
    expectClose(bottomRight.y, mmToPt(9));

    const center = transform.toPdfPoint({ x: 135.5, y: 96 });
    expectClose(center.x, mmToPt(148.5));
    expectClose(center.y, mmToPt(105));
  });
});
