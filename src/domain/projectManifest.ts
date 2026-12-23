import { z } from 'zod';
import { MAX_ZOOM, MIN_ZOOM } from './crop';
import type { ImageFormat } from './imageFormat';
import { MAIN_SLOT_COUNT, type ViewId } from './session';
import { GUESSBOARD_TEMPLATE, type SheetSide } from './template';

export const PROJECT_ARCHIVE_FORMAT = 'guessboard-project';
export const PROJECT_ARCHIVE_VERSION = 1;
export const PROJECT_ARCHIVE_EXTENSION = '.guessboard';
export const PROJECT_ARCHIVE_MIME_TYPE = 'application/zip';
export const PROJECT_MANIFEST_PATH = 'manifest.json';
export const PROJECT_IMAGE_DIRECTORY = 'images';
export const DEFAULT_PROJECT_NAME = 'guessboard';

export const PROJECT_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/;
export const PROJECT_IMAGE_PATH_PATTERN =
  /^images\/[a-z0-9][a-z0-9-]{0,63}\.(jpg|png|webp|avif|gif|bmp)$/;

export const IMAGE_FORMAT_EXTENSIONS: Record<ImageFormat, string> = {
  jpeg: 'jpg',
  png: 'png',
  webp: 'webp',
  avif: 'avif',
  gif: 'gif',
  bmp: 'bmp',
};

export interface ProjectArchiveLimits {
  maxArchiveBytes: number;
  maxUncompressedBytes: number;
  maxManifestBytes: number;
  maxImages: number;
}

export const DEFAULT_PROJECT_ARCHIVE_LIMITS: ProjectArchiveLimits = {
  maxArchiveBytes: 256 * 1024 * 1024,
  maxUncompressedBytes: 320 * 1024 * 1024,
  maxManifestBytes: 1024 * 1024,
  maxImages: 200,
};

export type ProjectArchiveErrorCode =
  | 'malformed'
  | 'oversized'
  | 'incompatible'
  | 'decode-failed'
  | 'write-failed'
  | 'empty'
  | 'cancelled';

export interface ProjectManifestImage {
  id: string;
  fileName: string;
  format: ImageFormat;
  width: number;
  height: number;
  path: string;
}

export interface ProjectManifestCharacter {
  id: string;
  imageId: string;
  name: string;
  focalPoint: { x: number; y: number };
  zoom: number;
}

export interface ProjectManifest {
  format: typeof PROJECT_ARCHIVE_FORMAT;
  version: typeof PROJECT_ARCHIVE_VERSION;
  name: string;
  savedAt: number;
  template: { id: string; revision: number };
  images: Record<string, ProjectManifestImage>;
  characters: Record<string, ProjectManifestCharacter>;
  slots: (string | null)[];
  activeView: ViewId;
  activeCharacterId: string | null;
  visibleSide: SheetSide;
  includeCutMarks: boolean;
  includeTitleBar: boolean;
  colorGridLines: boolean;
  sheetTitle: string;
}

export type ProjectManifestValidationResult =
  | { ok: true; manifest: ProjectManifest }
  | { ok: false; error: 'malformed' | 'oversized' | 'incompatible' };

const imageSchema = z.strictObject({
  id: z.string().regex(PROJECT_ID_PATTERN),
  fileName: z.string(),
  format: z.enum(['jpeg', 'png', 'webp', 'avif', 'gif', 'bmp']),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  path: z.string().regex(PROJECT_IMAGE_PATH_PATTERN),
});

const characterSchema = z.strictObject({
  id: z.string().regex(PROJECT_ID_PATTERN),
  imageId: z.string().regex(PROJECT_ID_PATTERN),
  name: z.string(),
  focalPoint: z.strictObject({
    x: z.number().min(0).max(1),
    y: z.number().min(0).max(1),
  }),
  zoom: z.number().min(MIN_ZOOM).max(MAX_ZOOM),
});

