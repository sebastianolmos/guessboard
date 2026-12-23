import { evaluateNameFit, normalizeNameForLabel } from './nameFit';

export const IMPORT_UNSUPPORTED_MESSAGE =
  'Formato no compatible. Usa una imagen JPEG, PNG, WebP, AVIF, GIF o BMP.';
export const IMPORT_EMPTY_MESSAGE = 'El archivo está vacío.';
export const IMPORT_DECODE_MESSAGE =
  'No se pudo leer la imagen. Comprueba que sea un archivo de imagen válido.';

export const GENERATED_CHARACTER_NAME_PREFIX = 'Personaje ';
export const FALLBACK_CHARACTER_NAME = 'Sin nombre';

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
    return FALLBACK_CHARACTER_NAME;
  }

  if (lastDot < 0) {
    return trimmed || FALLBACK_CHARACTER_NAME;
  }

  const withoutExtension = trimmed.slice(0, lastDot).trim();
  return withoutExtension || FALLBACK_CHARACTER_NAME;
}

const GENERIC_SOURCE_NAME_PATTERNS: readonly RegExp[] = [
  /^image(?:[ _-]*\(?\d+\)?)?$/i,
  /^imagen(?: pegada)?(?:[ _-]*\(?\d+\)?)?$/i,
  /^\d+$/,
  /^(?:img|dsc|dscn|dscf|dcim|cimg|gopr|mvimg)[ _-]*\d+$/i,
  /^pxl[ _-]*\d+(?:[ _-]+\d+)*$/i,
  /^_mg[ _-]*\d+$/i,
];

/**
 * Detects source names that carry no useful identity for a character. The
 * check is deliberately conservative for meaningful names and only catches
 * missing names, generic camera/clipboard names, numeric names and names that
 * cannot be printed in the labels.
 */
export function isGenericCharacterName(name: string): boolean {
  const normalized = normalizeNameForLabel(name);

  if (
    normalized.length === 0 ||
    normalized.toLowerCase() === FALLBACK_CHARACTER_NAME.toLowerCase()
  ) {
    return true;
  }

  if (
    GENERIC_SOURCE_NAME_PATTERNS.some((pattern) => pattern.test(normalized))
  ) {
    return true;
  }

  return !evaluateNameFit(normalized).ready;
}

function normalizeNameKey(name: string): string {
  return normalizeNameForLabel(name).toLowerCase();
}

/**
 * Keeps meaningful file names and gives generic sources the next unused
 * "Personaje N" name across the current characters, including extras.
 */
export function resolveImportCharacterName(
  fileName: string,
  existingNames: Iterable<string>,
): string {
  const baseName = getCharacterName(fileName);

  if (!isGenericCharacterName(baseName)) {
    return baseName;
  }

  const usedNames = new Set<string>();

  for (const existingName of existingNames) {
    usedNames.add(normalizeNameKey(existingName));
  }

  let number = 1;

  while (
    usedNames.has(
      normalizeNameKey(`${GENERATED_CHARACTER_NAME_PREFIX}${number}`),
    )
  ) {
    number += 1;
  }

  return `${GENERATED_CHARACTER_NAME_PREFIX}${number}`;
}
