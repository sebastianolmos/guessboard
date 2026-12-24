import { createStore, type StoreApi } from 'zustand/vanilla';
import {
  UnsupportedImageFormatError,
  decodeImageFile,
  type DecodedImage,
} from '../browser/imageDecoder';
import {
  createProjectArchive,
  parseProjectArchive,
} from '../browser/projectArchive';
import { getDefaultSessionDraftStorage } from '../browser/sessionDraftStorage';
import {
  createThumbnailUrl as defaultCreateThumbnailUrl,
  revokeThumbnailUrl as defaultRevokeThumbnailUrl,
} from '../browser/thumbnailUrls';
import {
  DEFAULT_FOCAL_POINT,
  DEFAULT_ZOOM,
  GUESSBOARD_CROP_TARGETS,
  normalizeFraming,
} from '../domain/crop';
import {
  IMPORT_DECODE_MESSAGE,
  IMPORT_UNSUPPORTED_MESSAGE,
  resolveImportCharacterName,
  validateImportCandidate,
} from '../domain/importRules';
import {
  SELECTION_LIMIT_MESSAGE,
  createMainSlots,
  deselectCharacterInSlots,
  findFirstEmptySlot,
  getSelectedCount,
  isCharacterSelected,
  listCharactersNewestFirst,
  selectAllCharactersInSlots,
  selectCharacterInSlots,
  swapSlots,
  type CharacterRecord,
  type FocalPoint,
  type ImageRecord,
  type ImportReportItem,
  type PendingReplacement,
  type ViewId,
} from '../domain/session';
import {
  DEFAULT_PROJECT_ARCHIVE_LIMITS,
  PROJECT_ARCHIVE_EXTENSION,
  normalizeProjectName,
  type ProjectArchiveErrorCode,
  type ProjectArchiveLimits,
} from '../domain/projectManifest';
import {
  SESSION_DRAFT_SAVE_DEBOUNCE_MS,
  createSessionDraftSnapshot,
  getSessionDraftRecoveryErrorMessage,
  validateSessionDraftResult,
  type SessionDraftAsset,
  type SessionDraftSnapshot,
  type SessionDraftStorage,
} from '../domain/sessionDraft';
import {
  DEFAULT_COLOR_GRID_LINES,
  DEFAULT_INCLUDE_TITLE_BAR,
  DEFAULT_SHEET_TITLE,
} from '../domain/sheetDrawing';
import {
  copySheetThemeSelection,
  createNewSessionSheetTheme,
  isSupportedSheetThemeSelection,
  type SheetThemeSelection,
} from '../domain/sheetTheme';
import { GUESSBOARD_TEMPLATE, type SheetSide } from '../domain/template';

export const DECODE_CONCURRENCY = 3;
export type DraftStatus = 'unavailable' | 'idle' | 'saving' | 'saved' | 'error';
export type EditorFocusField = 'name';

export interface EditorFocusRequest {
  characterId: string;
  field: EditorFocusField;
}

interface DecodePool {
  run: <T>(task: () => Promise<T>) => Promise<T>;
}

function createDecodePool(limit: number): DecodePool {
  let active = 0;
  const waiters: Array<() => void> = [];

  function release(): void {
    active -= 1;
    const next = waiters.shift();

    if (next) {
      active += 1;
      next();
    }
  }

  return {
    run(task) {
      return new Promise((resolve, reject) => {
        const execute = () => {
          void (async () => {
            try {
              resolve(await task());
            } catch (error) {
              reject(error);
            } finally {
              release();
            }
          })();
        };

        if (active < limit) {
          active += 1;
          execute();
        } else {
          waiters.push(execute);
        }
      });
    },
  };
}

const STALE_REPLACEMENT = Symbol('stale-replacement');

type ImportTaskOutcome =
  | { kind: 'success'; decoded: DecodedImage }
  | { kind: 'failed'; error: string }
  | { kind: 'stale' };

interface ImportBatch {
  remaining: number;
  resolve: () => void;
}

interface QueuedImportTask {
  itemId: string;
  file: File;
  epoch: number;
  outcome: ImportTaskOutcome | null;
  batch: ImportBatch;
}

function isActiveImportItem(item: ImportReportItem): boolean {
  return item.status === 'queued' || item.status === 'processing';
}

export type ProjectExportResult =
  | {
      ok: true;
      blob: Blob;
      fileName: string;
      projectName: string;
    }
  | { ok: false; error: ProjectArchiveErrorCode };

export type ProjectOpenResult =
  | { ok: true; projectName: string; savedAt: number }
  | { ok: false; error: ProjectArchiveErrorCode };

export interface SessionDependencies {
  decodeImage: (file: Blob) => Promise<DecodedImage>;
  createThumbnailUrl: (thumbnail: Blob) => string;
  revokeThumbnailUrl: (url: string) => void;
  createId: (prefix: string) => string;
  draftStorage?: SessionDraftStorage | null;
  projectArchiveLimits?: ProjectArchiveLimits;
}

