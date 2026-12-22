export const IMPORT_UNSUPPORTED_MESSAGE =
  'Formato no compatible. Usa una imagen JPEG, PNG, WebP, AVIF, GIF o BMP.';
export const IMPORT_EMPTY_MESSAGE = 'El archivo está vacío.';
export const IMPORT_DECODE_MESSAGE =
  'No se pudo leer la imagen. Comprueba que sea un archivo de imagen válido.';

const ALLOWED_EXTENSIONS = [
  '.jpg',
  '.jpeg',
  '.png',
  '.webp',
  '.avif',
  '.gif',
  '.bmp',
];
const ALLOWED_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/avif',
  'image/gif',
  'image/bmp',
  'image/x-ms-bmp',
];
const GENERIC_MIME_TYPES = ['', 'application/octet-stream'];

export interface ImportCandidateMetadata {
  name: string;
  type: string;
  size: number;
}

export function validateImportCandidate(
  candidate: ImportCandidateMetadata,
): string | null {
  if (candidate.size === 0) {
    return IMPORT_EMPTY_MESSAGE;
  }

  const mimeType = candidate.type.toLowerCase();
  const lowerName = candidate.name.toLowerCase();
  const hasAllowedExtension = ALLOWED_EXTENSIONS.some((extension) =>
    lowerName.endsWith(extension),
  );

  if (ALLOWED_MIME_TYPES.includes(mimeType)) {
    return null;
  }

  if (GENERIC_MIME_TYPES.includes(mimeType) && hasAllowedExtension) {
    return null;
  }

  return IMPORT_UNSUPPORTED_MESSAGE;
}

export function getCharacterName(fileName: string): string {
  const trimmed = fileName.trim();
  const lastDot = trimmed.lastIndexOf('.');

  if (lastDot === 0) {
    return 'Sin nombre';
  }

  if (lastDot < 0) {
    return trimmed || 'Sin nombre';
  }

  const withoutExtension = trimmed.slice(0, lastDot).trim();
  return withoutExtension || 'Sin nombre';
}
