import JSZip from 'jszip';
import { IMAGE_FORMAT_MIME_TYPES } from '../domain/imageFormat';
import {
  DEFAULT_PROJECT_ARCHIVE_LIMITS,
  IMAGE_FORMAT_EXTENSIONS,
  PROJECT_ARCHIVE_FORMAT,
  PROJECT_ARCHIVE_LEGACY_VERSION,
  PROJECT_ARCHIVE_MIME_TYPE,
  PROJECT_ARCHIVE_VERSION,
  PROJECT_IMAGE_DIRECTORY,
  PROJECT_MANIFEST_PATH,
  validateProjectManifest,
  type ProjectArchiveErrorCode,
  type ProjectArchiveLimits,
  type ProjectManifest,
  type ProjectManifestImage,
  type ProjectManifestV1,
} from '../domain/projectManifest';
import {
  createSessionDraftSnapshot,
  type SessionDraftSource,
} from '../domain/sessionDraft';
import {
  DEFAULT_SHEET_THEME,
  SHEET_THEME_REVISION,
  copySheetThemeSelection,
  isSupportedSheetThemeSelection,
} from '../domain/sheetTheme';

export interface ParsedProjectArchive {
  manifest: ProjectManifest;
  images: Record<string, Blob>;
}

export type ParseProjectArchiveResult =
  | { ok: true; archive: ParsedProjectArchive }
  | { ok: false; error: ProjectArchiveErrorCode };

interface CompressedEntryData {
  uncompressedSize?: unknown;
}

export async function createProjectArchive(
  source: SessionDraftSource,
  projectName: string,
  savedAt: number = Date.now(),
): Promise<Blob> {
  const snapshot = createSessionDraftSnapshot(source, savedAt);
  const theme = source.theme
    ? copySheetThemeSelection(source.theme)
    : { ...DEFAULT_SHEET_THEME };

  if (!isSupportedSheetThemeSelection(theme)) {
    throw new Error('Unsupported sheet theme.');
  }

  const zip = new JSZip();
  const images: Record<string, ProjectManifestImage> = {};
  let imageIndex = 0;

  for (const [id, image] of Object.entries(source.images)) {
    imageIndex += 1;
    const path = `${PROJECT_IMAGE_DIRECTORY}/image-${imageIndex}.${
      IMAGE_FORMAT_EXTENSIONS[image.format]
    }`;
    const draftImage = snapshot.images[id];

    if (!draftImage) {
      throw new Error(`Missing image metadata for ${id}.`);
    }

    images[id] = { ...draftImage, path };
    const bytes = new Uint8Array(await image.original.arrayBuffer());
    zip.file(path, bytes, { createFolders: false });
  }

  const content = {
    name: projectName,
    savedAt: snapshot.savedAt,
    template: {
      id: snapshot.templateId,
      revision: snapshot.templateRevision,
    },
    images,
    characters: snapshot.characters,
    slots: snapshot.slots,
    activeView: snapshot.activeView,
    activeCharacterId: snapshot.activeCharacterId,
    visibleSide: snapshot.visibleSide,
    includeCutMarks: snapshot.includeCutMarks,
    includeTitleBar: snapshot.includeTitleBar,
    colorGridLines: snapshot.colorGridLines,
    sheetTitle: snapshot.sheetTitle,
  };
  const manifest: ProjectManifest | ProjectManifestV1 =
    theme.id === 'none' && theme.revision === SHEET_THEME_REVISION
      ? {
          format: PROJECT_ARCHIVE_FORMAT,
          version: PROJECT_ARCHIVE_LEGACY_VERSION,
          ...content,
        }
      : {
          format: PROJECT_ARCHIVE_FORMAT,
          version: PROJECT_ARCHIVE_VERSION,
          theme,
          ...content,
        };

  zip.file(PROJECT_MANIFEST_PATH, JSON.stringify(manifest, null, 2), {
    compression: 'DEFLATE',
  });

  const bytes = await zip.generateAsync({
    type: 'uint8array',
    compression: 'STORE',
    mimeType: PROJECT_ARCHIVE_MIME_TYPE,
  });

  return new Blob([bytes.slice()], { type: PROJECT_ARCHIVE_MIME_TYPE });
}

