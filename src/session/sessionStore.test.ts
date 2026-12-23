import { describe, expect, it, vi } from 'vitest';
import {
  UnsupportedImageFormatError,
  type DecodedImage,
} from '../browser/imageDecoder';
import {
  GUESSBOARD_CROP_TARGETS,
  MAX_ZOOM,
  MIN_ZOOM,
  calculateFraming,
} from '../domain/crop';
import {
  IMPORT_DECODE_MESSAGE,
  IMPORT_EMPTY_MESSAGE,
  IMPORT_UNSUPPORTED_MESSAGE,
} from '../domain/importRules';
import {
  MAIN_SLOT_COUNT,
  SELECTION_LIMIT_MESSAGE,
  getSelectedCount,
  isCharacterSelected,
} from '../domain/session';
import { createSessionStore, type SessionDependencies } from './sessionStore';

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (reason?: unknown) => void;
}

function createDeferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });

  return { promise, resolve, reject };
}

function decodedImage(overrides: Partial<DecodedImage> = {}): DecodedImage {
  return {
    format: 'jpeg',
    width: 1200,
    height: 800,
    thumbnail: new Blob(['thumbnail'], { type: 'image/jpeg' }),
    ...overrides,
  };
}

function makeFile(
  name: string,
  type = 'image/jpeg',
  bytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0]),
): File {
  return new File([bytes], name, { type });
}

function createHarness() {
  let nextId = 0;
  let nextThumbnail = 0;
  const revokedUrls: string[] = [];

  const decodeImage = vi.fn<SessionDependencies['decodeImage']>(async () =>
    decodedImage(),
  );
  const createThumbnailUrl = vi.fn<SessionDependencies['createThumbnailUrl']>(
    () => `blob:thumbnail-${(nextThumbnail += 1)}`,
  );
  const revokeThumbnailUrl = vi.fn((url: string) => {
    revokedUrls.push(url);
  });
  const store = createSessionStore({
    decodeImage,
    createThumbnailUrl,
    revokeThumbnailUrl,
    createId: (prefix: string) => {
      nextId += 1;
      return `${prefix}-${nextId}`;
    },
  });

  return {
    store,
    decodeImage,
    createThumbnailUrl,
    revokeThumbnailUrl,
    revokedUrls,
  };
}