const manifestSchema = z.strictObject({
  format: z.literal(PROJECT_ARCHIVE_FORMAT),
  version: z.literal(PROJECT_ARCHIVE_VERSION),
  name: z.string().min(1).max(200),
  savedAt: z.number(),
  template: z.strictObject({
    id: z.string().min(1),
    revision: z.number().int(),
  }),
  images: z.record(z.string(), imageSchema),
  characters: z.record(z.string(), characterSchema),
  slots: z.array(z.string().regex(PROJECT_ID_PATTERN).nullable()),
  activeView: z.enum(['gallery', 'editor', 'sheet']),
  activeCharacterId: z.string().regex(PROJECT_ID_PATTERN).nullable(),
  visibleSide: z.enum(['blue', 'red']),
  includeCutMarks: z.boolean(),
  includeTitleBar: z.boolean(),
  colorGridLines: z.boolean(),
  sheetTitle: z.string(),
});

export function validateProjectManifest(
  raw: unknown,
  limits: ProjectArchiveLimits = DEFAULT_PROJECT_ARCHIVE_LIMITS,
): ProjectManifestValidationResult {
  if (!isRecord(raw) || raw.format !== PROJECT_ARCHIVE_FORMAT) {
    return { ok: false, error: 'malformed' };
  }

  if (raw.version !== PROJECT_ARCHIVE_VERSION) {
    return {
      ok: false,
      error:
        typeof raw.version === 'number' && Number.isInteger(raw.version)
          ? 'incompatible'
          : 'malformed',
    };
  }

  if (isRecord(raw.template)) {
    const templateId = raw.template.id;
    const templateRevision = raw.template.revision;

    if (
      (typeof templateId === 'string' &&
        templateId.length > 0 &&
        templateId !== GUESSBOARD_TEMPLATE.id) ||
      (typeof templateRevision === 'number' &&
        Number.isInteger(templateRevision) &&
        templateRevision !== GUESSBOARD_TEMPLATE.revision)
    ) {
      return { ok: false, error: 'incompatible' };
    }
  }

  if (
    (isRecord(raw.images) &&
      !Object.keys(raw.images).every((id) => PROJECT_ID_PATTERN.test(id))) ||
    (isRecord(raw.characters) &&
      !Object.keys(raw.characters).every((id) => PROJECT_ID_PATTERN.test(id)))
  ) {
    return { ok: false, error: 'malformed' };
  }

  const parsed = manifestSchema.safeParse(raw);

  if (!parsed.success) {
    return { ok: false, error: 'malformed' };
  }

  const data = parsed.data;

  if (
    data.template.id !== GUESSBOARD_TEMPLATE.id ||
    data.template.revision !== GUESSBOARD_TEMPLATE.revision
  ) {
    return { ok: false, error: 'incompatible' };
  }

  const imageEntries = Object.entries(data.images);

  if (imageEntries.length > limits.maxImages) {
    return { ok: false, error: 'oversized' };
  }

  const images: Record<string, ProjectManifestImage> = {};
  const paths = new Set<string>();

  for (const [id, value] of imageEntries) {
    if (
      value.id !== id ||
      !PROJECT_ID_PATTERN.test(id) ||
      paths.has(value.path) ||
      !isProjectImagePathForFormat(value.path, value.format)
    ) {
      return { ok: false, error: 'malformed' };
    }

    paths.add(value.path);
    images[id] = {
      id,
      fileName: value.fileName,
      format: value.format,
      width: value.width,
      height: value.height,
      path: value.path,
    };
  }

  const characters: Record<string, ProjectManifestCharacter> = {};

  for (const [id, value] of Object.entries(data.characters)) {
    if (
      value.id !== id ||
      !PROJECT_ID_PATTERN.test(id) ||
      !Object.hasOwn(images, value.imageId)
    ) {
      return { ok: false, error: 'malformed' };
    }

    characters[id] = {
      id,
      imageId: value.imageId,
      name: value.name,
      focalPoint: { x: value.focalPoint.x, y: value.focalPoint.y },
      zoom: value.zoom,
    };
  }

  if (imageEntries.length === 0 && Object.keys(characters).length === 0) {
    return { ok: false, error: 'malformed' };
  }

  if (data.slots.length !== MAIN_SLOT_COUNT) {
    return { ok: false, error: 'malformed' };
  }

  const slots: (string | null)[] = [];
  const seenCharacterIds = new Set<string>();

  for (const slot of data.slots) {
    if (slot === null) {
      slots.push(null);
      continue;
    }

    if (!Object.hasOwn(characters, slot) || seenCharacterIds.has(slot)) {
      return { ok: false, error: 'malformed' };
    }

    seenCharacterIds.add(slot);
    slots.push(slot);
  }

  if (
    data.activeCharacterId !== null &&
    !Object.hasOwn(characters, data.activeCharacterId)
  ) {
    return { ok: false, error: 'malformed' };
  }

  return {
    ok: true,
    manifest: {
      format: PROJECT_ARCHIVE_FORMAT,
      version: PROJECT_ARCHIVE_VERSION,
      name: data.name,
      savedAt: data.savedAt,
      template: {
        id: data.template.id,
        revision: data.template.revision,
      },
      images,
      characters,
      slots,
      activeView: data.activeView,
      activeCharacterId: data.activeCharacterId,
      visibleSide: data.visibleSide,
      includeCutMarks: data.includeCutMarks,
      includeTitleBar: data.includeTitleBar,
      colorGridLines: data.colorGridLines,
      sheetTitle: data.sheetTitle,
    },
  };
}

