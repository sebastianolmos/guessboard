import { MAX_ZOOM, MIN_ZOOM } from './crop';
import { IMAGE_FORMAT_LABELS, type ImageFormat } from './imageFormat';
import {
  MAIN_SLOT_COUNT,
  type CharacterRecord,
  type ImageRecord,
  type ViewId,
} from './session';
import { GUESSBOARD_TEMPLATE, type SheetSide } from './template';

export const SESSION_DRAFT_VERSION = 1;
export const SESSION_DRAFT_SAVE_DEBOUNCE_MS = 350;

export interface SessionDraftImage {
  id: string;
  fileName: string;
  format: ImageFormat;
  width: number;
  height: number;
}

export interface SessionDraftCharacter {
  id: string;
  imageId: string;
  name: string;
  focalPoint: { x: number; y: number };
  zoom: number;
}

export interface SessionDraftSnapshot {
  version: number;
  savedAt: number;
  templateId: string;
  templateRevision: number;
  images: Record<string, SessionDraftImage>;
  characters: Record<string, SessionDraftCharacter>;
  slots: (string | null)[];
  activeView: ViewId;
  activeCharacterId: string | null;
  visibleSide: SheetSide;
  includeCutMarks: boolean;
  includeTitleBar: boolean;
  colorGridLines: boolean;
  sheetTitle: string;
}

export interface SessionDraftAsset {
  imageId: string;
  original: Blob;
  thumbnail: Blob;
}

export interface StoredSessionDraft {
  snapshot: SessionDraftSnapshot;
  assets: Record<string, SessionDraftAsset>;
}

export interface SessionDraftStorage {
  load: () => Promise<StoredSessionDraft | null>;
  saveSnapshot: (snapshot: SessionDraftSnapshot) => Promise<void>;
  putAsset: (asset: SessionDraftAsset) => Promise<void>;
  deleteAssets: (imageIds: readonly string[]) => Promise<void>;
  clear: () => Promise<void>;
}

export interface SessionDraftSource {
  images: Record<string, ImageRecord>;
  characters: Record<string, CharacterRecord>;
  slots: readonly (string | null)[];
  activeView: ViewId;
  activeCharacterId: string | null;
  visibleSide: SheetSide;
  includeCutMarks: boolean;
  includeTitleBar: boolean;
  colorGridLines: boolean;
  sheetTitle: string;
}

const VIEW_IDS: readonly ViewId[] = ['gallery', 'editor', 'sheet'];
const SIDE_IDS: readonly SheetSide[] = ['blue', 'red'];

export function createSessionDraftSnapshot(
  source: SessionDraftSource,
  savedAt: number = Date.now(),
): SessionDraftSnapshot {
  const images: Record<string, SessionDraftImage> = {};

  for (const [id, image] of Object.entries(source.images)) {
    images[id] = {
      id: image.id,
      fileName: image.fileName,
      format: image.format,
      width: image.width,
      height: image.height,
    };
  }

  const characters: Record<string, SessionDraftCharacter> = {};

  for (const [id, character] of Object.entries(source.characters)) {
    characters[id] = {
      id: character.id,
      imageId: character.imageId,
      name: character.name,
      focalPoint: {
        x: character.focalPoint.x,
        y: character.focalPoint.y,
      },
      zoom: character.zoom,
    };
  }

  return {
    version: SESSION_DRAFT_VERSION,
    savedAt,
    templateId: GUESSBOARD_TEMPLATE.id,
    templateRevision: GUESSBOARD_TEMPLATE.revision,
    images,
    characters,
    slots: [...source.slots],
    activeView: source.activeView,
    activeCharacterId: source.activeCharacterId,
    visibleSide: source.visibleSide,
    includeCutMarks: source.includeCutMarks,
    includeTitleBar: source.includeTitleBar,
    colorGridLines: source.colorGridLines,
    sheetTitle: source.sheetTitle,
  };
}