describe('session store imports', () => {
  it('reports pending progress, bounds concurrency and imports valid files', async () => {
    const harness = createHarness();
    const deferreds = Array.from({ length: 5 }, () =>
      createDeferred<DecodedImage>(),
    );
    let callIndex = 0;
    harness.decodeImage.mockImplementation(() => {
      const deferred = deferreds[callIndex];
      callIndex += 1;

      if (!deferred) {
        return Promise.reject(new Error('Unexpected decode call.'));
      }

      return deferred.promise;
    });

    const files = Array.from({ length: 5 }, (_, index) =>
      makeFile(`foto-${index + 1}.jpg`),
    );
    const importPromise = harness.store.getState().importFiles(files);

    expect(harness.decodeImage).toHaveBeenCalledTimes(3);
    expect(
      harness.store.getState().importReport.map((item) => item.status),
    ).toEqual(['processing', 'processing', 'processing', 'queued', 'queued']);
    expect(Object.keys(harness.store.getState().characters)).toHaveLength(0);

    deferreds[0]?.resolve(decodedImage());
    await vi.waitFor(() => {
      expect(harness.decodeImage).toHaveBeenCalledTimes(4);
    });
    expect(
      harness.store.getState().importReport.map((item) => item.status),
    ).toEqual(['imported', 'processing', 'processing', 'processing', 'queued']);

    for (const deferred of deferreds.slice(1)) {
      deferred.resolve(decodedImage());
    }
    await importPromise;

    const state = harness.store.getState();
    expect(state.importReport.every((item) => item.status === 'imported')).toBe(
      true,
    );
    expect(Object.keys(state.characters)).toHaveLength(5);
    expect(Object.keys(state.images)).toHaveLength(5);
    expect(getSelectedCount(state.slots)).toBe(5);
    expect(state.slots.slice(0, 5)).toEqual(Object.keys(state.characters));
    expect(harness.createThumbnailUrl).toHaveBeenCalledTimes(5);
  });

  it('records individual failures without blocking valid imports', async () => {
    const harness = createHarness();
    harness.decodeImage.mockImplementation(async (blob) => {
      const file = blob as File;

      if (file.name.startsWith('corrupta')) {
        throw new Error('Decode failed.');
      }

      return decodedImage({
        format: file.name.endsWith('.png') ? 'png' : 'jpeg',
        width: file.name.endsWith('.png') ? 640 : 1200,
        height: file.name.endsWith('.png') ? 480 : 800,
      });
    });

    await harness.store
      .getState()
      .importFiles([
        makeFile('válida.jpg', 'image/jpeg'),
        makeFile('corrupta.png', 'image/png'),
        makeFile('notas.txt', 'text/plain'),
        makeFile('vacía.png', 'image/png', new Uint8Array()),
        makeFile('otra.png', 'image/png'),
      ]);

    const state = harness.store.getState();
    expect(
      state.importReport.map((item) => [
        item.fileName,
        item.status,
        item.error,
      ]),
    ).toEqual([
      ['válida.jpg', 'imported', undefined],
      ['corrupta.png', 'failed', IMPORT_DECODE_MESSAGE],
      ['notas.txt', 'failed', IMPORT_UNSUPPORTED_MESSAGE],
      ['vacía.png', 'failed', IMPORT_EMPTY_MESSAGE],
      ['otra.png', 'imported', undefined],
    ]);
    expect(
      Object.values(state.characters).map((character) => character.name),
    ).toEqual(['válida', 'otra']);
    expect(Object.values(state.images).map((image) => image.format)).toEqual([
      'jpeg',
      'png',
    ]);
    expect(harness.decodeImage).toHaveBeenCalledTimes(3);
    expect(getSelectedCount(state.slots)).toBe(2);
    expect(
      Object.values(state.characters).map((character) => character.name),
    ).toEqual(['válida', 'otra']);
  });

  it('records unsupported signatures separately from corrupt decodes', async () => {
    const harness = createHarness();
    harness.decodeImage.mockImplementation(async (blob) => {
      const file = blob as File;

      if (file.name === 'renombrada.png') {
        throw new UnsupportedImageFormatError();
      }

      if (file.name === 'rota.gif') {
        throw new Error('Decode failed.');
      }

      return decodedImage({ format: 'gif', width: 20, height: 10 });
    });

    await harness.store
      .getState()
      .importFiles([
        makeFile('animada.gif', 'image/gif'),
        makeFile('renombrada.png', 'image/png'),
        makeFile('rota.gif', 'image/gif'),
      ]);

    const state = harness.store.getState();
    expect(
      state.importReport.map((item) => [
        item.fileName,
        item.status,
        item.error,
      ]),
    ).toEqual([
      ['animada.gif', 'imported', undefined],
      ['renombrada.png', 'failed', IMPORT_UNSUPPORTED_MESSAGE],
      ['rota.gif', 'failed', IMPORT_DECODE_MESSAGE],
    ]);
    expect(Object.values(state.images).map((image) => image.format)).toEqual([
      'gif',
    ]);
  });

  it('imports pasted files through the same pipeline', async () => {
    const harness = createHarness();
    harness.decodeImage.mockResolvedValueOnce(
      decodedImage({ format: 'webp', width: 640, height: 480 }),
    );
    const pasted = new File(
      [new Uint8Array([0x52, 0x49, 0x46, 0x46])],
      'Imagen pegada.webp',
      { type: 'image/webp' },
    );

    await harness.store.getState().importFiles([pasted]);

    const state = harness.store.getState();
    const character = Object.values(state.characters)[0];
    expect(character?.name).toBe('Personaje 1');
    expect(state.images[character!.imageId]?.original).toBe(pasted);
    expect(state.images[character!.imageId]?.format).toBe('webp');
    expect(state.slots[0]).toBe(character?.id);
  });

  it('places imports at 0, 23 and 24 occupied slots, fills the first hole and leaves image 25 unselected', async () => {
    const harness = createHarness();

    await harness.store.getState().importFiles([makeFile('image.png')]);
    let state = harness.store.getState();
    const firstCharacterId = Object.keys(state.characters)[0]!;
    expect(getSelectedCount(state.slots)).toBe(1);
    expect(state.slots[0]).toBe(firstCharacterId);
    expect(state.characters[firstCharacterId]?.name).toBe('Personaje 1');
    expect(state.activeCharacterId).toBe(firstCharacterId);

    await harness.store
      .getState()
      .importFiles(
        Array.from({ length: 22 }, (_, index) =>
          makeFile(`foto-${index + 2}.jpg`),
        ),
      );
    state = harness.store.getState();
    expect(getSelectedCount(state.slots)).toBe(23);
    expect(state.slots[22]).toBe(Object.keys(state.characters)[22]);

    await harness.store.getState().importFiles([makeFile('foto-24.jpg')]);
    state = harness.store.getState();
    expect(getSelectedCount(state.slots)).toBe(24);
    expect(state.slots[23]).toBe(Object.keys(state.characters)[23]);
    const fullSlots = [...state.slots];
    const charactersBeforeOverflow = { ...state.characters };

    await harness.store.getState().importFiles([makeFile('image.png')]);
    state = harness.store.getState();
    const overflowId = Object.keys(state.characters)[24]!;
    expect(Object.keys(state.characters)).toHaveLength(25);
    expect(state.slots).toEqual(fullSlots);
    expect(state.slots).not.toContain(overflowId);
    expect(getSelectedCount(state.slots)).toBe(24);
    expect(state.characters[overflowId]?.name).toBe('Personaje 2');
    expect(
      Object.fromEntries(
        Object.entries(state.characters).filter(([id]) => id !== overflowId),
      ),
    ).toEqual(charactersBeforeOverflow);

    const holeIndex = 5;
    const removedId = state.slots[holeIndex]!;
    harness.store.getState().deselectCharacter(removedId);
    await harness.store.getState().importFiles([makeFile('Nueva.jpg')]);
    state = harness.store.getState();
    const newCharacterId = Object.keys(state.characters)[25]!;
    expect(state.slots[holeIndex]).toBe(newCharacterId);
    expect(state.slots.filter((slot) => slot !== null)).toHaveLength(24);
    expect(state.characters[newCharacterId]?.name).toBe('Nueva');
    expect(state.characters[removedId]?.name).toBeDefined();
  });

  it('keeps input order when decodes finish out of order and failed items consume no place', async () => {
    const harness = createHarness();
    const pending = new Map<string, Deferred<DecodedImage>>();
    harness.decodeImage.mockImplementation((blob) => {
      const name = (blob as File).name;
      const deferred = createDeferred<DecodedImage>();
      pending.set(name, deferred);
      return deferred.promise;
    });

    const importPromise = harness.store
      .getState()
      .importFiles([
        makeFile('uno.jpg'),
        makeFile('corrupta.jpg'),
        makeFile('dos.jpg'),
        makeFile('tres.jpg'),
      ]);

    expect([...pending.keys()]).toEqual(['uno.jpg', 'corrupta.jpg', 'dos.jpg']);

    pending.get('dos.jpg')!.resolve(decodedImage({ width: 222 }));
    await vi.waitFor(() => expect(pending.has('tres.jpg')).toBe(true));
    expect(Object.keys(harness.store.getState().characters)).toHaveLength(0);

    pending.get('corrupta.jpg')!.reject(new Error('Decode failed.'));
    await vi.waitFor(() => {
      expect(
        harness.store
          .getState()
          .importReport.find((item) => item.fileName === 'corrupta.jpg')
          ?.status,
      ).toBe('processing');
    });

    pending.get('uno.jpg')!.resolve(decodedImage({ width: 111 }));
    await vi.waitFor(() =>
      expect(Object.keys(harness.store.getState().characters)).toHaveLength(2),
    );

    let state = harness.store.getState();
    let orderedIds = Object.keys(state.characters);
    expect(orderedIds).toHaveLength(2);
    expect(state.characters[orderedIds[0]!]?.name).toBe('uno');
    expect(state.characters[orderedIds[1]!]?.name).toBe('dos');
    expect(state.images[state.characters[orderedIds[0]!]!.imageId]?.width).toBe(
      111,
    );
    expect(state.images[state.characters[orderedIds[1]!]!.imageId]?.width).toBe(
      222,
    );
    expect(state.slots.slice(0, 4)).toEqual([
      orderedIds[0],
      orderedIds[1],
      null,
      null,
    ]);

    pending.get('tres.jpg')!.resolve(decodedImage({ width: 333 }));
    await importPromise;
    state = harness.store.getState();
    orderedIds = Object.keys(state.characters);
    expect(state.slots.slice(0, 4)).toEqual([
      orderedIds[0],
      orderedIds[1],
      orderedIds[2],
      null,
    ]);
    expect(
      state.importReport.map((item) => [item.fileName, item.status]),
    ).toEqual([
      ['uno.jpg', 'imported'],
      ['corrupta.jpg', 'failed'],
      ['dos.jpg', 'imported'],
      ['tres.jpg', 'imported'],
    ]);
  });

  it('queues batches in input order during import and allocates distinct fallback names', async () => {
    const harness = createHarness();
    const pending: Deferred<DecodedImage>[] = [];
    harness.decodeImage.mockImplementation(() => {
      const deferred = createDeferred<DecodedImage>();
      pending.push(deferred);
      return deferred.promise;
    });

    const firstPromise = harness.store
      .getState()
      .importFiles([makeFile('image.png'), makeFile('image.png')]);
    const secondPromise = harness.store
      .getState()
      .importFiles([makeFile('image.png'), makeFile('Luna.png')]);

    expect(harness.decodeImage).toHaveBeenCalledTimes(3);
    let state = harness.store.getState();
    expect(state.importReport.map((item) => item.fileName)).toEqual([
      'image.png',
      'image.png',
      'image.png',
      'Luna.png',
    ]);
    expect(state.importReport.some((item) => item.status === 'queued')).toBe(
      true,
    );

    pending[1]!.resolve(decodedImage({ width: 222 }));
    await vi.waitFor(() => expect(pending).toHaveLength(4));
    pending[2]!.resolve(decodedImage({ width: 333 }));
    await vi.waitFor(() =>
      expect(Object.keys(harness.store.getState().characters)).toHaveLength(0),
    );

    pending[0]!.resolve(decodedImage({ width: 111 }));
    await vi.waitFor(() =>
      expect(Object.keys(harness.store.getState().characters)).toHaveLength(3),
    );
    state = harness.store.getState();
    const firstIds = Object.keys(state.characters);
    expect(firstIds.map((id) => state.characters[id]?.name)).toEqual([
      'Personaje 1',
      'Personaje 2',
      'Personaje 3',
    ]);
    expect(state.slots.slice(0, 3)).toEqual(firstIds);

    pending[3]!.resolve(decodedImage({ width: 444 }));
    await Promise.all([firstPromise, secondPromise]);
    state = harness.store.getState();
    const allIds = Object.keys(state.characters);
    expect(allIds).toHaveLength(4);
    expect(state.slots.slice(0, 5)).toEqual([...allIds, null]);
    expect(state.characters[allIds[3]!]?.name).toBe('Luna');
    expect(state.importReport.every((item) => item.status === 'imported')).toBe(
      true,
    );
  });

  it('avoids fallback name collisions across selected and extra characters', async () => {
    const harness = createHarness();
    await harness.store.getState().importFiles([makeFile('Personaje 1.jpg')]);
    await harness.store.getState().importFiles([makeFile('image.png')]);
    let state = harness.store.getState();
    expect(
      Object.values(state.characters).map((character) => character.name),
    ).toEqual(['Personaje 1', 'Personaje 2']);

    const filler = Array.from({ length: 22 }, (_, index) =>
      makeFile(`foto-${index + 1}.jpg`),
    );
    await harness.store.getState().importFiles(filler);
    await harness.store.getState().importFiles([makeFile('Imagen pegada.png')]);
    await harness.store.getState().importFiles([makeFile('image (2).png')]);
    state = harness.store.getState();
    const names = Object.values(state.characters).map(
      (character) => character.name,
    );
    expect(names.slice(-2)).toEqual(['Personaje 3', 'Personaje 4']);
    expect(new Set(names).size).toBe(26);
    expect(getSelectedCount(state.slots)).toBe(24);
    expect(
      state.slots.every(
        (slot) =>
          slot === null || state.characters[slot]?.name !== 'Personaje 3',
      ),
    ).toBe(true);
    expect(
      state.slots.every(
        (slot) =>
          slot === null || state.characters[slot]?.name !== 'Personaje 4',
      ),
    ).toBe(true);
  });

  it('ignores stale import completions after discarding the session', async () => {
    const harness = createHarness();
    const pending = createDeferred<DecodedImage>();
    harness.decodeImage.mockImplementationOnce(() => pending.promise);
    const importPromise = harness.store
      .getState()
      .importFiles([makeFile('tarde.jpg')]);

    await vi.waitFor(() =>
      expect(harness.decodeImage).toHaveBeenCalledTimes(1),
    );
    await harness.store.getState().discardDraft();
    pending.resolve(decodedImage());
    await importPromise;

    const state = harness.store.getState();
    expect(state.images).toEqual({});
    expect(state.characters).toEqual({});
    expect(state.slots.every((slot) => slot === null)).toBe(true);
    expect(state.importReport).toEqual([]);
    expect(harness.createThumbnailUrl).not.toHaveBeenCalled();
  });
});

