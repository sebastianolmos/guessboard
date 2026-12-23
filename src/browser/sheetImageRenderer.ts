import type { SheetExportImageTask } from '../domain/sheetDrawing';

export interface RenderedSheetImage {
  mimeType: 'image/jpeg' | 'image/png';
  bytes: Uint8Array;
}

export type SheetImageRenderer = (
  task: SheetExportImageTask,
  original: Blob,
) => Promise<RenderedSheetImage>;

export const SHEET_IMAGE_JPEG_QUALITY = 0.92;

export async function renderSheetImageToJpeg(
  task: SheetExportImageTask,
  original: Blob,
): Promise<RenderedSheetImage> {
  const bitmap = await createImageBitmap(original, {
    imageOrientation: 'from-image',
  });
  let canvas: HTMLCanvasElement | null = null;

  try {
    const width = Math.max(1, task.outputPixels.width);
    const height = Math.max(1, task.outputPixels.height);
    const scaleX = width / task.cropRect.width;
    const scaleY = height / task.cropRect.height;

    canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;

    const context = canvas.getContext('2d');

    if (!context) {
      throw new Error('Could not create an export canvas.');
    }

    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = 'high';
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, width, height);
    context.drawImage(
      bitmap,
      -task.cropRect.x * scaleX,
      -task.cropRect.y * scaleY,
      bitmap.width * scaleX,
      bitmap.height * scaleY,
    );

    const blob = await canvasToJpegBlob(canvas);

    return {
      mimeType: 'image/jpeg',
      bytes: new Uint8Array(await blob.arrayBuffer()),
    };
  } finally {
    bitmap.close();

    if (canvas) {
      canvas.width = 0;
      canvas.height = 0;
    }
  }
}

function canvasToJpegBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) {
          resolve(blob);
        } else {
          reject(new Error('Could not encode the sheet image.'));
        }
      },
      'image/jpeg',
      SHEET_IMAGE_JPEG_QUALITY,
    );
  });
}