export interface SessionState {
  templateId: string;
  templateRevision: number;
  images: Record<string, ImageRecord>;
  characters: Record<string, CharacterRecord>;
  slots: (string | null)[];
  activeView: ViewId;
  activeCharacterId: string | null;
  editorFocusRequest: EditorFocusRequest | null;
  nameCorrectionFlow: boolean;
  sheetSelectionPosition: number | null;
  visibleSide: SheetSide;
  theme: SheetThemeSelection;
  includeCutMarks: boolean;
  includeTitleBar: boolean;
  colorGridLines: boolean;
  sheetTitle: string;
  importReport: ImportReportItem[];
  pendingReplacements: Record<string, PendingReplacement>;
  characterErrors: Record<string, string>;
  selectionNotice: string | null;
  sessionHydrated: boolean;
  draftStatus: DraftStatus;
  draftSavedAt: number | null;
  draftRecovered: boolean;
  draftError: string | null;
  draftPersistenceBlocked: boolean;
  setActiveView: (view: ViewId) => void;
  setVisibleSide: (side: SheetSide) => void;
  setSheetTheme: (selection: SheetThemeSelection) => boolean;
  setIncludeCutMarks: (value: boolean) => void;
  setIncludeTitleBar: (value: boolean) => void;
  setColorGridLines: (value: boolean) => void;
  setSheetTitle: (title: string) => void;
  hydrateDraft: () => Promise<void>;
  flushDraftSave: () => Promise<void>;
  retryDraftSave: () => void;
  discardDraft: () => Promise<void>;
  dismissDraftRecovery: () => void;
  exportProject: (projectName: string) => Promise<ProjectExportResult>;
  openProject: (file: Blob) => Promise<ProjectOpenResult>;
  importFiles: (files: readonly File[]) => Promise<void>;
  selectCharacter: (characterId: string) => void;
  deselectCharacter: (characterId: string) => void;
  selectAllCharacters: () => void;
  deselectAllCharacters: () => void;
  addAvailableExtras: () => number;
  replaceSelectedWithExtra: (
    selectedCharacterId: string,
    extraCharacterId: string,
  ) => boolean;
  swapSlots: (fromIndex: number, toIndex: number) => void;
  replaceCharacter: (characterId: string, file: File) => Promise<void>;
  removeCharacter: (characterId: string) => void;
  setCharacterFraming: (
    characterId: string,
    focalPoint: FocalPoint,
    zoom: number,
  ) => void;
  resetCharacterFraming: (characterId: string) => void;
  setCharacterName: (characterId: string, name: string) => void;
  setActiveCharacter: (characterId: string) => void;
  openCharacterInEditor: (
    characterId: string,
    focusField?: EditorFocusField,
  ) => void;
  clearEditorFocusRequest: () => void;
  setSheetSelectionPosition: (position: number | null) => void;
  close: () => void;
}

export type SessionStore = StoreApi<SessionState>;

const defaultDependencies: Omit<
  SessionDependencies,
  'draftStorage' | 'projectArchiveLimits'
> = {
  decodeImage: decodeImageFile,
  createThumbnailUrl: defaultCreateThumbnailUrl,
  revokeThumbnailUrl: defaultRevokeThumbnailUrl,
  createId: defaultCreateId,
};

function defaultCreateId(prefix: string): string {
  const randomPart =
    globalThis.crypto?.randomUUID?.() ??
    `${Date.now()}-${Math.random().toString(36).slice(2)}`;

  return `${prefix}-${randomPart}`;
}