describe('session store selection', () => {
  it('keeps more than 24 imports and enforces selection, duplicates and holes', async () => {
    const harness = createHarness();
    harness.decodeImage.mockImplementation(async () => decodedImage());
    const files = Array.from({ length: 26 }, (_, index) =>
      makeFile(`personaje-${String(index + 1).padStart(2, '0')}.jpg`),
    );

    await harness.store.getState().importFiles(files);

    let state = harness.store.getState();
    const characterIds = Object.keys(state.characters);
    expect(characterIds).toHaveLength(26);
    expect(getSelectedCount(state.slots)).toBe(24);
    expect(state.slots).toEqual(characterIds.slice(0, MAIN_SLOT_COUNT));

    const fullSlots = [...state.slots];
    harness.store.getState().selectCharacter(characterIds[24]!);
    state = harness.store.getState();
    expect(state.slots).toEqual(fullSlots);
    expect(state.selectionNotice).toBe(SELECTION_LIMIT_MESSAGE);
    expect(isCharacterSelected(state.slots, characterIds[24]!)).toBe(false);

    harness.store.getState().selectCharacter(characterIds[0]!);
    expect(harness.store.getState().selectionNotice).toBe(
      'Este personaje ya está seleccionado.',
    );

    harness.store.getState().deselectCharacter(characterIds[5]!);
    state = harness.store.getState();
    expect(state.slots[5]).toBeNull();
    expect(state.characters[characterIds[5]!]).toBeDefined();

    harness.store.getState().selectCharacter(characterIds[24]!);
    state = harness.store.getState();
    expect(state.slots[5]).toBe(characterIds[24]);
    expect(state.selectionNotice).toBeNull();
    expect(getSelectedCount(state.slots)).toBe(24);
  });

  it('selects all characters newest first, preserves existing positions and deselects all', async () => {
    const harness = createHarness();

    await harness.store.getState().importFiles([makeFile('uno.jpg')]);
    await harness.store.getState().importFiles([makeFile('dos.jpg')]);
    await harness.store.getState().importFiles([makeFile('tres.jpg')]);

    const [unoId, dosId, tresId] = Object.keys(
      harness.store.getState().characters,
    );
    let state = harness.store.getState();

    expect(state.slots.slice(0, 4)).toEqual([unoId, dosId, tresId, null]);
    expect(getSelectedCount(state.slots)).toBe(3);

    harness.store.getState().deselectAllCharacters();
    state = harness.store.getState();

    expect(getSelectedCount(state.slots)).toBe(0);
    expect(state.slots.every((slot) => slot === null)).toBe(true);
    expect(Object.keys(state.characters)).toHaveLength(3);
    expect(state.selectionNotice).toBeNull();

    harness.store.getState().selectCharacter(dosId!);
    harness.store.getState().selectAllCharacters();
    state = harness.store.getState();

    expect(state.slots.slice(0, 4)).toEqual([dosId, tresId, unoId, null]);
    expect(getSelectedCount(state.slots)).toBe(3);
    expect(state.activeCharacterId).toBe(dosId);

    harness.store.getState().deselectAllCharacters();
    harness.store.getState().selectAllCharacters();
    state = harness.store.getState();

    expect(state.slots.slice(0, 4)).toEqual([tresId, dosId, unoId, null]);
    expect(getSelectedCount(state.slots)).toBe(3);
  });

  it('bulk selects the 24 most recent characters when more than 24 exist', async () => {
    const harness = createHarness();
    const files = Array.from({ length: 26 }, (_, index) =>
      makeFile(`personaje-${String(index + 1).padStart(2, '0')}.jpg`),
    );

    await harness.store.getState().importFiles(files);

    const characterIds = Object.keys(harness.store.getState().characters);
    expect(characterIds).toHaveLength(26);

    harness.store.getState().selectCharacter(characterIds[0]!);
    harness.store.getState().selectAllCharacters();
    let state = harness.store.getState();

    expect(state.slots).toEqual([
      characterIds[25],
      characterIds[24],
      ...characterIds.slice(2, 24),
    ]);
    expect(getSelectedCount(state.slots)).toBe(24);
    expect(state.slots).not.toContain(characterIds[0]);
    expect(state.slots).not.toContain(characterIds[1]);
    expect(state.activeCharacterId).toBe(characterIds[25]);

    harness.store.getState().deselectAllCharacters();
    state = harness.store.getState();

    expect(state.slots.every((slot) => slot === null)).toBe(true);
    expect(Object.keys(state.characters)).toHaveLength(26);

    harness.store.getState().selectAllCharacters();
    state = harness.store.getState();
    expect(state.slots).toEqual(characterIds.slice(-24).reverse());
    expect(getSelectedCount(state.slots)).toBe(24);
  });

  it('adds available extras into holes without displacing characters', async () => {
    const harness = createHarness();
    const files = Array.from({ length: 26 }, (_, index) =>
      makeFile(`personaje-${String(index + 1).padStart(2, '0')}.jpg`),
    );

    await harness.store.getState().importFiles(files);

    const characterIds = Object.keys(harness.store.getState().characters);
    const [extraOneId, extraTwoId] = characterIds.slice(24) as [string, string];
    harness.store.getState().deselectCharacter(characterIds[2]!);
    harness.store.getState().deselectCharacter(characterIds[5]!);

    const activeBefore = harness.store.getState().activeCharacterId;
    const added = harness.store.getState().addAvailableExtras();
    const state = harness.store.getState();

    expect(added).toBe(2);
    expect(state.slots[2]).toBe(extraTwoId);
    expect(state.slots[5]).toBe(extraOneId);
    expect(state.slots[0]).toBe(characterIds[0]);
    expect(state.slots[1]).toBe(characterIds[1]);
    expect(getSelectedCount(state.slots)).toBe(24);
    expect(state.activeCharacterId).toBe(activeBefore);

    expect(harness.store.getState().addAvailableExtras()).toBe(0);
  });

  it('replaces a full-board character with an extra and keeps the displaced identity and framing', async () => {
    const harness = createHarness();
    const files = Array.from({ length: 25 }, (_, index) =>
      makeFile(`personaje-${String(index + 1).padStart(2, '0')}.jpg`),
    );

    await harness.store.getState().importFiles(files);

    const characterIds = Object.keys(harness.store.getState().characters);
    const displacedId = characterIds[4]!;
    const extraId = characterIds[24]!;
    harness.store.getState().setCharacterName(displacedId, '  José Peña  ');
    harness.store
      .getState()
      .setCharacterFraming(displacedId, { x: 0.3, y: 0.6 }, 2);
    const displacedBefore = harness.store.getState().characters[displacedId]!;

    const replaced = harness.store
      .getState()
      .replaceSelectedWithExtra(displacedId, extraId);
    const state = harness.store.getState();

    expect(replaced).toBe(true);
    expect(state.slots[4]).toBe(extraId);
    expect(state.slots).not.toContain(displacedId);
    expect(state.characters[displacedId]).toEqual(displacedBefore);
    expect(state.characters[displacedId]?.name).toBe('  José Peña  ');
    expect(state.activeCharacterId).toBe(extraId);
    expect(state.selectionNotice).toBeNull();

    expect(
      harness.store.getState().replaceSelectedWithExtra(extraId, extraId),
    ).toBe(false);
    expect(
      harness.store
        .getState()
        .replaceSelectedWithExtra(characterIds[0]!, extraId),
    ).toBe(false);
  });
});

