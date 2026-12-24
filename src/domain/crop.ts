import { deriveGridGeometry } from './geometry';
import type { Point, Rect, Size } from './primitives';
import type { FocalPoint } from './session';
import { GUESSBOARD_TEMPLATE, type BoardTemplate } from './template';

export const TARGET_DPI = 300;
/** Below 1 the frame is larger than the image and shows the provisional white background. */
export const MIN_ZOOM = 0.2;
export const MAX_ZOOM = 4.5;
export const ZOOM_STEP = 0.1;
export const DEFAULT_FOCAL_POINT: FocalPoint = { x: 0.5, y: 0.5 };
export const DEFAULT_ZOOM = 1;

export interface CropTarget {
  aspect: number;
  widthMm: number;
  heightMm: number;
  requiredPixels: Size;
}

export interface CropTargets {
  main: CropTarget;
  secret: CropTarget;
}

export interface Framing {
  focalPoint: FocalPoint;
  zoom: number;
}

export interface CropQualityItem {
  available: Size;
  required: Size;
  lowResolution: boolean;
}

export interface CropQuality {
  main: CropQualityItem;
  secret: CropQualityItem;
}

export interface FramingResult extends Framing {
  aspect: number;
  main: Rect;
  secret: Rect;
  quality: CropQuality;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function safeFraction(value: number): number {
  if (!Number.isFinite(value)) {
    return 0.5;
  }

  return clamp(value, 0, 1);
}

function toCropTarget(image: Rect): CropTarget {
  return {
    aspect: image.width / image.height,
    widthMm: image.width,
    heightMm: image.height,
    requiredPixels: {
      width: Math.max(1, Math.round((image.width * TARGET_DPI) / 25.4)),
      height: Math.max(1, Math.round((image.height * TARGET_DPI) / 25.4)),
    },
  };
}

export function deriveCropTargets(template: BoardTemplate): CropTargets {
  const mainGeometry = deriveGridGeometry(template.main, template.sheet);
  const secretGeometry = deriveGridGeometry(template.secret, template.sheet);
  const mainImage = mainGeometry.cells[0]?.image;
  const secretImage = secretGeometry.cells[0]?.image;

  if (!mainImage || !secretImage) {
    throw new Error('The board template must define main and secret cells.');
  }

  return {
    main: toCropTarget(mainImage),
    secret: toCropTarget(secretImage),
  };
}

export const GUESSBOARD_CROP_TARGETS = deriveCropTargets(GUESSBOARD_TEMPLATE);

export function clampZoom(zoom: number): number {
  if (!Number.isFinite(zoom) || zoom <= 0) {
    return DEFAULT_ZOOM;
  }

  return clamp(zoom, MIN_ZOOM, MAX_ZOOM);
}

export function getCropSize(source: Size, aspect: number, zoom: number): Size {
  const safeZoom = clampZoom(zoom);

  if (!(source.width > 0) || !(source.height > 0) || !(aspect > 0)) {
    return { width: 0, height: 0 };
  }

  const width = Math.min(source.width, source.height * aspect) / safeZoom;

  return { width, height: width / aspect };
}

export function getMaxHalfExtents(
  source: Size,
  targets: CropTargets,
  zoom: number,
): Size {
  const safeZoom = clampZoom(zoom);
  const main = getCropSize(source, targets.main.aspect, safeZoom);
  const secret = getCropSize(source, targets.secret.aspect, safeZoom);

  return {
    width: Math.max(main.width, secret.width) / 2,
    height: Math.max(main.height, secret.height) / 2,
  };
}

export function clampFocalPoint(
  source: Size,
  targets: CropTargets,
  focalPoint: FocalPoint,
  zoom: number,
): FocalPoint {
  if (!(source.width > 0) || !(source.height > 0)) {
    return { ...DEFAULT_FOCAL_POINT };
  }

  const half = getMaxHalfExtents(source, targets, zoom);
  const halfFractionX = Math.min(0.5, half.width / source.width);
  const halfFractionY = Math.min(0.5, half.height / source.height);

  return {
    x: clamp(safeFraction(focalPoint.x), halfFractionX, 1 - halfFractionX),
    y: clamp(safeFraction(focalPoint.y), halfFractionY, 1 - halfFractionY),
  };
}

export function normalizeFraming(
  source: Size,
  targets: CropTargets,
  focalPoint: FocalPoint,
  zoom: number,
): Framing {
  const safeZoom = clampZoom(zoom);

  return {
    focalPoint: clampFocalPoint(source, targets, focalPoint, safeZoom),
    zoom: safeZoom,
  };
}

export function calculateCropRect(
  source: Size,
  aspect: number,
  focalPoint: FocalPoint,
  zoom: number,
): Rect {
  const size = getCropSize(source, aspect, zoom);
  const x = safeFraction(focalPoint.x) * source.width;
  const y = safeFraction(focalPoint.y) * source.height;

  return {
    x: x - size.width / 2,
    y: y - size.height / 2,
    width: size.width,
    height: size.height,
  };
}

export function getFramingAspect(source: Size, targets: CropTargets): number {
  if (!(source.width > 0) || !(source.height > 0)) {
    return targets.main.aspect;
  }

  const sourceAspect = source.width / source.height;
  const minAspect = Math.min(targets.main.aspect, targets.secret.aspect);
  const maxAspect = Math.max(targets.main.aspect, targets.secret.aspect);

  return clamp(sourceAspect, minAspect, maxAspect);
}

export function evaluateCropQuality(
  rect: Rect,
  target: CropTarget,
): CropQualityItem {
  return {
    available: { width: rect.width, height: rect.height },
    required: { ...target.requiredPixels },
    lowResolution:
      rect.width < target.requiredPixels.width ||
      rect.height < target.requiredPixels.height,
  };
}

export function calculateFraming(
  source: Size,
  targets: CropTargets,
  framing: Framing,
): FramingResult {
  const normalized = normalizeFraming(
    source,
    targets,
    framing.focalPoint,
    framing.zoom,
  );
  const main = calculateCropRect(
    source,
    targets.main.aspect,
    normalized.focalPoint,
    normalized.zoom,
  );
  const secret = calculateCropRect(
    source,
    targets.secret.aspect,
    normalized.focalPoint,
    normalized.zoom,
  );

  return {
    ...normalized,
    aspect: getFramingAspect(source, targets),
    main,
    secret,
    quality: {
      main: evaluateCropQuality(main, targets.main),
      secret: evaluateCropQuality(secret, targets.secret),
    },
  };
}

export function isDefaultFraming(framing: Framing, epsilon = 1e-6): boolean {
  return (
    Math.abs(framing.focalPoint.x - DEFAULT_FOCAL_POINT.x) <= epsilon &&
    Math.abs(framing.focalPoint.y - DEFAULT_FOCAL_POINT.y) <= epsilon &&
    Math.abs(clampZoom(framing.zoom) - DEFAULT_ZOOM) <= epsilon
  );
}

export function focalPointToCropOffset(
  focalPoint: FocalPoint,
  zoom: number,
  renderedMediaSize: Size,
): Point {
  const safeZoom = clampZoom(zoom);

  if (!(renderedMediaSize.width > 0) || !(renderedMediaSize.height > 0)) {
    return { x: 0, y: 0 };
  }

  return {
    x: (0.5 - safeFraction(focalPoint.x)) * safeZoom * renderedMediaSize.width,
    y: (0.5 - safeFraction(focalPoint.y)) * safeZoom * renderedMediaSize.height,
  };
}

export function cropOffsetToFocalPoint(
  crop: Point,
  zoom: number,
  renderedMediaSize: Size,
): FocalPoint {
  const safeZoom = clampZoom(zoom);

  if (!(renderedMediaSize.width > 0) || !(renderedMediaSize.height > 0)) {
    return { ...DEFAULT_FOCAL_POINT };
  }

  return {
    x: clamp(0.5 - crop.x / (safeZoom * renderedMediaSize.width), 0, 1),
    y: clamp(0.5 - crop.y / (safeZoom * renderedMediaSize.height), 0, 1),
  };
}