export function validateSessionDraft(
  raw: unknown,
): SessionDraftSnapshot | null {
  if (!isRecord(raw)) {
    return null;
  }

  if (
    raw.version !== SESSION_DRAFT_VERSION ||
    raw.templateId !== GUESSBOARD_TEMPLATE.id ||
    raw.templateRevision !== GUESSBOARD_TEMPLATE.revision ||
    !isFiniteNumber(raw.savedAt)
  ) {
    return null;
  }

  if (
    !isRecord(raw.images) ||
    !isRecord(raw.characters) ||
    !Array.isArray(raw.slots) ||
    raw.slots.length !== MAIN_SLOT_COUNT
  ) {
    return null;
  }

  if (
    typeof raw.activeView !== 'string' ||
    !VIEW_IDS.includes(raw.activeView as ViewId) ||
    (raw.activeCharacterId !== null &&
      typeof raw.activeCharacterId !== 'string') ||
    typeof raw.visibleSide !== 'string' ||
    !SIDE_IDS.includes(raw.visibleSide as SheetSide) ||
    typeof raw.includeCutMarks !== 'boolean' ||
    typeof raw.includeTitleBar !== 'boolean' ||
    typeof raw.colorGridLines !== 'boolean' ||
    typeof raw.sheetTitle !== 'string'
  ) {
    return null;
  }

  const images: Record<string, SessionDraftImage> = {};

  for (const [id, value] of Object.entries(raw.images)) {
    if (
      !isRecord(value) ||
      value.id !== id ||
      typeof value.fileName !== 'string' ||
      typeof value.format !== 'string' ||
      !Object.hasOwn(IMAGE_FORMAT_LABELS, value.format) ||
      !isPositiveInteger(value.width) ||
      !isPositiveInteger(value.height)
    ) {
      return null;
    }

    images[id] = {
      id,
      fileName: value.fileName,
      format: value.format as ImageFormat,
      width: value.width,
      height: value.height,
    };
  }

  const characters: Record<string, SessionDraftCharacter> = {};

  for (const [id, value] of Object.entries(raw.characters)) {
    if (
      !isRecord(value) ||
      value.id !== id ||
      typeof value.imageId !== 'string' ||
      !Object.hasOwn(images, value.imageId) ||
      typeof value.name !== 'string' ||
      !isRecord(value.focalPoint) ||
      !isFraction(value.focalPoint.x) ||
      !isFraction(value.focalPoint.y) ||
      !isFiniteNumber(value.zoom) ||
      value.zoom < MIN_ZOOM ||
      value.zoom > MAX_ZOOM
    ) {
      return null;
    }

    characters[id] = {
      id,
      imageId: value.imageId,
      name: value.name,
      focalPoint: { x: value.focalPoint.x, y: value.focalPoint.y },
      zoom: value.zoom,
    };
  }

  if (
    Object.keys(images).length === 0 &&
    Object.keys(characters).length === 0
  ) {
    return null;
  }

  const slots: (string | null)[] = [];
  const seenCharacterIds = new Set<string>();

  for (const slot of raw.slots) {
    if (slot === null) {
      slots.push(null);
      continue;
    }

    if (
      typeof slot !== 'string' ||
      !Object.hasOwn(characters, slot) ||
      seenCharacterIds.has(slot)
    ) {
      return null;
    }

    seenCharacterIds.add(slot);
    slots.push(slot);
  }

  if (
    raw.activeCharacterId !== null &&
    !Object.hasOwn(characters, raw.activeCharacterId)
  ) {
    return null;
  }

  return {
    version: SESSION_DRAFT_VERSION,
    savedAt: raw.savedAt,
    templateId: GUESSBOARD_TEMPLATE.id,
    templateRevision: GUESSBOARD_TEMPLATE.revision,
    images,
    characters,
    slots,
    activeView: raw.activeView as ViewId,
    activeCharacterId: raw.activeCharacterId as string | null,
    visibleSide: raw.visibleSide as SheetSide,
    includeCutMarks: raw.includeCutMarks,
    includeTitleBar: raw.includeTitleBar,
    colorGridLines: raw.colorGridLines,
    sheetTitle: raw.sheetTitle,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isPositiveInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0;
}

function isFraction(value: unknown): value is number {
  return isFiniteNumber(value) && value >= 0 && value <= 1;
}