describe('session store rearrangement', () => {
  it('swaps positions through one action while preserving identity, edits and holes', async () => {
    const harness = createHarness();
    await harness.store
      .getState()
      .importFiles([
        makeFile('uno.jpg'),
        makeFile('dos.jpg'),
        makeFile('tres.jpg'),
      ]);
    const [firstId, secondId, thirdId] = Object.keys(
      harness.store.getState().characters,
    );

    harness.store.getState().selectCharacter(firstId!);
    harness.store.getState().selectCharacter(secondId!);
    harness.store.getState().deselectCharacter(secondId!);
    harness.store.getState().selectCharacter(secondId!);
    harness.store.getState().selectCharacter(thirdId!);
    harness.store.getState().selectCharacter(firstId!);
    harness.store.getState().setCharacterName(secondId!, '  José Peña  ');
    harness.store
      .getState()
      .setCharacterFraming(secondId!, { x: 0.4, y: 0.6 }, 2);

    let state = harness.store.getState();
    expect(state.selectionNotice).toBe('Este personaje ya está seleccionado.');
    expect(state.slots.slice(0, 4)).toEqual([firstId, secondId, thirdId, null]);
    const charactersBefore = state.characters;

    harness.store.getState().swapSlots(0, 2);
    state = harness.store.getState();
    expect(state.slots.slice(0, 4)).toEqual([thirdId, secondId, firstId, null]);
    expect(state.characters).toBe(charactersBefore);
    expect(state.characters[secondId!]?.name).toBe('  José Peña  ');
    expect(state.characters[secondId!]?.focalPoint).toEqual({
      x: 0.4,
      y: 0.6,
    });
    expect(state.characters[secondId!]?.zoom).toBe(2);
    expect(state.selectionNotice).toBeNull();
    expect(state.activeCharacterId).toBe(firstId);

    harness.store.getState().swapSlots(0, 3);
    state = harness.store.getState();
    expect(state.slots.slice(0, 4)).toEqual([null, secondId, firstId, thirdId]);

    const slotsBeforeNoOps = state.slots;
    harness.store.getState().swapSlots(1, 1);
    harness.store.getState().swapSlots(-1, 1);
    harness.store.getState().swapSlots(0, state.slots.length);
    harness.store.getState().swapSlots(0.5, 1);
    expect(harness.store.getState().slots).toBe(slotsBeforeNoOps);

    harness.store.getState().swapSlots(0, 3);
    harness.store.getState().swapSlots(0, 2);
    state = harness.store.getState();
    expect(state.slots.slice(0, 4)).toEqual([firstId, secondId, thirdId, null]);
  });
});

