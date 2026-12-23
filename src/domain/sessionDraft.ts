import { MAX_ZOOM, MIN_ZOOM } from './crop';
import { IMAGE_FORMAT_LABELS, type ImageFormat } from './imageFormat';
import {
  MAIN_SLOT_COUNT,
  type CharacterRecord,
  type ImageRecord,
  type ViewId,
} from './session';
import {
  DEFAULT_SHEET_THEME,
  SHEET_THEME_REVISION,
  copySheetThemeSelection,
  isSheetThemeId,
  isSupportedSheetThemeSelection,
  type SheetThemeSelection,
} from './sheetTheme';
import { GUESSBOARD_TEMPLATE, type SheetSide } from './template';

export const SESSION_DRAFT_LEGACY_VERSION = 1;
export const SESSION_DRAFT_VERSION = 2;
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

interface SessionDraftContent {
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

export interface SessionDraftSnapshotV1 extends SessionDraftContent {
  version: typeof SESSION_DRAFT_LEGACY_VERSION;
}

export interface SessionDraftSnapshot extends SessionDraftContent {
  version: typeof SESSION_DRAFT_VERSION;
  theme: SheetThemeSelection;
}

export type SessionDraftValidationError =
  | 'malformed'
  | 'unsupported-version'
  | 'unsupported-theme'
  | 'unsupported-template';

export type SessionDraftValidationResult =
  | { ok: true; snapshot: SessionDraftSnapshot }
  | { ok: false; error: SessionDraftValidationError };

export interface SessionDraftAsset {
  imageId: string;
  original: Blob;
  thumbnail: Blob;
}

export interface StoredSessionDraft {
  snapshot: unknown;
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
  theme?: SheetThemeSelection;
}

const VIEW_IDS: readonly ViewId[] = ['gallery', 'editor', 'sheet'];
const SIDE_IDS: readonly SheetSide[] = ['blue', 'red'];
const DRAFT_V2_KEYS = [
  'version',
  'savedAt',
  'templateId',
  'templateRevision',
  'theme',
  'images',
  'characters',
  'slots',
  'activeView',
  'activeCharacterId',
  'visibleSide',
  'includeCutMarks',
  'includeTitleBar',
  'colorGridLines',
  'sheetTitle',
] as const;
const IMAGE_KEYS = ['id', 'fileName', 'format', 'width', 'height'] as const;
const CHARACTER_KEYS = ['id', 'imageId', 'name', 'focalPoint', 'zoom'] as const;

export function createSessionDraftSnapshot(
  source: SessionDraftSource,
  savedAt: number = Date.now(),
): SessionDraftSnapshot {
  const theme = source.theme
    ? copySheetThemeSelection(source.theme)
    : { ...DEFAULT_SHEET_THEME };

  if (!isSupportedSheetThemeSelection(theme)) {
    throw new Error('Unsupported sheet theme.');
  }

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
    theme,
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

export function validateSessionDraftV1(
  raw: unknown,
): SessionDraftValidationResult {
  if (!isRecord(raw)) {
    return { ok: false, error: 'malformed' };
  }

  if (raw.version !== SESSION_DRAFT_LEGACY_VERSION) {
    return {
      ok: false,
      error:
        typeof raw.version === 'number' && Number.isInteger(raw.version)
          ? 'unsupported-version'
          : 'malformed',
    };
  }

  if (Object.hasOwn(raw, 'theme')) {
    return { ok: false, error: 'malformed' };
  }

  const template = validateDraftTemplate(raw);

  if (template !== 'ok') {
    return { ok: false, error: template };
  }

  const content = validateDraftContent(raw, false);

  if (!content) {
    return { ok: false, error: 'malformed' };
  }

  return {
    ok: true,
    snapshot: {
      version: SESSION_DRAFT_VERSION,
      theme: {
        id: DEFAULT_SHEET_THEME.id,
        revision: DEFAULT_SHEET_THEME.revision,
      },
      ...content,
    },
  };
}

export function validateSessionDraftV2(
  raw: unknown,
): SessionDraftValidationResult {
  if (!isRecord(raw)) {
    return { ok: false, error: 'malformed' };
  }

  if (raw.version !== SESSION_DRAFT_VERSION) {
    return {
      ok: false,
      error:
        typeof raw.version === 'number' && Number.isInteger(raw.version)
          ? 'unsupported-version'
          : 'malformed',
    };
  }

  if (!hasExactKeys(raw, DRAFT_V2_KEYS)) {
    return { ok: false, error: 'malformed' };
  }

  const template = validateDraftTemplate(raw);

  if (template !== 'ok') {
    return { ok: false, error: template };
  }

  const theme = validatePersistedTheme(raw.theme);

  if (!theme.ok) {
    return theme;
  }

  const content = validateDraftContent(raw, true);

  if (!content) {
    return { ok: false, error: 'malformed' };
  }

  return {
    ok: true,
    snapshot: {
      version: SESSION_DRAFT_VERSION,
      theme: theme.theme,
      ...content,
    },
  };
}

export function validateSessionDraftResult(
  raw: unknown,
): SessionDraftValidationResult {
  if (!isRecord(raw)) {
    return { ok: false, error: 'malformed' };
  }

  if (raw.version === SESSION_DRAFT_LEGACY_VERSION) {
    return validateSessionDraftV1(raw);
  }

  if (raw.version === SESSION_DRAFT_VERSION) {
    return validateSessionDraftV2(raw);
  }

  return {
    ok: false,
    error:
      typeof raw.version === 'number' && Number.isInteger(raw.version)
        ? 'unsupported-version'
        : 'malformed',
  };
}

export function validateSessionDraft(
  raw: unknown,
): SessionDraftSnapshot | null {
  const result = validateSessionDraftResult(raw);
  return result.ok ? result.snapshot : null;
}

export function getSessionDraftRecoveryErrorMessage(
  error: SessionDraftValidationError,
): string {
  switch (error) {
    case 'malformed':
      return 'El borrador guardado no se pudo recuperar; se ha iniciado una sesión nueva.';
    case 'unsupported-version':
      return 'Esta versión no reconoce el formato del borrador guardado. El borrador no se ha borrado; se ha iniciado una sesión nueva.';
    case 'unsupported-theme':
      return 'Esta versión no reconoce el tema del borrador guardado. El borrador no se ha borrado; se ha iniciado una sesión nueva.';
    case 'unsupported-template':
      return 'Esta versión no reconoce la plantilla del borrador guardado. El borrador no se ha borrado; se ha iniciado una sesión nueva.';
  }
}

function validateDraftTemplate(
  raw: Record<string, unknown>,
): 'ok' | 'malformed' | 'unsupported-template' {
  if (
    typeof raw.templateId !== 'string' ||
    typeof raw.templateRevision !== 'number' ||
    !Number.isInteger(raw.templateRevision)
  ) {
    return 'malformed';
  }

  if (
    raw.templateId !== GUESSBOARD_TEMPLATE.id ||
    raw.templateRevision !== GUESSBOARD_TEMPLATE.revision
  ) {
    return 'unsupported-template';
  }

  return 'ok';
}

function validatePersistedTheme(raw: unknown):
  | { ok: true; theme: SheetThemeSelection }
  | {
      ok: false;
      error: 'malformed' | 'unsupported-theme' | 'unsupported-template';
    } {
  if (!isRecord(raw) || !hasExactKeys(raw, ['id', 'revision'])) {
    return { ok: false, error: 'malformed' };
  }

  if (
    typeof raw.id !== 'string' ||
    typeof raw.revision !== 'number' ||
    !Number.isInteger(raw.revision)
  ) {
    return { ok: false, error: 'malformed' };
  }

  if (
    !isSheetThemeId(raw.id) ||
    raw.revision !== SHEET_THEME_REVISION ||
    !isSupportedSheetThemeSelection({ id: raw.id, revision: raw.revision })
  ) {
    return { ok: false, error: 'unsupported-theme' };
  }

  return {
    ok: true,
    theme: { id: raw.id, revision: raw.revision },
  };
}

function validateDraftContent(
  raw: Record<string, unknown>,
  strictNested: boolean,
): SessionDraftContent | null {
  if (
    !isFiniteNumber(raw.savedAt) ||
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
      (strictNested && !hasExactKeys(value, IMAGE_KEYS)) ||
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
      (strictNested && !hasExactKeys(value, CHARACTER_KEYS)) ||
      value.id !== id ||
      typeof value.imageId !== 'string' ||
      !Object.hasOwn(images, value.imageId) ||
      typeof value.name !== 'string' ||
      !isRecord(value.focalPoint) ||
      (strictNested && !hasExactKeys(value.focalPoint, ['x', 'y'])) ||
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

function hasExactKeys(
  record: Record<string, unknown>,
  allowedKeys: readonly string[],
): boolean {
  const keys = Object.keys(record);

  return (
    keys.length === allowedKeys.length &&
    allowedKeys.every((key) => Object.hasOwn(record, key))
  );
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