export function isProjectImagePathForFormat(
  path: string,
  format: ImageFormat,
): boolean {
  const match = PROJECT_IMAGE_PATH_PATTERN.exec(path);
  return match?.[1] === IMAGE_FORMAT_EXTENSIONS[format];
}

export function normalizeProjectName(input: string): string {
  const withoutExtension = input
    .trim()
    .replace(/\.guessboard$/i, '')
    .trim();
  const normalized = withoutExtension.normalize('NFC');
  let characters = '';

  for (const character of normalized) {
    const code = character.charCodeAt(0);
    const isControl = code < 0x20 || code === 0x7f;
    const isReserved = '<>:"/\\|?*'.includes(character);

    characters += isControl || isReserved ? '-' : character;
  }

  const sanitized = characters
    .replace(/\s+/g, ' ')
    .replace(/^[.\s]+|[.\s]+$/g, '')
    .slice(0, 100)
    .replace(/[.\s]+$/g, '');

  return sanitized || DEFAULT_PROJECT_NAME;
}

export function getProjectArchiveFilename(projectName: string): string {
  return `${normalizeProjectName(projectName)}${PROJECT_ARCHIVE_EXTENSION}`;
}

export function getProjectArchiveErrorMessage(
  code: ProjectArchiveErrorCode,
): string {
  switch (code) {
    case 'malformed':
      return 'El archivo no es un proyecto de GuessBoard válido o está dañado. La sesión actual no ha cambiado.';
    case 'oversized':
      return 'El proyecto supera los límites permitidos (256 MiB de archivo, 320 MiB descomprimido, 1 MiB de manifiesto o 200 imágenes). La sesión actual no ha cambiado.';
    case 'incompatible':
      return 'El proyecto usa una versión o una plantilla incompatible con esta aplicación. La sesión actual no ha cambiado.';
    case 'decode-failed':
      return 'No se pudieron leer todas las imágenes del proyecto. La sesión actual no ha cambiado.';
    case 'write-failed':
      return 'No se pudo crear el archivo del proyecto. Inténtalo de nuevo.';
    case 'empty':
      return 'No hay imágenes ni personajes para guardar en el proyecto.';
    case 'cancelled':
      return '';
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