describe('session store framing', () => {
  it('stores framing changes immediately, clamps them and resets', async () => {
    const harness = createHarness();
    await harness.store.getState().importFiles([makeFile('retrato.jpg')]);
    const [characterId] = Object.keys(harness.store.getState().characters);
    const initial = harness.store.getState().characters[characterId!]!;

    expect(initial.focalPoint).toEqual({ x: 0.5, y: 0.5 });
    expect(initial.zoom).toBe(1);
    expect('cropConfirmed' in initial).toBe(false);

    const requested = { x: 0.9, y: 0.2 };
    const expected = calculateFraming(
      { width: 1200, height: 800 },
      GUESSBOARD_CROP_TARGETS,
      { focalPoint: requested, zoom: 2 },
    );

    harness.store.getState().setCharacterFraming(characterId!, requested, 2);
    let character = harness.store.getState().characters[characterId!]!;
    expect(character.focalPoint.x).toBeCloseTo(expected.focalPoint.x, 12);
    expect(character.focalPoint.y).toBeCloseTo(expected.focalPoint.y, 12);
    expect(character.focalPoint.x).toBeLessThan(requested.x);
    expect(character.focalPoint.y).toBeGreaterThan(requested.y);
    expect(character.zoom).toBe(2);
    expect('cropConfirmed' in character).toBe(false);

    harness.store
      .getState()
      .setCharacterFraming(characterId!, character.focalPoint, 2.1);
    character = harness.store.getState().characters[characterId!]!;
    expect(character.zoom).toBe(2.1);

    harness.store.getState().resetCharacterFraming(characterId!);
    character = harness.store.getState().characters[characterId!]!;
    expect(character.focalPoint).toEqual({ x: 0.5, y: 0.5 });
    expect(character.zoom).toBe(1);
  });

  it('stores zoom below unit, clamps to the minimum and resets to unit zoom', async () => {
    const harness = createHarness();
    await harness.store.getState().importFiles([makeFile('panorama.jpg')]);
    const [characterId] = Object.keys(harness.store.getState().characters);

    harness.store
      .getState()
      .setCharacterFraming(characterId!, { x: 0, y: 1 }, 0.5);
    let character = harness.store.getState().characters[characterId!]!;
    expect(character.zoom).toBe(0.5);
    expect(character.focalPoint).toEqual({ x: 0.5, y: 0.5 });

    harness.store
      .getState()
      .setCharacterFraming(characterId!, { x: 0.5, y: 0.5 }, 0.05);
    character = harness.store.getState().characters[characterId!]!;
    expect(character.zoom).toBe(MIN_ZOOM);

    harness.store.getState().resetCharacterFraming(characterId!);
    character = harness.store.getState().characters[characterId!]!;
    expect(character.zoom).toBe(1);
    expect(character.focalPoint).toEqual({ x: 0.5, y: 0.5 });
  });

  it('normalizes zoom bounds and invalid framing input and ignores unknown characters', async () => {
    const harness = createHarness();
    await harness.store.getState().importFiles([makeFile('foto.jpg')]);
    const [characterId] = Object.keys(harness.store.getState().characters);

    harness.store
      .getState()
      .setCharacterFraming(characterId!, { x: 0.3, y: 0.3 }, 99);
    let character = harness.store.getState().characters[characterId!]!;
    expect(character.zoom).toBe(MAX_ZOOM);
    expect(character.focalPoint.x).toBeGreaterThanOrEqual(0);
    expect(character.focalPoint.x).toBeLessThanOrEqual(1);
    expect(character.focalPoint.y).toBeGreaterThanOrEqual(0);
    expect(character.focalPoint.y).toBeLessThanOrEqual(1);

    harness.store
      .getState()
      .setCharacterFraming(characterId!, { x: 0.4, y: 0.6 }, -2);
    character = harness.store.getState().characters[characterId!]!;
    expect(character.zoom).toBe(1);
    expect(character.focalPoint.x).toBeCloseTo(0.4, 12);
    expect(character.focalPoint.y).toBe(0.5);

    harness.store
      .getState()
      .setCharacterFraming(
        characterId!,
        { x: Number.NaN, y: Number.NaN },
        Number.NaN,
      );
    character = harness.store.getState().characters[characterId!]!;
    expect(character.focalPoint).toEqual({ x: 0.5, y: 0.5 });
    expect(character.zoom).toBe(1);

    const snapshot = JSON.stringify(harness.store.getState().characters);
    harness.store.getState().setCharacterFraming('missing', { x: 0, y: 0 }, 2);
    harness.store.getState().resetCharacterFraming('missing');
    expect(JSON.stringify(harness.store.getState().characters)).toBe(snapshot);
  });
});

describe('session store names and navigation', () => {
  it('retains full names exactly while preserving framing and image data', async () => {
    const harness = createHarness();
    await harness.store.getState().importFiles([makeFile('foto.jpg')]);
    const [characterId] = Object.keys(harness.store.getState().characters);
    const originalCharacter =
      harness.store.getState().characters[characterId!]!;
    const originalImage =
      harness.store.getState().images[originalCharacter.imageId]!;

    harness.store.getState().selectCharacter(characterId!);
    harness.store
      .getState()
      .setCharacterFraming(characterId!, { x: 0.4, y: 0.6 }, 2);

    const fullName = '  José María Peña Núñez 😀  ';
    harness.store.getState().setCharacterName(characterId!, fullName);

    const state = harness.store.getState();
    const character = state.characters[characterId!]!;
    expect(character.name).toBe(fullName);
    expect(character.focalPoint.x).toBeCloseTo(0.4, 12);
    expect(character.focalPoint.y).toBeCloseTo(0.6, 12);
    expect(character.zoom).toBe(2);
    expect(state.images[character.imageId]).toEqual(originalImage);
    expect(state.slots[0]).toBe(characterId);

    const snapshot = JSON.stringify(state.characters);
    harness.store.getState().setCharacterName(characterId!, fullName);
    harness.store.getState().setCharacterName('missing', 'Otro');
    expect(JSON.stringify(harness.store.getState().characters)).toBe(snapshot);
  });

  it('switches the active character without changing selection or notices', async () => {
    const harness = createHarness();
    await harness.store
      .getState()
      .importFiles([makeFile('uno.jpg'), makeFile('dos.jpg')]);
    const [firstId, secondId] = Object.keys(
      harness.store.getState().characters,
    );
    const slotsBefore = harness.store.getState().slots;

    harness.store.getState().setActiveCharacter(firstId!);
    expect(harness.store.getState().activeCharacterId).toBe(firstId);
    expect(harness.store.getState().slots).toBe(slotsBefore);
    expect(harness.store.getState().selectionNotice).toBeNull();

    harness.store.getState().setCharacterName(secondId!, '  Dos  ');
    harness.store.getState().setActiveCharacter(secondId!);
    expect(harness.store.getState().activeCharacterId).toBe(secondId);
    expect(harness.store.getState().characters[secondId!]?.name).toBe(
      '  Dos  ',
    );

    harness.store.getState().setActiveCharacter('missing');
    expect(harness.store.getState().activeCharacterId).toBe(secondId);
    expect(harness.store.getState().slots).toBe(slotsBefore);
  });

  it('requests editor field focus by character and clears it on navigation', async () => {
    const harness = createHarness();
    await harness.store
      .getState()
      .importFiles([makeFile('uno.jpg'), makeFile('dos.jpg')]);
    const [firstId, secondId] = Object.keys(
      harness.store.getState().characters,
    );

    harness.store.getState().openCharacterInEditor(secondId!, 'name');
    expect(harness.store.getState().activeView).toBe('editor');
    expect(harness.store.getState().activeCharacterId).toBe(secondId);
    expect(harness.store.getState().editorFocusRequest).toEqual({
      characterId: secondId,
      field: 'name',
    });

    harness.store.getState().clearEditorFocusRequest();
    expect(harness.store.getState().editorFocusRequest).toBeNull();

    harness.store.getState().openCharacterInEditor(firstId!, 'name');
    harness.store.getState().setActiveView('gallery');
    expect(harness.store.getState().activeView).toBe('gallery');
    expect(harness.store.getState().editorFocusRequest).toBeNull();

    harness.store.getState().openCharacterInEditor(firstId!, 'name');
    harness.store.getState().setActiveCharacter(secondId!);
    expect(harness.store.getState().activeCharacterId).toBe(secondId);
    expect(harness.store.getState().editorFocusRequest).toBeNull();

    harness.store.getState().openCharacterInEditor(secondId!, 'name');
    harness.store.getState().openCharacterInEditor(secondId!);
    expect(harness.store.getState().editorFocusRequest).toBeNull();
    expect(harness.store.getState().activeView).toBe('editor');

    const snapshot = harness.store.getState();
    harness.store.getState().openCharacterInEditor('missing', 'name');
    expect(harness.store.getState().activeCharacterId).toBe(
      snapshot.activeCharacterId,
    );
    expect(harness.store.getState().editorFocusRequest).toBe(
      snapshot.editorFocusRequest,
    );
  });

  it('tracks the transient correction flow and sheet selection context', async () => {
    const harness = createHarness();
    await harness.store
      .getState()
      .importFiles([makeFile('uno.jpg'), makeFile('dos.jpg')]);
    const [firstId] = Object.keys(harness.store.getState().characters);

    expect(harness.store.getState().nameCorrectionFlow).toBe(false);
    expect(harness.store.getState().sheetSelectionPosition).toBeNull();

    harness.store.getState().setSheetSelectionPosition(1);
    expect(harness.store.getState().sheetSelectionPosition).toBe(1);
    harness.store.getState().setSheetSelectionPosition(99);
    expect(harness.store.getState().sheetSelectionPosition).toBe(1);
    harness.store.getState().setSheetSelectionPosition(null);
    expect(harness.store.getState().sheetSelectionPosition).toBeNull();

    harness.store.getState().openCharacterInEditor(firstId!, 'name');
    expect(harness.store.getState().nameCorrectionFlow).toBe(true);
    harness.store.getState().openCharacterInEditor(firstId!);
    expect(harness.store.getState().nameCorrectionFlow).toBe(false);

    harness.store.getState().openCharacterInEditor(firstId!, 'name');
    harness.store.getState().setActiveView('sheet');
    expect(harness.store.getState().nameCorrectionFlow).toBe(false);
  });
});