export function createSessionStore(
  overrides: Partial<SessionDependencies> = {},
): SessionStore {
  const {
    draftStorage: overrideDraftStorage,
    projectArchiveLimits = DEFAULT_PROJECT_ARCHIVE_LIMITS,
    ...dependencyOverrides
  } = overrides;
  const dependencies = { ...defaultDependencies, ...dependencyOverrides };
  const draftStorage =
    overrideDraftStorage !== undefined
      ? overrideDraftStorage
      : getDefaultSessionDraftStorage();

  return createStore<SessionState>((set, get, api) => {
    let closed = false;
    let hydrated = draftStorage === null;
    let suppressPersistence = false;
    let relevantVersion = 0;
    let persistedVersion = 0;
    let persistenceEpoch = 0;
    let persistInFlight: Promise<void> | null = null;
    let persistTimer: ReturnType<typeof setTimeout> | null = null;
    let hydratePromise: Promise<void> | null = null;
    let draftPersistenceBlocked = false;
    let sessionEpoch = 0;
    let activeImportDecodes = 0;
    const importCommitQueue: QueuedImportTask[] = [];
    const pendingImportDecodes: QueuedImportTask[] = [];
    const knownAssets = new Map<string, { original: Blob; thumbnail: Blob }>();
    const decodePool = createDecodePool(DECODE_CONCURRENCY);

    function omitKey<T>(
      record: Record<string, T>,
      key: string,
    ): Record<string, T> {
      const next = { ...record };
      delete next[key];
      return next;
    }

    function updateImportReportItem(
      itemId: string,
      update: Partial<ImportReportItem>,
    ): void {
      if (closed) {
        return;
      }

      set((state) => ({
        importReport: state.importReport.map((item) =>
          item.id === itemId ? { ...item, ...update } : item,
        ),
      }));
    }

    function isCurrentImportTask(task: QueuedImportTask): boolean {
      return !closed && task.epoch === sessionEpoch;
    }

    function settleImportTask(task: QueuedImportTask): void {
      const outcome = task.outcome;

      if (!outcome || outcome.kind === 'stale' || !isCurrentImportTask(task)) {
        task.batch.remaining -= 1;

        if (task.batch.remaining === 0) {
          task.batch.resolve();
        }
        return;
      }

      if (outcome.kind === 'failed') {
        updateImportReportItem(task.itemId, {
          status: 'failed',
          error: outcome.error,
        });
        task.batch.remaining -= 1;

        if (task.batch.remaining === 0) {
          task.batch.resolve();
        }
        return;
      }

      const current = get();
      const imageId = dependencies.createId('image');
      const characterId = dependencies.createId('character');
      let thumbnailUrl: string;

      try {
        thumbnailUrl = dependencies.createThumbnailUrl(
          outcome.decoded.thumbnail,
        );
      } catch {
        updateImportReportItem(task.itemId, {
          status: 'failed',
          error: IMPORT_DECODE_MESSAGE,
        });
        task.batch.remaining -= 1;

        if (task.batch.remaining === 0) {
          task.batch.resolve();
        }
        return;
      }

      const image: ImageRecord = {
        id: imageId,
        fileName: task.file.name || 'Imagen sin nombre',
        format: outcome.decoded.format,
        width: outcome.decoded.width,
        height: outcome.decoded.height,
        original: task.file,
        thumbnail: outcome.decoded.thumbnail,
        thumbnailUrl,
      };
      const character: CharacterRecord = {
        id: characterId,
        imageId,
        name: resolveImportCharacterName(
          task.file.name,
          Object.values(current.characters).map((entry) => entry.name),
        ),
        focalPoint: { x: 0.5, y: 0.5 },
        zoom: 1,
      };
      const emptySlot = findFirstEmptySlot(current.slots);
      const nextSlots = [...current.slots];
      const placed = emptySlot !== -1;

      if (placed) {
        nextSlots[emptySlot] = characterId;
      }

      set({
        images: { ...current.images, [imageId]: image },
        characters: { ...current.characters, [characterId]: character },
        slots: nextSlots,
        activeCharacterId: placed ? characterId : current.activeCharacterId,
        selectionNotice: placed ? null : current.selectionNotice,
        importReport: current.importReport.map((item) =>
          item.id === task.itemId
            ? { ...item, status: 'imported', error: undefined }
            : item,
        ),
      });
      task.batch.remaining -= 1;

      if (task.batch.remaining === 0) {
        task.batch.resolve();
      }
    }

    function flushImportCommits(): void {
      while (importCommitQueue.length > 0) {
        const task = importCommitQueue[0];

        if (!task || task.outcome === null) {
          return;
        }

        importCommitQueue.shift();
        settleImportTask(task);
      }
    }

    function startImportTask(task: QueuedImportTask): void {
      activeImportDecodes += 1;
      void decodePool
        .run(async () => {
          if (!isCurrentImportTask(task)) {
            task.outcome = { kind: 'stale' };
            return;
          }

          updateImportReportItem(task.itemId, { status: 'processing' });
          const validationError = validateImportCandidate(task.file);

          if (validationError) {
            task.outcome = { kind: 'failed', error: validationError };
            return;
          }

          try {
            const decoded = await dependencies.decodeImage(task.file);

            if (!isCurrentImportTask(task)) {
              task.outcome = { kind: 'stale' };
              return;
            }

            task.outcome = { kind: 'success', decoded };
          } catch (error) {
            if (!isCurrentImportTask(task)) {
              task.outcome = { kind: 'stale' };
              return;
            }

            task.outcome = {
              kind: 'failed',
              error:
                error instanceof UnsupportedImageFormatError
                  ? IMPORT_UNSUPPORTED_MESSAGE
                  : IMPORT_DECODE_MESSAGE,
            };
          }
        })
        .catch(() => {
          task.outcome = isCurrentImportTask(task)
            ? { kind: 'failed', error: IMPORT_DECODE_MESSAGE }
            : { kind: 'stale' };
        })
        .finally(() => {
          activeImportDecodes -= 1;
          flushImportCommits();
          pumpImportDecodeQueue();
        });
    }

    function pumpImportDecodeQueue(): void {
      while (
        activeImportDecodes < DECODE_CONCURRENCY &&
        pendingImportDecodes.length > 0
      ) {
        const task = pendingImportDecodes.shift();

        if (!task) {
          return;
        }

        if (!isCurrentImportTask(task)) {
          task.outcome = { kind: 'stale' };
          flushImportCommits();
          continue;
        }

        startImportTask(task);
      }
    }

    function failReplacement(
      characterId: string,
      requestId: string,
      message: string,
    ): void {
      const current = get();
      const pending = current.pendingReplacements[characterId];

      if (
        !current.characters[characterId] ||
        !pending ||
        pending.requestId !== requestId
      ) {
        return;
      }

      set({
        pendingReplacements: omitKey(current.pendingReplacements, characterId),
        characterErrors: {
          ...current.characterErrors,
          [characterId]: message,
        },
      });
    }

    function isImageReferencedByOtherCharacter(
      imageId: string,
      exceptCharacterId: string,
    ): boolean {
      return Object.values(get().characters).some(
        (character) =>
          character.id !== exceptCharacterId && character.imageId === imageId,
      );
    }

    function updateCharacterFraming(
      characterId: string,
      focalPoint: FocalPoint,
      zoom: number,
    ): void {
      const current = get();
      const character = current.characters[characterId];

      if (!character) {
        return;
      }

      const image = current.images[character.imageId];

      if (!image) {
        return;
      }

      const next = normalizeFraming(
        { width: image.width, height: image.height },
        GUESSBOARD_CROP_TARGETS,
        focalPoint,
        zoom,
      );
      const changed =
        Math.abs(next.focalPoint.x - character.focalPoint.x) > 1e-6 ||
        Math.abs(next.focalPoint.y - character.focalPoint.y) > 1e-6 ||
        Math.abs(next.zoom - character.zoom) > 1e-6;

      if (!changed) {
        return;
      }

      set({
        characters: {
          ...current.characters,
          [characterId]: {
            ...character,
            focalPoint: next.focalPoint,
            zoom: next.zoom,
          },
        },
      });
    }

    function getDraftErrorMessage(
      error: unknown,
      mode: 'load' | 'save' | 'discard',
    ): string {
      const name =
        typeof error === 'object' &&
        error !== null &&
        'name' in error &&
        typeof (error as { name?: unknown }).name === 'string'
          ? (error as { name: string }).name
          : '';

      if (
        name === 'QuotaExceededError' ||
        (error instanceof Error && /quota/i.test(error.message))
      ) {
        return 'No se pudo guardar el borrador: el almacenamiento del navegador está lleno. La sesión actual sigue disponible, pero recargar puede perder los cambios.';
      }

      if (mode === 'load') {
        return 'No se pudo leer el borrador guardado en este dispositivo; se ha iniciado una sesión nueva.';
      }

      if (mode === 'discard') {
        return 'No se pudo descartar el borrador guardado. Inténtalo de nuevo.';
      }

      return 'No se pudo guardar el borrador en este dispositivo. La sesión actual sigue disponible; puedes reintentar el guardado.';
    }

    function hasDraftChanges(
      next: SessionState,
      previous: SessionState,
    ): boolean {
      return (
        next.images !== previous.images ||
        next.characters !== previous.characters ||
        next.slots !== previous.slots ||
        next.activeView !== previous.activeView ||
        next.activeCharacterId !== previous.activeCharacterId ||
        next.visibleSide !== previous.visibleSide ||
        next.theme !== previous.theme ||
        next.includeCutMarks !== previous.includeCutMarks ||
        next.includeTitleBar !== previous.includeTitleBar ||
        next.colorGridLines !== previous.colorGridLines ||
        next.sheetTitle !== previous.sheetTitle
      );
    }

    function cancelScheduledPersist(): void {
      if (persistTimer !== null) {
        clearTimeout(persistTimer);
        persistTimer = null;
      }
    }

    function schedulePersist(): void {
      if (
        closed ||
        !hydrated ||
        !draftStorage ||
        suppressPersistence ||
        draftPersistenceBlocked
      ) {
        return;
      }

      relevantVersion += 1;

      if (get().draftStatus !== 'saving' || get().draftError !== null) {
        set({ draftStatus: 'saving', draftError: null });
      }

      cancelScheduledPersist();
      persistTimer = setTimeout(() => {
        persistTimer = null;
        void runPersistLoop();
      }, SESSION_DRAFT_SAVE_DEBOUNCE_MS);
    }

    async function persistOnce(): Promise<number | null> {
      if (!draftStorage || closed || draftPersistenceBlocked) {
        return null;
      }

      const storage = draftStorage;
      const epoch = persistenceEpoch;
      const savedState = get();
      const imageEntries = Object.entries(savedState.images);

      if (
        imageEntries.length === 0 &&
        Object.keys(savedState.characters).length === 0
      ) {
        await storage.clear();

        if (closed || epoch !== persistenceEpoch) {
          return null;
        }

        knownAssets.clear();
        return Date.now();
      }

      for (const [imageId, image] of imageEntries) {
        if (closed || epoch !== persistenceEpoch) {
          return null;
        }

        const known = knownAssets.get(imageId);

        if (
          !known ||
          known.original !== image.original ||
          known.thumbnail !== image.thumbnail
        ) {
          const asset: SessionDraftAsset = {
            imageId,
            original: image.original,
            thumbnail: image.thumbnail,
          };
          await storage.putAsset(asset);

          if (closed || epoch !== persistenceEpoch) {
            return null;
          }

          knownAssets.set(imageId, {
            original: image.original,
            thumbnail: image.thumbnail,
          });
        }
      }

      if (closed || epoch !== persistenceEpoch) {
        return null;
      }

      const savedAt = Date.now();

      await storage.saveSnapshot(
        createSessionDraftSnapshot(savedState, savedAt),
      );

      if (closed || epoch !== persistenceEpoch) {
        return null;
      }

      const currentImageIds = new Set(imageEntries.map(([imageId]) => imageId));
      const staleAssetIds = [...knownAssets.keys()].filter(
        (imageId) => !currentImageIds.has(imageId),
      );

      if (staleAssetIds.length > 0) {
        await storage.deleteAssets(staleAssetIds);

        if (closed || epoch !== persistenceEpoch) {
          return null;
        }

        for (const imageId of staleAssetIds) {
          knownAssets.delete(imageId);
        }
      }

      return savedAt;
    }

    async function runPersistLoop(): Promise<void> {
      if (closed || !hydrated || !draftStorage) {
        return;
      }

      if (persistInFlight) {
        await persistInFlight;
      }

      if (closed || persistedVersion >= relevantVersion) {
        return;
      }

      const epoch = persistenceEpoch;
      const task = (async () => {
        try {
          while (
            !closed &&
            epoch === persistenceEpoch &&
            persistedVersion < relevantVersion
          ) {
            const version = relevantVersion;
            const savedAt = await persistOnce();

            if (closed || epoch !== persistenceEpoch) {
              return;
            }

            if (savedAt === null) {
              return;
            }

            persistedVersion = version;
            set({
              draftSavedAt: savedAt,
              draftStatus: 'saved',
              draftError: null,
            });
          }
        } catch (error) {
          if (!closed && epoch === persistenceEpoch) {
            set({
              draftStatus: 'error',
              draftError: getDraftErrorMessage(error, 'save'),
            });
          }
        }
      })();

      persistInFlight = task;

      try {
        await task;
      } finally {
        if (persistInFlight === task) {
          persistInFlight = null;
        }
      }
    }

    function hasCompleteDraftAssets(
      snapshot: SessionDraftSnapshot,
      assets: Record<string, SessionDraftAsset>,
    ): boolean {
      return Object.keys(snapshot.images).every((imageId) => {
        const asset = assets[imageId];
        return (
          asset !== undefined &&
          asset.original instanceof Blob &&
          asset.thumbnail instanceof Blob
        );
      });
    }

    function restoreImagesFromDraft(
      snapshot: SessionDraftSnapshot,
      assets: Record<string, SessionDraftAsset>,
    ): {
      images: Record<string, ImageRecord>;
      createdUrls: string[];
    } {
      const images: Record<string, ImageRecord> = {};
      const createdUrls: string[] = [];

      try {
        for (const [imageId, draftImage] of Object.entries(snapshot.images)) {
          const asset = assets[imageId];

          if (!asset) {
            throw new Error(`Missing asset for image ${imageId}.`);
          }

          const thumbnailUrl = dependencies.createThumbnailUrl(asset.thumbnail);
          createdUrls.push(thumbnailUrl);
          images[imageId] = {
            ...draftImage,
            original: asset.original,
            thumbnail: asset.thumbnail,
            thumbnailUrl,
          };
        }
        return { images, createdUrls };
      } catch (error) {
        for (const url of createdUrls) {
          dependencies.revokeThumbnailUrl(url);
        }
        throw error;
      }
    }

    async function hydrateDraftInternal(): Promise<void> {
      if (hydrated || closed) {
        return;
      }

      const storage = draftStorage;

      if (!storage) {
        hydrated = true;
        set({ sessionHydrated: true, draftStatus: 'unavailable' });
        return;
      }

      try {
        const stored = await storage.load();

        if (closed) {
          return;
        }

        if (!stored) {
          hydrated = true;
          set({
            sessionHydrated: true,
            draftStatus: 'idle',
            draftError: null,
          });
          return;
        }

        const validation = validateSessionDraftResult(stored.snapshot);

        if (!validation.ok && validation.error !== 'malformed') {
          knownAssets.clear();
          draftPersistenceBlocked = true;
          suppressPersistence = true;
          hydrated = true;
          sessionEpoch += 1;
          set({
            sessionHydrated: true,
            draftStatus: 'error',
            draftSavedAt: null,
            draftRecovered: false,
            draftError: getSessionDraftRecoveryErrorMessage(validation.error),
            draftPersistenceBlocked: true,
          });
          suppressPersistence = false;
          return;
        }

        const snapshot = validation.ok ? validation.snapshot : null;

        if (!snapshot || !hasCompleteDraftAssets(snapshot, stored.assets)) {
          try {
            await storage.clear();
          } catch {
            // A corrupt draft should not block a fresh session.
          }

          if (closed) {
            return;
          }

          knownAssets.clear();
          draftPersistenceBlocked = false;
          suppressPersistence = true;
          hydrated = true;
          sessionEpoch += 1;
          set({
            sessionHydrated: true,
            draftStatus: 'idle',
            draftSavedAt: null,
            draftRecovered: false,
            draftError:
              'El borrador guardado no se pudo recuperar; se ha iniciado una sesión nueva.',
            draftPersistenceBlocked: false,
          });
          suppressPersistence = false;
          return;
        }

        const restored = restoreImagesFromDraft(snapshot, stored.assets);

        if (closed) {
          for (const url of restored.createdUrls) {
            dependencies.revokeThumbnailUrl(url);
          }
          return;
        }

        const characters: Record<string, CharacterRecord> = {};

        for (const [characterId, character] of Object.entries(
          snapshot.characters,
        )) {
          characters[characterId] = {
            ...character,
            focalPoint: { ...character.focalPoint },
          };
        }

        knownAssets.clear();

        for (const [imageId, asset] of Object.entries(stored.assets)) {
          if (
            asset.original instanceof Blob &&
            asset.thumbnail instanceof Blob
          ) {
            knownAssets.set(imageId, {
              original: asset.original,
              thumbnail: asset.thumbnail,
            });
          }
        }

        draftPersistenceBlocked = false;
        suppressPersistence = true;
        hydrated = true;
        sessionEpoch += 1;
        set({
          images: restored.images,
          characters,
          slots: [...snapshot.slots],
          activeView: snapshot.activeView,
          activeCharacterId: snapshot.activeCharacterId,
          editorFocusRequest: null,
          nameCorrectionFlow: false,
          sheetSelectionPosition: null,
          visibleSide: snapshot.visibleSide,
          theme: copySheetThemeSelection(snapshot.theme),
          includeCutMarks: snapshot.includeCutMarks,
          includeTitleBar: snapshot.includeTitleBar,
          colorGridLines: snapshot.colorGridLines,
          sheetTitle: snapshot.sheetTitle,
          importReport: [],
          pendingReplacements: {},
          characterErrors: {},
          selectionNotice: null,
          sessionHydrated: true,
          draftStatus: 'saved',
          draftSavedAt: snapshot.savedAt,
          draftRecovered: true,
          draftError: null,
          draftPersistenceBlocked: false,
        });
        suppressPersistence = false;
      } catch (error) {
        if (closed) {
          return;
        }

        hydrated = true;
        knownAssets.clear();
        suppressPersistence = true;
        set({
          sessionHydrated: true,
          draftStatus: 'error',
          draftError: getDraftErrorMessage(error, 'load'),
        });
        suppressPersistence = false;
      }
    }

    async function discardDraftInternal(): Promise<void> {
      if (closed) {
        return;
      }

      cancelScheduledPersist();
      suppressPersistence = true;
      persistenceEpoch += 1;

      try {
        if (persistInFlight) {
          await persistInFlight;
        }

        if (draftStorage) {
          await draftStorage.clear();
        }
      } catch (error) {
        if (!closed) {
          suppressPersistence = false;
          set({
            draftStatus: 'error',
            draftError: getDraftErrorMessage(error, 'discard'),
          });
        }
        return;
      }

      if (closed) {
        return;
      }

      const current = get();

      for (const image of Object.values(current.images)) {
        dependencies.revokeThumbnailUrl(image.thumbnailUrl);
      }

      knownAssets.clear();
      persistedVersion = relevantVersion;
      draftPersistenceBlocked = false;
      hydrated = true;
      sessionEpoch += 1;
      set({
        images: {},
        characters: {},
        slots: createMainSlots(),
        activeView: 'gallery',
        activeCharacterId: null,
        editorFocusRequest: null,
        nameCorrectionFlow: false,
        sheetSelectionPosition: null,
        visibleSide: 'blue',
        theme: createNewSessionSheetTheme(),
        includeCutMarks: false,
        includeTitleBar: DEFAULT_INCLUDE_TITLE_BAR,
        colorGridLines: DEFAULT_COLOR_GRID_LINES,
        sheetTitle: DEFAULT_SHEET_TITLE,
        importReport: [],
        pendingReplacements: {},
        characterErrors: {},
        selectionNotice: null,
        sessionHydrated: true,
        draftStatus: draftStorage ? 'idle' : 'unavailable',
        draftSavedAt: null,
        draftRecovered: false,
        draftError: null,
        draftPersistenceBlocked: false,
      });
      suppressPersistence = false;
    }

    api.subscribe((state, previousState) => {
      if (
        closed ||
        suppressPersistence ||
        !hydrated ||
        !draftStorage ||
        !hasDraftChanges(state, previousState)
      ) {
        return;
      }

      schedulePersist();
    });

    return {
      templateId: GUESSBOARD_TEMPLATE.id,
      templateRevision: GUESSBOARD_TEMPLATE.revision,
      images: {},
      characters: {},
      slots: createMainSlots(),
      activeView: 'gallery',
      activeCharacterId: null,
      editorFocusRequest: null,
      nameCorrectionFlow: false,
      sheetSelectionPosition: null,
      visibleSide: 'blue',
      theme: createNewSessionSheetTheme(),
      includeCutMarks: false,
      includeTitleBar: DEFAULT_INCLUDE_TITLE_BAR,
      colorGridLines: DEFAULT_COLOR_GRID_LINES,
      sheetTitle: DEFAULT_SHEET_TITLE,
      importReport: [],
      pendingReplacements: {},
      characterErrors: {},
      selectionNotice: null,
      sessionHydrated: draftStorage === null,
      draftStatus: draftStorage === null ? 'unavailable' : 'idle',
      draftSavedAt: null,
      draftRecovered: false,
      draftError: null,
      draftPersistenceBlocked: false,

      setActiveView(view) {
        set({
          activeView: view,
          editorFocusRequest: null,
          nameCorrectionFlow: false,
        });
      },

      setVisibleSide(side) {
        if (get().visibleSide === side) {
          return;
        }

        set({ visibleSide: side });
      },

      setSheetTheme(selection) {
        if (!isSupportedSheetThemeSelection(selection)) {
          return false;
        }

        const current = get();

        if (
          current.theme.id === selection.id &&
          current.theme.revision === selection.revision
        ) {
          return false;
        }

        set({ theme: copySheetThemeSelection(selection) });
        return true;
      },

      setIncludeCutMarks(value) {
        if (get().includeCutMarks === value) {
          return;
        }

        set({ includeCutMarks: value });
      },

      setIncludeTitleBar(value) {
        if (get().includeTitleBar === value) {
          return;
        }

        set({ includeTitleBar: value });
      },

      setColorGridLines(value) {
        if (get().colorGridLines === value) {
          return;
        }

        set({ colorGridLines: value });
      },

      setSheetTitle(title) {
        if (get().sheetTitle === title) {
          return;
        }

        set({ sheetTitle: title });
      },

      hydrateDraft() {
        if (hydrated || closed) {
          return Promise.resolve();
        }

        if (hydratePromise) {
          return hydratePromise;
        }

        hydratePromise = hydrateDraftInternal().finally(() => {
          hydratePromise = null;
        });
        return hydratePromise;
      },

      async flushDraftSave() {
        cancelScheduledPersist();
        await runPersistLoop();
      },

      retryDraftSave() {
        if (!draftStorage || !hydrated || closed || draftPersistenceBlocked) {
          return;
        }

        cancelScheduledPersist();

        if (persistedVersion >= relevantVersion) {
          relevantVersion = persistedVersion + 1;
        }

        set({ draftStatus: 'saving', draftError: null });
        void runPersistLoop();
      },

      discardDraft() {
        return discardDraftInternal();
      },

      dismissDraftRecovery() {
        if (!get().draftRecovered) {
          return;
        }

        set({ draftRecovered: false });
      },

      async exportProject(projectName) {
        if (closed) {
          return { ok: false, error: 'cancelled' };
        }

        const state = get();

        if (
          Object.keys(state.images).length === 0 &&
          Object.keys(state.characters).length === 0
        ) {
          return { ok: false, error: 'empty' };
        }

        const name = normalizeProjectName(projectName);

        try {
          const blob = await createProjectArchive(
            {
              images: state.images,
              characters: state.characters,
              slots: state.slots,
              activeView: state.activeView,
              activeCharacterId: state.activeCharacterId,
              visibleSide: state.visibleSide,
              theme: state.theme,
              includeCutMarks: state.includeCutMarks,
              includeTitleBar: state.includeTitleBar,
              colorGridLines: state.colorGridLines,
              sheetTitle: state.sheetTitle,
            },
            name,
          );

          if (closed) {
            return { ok: false, error: 'cancelled' };
          }

          return {
            ok: true,
            blob,
            fileName: `${name}${PROJECT_ARCHIVE_EXTENSION}`,
            projectName: name,
          };
        } catch {
          return { ok: false, error: 'write-failed' };
        }
      },

      async openProject(file) {
        if (closed) {
          return { ok: false, error: 'cancelled' };
        }

        const parsed = await parseProjectArchive(file, projectArchiveLimits);

        if (closed) {
          return { ok: false, error: 'cancelled' };
        }

        if (!parsed.ok) {
          return parsed;
        }

        const archive = parsed.archive;
        const manifest = archive.manifest;
        const imageEntries = Object.entries(manifest.images);
        const decodedById = new Map<string, DecodedImage>();
        let nextIndex = 0;
        let decodeFailed = false;
        let metadataMismatch = false;

        async function decodeWorker() {
          while (
            !closed &&
            !decodeFailed &&
            !metadataMismatch &&
            nextIndex < imageEntries.length
          ) {
            const index = nextIndex;
            nextIndex += 1;
            const entry = imageEntries[index];

            if (!entry) {
              return;
            }

            const [imageId, manifestImage] = entry;
            const original = archive.images[imageId];

            if (!original) {
              metadataMismatch = true;
              return;
            }

            let decoded: DecodedImage;

            try {
              decoded = await decodePool.run(() =>
                dependencies.decodeImage(original),
              );
            } catch {
              decodeFailed = true;
              return;
            }

            if (
              decoded.format !== manifestImage.format ||
              decoded.width !== manifestImage.width ||
              decoded.height !== manifestImage.height
            ) {
              metadataMismatch = true;
              return;
            }

            decodedById.set(imageId, decoded);
          }
        }

        const workerCount = Math.min(DECODE_CONCURRENCY, imageEntries.length);

        await Promise.all(
          Array.from({ length: workerCount }, () => decodeWorker()),
        );

        if (closed) {
          return { ok: false, error: 'cancelled' };
        }

        if (decodeFailed) {
          return { ok: false, error: 'decode-failed' };
        }

        if (metadataMismatch || decodedById.size !== imageEntries.length) {
          return { ok: false, error: 'malformed' };
        }

        const nextImages: Record<string, ImageRecord> = {};
        const createdUrls: string[] = [];

        try {
          for (const [imageId, manifestImage] of imageEntries) {
            const decoded = decodedById.get(imageId);
            const original = archive.images[imageId];

            if (!decoded || !original) {
              throw new Error(`Missing decoded image ${imageId}.`);
            }

            const thumbnailUrl = dependencies.createThumbnailUrl(
              decoded.thumbnail,
            );
            createdUrls.push(thumbnailUrl);
            nextImages[imageId] = {
              id: manifestImage.id,
              fileName: manifestImage.fileName,
              format: manifestImage.format,
              width: manifestImage.width,
              height: manifestImage.height,
              original,
              thumbnail: decoded.thumbnail,
              thumbnailUrl,
            };
          }
        } catch {
          for (const url of createdUrls) {
            dependencies.revokeThumbnailUrl(url);
          }

          return { ok: false, error: 'decode-failed' };
        }

        const nextCharacters: Record<string, CharacterRecord> = {};

        for (const [characterId, character] of Object.entries(
          manifest.characters,
        )) {
          nextCharacters[characterId] = {
            ...character,
            focalPoint: { ...character.focalPoint },
          };
        }

        const current = get();
        const previousImages = current.images;
        sessionEpoch += 1;

        set({
          images: nextImages,
          characters: nextCharacters,
          slots: [...manifest.slots],
          activeView: manifest.activeView,
          activeCharacterId: manifest.activeCharacterId,
          editorFocusRequest: null,
          nameCorrectionFlow: false,
          sheetSelectionPosition: null,
          visibleSide: manifest.visibleSide,
          theme: copySheetThemeSelection(manifest.theme),
          includeCutMarks: manifest.includeCutMarks,
          includeTitleBar: manifest.includeTitleBar,
          colorGridLines: manifest.colorGridLines,
          sheetTitle: manifest.sheetTitle,
          importReport: [],
          pendingReplacements: {},
          characterErrors: {},
          selectionNotice: null,
          draftRecovered: false,
        });

        for (const image of Object.values(previousImages)) {
          dependencies.revokeThumbnailUrl(image.thumbnailUrl);
        }

        return {
          ok: true,
          projectName: manifest.name,
          savedAt: manifest.savedAt,
        };
      },

      importFiles(files) {
        if (closed) {
          return Promise.resolve();
        }

        const inputFiles = Array.from(files);

        if (inputFiles.length === 0) {
          return Promise.resolve();
        }

        const epoch = sessionEpoch;
        let resolveBatch!: () => void;
        const batchPromise = new Promise<void>((resolve) => {
          resolveBatch = resolve;
        });
        const batch: ImportBatch = {
          remaining: inputFiles.length,
          resolve: resolveBatch,
        };
        const reportItems: ImportReportItem[] = [];
        const tasks: QueuedImportTask[] = [];

        for (const file of inputFiles) {
          const itemId = dependencies.createId('import');
          reportItems.push({
            id: itemId,
            fileName: file.name || 'Archivo sin nombre',
            status: 'queued',
          });
          tasks.push({
            itemId,
            file,
            epoch,
            outcome: null,
            batch,
          });
        }

        const current = get();
        const hasActiveImport = current.importReport.some(isActiveImportItem);

        set({
          importReport: hasActiveImport
            ? [...current.importReport, ...reportItems]
            : reportItems,
        });

        for (const task of tasks) {
          importCommitQueue.push(task);
          pendingImportDecodes.push(task);
        }

        pumpImportDecodeQueue();

        return batchPromise;
      },

      selectCharacter(characterId) {
        const current = get();

        if (!current.characters[characterId]) {
          return;
        }

        if (isCharacterSelected(current.slots, characterId)) {
          set({
            activeCharacterId: characterId,
            selectionNotice: 'Este personaje ya está seleccionado.',
          });
          return;
        }

        const result = selectCharacterInSlots(current.slots, characterId);

        if (!result.ok) {
          set({
            selectionNotice:
              result.reason === 'limit'
                ? SELECTION_LIMIT_MESSAGE
                : 'No se pudo seleccionar el personaje.',
          });
          return;
        }

        set({
          slots: result.slots,
          activeCharacterId: characterId,
          selectionNotice: null,
        });
      },

      deselectCharacter(characterId) {
        const current = get();

        if (!current.characters[characterId]) {
          return;
        }

        set({
          slots: deselectCharacterInSlots(current.slots, characterId),
          selectionNotice: null,
        });
      },

      selectAllCharacters() {
        const current = get();
        const newestFirst = listCharactersNewestFirst(current.characters);

        if (newestFirst.length === 0) {
          return;
        }

        const nextSlots = selectAllCharactersInSlots(
          current.slots,
          newestFirst.map((character) => character.id),
        );
        const activeCharacterId =
          current.activeCharacterId &&
          nextSlots.includes(current.activeCharacterId)
            ? current.activeCharacterId
            : (nextSlots.find((slot): slot is string => slot !== null) ?? null);

        set({
          slots: nextSlots,
          activeCharacterId,
          selectionNotice: null,
        });
      },

      deselectAllCharacters() {
        const current = get();

        if (
          getSelectedCount(current.slots) === 0 &&
          current.selectionNotice === null
        ) {
          return;
        }

        set({
          slots: createMainSlots(current.slots.length),
          selectionNotice: null,
        });
      },

      addAvailableExtras() {
        const current = get();
        const selectedIds = new Set(
          current.slots.filter((slot): slot is string => slot !== null),
        );
        const extrasNewestFirst = listCharactersNewestFirst(
          current.characters,
        ).filter((character) => !selectedIds.has(character.id));
        const nextSlots = [...current.slots];
        let added = 0;
        let firstAddedId: string | null = null;

        for (const extra of extrasNewestFirst) {
          const emptySlot = findFirstEmptySlot(nextSlots);

          if (emptySlot === -1) {
            break;
          }

          nextSlots[emptySlot] = extra.id;
          added += 1;
          firstAddedId ??= extra.id;
        }

        if (added === 0) {
          return 0;
        }

        const activeCharacterId =
          current.activeCharacterId &&
          nextSlots.includes(current.activeCharacterId)
            ? current.activeCharacterId
            : firstAddedId;

        set({
          slots: nextSlots,
          activeCharacterId,
          selectionNotice: null,
        });
        return added;
      },

      replaceSelectedWithExtra(selectedCharacterId, extraCharacterId) {
        const current = get();

        if (
          selectedCharacterId === extraCharacterId ||
          !current.characters[selectedCharacterId] ||
          !current.characters[extraCharacterId]
        ) {
          return false;
        }

        const slotIndex = current.slots.indexOf(selectedCharacterId);

        if (
          slotIndex === -1 ||
          isCharacterSelected(current.slots, extraCharacterId)
        ) {
          return false;
        }

        const nextSlots = [...current.slots];
        nextSlots[slotIndex] = extraCharacterId;
        set({
          slots: nextSlots,
          activeCharacterId: extraCharacterId,
          selectionNotice: null,
        });
        return true;
      },

      swapSlots(fromIndex, toIndex) {
        const current = get();
        const nextSlots = swapSlots(current.slots, fromIndex, toIndex);

        if (nextSlots === current.slots) {
          return;
        }

        set({
          slots: nextSlots,
          selectionNotice: null,
        });
      },

      async replaceCharacter(characterId, file) {
        if (closed || !get().characters[characterId]) {
          return;
        }

        const requestId = dependencies.createId('request');

        set((state) => ({
          pendingReplacements: {
            ...state.pendingReplacements,
            [characterId]: {
              requestId,
              fileName: file.name || 'Archivo sin nombre',
            },
          },
          characterErrors: omitKey(state.characterErrors, characterId),
        }));

        const validationError = validateImportCandidate(file);

        if (validationError) {
          failReplacement(characterId, requestId, validationError);
          return;
        }

        let decoded: DecodedImage;

        try {
          decoded = await decodePool.run(async () => {
            const current = get();
            const pending = current.pendingReplacements[characterId];

            if (
              !current.characters[characterId] ||
              !pending ||
              pending.requestId !== requestId
            ) {
              throw STALE_REPLACEMENT;
            }

            return dependencies.decodeImage(file);
          });
        } catch (error) {
          if (error === STALE_REPLACEMENT) {
            return;
          }

          failReplacement(
            characterId,
            requestId,
            error instanceof UnsupportedImageFormatError
              ? IMPORT_UNSUPPORTED_MESSAGE
              : IMPORT_DECODE_MESSAGE,
          );
          return;
        }

        if (closed) {
          return;
        }

        const current = get();
        const pending = current.pendingReplacements[characterId];
        const character = current.characters[characterId];

        if (!character || !pending || pending.requestId !== requestId) {
          return;
        }

        let thumbnailUrl: string;

        try {
          thumbnailUrl = dependencies.createThumbnailUrl(decoded.thumbnail);
        } catch {
          failReplacement(characterId, requestId, IMPORT_DECODE_MESSAGE);
          return;
        }

        const oldImage = current.images[character.imageId];
        const imageId = dependencies.createId('image');
        const newImage: ImageRecord = {
          id: imageId,
          fileName: file.name || 'Imagen sin nombre',
          format: decoded.format,
          width: decoded.width,
          height: decoded.height,
          original: file,
          thumbnail: decoded.thumbnail,
          thumbnailUrl,
        };
        const nextImages: Record<string, ImageRecord> = {
          ...current.images,
          [imageId]: newImage,
        };
        const canDeleteOldImage =
          oldImage !== undefined &&
          !isImageReferencedByOtherCharacter(oldImage.id, characterId);

        if (canDeleteOldImage) {
          delete nextImages[oldImage.id];
        }

        set({
          images: nextImages,
          characters: {
            ...current.characters,
            [characterId]: {
              ...character,
              imageId,
              focalPoint: { x: 0.5, y: 0.5 },
              zoom: 1,
            },
          },
          pendingReplacements: omitKey(
            current.pendingReplacements,
            characterId,
          ),
          characterErrors: omitKey(current.characterErrors, characterId),
        });

        if (canDeleteOldImage) {
          dependencies.revokeThumbnailUrl(oldImage.thumbnailUrl);
        }
      },

      removeCharacter(characterId) {
        const current = get();
        const character = current.characters[characterId];

        if (!character) {
          return;
        }

        const image = current.images[character.imageId];
        const nextCharacters = omitKey(current.characters, characterId);
        const nextImages = omitKey(current.images, character.imageId);
        const wasSelected = isCharacterSelected(current.slots, characterId);

        set({
          characters: nextCharacters,
          images: nextImages,
          slots: deselectCharacterInSlots(current.slots, characterId),
          activeCharacterId:
            current.activeCharacterId === characterId
              ? null
              : current.activeCharacterId,
          pendingReplacements: omitKey(
            current.pendingReplacements,
            characterId,
          ),
          characterErrors: omitKey(current.characterErrors, characterId),
          selectionNotice: wasSelected ? null : current.selectionNotice,
        });

        if (image) {
          dependencies.revokeThumbnailUrl(image.thumbnailUrl);
        }
      },

      setCharacterFraming(characterId, focalPoint, zoom) {
        updateCharacterFraming(characterId, focalPoint, zoom);
      },

      resetCharacterFraming(characterId) {
        updateCharacterFraming(characterId, DEFAULT_FOCAL_POINT, DEFAULT_ZOOM);
      },

      setCharacterName(characterId, name) {
        const current = get();
        const character = current.characters[characterId];

        if (!character || character.name === name) {
          return;
        }

        set({
          characters: {
            ...current.characters,
            [characterId]: {
              ...character,
              name,
            },
          },
        });
      },

      setActiveCharacter(characterId) {
        const current = get();

        if (
          !current.characters[characterId] ||
          current.activeCharacterId === characterId
        ) {
          return;
        }

        set({ activeCharacterId: characterId, editorFocusRequest: null });
      },

      openCharacterInEditor(characterId, focusField) {
        const current = get();

        if (!current.characters[characterId]) {
          return;
        }

        set({
          activeView: 'editor',
          activeCharacterId: characterId,
          editorFocusRequest: focusField
            ? { characterId, field: focusField }
            : null,
          nameCorrectionFlow: focusField === 'name',
        });
      },

      clearEditorFocusRequest() {
        if (!get().editorFocusRequest) {
          return;
        }

        set({ editorFocusRequest: null });
      },

      setSheetSelectionPosition(position) {
        const current = get();

        if (position !== null) {
          if (
            !Number.isInteger(position) ||
            position < 0 ||
            position >= current.slots.length
          ) {
            return;
          }
        }

        if (current.sheetSelectionPosition === position) {
          return;
        }

        set({ sheetSelectionPosition: position });
      },

      close() {
        if (closed) {
          return;
        }

        closed = true;
        cancelScheduledPersist();
        draftPersistenceBlocked = false;
        persistenceEpoch += 1;
        sessionEpoch += 1;

        const current = get();

        for (const image of Object.values(current.images)) {
          dependencies.revokeThumbnailUrl(image.thumbnailUrl);
        }

        set({
          images: {},
          characters: {},
          slots: createMainSlots(),
          activeView: 'gallery',
          activeCharacterId: null,
          editorFocusRequest: null,
          nameCorrectionFlow: false,
          sheetSelectionPosition: null,
          visibleSide: 'blue',
          theme: createNewSessionSheetTheme(),
          includeCutMarks: false,
          includeTitleBar: DEFAULT_INCLUDE_TITLE_BAR,
          colorGridLines: DEFAULT_COLOR_GRID_LINES,
          sheetTitle: DEFAULT_SHEET_TITLE,
          importReport: [],
          pendingReplacements: {},
          characterErrors: {},
          selectionNotice: null,
          sessionHydrated: true,
          draftStatus: 'unavailable',
          draftSavedAt: null,
          draftRecovered: false,
          draftError: null,
          draftPersistenceBlocked: false,
        });
      },
    };
  });
}