export async function parseProjectArchive(
  input: Blob,
  limits: ProjectArchiveLimits = DEFAULT_PROJECT_ARCHIVE_LIMITS,
): Promise<ParseProjectArchiveResult> {
  if (input.size > limits.maxArchiveBytes) {
    return { ok: false, error: 'oversized' };
  }

  let zip: JSZip;

  try {
    const buffer = await input.arrayBuffer();
    zip = await JSZip.loadAsync(buffer);
  } catch {
    return { ok: false, error: 'malformed' };
  }

  const entries = Object.values(zip.files);
  let declaredUncompressedBytes = 0;

  for (const entry of entries) {
    const originalName = entry.unsafeOriginalName ?? entry.name;

    if (!isSafeArchiveEntryName(originalName)) {
      return { ok: false, error: 'malformed' };
    }

    if (entry.dir) {
      continue;
    }

    const declaredSize = getDeclaredUncompressedSize(entry);

    if (declaredSize !== null) {
      declaredUncompressedBytes += declaredSize;

      if (declaredUncompressedBytes > limits.maxUncompressedBytes) {
        return { ok: false, error: 'oversized' };
      }
    }
  }

  const manifestEntry = zip.file(PROJECT_MANIFEST_PATH);

  if (!manifestEntry || manifestEntry.dir) {
    return { ok: false, error: 'malformed' };
  }

  const declaredManifestSize = getDeclaredUncompressedSize(manifestEntry);

  if (
    declaredManifestSize !== null &&
    declaredManifestSize > limits.maxManifestBytes
  ) {
    return { ok: false, error: 'oversized' };
  }

  let manifestBytes: Uint8Array;

  try {
    manifestBytes = await manifestEntry.async('uint8array');
  } catch {
    return { ok: false, error: 'malformed' };
  }

  if (manifestBytes.byteLength > limits.maxManifestBytes) {
    return { ok: false, error: 'oversized' };
  }

  let rawManifest: unknown;

  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(
      manifestBytes,
    );
    rawManifest = JSON.parse(text);
  } catch {
    return { ok: false, error: 'malformed' };
  }

  const validation = validateProjectManifest(rawManifest, limits);

  if (!validation.ok) {
    return validation;
  }

  const manifest = validation.manifest;
  const expectedPaths = new Set(
    Object.values(manifest.images).map((image) => image.path),
  );

  for (const entry of entries) {
    if (entry.dir) {
      if (entry.name !== `${PROJECT_IMAGE_DIRECTORY}/`) {
        return { ok: false, error: 'malformed' };
      }

      continue;
    }

    if (entry.name === PROJECT_MANIFEST_PATH) {
      continue;
    }

    if (!expectedPaths.has(entry.name)) {
      return { ok: false, error: 'malformed' };
    }
  }

  let extractedBytes = manifestBytes.byteLength;

  if (extractedBytes > limits.maxUncompressedBytes) {
    return { ok: false, error: 'oversized' };
  }

  const images: Record<string, Blob> = {};

  for (const [imageId, image] of Object.entries(manifest.images)) {
    const entry = zip.file(image.path);

    if (!entry || entry.dir) {
      return { ok: false, error: 'malformed' };
    }

    let bytes: Uint8Array;

    try {
      bytes = await entry.async('uint8array');
    } catch {
      return { ok: false, error: 'malformed' };
    }

    extractedBytes += bytes.byteLength;

    if (extractedBytes > limits.maxUncompressedBytes) {
      return { ok: false, error: 'oversized' };
    }

    images[imageId] = new Blob([bytes.slice()], {
      type: IMAGE_FORMAT_MIME_TYPES[image.format],
    });
  }

  return { ok: true, archive: { manifest, images } };
}

function isSafeArchiveEntryName(name: string): boolean {
  if (
    name.length === 0 ||
    name.length > 512 ||
    name.startsWith('/') ||
    name.includes('\\') ||
    /^[A-Za-z]:/.test(name) ||
    hasControlCharacters(name)
  ) {
    return false;
  }

  const withoutTrailingSlash = name.endsWith('/') ? name.slice(0, -1) : name;

  if (withoutTrailingSlash.length === 0) {
    return false;
  }

  return withoutTrailingSlash
    .split('/')
    .every((segment) => segment !== '' && segment !== '.' && segment !== '..');
}

function hasControlCharacters(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);

    if (code < 0x20 || code === 0x7f) {
      return true;
    }
  }

  return false;
}

function getDeclaredUncompressedSize(entry: JSZip.JSZipObject): number | null {
  const data = (entry as JSZip.JSZipObject & { _data?: CompressedEntryData })
    ._data;
  const size = data?.uncompressedSize;

  return typeof size === 'number' && Number.isFinite(size) && size >= 0
    ? size
    : null;
}