describe('session store replacement', () => {
  it('commits a replacement after decoding, retaining identity and slot while resetting framing', async () => {
    const harness = createHarness();
    await harness.store.getState().importFiles([makeFile('original.jpg')]);
    const [characterId] = Object.keys(harness.store.getState().characters);
    const character = harness.store.getState().characters[characterId!]!;
    const oldImage = harness.store.getState().images[character.imageId]!;

    harness.store.setState((state) => ({
      characters: {
        ...state.characters,
        [character.id]: {
          ...character,
          name: 'Mía',
          focalPoint: { x: 0.2, y: 0.8 },
          zoom: 1.7,
        },
      },
    }));
    harness.store.getState().selectCharacter(character.id);

    const replacementFile = makeFile(
      'nueva.png',
      'image/png',
      new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    );
    harness.decodeImage.mockResolvedValueOnce(
      decodedImage({ format: 'png', width: 300, height: 200 }),
    );

    await harness.store
      .getState()
      .replaceCharacter(character.id, replacementFile);

    const state = harness.store.getState();
    const replacedCharacter = state.characters[character.id]!;
    const newImage = state.images[replacedCharacter.imageId]!;

    expect(replacedCharacter.id).toBe(character.id);
    expect(replacedCharacter.name).toBe('Mía');
    expect(replacedCharacter.imageId).not.toBe(oldImage.id);
    expect(replacedCharacter.focalPoint).toEqual({ x: 0.5, y: 0.5 });
    expect(replacedCharacter.zoom).toBe(1);
    expect(state.slots[0]).toBe(character.id);
    expect(state.images[oldImage.id]).toBeUndefined();
    expect(newImage.fileName).toBe('nueva.png');
    expect(newImage.format).toBe('png');
    expect(newImage.width).toBe(300);
    expect(newImage.height).toBe(200);
    expect(newImage.original).toBe(replacementFile);
    expect(state.pendingReplacements[character.id]).toBeUndefined();
    expect(state.characterErrors[character.id]).toBeUndefined();
    expect(harness.revokedUrls).toContain(oldImage.thumbnailUrl);
  });

  it('rolls back a failed replacement and keeps the previous image and URL', async () => {
    const harness = createHarness();
    await harness.store.getState().importFiles([makeFile('original.jpg')]);
    const [characterId] = Object.keys(harness.store.getState().characters);
    const character = harness.store.getState().characters[characterId!]!;
    const oldImage = harness.store.getState().images[character.imageId]!;
    const thumbnailCallsBefore = harness.createThumbnailUrl.mock.calls.length;

    harness.decodeImage.mockRejectedValueOnce(new Error('Corrupt data.'));
    await harness.store
      .getState()
      .replaceCharacter(character.id, makeFile('rota.jpg'));

    let state = harness.store.getState();
    expect(state.characters[character.id]).toEqual(character);
    expect(state.images[character.imageId]).toEqual(oldImage);
    expect(state.pendingReplacements[character.id]).toBeUndefined();
    expect(state.characterErrors[character.id]).toBe(IMPORT_DECODE_MESSAGE);
    expect(harness.revokedUrls).toHaveLength(0);
    expect(harness.createThumbnailUrl).toHaveBeenCalledTimes(
      thumbnailCallsBefore,
    );

    await harness.store
      .getState()
      .replaceCharacter(
        character.id,
        makeFile('vacía.png', 'image/png', new Uint8Array()),
      );
    state = harness.store.getState();
    expect(state.characterErrors[character.id]).toBe(IMPORT_EMPTY_MESSAGE);
    expect(state.images[character.imageId]).toEqual(oldImage);
    expect(harness.decodeImage).toHaveBeenCalledTimes(2);

    harness.decodeImage.mockRejectedValueOnce(
      new UnsupportedImageFormatError(),
    );
    await harness.store
      .getState()
      .replaceCharacter(character.id, makeFile('falsa.webp', 'image/webp'));
    state = harness.store.getState();
    expect(state.characterErrors[character.id]).toBe(
      IMPORT_UNSUPPORTED_MESSAGE,
    );
    expect(state.images[character.imageId]).toEqual(oldImage);
  });

  it('ignores stale replacement results and failures', async () => {
    const harness = createHarness();
    await harness.store.getState().importFiles([makeFile('original.jpg')]);
    const [characterId] = Object.keys(harness.store.getState().characters);
    const character = harness.store.getState().characters[characterId!]!;
    const oldImage = harness.store.getState().images[character.imageId]!;
    const first = createDeferred<DecodedImage>();
    const second = createDeferred<DecodedImage>();
    harness.decodeImage
      .mockImplementationOnce(() => first.promise)
      .mockImplementationOnce(() => second.promise);

    const firstPromise = harness.store
      .getState()
      .replaceCharacter(character.id, makeFile('primera.jpg'));
    const secondPromise = harness.store
      .getState()
      .replaceCharacter(character.id, makeFile('segunda.jpg'));

    first.resolve(decodedImage({ width: 111 }));
    await firstPromise;

    let state = harness.store.getState();
    expect(state.images[character.imageId]).toEqual(oldImage);
    expect(state.pendingReplacements[character.id]?.fileName).toBe(
      'segunda.jpg',
    );
    expect(harness.createThumbnailUrl).toHaveBeenCalledTimes(1);

    second.resolve(decodedImage({ width: 222 }));
    await secondPromise;

    state = harness.store.getState();
    const replaced = state.characters[character.id]!;
    expect(state.images[replaced.imageId]?.width).toBe(222);
    expect(harness.revokedUrls).toContain(oldImage.thumbnailUrl);
    expect(harness.createThumbnailUrl).toHaveBeenCalledTimes(2);

    const staleFailure = createDeferred<DecodedImage>();
    const currentFailure = createDeferred<DecodedImage>();
    harness.decodeImage
      .mockImplementationOnce(() => staleFailure.promise)
      .mockImplementationOnce(() => currentFailure.promise);
    const stalePromise = harness.store
      .getState()
      .replaceCharacter(character.id, makeFile('tercera.jpg'));
    const currentPromise = harness.store
      .getState()
      .replaceCharacter(character.id, makeFile('cuarta.jpg'));

    currentFailure.resolve(decodedImage({ width: 444 }));
    await currentPromise;
    staleFailure.reject(new Error('Stale failure.'));
    await stalePromise;

    state = harness.store.getState();
    const latest = state.characters[character.id]!;
    expect(state.images[latest.imageId]?.width).toBe(444);
    expect(state.characterErrors[character.id]).toBeUndefined();
    expect(state.pendingReplacements[character.id]).toBeUndefined();
  });

  it('discards a pending replacement when the character is removed', async () => {
    const harness = createHarness();
    await harness.store.getState().importFiles([makeFile('original.jpg')]);
    const [characterId] = Object.keys(harness.store.getState().characters);
    const character = harness.store.getState().characters[characterId!]!;
    const oldImage = harness.store.getState().images[character.imageId]!;
    const pending = createDeferred<DecodedImage>();
    harness.decodeImage.mockImplementationOnce(() => pending.promise);

    const replacementPromise = harness.store
      .getState()
      .replaceCharacter(character.id, makeFile('tarde.jpg'));
    harness.store.getState().removeCharacter(character.id);
    pending.resolve(decodedImage());
    await replacementPromise;

    const state = harness.store.getState();
    expect(state.characters[character.id]).toBeUndefined();
    expect(state.images[character.imageId]).toBeUndefined();
    expect(state.pendingReplacements[character.id]).toBeUndefined();
    expect(Object.keys(state.images)).toHaveLength(0);
    expect(harness.createThumbnailUrl).toHaveBeenCalledTimes(1);
    expect(harness.revokedUrls).toContain(oldImage.thumbnailUrl);
  });
});

