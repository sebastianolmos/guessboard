import { detectImageFormat, type ImageFormat } from '../domain/imageFormat';

export interface DecodedImage {
  format: ImageFormat;
  width: number;
  height: number;
  thumbnail: Blob;
}

export class UnsupportedImageFormatError extends Error {
  constructor() {
    super('Unsupported image signature.');
    this.name = 'UnsupportedImageFormatError';
  }
}

export const THUMBNAIL_MAX_SIZE = 320;
const HEADER_BYTES = 128;

export async function decodeImageFile(blob: Blob): Promise<DecodedImage> {
  const header = new Uint8Array(
    await blob.slice(0, HEADER_BYTES).arrayBuffer(),
  );
  const format = detectImageFormat(header);

  if (!format) {
    throw new UnsupportedImageFormatError();
  }

  const bitmap = await createImageBitmap(blob, {
    imageOrientation: 'from-image',
  });
  let canvas: HTMLCanvasElement | null = null;

  try {
    const { width, height } = bitmap;

    if (width <= 0 || height <= 0) {
      throw new Error('Image has no drawable pixels.');
    }

    const scale = Math.min(1, THUMBNAIL_MAX_SIZE / Math.max(width, height));
    const thumbnailWidth = Math.max(1, Math.round(width * scale));
    const thumbnailHeight = Math.max(1, Math.round(height * scale));

    canvas = document.createElement('canvas');
    canvas.width = thumbnailWidth;
    canvas.height = thumbnailHeight;

    const context = canvas.getContext('2d');

    if (!context) {
      throw new Error('Could not create a thumbnail canvas.');
    }

    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, thumbnailWidth, thumbnailHeight);
    context.drawImage(bitmap, 0, 0, thumbnailWidth, thumbnailHeight);

    const thumbnail = await canvasToBlob(canvas);

    return { format, width, height, thumbnail };
  } finally {
    bitmap.close();

    if (canvas) {
      canvas.width = 0;
      canvas.height = 0;
    }
  }
}

function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) {
          resolve(blob);
        } else {
          reject(new Error('Could not encode the thumbnail.'));
        }
      },
      'image/jpeg',
      0.86,
    );
  });
}
