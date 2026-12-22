import type { Point, Rect, Size } from './primitives';

export const POINTS_PER_INCH = 72;
export const MILLIMETERS_PER_INCH = 25.4;

export function mmToPt(mm: number): number {
  return (mm * POINTS_PER_INCH) / MILLIMETERS_PER_INCH;
}

export interface PaperSettings {
  width: number;
  height: number;
  orientation: 'landscape' | 'portrait';
}

export const A4_LANDSCAPE: PaperSettings = {
  width: 297,
  height: 210,
  orientation: 'landscape',
};

export interface PdfRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PdfPoint {
  x: number;
  y: number;
}

export interface PdfTransform {
  paper: PaperSettings;
  sheet: Size;
  offsetX: number;
  offsetY: number;
  toPdfLength(mm: number): number;
  toPdfPoint(point: Point): PdfPoint;
  toPdfRect(rect: Rect): PdfRect;
}

export function createPdfTransform(
  sheet: Size,
  paper: PaperSettings,
): PdfTransform {
  const offsetX = (paper.width - sheet.width) / 2;
  const offsetY = (paper.height - sheet.height) / 2;

  return {
    paper,
    sheet,
    offsetX,
    offsetY,
    toPdfLength(mm) {
      return mmToPt(mm);
    },
    toPdfPoint(point) {
      return {
        x: mmToPt(offsetX + point.x),
        y: mmToPt(paper.height - offsetY - point.y),
      };
    },
    toPdfRect(rect) {
      return {
        x: mmToPt(offsetX + rect.x),
        y: mmToPt(paper.height - offsetY - rect.y - rect.height),
        width: mmToPt(rect.width),
        height: mmToPt(rect.height),
      };
    },
  };
}