describe('session store removal', () => {
  it('clears the slot, active character and resources atomically for selected work', async () => {
    const harness = createHarness();
    await harness.store
      .getState()
      .importFiles([makeFile('uno.jpg'), makeFile('dos.jpg')]);
    const [firstId, secondId] = Object.keys(
      harness.store.getState().characters,
    );
    harness.store.getState().selectCharacter(firstId!);
    harness.store.getState().selectCharacter(secondId!);
    const secondCharacter = harness.store.getState().characters[secondId!]!;
    const secondImage =
      harness.store.getState().images[secondCharacter.imageId]!;

    harness.store.getState().removeCharacter(secondId!);

    const state = harness.store.getState();
    expect(state.characters[secondId!]).toBeUndefined();
    expect(state.images[secondImage.id]).toBeUndefined();
    expect(state.slots[1]).toBeNull();
    expect(state.slots[0]).toBe(firstId);
    expect(state.activeCharacterId).toBeNull();
    expect(harness.revokedUrls).toEqual([secondImage.thumbnailUrl]);
  });

  it('clears the limit notice when selected work is removed', async () => {
    const harness = createHarness();
    const files = Array.from({ length: 25 }, (_, index) =>
      makeFile(`personaje-${index + 1}.jpg`),
    );
    await harness.store.getState().importFiles(files);
    const characterIds = Object.keys(harness.store.getState().characters);

    for (const characterId of characterIds.slice(0, MAIN_SLOT_COUNT)) {
      harness.store.getState().selectCharacter(characterId);
    }
    harness.store.getState().selectCharacter(characterIds[24]!);
    expect(harness.store.getState().selectionNotice).toBe(
      SELECTION_LIMIT_MESSAGE,
    );

    harness.store.getState().removeCharacter(characterIds[0]!);

    const state = harness.store.getState();
    expect(state.characters[characterIds[0]!]).toBeUndefined();
    expect(state.slots[0]).toBeNull();
    expect(state.selectionNotice).toBeNull();
    expect(harness.revokedUrls).toHaveLength(1);
  });
});

