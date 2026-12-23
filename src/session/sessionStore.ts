import { createStore, type StoreApi } from 'zustand/vanilla';
import {
  UnsupportedImageFormatError,
  decodeImageFile,
  type DecodedImage,
} from '../browser/imageDecoder';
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
  getCharacterName,
  validateImportCandidate,
} from '../domain/importRules';
import {
  SELECTION_LIMIT_MESSAGE,
  createMainSlots,
  deselectCharacterInSlots,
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
import { GUESSBOARD_TEMPLATE, type SheetSide } from '../domain/template';

export const DECODE_CONCURRENCY = 3;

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

export interface SessionDependencies {
  decodeImage: (file: Blob) => Promise<DecodedImage>;
  createThumbnailUrl: (thumbnail: Blob) => string;
  revokeThumbnailUrl: (url: string) => void;
  createId: (prefix: string) => string;
}

export interface SessionState {
  templateId: string;
  templateRevision: number;
  images: Record<string, ImageRecord>;
  characters: Record<string, CharacterRecord>;
  slots: (string | null)[];
  activeView: ViewId;
  activeCharacterId: string | null;
  visibleSide: SheetSide;
  importReport: ImportReportItem[];
  pendingReplacements: Record<string, PendingReplacement>;
  characterErrors: Record<string, string>;
  selectionNotice: string | null;
  setActiveView: (view: ViewId) => void;
  setVisibleSide: (side: SheetSide) => void;
  importFiles: (files: readonly File[]) => Promise<void>;
  selectCharacter: (characterId: string) => void;
  deselectCharacter: (characterId: string) => void;
  selectAllCharacters: () => void;
  deselectAllCharacters: () => void;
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
  close: () => void;
}

export type SessionStore = StoreApi<SessionState>;

const defaultDependencies: SessionDependencies = {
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
  const dependencies = { ...defaultDependencies, ...overrides };

  return createStore<SessionState>((set, get) => {
    let closed = false;
    const decodePool = createDecodePool(DECODE_CONCURRENCY);

    function omitKey<T>(
      record: Record<string, T>,
      key: string,
    ): Record<string, T> {
      const next = { ...record };
      delete next[key];
      return next;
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

    return {
      templateId: GUESSBOARD_TEMPLATE.id,
      templateRevision: GUESSBOARD_TEMPLATE.revision,
      images: {},
      characters: {},
      slots: createMainSlots(),
      activeView: 'gallery',
      activeCharacterId: null,
      visibleSide: 'blue',
      importReport: [],
      pendingReplacements: {},
      characterErrors: {},
      selectionNotice: null,

      setActiveView(view) {
        set({ activeView: view });
      },

      setVisibleSide(side) {
        if (get().visibleSide === side) {
          return;
        }

        set({ visibleSide: side });
      },

      async importFiles(files) {
        if (closed) {
          return;
        }

        const inputFiles = Array.from(files);

        if (
          inputFiles.length === 0 ||
          get().importReport.some(
            (item) => item.status === 'queued' || item.status === 'processing',
          )
        ) {
          return;
        }

        const reportItems: ImportReportItem[] = inputFiles.map((file) => ({
          id: dependencies.createId('import'),
          fileName: file.name || 'Archivo sin nombre',
          status: 'queued',
        }));

        set({ importReport: reportItems });

        let nextIndex = 0;

        function updateReportItem(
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

        async function processFile(file: File, item: ImportReportItem) {
          if (closed) {
            return;
          }

          updateReportItem(item.id, { status: 'processing' });

          const validationError = validateImportCandidate(file);

          if (validationError) {
            updateReportItem(item.id, {
              status: 'failed',
              error: validationError,
            });
            return;
          }

          let decoded: DecodedImage;

          try {
            decoded = await decodePool.run(() =>
              dependencies.decodeImage(file),
            );
          } catch (error) {
            updateReportItem(item.id, {
              status: 'failed',
              error:
                error instanceof UnsupportedImageFormatError
                  ? IMPORT_UNSUPPORTED_MESSAGE
                  : IMPORT_DECODE_MESSAGE,
            });
            return;
          }

          if (closed) {
            return;
          }

          const imageId = dependencies.createId('image');
          const characterId = dependencies.createId('character');
          const thumbnailUrl = dependencies.createThumbnailUrl(
            decoded.thumbnail,
          );
          const image: ImageRecord = {
            id: imageId,
            fileName: file.name || 'Imagen sin nombre',
            format: decoded.format,
            width: decoded.width,
            height: decoded.height,
            original: file,
            thumbnailUrl,
          };
          const character: CharacterRecord = {
            id: characterId,
            imageId,
            name: getCharacterName(file.name),
            focalPoint: { x: 0.5, y: 0.5 },
            zoom: 1,
          };

          set((state) => ({
            images: { ...state.images, [imageId]: image },
            characters: { ...state.characters, [characterId]: character },
            importReport: state.importReport.map((reportItem) =>
              reportItem.id === item.id
                ? { ...reportItem, status: 'imported', error: undefined }
                : reportItem,
            ),
          }));
        }

        async function worker() {
          while (!closed && nextIndex < inputFiles.length) {
            const index = nextIndex;
            nextIndex += 1;
            const file = inputFiles[index];
            const item = reportItems[index];

            if (file && item) {
              await processFile(file, item);
            }
          }
        }

        const workerCount = Math.min(DECODE_CONCURRENCY, inputFiles.length);
        await Promise.all(Array.from({ length: workerCount }, () => worker()));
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

        set({ activeCharacterId: characterId });
      },

      close() {
        if (closed) {
          return;
        }

        closed = true;

        const current = get();

        for (const image of Object.values(current.images)) {
          dependencies.revokeThumbnailUrl(image.thumbnailUrl);
        }

        set({
          images: {},
          characters: {},
          slots: createMainSlots(),
          activeCharacterId: null,
          visibleSide: 'blue',
          importReport: [],
          pendingReplacements: {},
          characterErrors: {},
          selectionNotice: null,
        });
      },
    };
  });
}