describe('session store decode budget', () => {
  it('lets a deliberate replacement decode ahead of remaining queued imports', async () => {
    const harness = createHarness();
    await harness.store.getState().importFiles([makeFile('original.jpg')]);
    const [characterId] = Object.keys(harness.store.getState().characters);
    const pending = new Map<string, Deferred<DecodedImage>>();
    harness.decodeImage.mockImplementation((blob) => {
      const name = (blob as File).name;
      const deferred = createDeferred<DecodedImage>();
      pending.set(name, deferred);
      return deferred.promise;
    });

    const importPromise = harness.store
      .getState()
      .importFiles(
        Array.from({ length: 5 }, (_, index) =>
          makeFile(`lote-${index + 1}.jpg`),
        ),
      );
    expect([...pending.keys()]).toEqual([
      'lote-1.jpg',
      'lote-2.jpg',
      'lote-3.jpg',
    ]);

    const replacementPromise = harness.store
      .getState()
      .replaceCharacter(characterId!, makeFile('nueva.jpg'));
    expect(pending.has('nueva.jpg')).toBe(false);

    pending.get('lote-1.jpg')!.resolve(decodedImage({ width: 100 }));
    await vi.waitFor(() => expect(pending.has('nueva.jpg')).toBe(true));
    expect(pending.has('lote-4.jpg')).toBe(false);

    pending.get('nueva.jpg')!.resolve(decodedImage({ width: 999 }));
    await replacementPromise;
    let state = harness.store.getState();
    const replaced = state.characters[characterId!]!;
    expect(state.images[replaced.imageId]?.width).toBe(999);
    expect(replaced.name).toBe('original');
    expect(state.slots[0]).toBe(characterId);

    pending.get('lote-2.jpg')!.resolve(decodedImage());
    pending.get('lote-3.jpg')!.resolve(decodedImage());
    await vi.waitFor(() => expect(pending.has('lote-4.jpg')).toBe(true));
    pending.get('lote-4.jpg')!.resolve(decodedImage());
    await vi.waitFor(() => expect(pending.has('lote-5.jpg')).toBe(true));
    pending.get('lote-5.jpg')!.resolve(decodedImage());
    await importPromise;

    state = harness.store.getState();
    expect(Object.keys(state.characters)).toHaveLength(6);
    expect(getSelectedCount(state.slots)).toBe(6);
    expect(state.characters[characterId!]?.name).toBe('original');
    expect(state.slots[0]).toBe(characterId);
  });

  it('shares the decode budget between imports and replacements', async () => {
    const harness = createHarness();
    await harness.store.getState().importFiles([makeFile('original.jpg')]);
    const [characterId] = Object.keys(harness.store.getState().characters);

    const batch = Array.from({ length: 3 }, () =>
      createDeferred<DecodedImage>(),
    );
    const replacement = createDeferred<DecodedImage>();
    let callIndex = 0;
    harness.decodeImage.mockImplementation(() => {
      callIndex += 1;
      return (batch[callIndex - 1] ?? replacement).promise;
    });

    const importPromise = harness.store
      .getState()
      .importFiles(
        Array.from({ length: 3 }, (_, index) =>
          makeFile(`lote-${index + 1}.jpg`),
        ),
      );
    await vi.waitFor(() =>
      expect(harness.decodeImage).toHaveBeenCalledTimes(4),
    );

    const replacementPromise = harness.store
      .getState()
      .replaceCharacter(characterId!, makeFile('nueva.jpg'));

    await vi.waitFor(() =>
      expect(
        harness.store.getState().pendingReplacements[characterId!],
      ).toBeDefined(),
    );

    // The shared budget is full: the replacement must wait instead of decoding.
    expect(harness.decodeImage).toHaveBeenCalledTimes(4);

    batch.forEach((deferred) => deferred.resolve(decodedImage()));
    await importPromise;

    await vi.waitFor(() =>
      expect(harness.decodeImage).toHaveBeenCalledTimes(5),
    );
    replacement.resolve(decodedImage({ width: 999 }));
    await replacementPromise;

    const replaced = harness.store.getState().characters[characterId!]!;
    expect(harness.store.getState().images[replaced.imageId]?.width).toBe(999);
  });

  it('discards a superseded replacement before it starts decoding', async () => {
    const harness = createHarness();
    await harness.store.getState().importFiles([makeFile('original.jpg')]);
    const [characterId] = Object.keys(harness.store.getState().characters);

    const batch = Array.from({ length: 3 }, () =>
      createDeferred<DecodedImage>(),
    );
    const secondReplacement = createDeferred<DecodedImage>();
    const decodedNames: string[] = [];
    harness.decodeImage.mockImplementation((blob) => {
      const name = (blob as File).name;
      decodedNames.push(name);

      if (name.startsWith('lote-')) {
        const index =
          Number(name.slice('lote-'.length, name.lastIndexOf('.'))) - 1;
        return batch[index]!.promise;
      }

      if (name === 'segunda.jpg') {
        return secondReplacement.promise;
      }

      return Promise.reject(new Error(`Unexpected decode of ${name}`));
    });

    const importPromise = harness.store
      .getState()
      .importFiles(
        Array.from({ length: 3 }, (_, index) =>
          makeFile(`lote-${index + 1}.jpg`),
        ),
      );
    await vi.waitFor(() =>
      expect(harness.decodeImage).toHaveBeenCalledTimes(4),
    );

    const firstPromise = harness.store
      .getState()
      .replaceCharacter(characterId!, makeFile('primera.jpg'));
    const secondPromise = harness.store
      .getState()
      .replaceCharacter(characterId!, makeFile('segunda.jpg'));

    batch.forEach((deferred) => deferred.resolve(decodedImage()));
    await importPromise;

    secondReplacement.resolve(decodedImage({ width: 777 }));
    await Promise.all([firstPromise, secondPromise]);

    expect(decodedNames).not.toContain('primera.jpg');
    expect(decodedNames).toContain('segunda.jpg');

    const replaced = harness.store.getState().characters[characterId!]!;
    expect(harness.store.getState().images[replaced.imageId]?.width).toBe(777);
  });
});

describe('session store close', () => {
  it('revokes live URLs, clears state and discards in-flight work', async () => {
    const harness = createHarness();
    await harness.store.getState().importFiles([makeFile('uno.jpg')]);
    const [characterId] = Object.keys(harness.store.getState().characters);
    const originalImage = Object.values(harness.store.getState().images)[0]!;

    const replacement = createDeferred<DecodedImage>();
    const batch = Array.from({ length: 2 }, () =>
      createDeferred<DecodedImage>(),
    );
    harness.decodeImage
      .mockImplementationOnce(() => replacement.promise)
      .mockImplementationOnce(() => batch[0]!.promise)
      .mockImplementationOnce(() => batch[1]!.promise);

    const replacementPromise = harness.store
      .getState()
      .replaceCharacter(characterId!, makeFile('nueva.jpg'));
    const importPromise = harness.store
      .getState()
      .importFiles([makeFile('dos.jpg'), makeFile('tres.jpg')]);

    await vi.waitFor(() =>
      expect(harness.decodeImage).toHaveBeenCalledTimes(4),
    );

    harness.store.getState().close();

    expect(harness.revokedUrls).toEqual([originalImage.thumbnailUrl]);
    expect(harness.store.getState().images).toEqual({});
    expect(harness.store.getState().characters).toEqual({});
    expect(harness.store.getState().importReport).toEqual([]);
    expect(harness.store.getState().pendingReplacements).toEqual({});

    replacement.resolve(decodedImage({ width: 111 }));
    batch.forEach((deferred) => deferred.resolve(decodedImage({ width: 222 })));
    await Promise.all([replacementPromise, importPromise]);

    expect(harness.store.getState().images).toEqual({});
    expect(harness.store.getState().characters).toEqual({});
    expect(harness.createThumbnailUrl).toHaveBeenCalledTimes(1);
  });

  it('tracks the visible sheet side independently of session work', () => {
    const harness = createHarness();

    expect(harness.store.getState().visibleSide).toBe('blue');
    harness.store.getState().setVisibleSide('red');
    expect(harness.store.getState().visibleSide).toBe('red');
    harness.store.getState().setVisibleSide('red');
    expect(harness.store.getState().visibleSide).toBe('red');
    harness.store.getState().setVisibleSide('blue');
    expect(harness.store.getState().visibleSide).toBe('blue');
  });

  it('is idempotent', async () => {
    const harness = createHarness();
    await harness.store.getState().importFiles([makeFile('uno.jpg')]);

    harness.store.getState().close();
    harness.store.getState().close();

    expect(harness.revokedUrls).toEqual(['blob:thumbnail-1']);
  });
});
