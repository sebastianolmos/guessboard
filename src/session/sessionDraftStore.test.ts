import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  FROZEN_SESSION_DRAFT_V1,
  cloneFixture,
} from '../../tests/fixtures/persistence';
import { SESSION_DRAFT_SAVE_DEBOUNCE_MS } from '../domain/sessionDraft';
import type {
  SessionDraftAsset,
  SessionDraftSnapshot,
  SessionDraftStorage,
  StoredSessionDraft,
} from '../domain/sessionDraft';
import { createSessionStore, type SessionDependencies } from './sessionStore';

class FakeDraftStorage implements SessionDraftStorage {
  snapshot: SessionDraftSnapshot | null = null;
  rawSnapshot: unknown = undefined;
  readonly assets = new Map<string, SessionDraftAsset>();
  loadError: unknown = null;
  saveError: unknown = null;
  putError: unknown = null;
  deleteError: unknown = null;
  clearError: unknown = null;
  loadCalls = 0;
  saveCalls: SessionDraftSnapshot[] = [];
  putCalls: string[] = [];
  deleteCalls: string[][] = [];
  clearCalls = 0;

  async load(): Promise<StoredSessionDraft | null> {
    this.loadCalls += 1;

    if (this.loadError) {
      throw this.loadError;
    }

    const snapshot =
      this.rawSnapshot !== undefined ? this.rawSnapshot : this.snapshot;

    if (!snapshot) {
      return null;
    }

    return {
      snapshot,
      assets: Object.fromEntries(this.assets),
    };
  }

  async saveSnapshot(snapshot: SessionDraftSnapshot): Promise<void> {
    this.saveCalls.push(snapshot);

    if (this.saveError) {
      throw this.saveError;
    }

    this.rawSnapshot = undefined;
    this.snapshot = snapshot;
  }

  async putAsset(asset: SessionDraftAsset): Promise<void> {
    this.putCalls.push(asset.imageId);

    if (this.putError) {
      throw this.putError;
    }

    this.assets.set(asset.imageId, asset);
  }

  async deleteAssets(imageIds: readonly string[]): Promise<void> {
    this.deleteCalls.push([...imageIds]);

    if (this.deleteError) {
      throw this.deleteError;
    }

    for (const imageId of imageIds) {
      this.assets.delete(imageId);
    }
  }

  async clear(): Promise<void> {
    this.clearCalls += 1;

    if (this.clearError) {
      throw this.clearError;
    }

    this.snapshot = null;
    this.rawSnapshot = undefined;
    this.assets.clear();
  }
}

function makeFile(name: string): File {
  return new File([`original-${name}`], name, { type: 'image/jpeg' });
}

function createHarness(storage: FakeDraftStorage | null) {
  const counters = new Map<string, number>();
  let nextThumbnail = 0;
  const revokedUrls: string[] = [];
  const decodeImage = vi.fn<SessionDependencies['decodeImage']>(async () => ({
    format: 'jpeg',
    width: 1200,
    height: 800,
    thumbnail: new Blob(['thumbnail'], { type: 'image/jpeg' }),
  }));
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
    createId: (prefix) => {
      const next = (counters.get(prefix) ?? 0) + 1;
      counters.set(prefix, next);
      return `${prefix}-${next}`;
    },
    draftStorage: storage,
  });

  return {
    store,
    decodeImage,
    createThumbnailUrl,
    revokeThumbnailUrl,
    revokedUrls,
  };
}

async function importOne(
  harness: ReturnType<typeof createHarness>,
  name: string,
) {
  await harness.store.getState().importFiles([makeFile(name)]);
}

function seedFrozenV1Draft(storage: FakeDraftStorage): void {
  storage.rawSnapshot = cloneFixture(FROZEN_SESSION_DRAFT_V1);

  for (const imageId of ['image-1', 'image-2']) {
    storage.assets.set(imageId, {
      imageId,
      original: new Blob([`original-${imageId}`], { type: 'image/jpeg' }),
      thumbnail: new Blob([`thumbnail-${imageId}`], { type: 'image/jpeg' }),
    });
  }
}

describe('session draft persistence', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('stays usable in memory when draft storage is unavailable', async () => {
    const harness = createHarness(null);

    expect(harness.store.getState().sessionHydrated).toBe(true);
    expect(harness.store.getState().draftStatus).toBe('unavailable');
    expect(harness.store.getState().theme).toEqual({
      id: 'mystery',
      revision: 1,
    });
    expect(
      harness.store
        .getState()
        .setSheetTheme({ id: 'unknown', revision: 1 } as never),
    ).toBe(false);
    expect(
      harness.store.getState().setSheetTheme({ id: 'none', revision: 2 }),
    ).toBe(false);
    await harness.store.getState().hydrateDraft();
    await importOne(harness, 'foto.jpg');
    harness.store.getState().selectCharacter('character-1');

    expect(harness.store.getState().images['image-1']).toBeDefined();
    expect(harness.store.getState().slots[0]).toBe('character-1');
    await harness.store.getState().flushDraftSave();
    harness.store.getState().close();
  });

  it('hydrates as an empty session and debounces autosave until changes settle', async () => {
    vi.useFakeTimers();
    const storage = new FakeDraftStorage();
    const harness = createHarness(storage);

    expect(harness.store.getState().sessionHydrated).toBe(false);
    await harness.store.getState().hydrateDraft();

    expect(harness.store.getState().sessionHydrated).toBe(true);
    expect(harness.store.getState().draftStatus).toBe('idle');
    expect(storage.loadCalls).toBe(1);
    expect(storage.saveCalls).toHaveLength(0);

    await importOne(harness, 'foto.jpg');
    harness.store.getState().selectCharacter('character-1');
    harness.store.getState().setCharacterName('character-1', 'Ana');
    harness.store.getState().setSheetTitle('Animales');

    await vi.advanceTimersByTimeAsync(SESSION_DRAFT_SAVE_DEBOUNCE_MS - 1);
    expect(storage.saveCalls).toHaveLength(0);

    await vi.advanceTimersByTimeAsync(1);

    expect(storage.snapshot).not.toBeNull();
    expect(storage.snapshot!.version).toBe(2);
    expect(storage.snapshot!.theme).toEqual({ id: 'mystery', revision: 1 });
    expect(storage.snapshot!.sheetTitle).toBe('Animales');
    expect(storage.snapshot!.characters['character-1']!.name).toBe('Ana');
    expect(storage.assets.size).toBe(1);
    expect(harness.store.getState().draftStatus).toBe('saved');
    harness.store.getState().close();
  });

  it('saves assets and the full session manifest, then restores them in a new store', async () => {
    const storage = new FakeDraftStorage();
    const first = createHarness(storage);
    await first.store.getState().hydrateDraft();
    await importOne(first, 'uno.jpg');
    await importOne(first, 'dos.jpg');
    first.store.getState().selectCharacter('character-1');
    first.store.getState().selectCharacter('character-2');
    first.store.getState().swapSlots(0, 1);
    first.store.getState().setCharacterName('character-1', 'José Peña');
    first.store
      .getState()
      .setCharacterFraming('character-1', { x: 0.25, y: 0.7 }, 2);
    first.store.getState().setActiveCharacter('character-1');
    first.store.getState().setActiveView('sheet');
    first.store.getState().setVisibleSide('red');
    first.store.getState().setIncludeCutMarks(true);
    first.store.getState().setIncludeTitleBar(false);
    first.store.getState().setColorGridLines(false);
    first.store.getState().setSheetTitle('Mundo de José');
    first.store.getState().setSheetTheme({ id: 'mystery', revision: 1 });
    await first.store.getState().flushDraftSave();

    const savedSnapshot = storage.snapshot!;
    expect(savedSnapshot.version).toBe(2);
    expect(savedSnapshot.theme).toEqual({ id: 'mystery', revision: 1 });
    const savedAssets = new Map(storage.assets);
    expect(savedSnapshot.images).toHaveProperty('image-1');
    expect(savedSnapshot.images).toHaveProperty('image-2');
    expect(Object.keys(savedSnapshot.characters)).toHaveLength(2);
    expect(savedSnapshot.slots.slice(0, 2)).toEqual([
      'character-2',
      'character-1',
    ]);
    expect(savedSnapshot.activeView).toBe('sheet');
    expect(savedSnapshot.visibleSide).toBe('red');
    expect(savedSnapshot.includeCutMarks).toBe(true);
    expect(savedSnapshot.includeTitleBar).toBe(false);
    expect(savedSnapshot.colorGridLines).toBe(false);
    expect(savedSnapshot.sheetTitle).toBe('Mundo de José');
    expect(savedAssets.get('image-1')?.original).toBeInstanceOf(Blob);
    expect(savedAssets.get('image-1')?.thumbnail).toBeInstanceOf(Blob);
    expect(first.store.getState().draftStatus).toBe('saved');
    expect(first.store.getState().draftSavedAt).toBe(savedSnapshot.savedAt);
    expect(first.store.getState().draftError).toBeNull();
    expect(first.revokedUrls).toEqual([]);

    first.store.getState().close();
    expect(first.revokedUrls).toHaveLength(2);
    expect(storage.snapshot).toBe(savedSnapshot);

    const second = createHarness(storage);
    await second.store.getState().hydrateDraft();
    const restored = second.store.getState();

    expect(restored.sessionHydrated).toBe(true);
    expect(restored.draftRecovered).toBe(true);
    expect(restored.draftStatus).toBe('saved');
    expect(restored.draftSavedAt).toBe(savedSnapshot.savedAt);
    expect(restored.draftError).toBeNull();
    expect(restored.images).toHaveProperty('image-1');
    expect(restored.images['image-1']!.original).toBe(
      savedAssets.get('image-1')!.original,
    );
    expect(restored.images['image-1']!.thumbnail).toBe(
      savedAssets.get('image-1')!.thumbnail,
    );
    expect(restored.images['image-1']!.thumbnailUrl).toBe('blob:thumbnail-1');
    expect(second.createThumbnailUrl).toHaveBeenCalledWith(
      savedAssets.get('image-1')!.thumbnail,
    );
    expect(restored.characters['character-1']).toEqual({
      id: 'character-1',
      imageId: 'image-1',
      name: 'José Peña',
      focalPoint: { x: 0.25, y: 0.7 },
      zoom: 2,
    });
    expect(restored.slots.slice(0, 2)).toEqual(['character-2', 'character-1']);
    expect(restored.activeView).toBe('sheet');
    expect(restored.activeCharacterId).toBe('character-1');
    expect(restored.visibleSide).toBe('red');
    expect(restored.theme).toEqual({ id: 'mystery', revision: 1 });
    expect(restored.includeCutMarks).toBe(true);
    expect(restored.includeTitleBar).toBe(false);
    expect(restored.colorGridLines).toBe(false);
    expect(restored.sheetTitle).toBe('Mundo de José');
    expect(restored.importReport).toEqual([]);
    expect(restored.pendingReplacements).toEqual({});
    expect(restored.characterErrors).toEqual({});
    expect(storage.saveCalls).toHaveLength(1);
    second.store.getState().close();
  });

  it('restores generic names and holes without renaming or auto-filling them', async () => {
    const storage = new FakeDraftStorage();
    const first = createHarness(storage);
    await first.store.getState().hydrateDraft();
    await importOne(first, 'image.png');
    await importOne(first, 'image.png');
    first.store.getState().setCharacterName('character-2', 'Imagen pegada');
    first.store.getState().deselectCharacter('character-2');
    await first.store.getState().flushDraftSave();
    first.store.getState().close();

    const second = createHarness(storage);
    await second.store.getState().hydrateDraft();
    const restored = second.store.getState();

    expect(restored.characters['character-1']?.name).toBe('Personaje 1');
    expect(restored.characters['character-2']?.name).toBe('Imagen pegada');
    expect(restored.slots.slice(0, 3)).toEqual(['character-1', null, null]);
    expect(Object.keys(restored.characters)).toHaveLength(2);
    second.store.getState().close();
  });

  it('migrates a frozen version 1 draft to Sin tema without clearing it, then saves version 2 changes', async () => {
    const storage = new FakeDraftStorage();
    seedFrozenV1Draft(storage);
    const first = createHarness(storage);
    await first.store.getState().hydrateDraft();
    const restored = first.store.getState();

    expect(restored.sessionHydrated).toBe(true);
    expect(restored.draftRecovered).toBe(true);
    expect(restored.draftStatus).toBe('saved');
    expect(restored.draftSavedAt).toBe(FROZEN_SESSION_DRAFT_V1.savedAt);
    expect(restored.theme).toEqual({ id: 'none', revision: 1 });
    expect(restored.characters['character-1']?.name).toBe('José Peña');
    expect(restored.characters['character-extra']?.name).toBe(
      'Extra sin casilla',
    );
    expect(restored.slots[1]).toBeNull();
    expect(restored.slots[2]).toBe('character-2');
    expect(restored.visibleSide).toBe('red');
    expect(restored.includeTitleBar).toBe(false);
    expect(restored.colorGridLines).toBe(false);
    expect(restored.sheetTitle).toBe('Mundo de José');
    expect(restored.images['image-1']!.original).toBe(
      storage.assets.get('image-1')!.original,
    );
    expect(storage.clearCalls).toBe(0);
    expect(storage.saveCalls).toHaveLength(0);

    expect(
      first.store.getState().setSheetTheme({ id: 'galaxy', revision: 1 }),
    ).toBe(true);
    await first.store.getState().flushDraftSave();
    expect(storage.snapshot?.version).toBe(2);
    expect(storage.snapshot?.theme).toEqual({ id: 'galaxy', revision: 1 });
    first.store.getState().close();

    const second = createHarness(storage);
    await second.store.getState().hydrateDraft();
    expect(second.store.getState().theme).toEqual({
      id: 'galaxy',
      revision: 1,
    });
    expect(
      await second.store.getState().images['image-2']!.original.text(),
    ).toBe('original-image-2');
    second.store.getState().close();
  });

  it('preserves an unsupported draft and blocks autosave until an explicit discard', async () => {
    const versionStorage = new FakeDraftStorage();
    versionStorage.rawSnapshot = { version: 999, savedAt: 1 };
    const future = createHarness(versionStorage);
    await future.store.getState().hydrateDraft();
    const futureState = future.store.getState();

    expect(futureState.sessionHydrated).toBe(true);
    expect(futureState.draftRecovered).toBe(false);
    expect(futureState.draftStatus).toBe('error');
    expect(futureState.draftError).toMatch(/no reconoce el formato/);
    expect(futureState.draftError).toMatch(/no se ha borrado/i);
    expect(futureState.draftPersistenceBlocked).toBe(true);
    expect(futureState.theme).toEqual({ id: 'mystery', revision: 1 });
    expect(versionStorage.clearCalls).toBe(0);
    expect(versionStorage.rawSnapshot).toEqual({ version: 999, savedAt: 1 });

    await importOne(future, 'nueva.jpg');
    future.store.getState().retryDraftSave();
    await future.store.getState().flushDraftSave();
    expect(versionStorage.saveCalls).toHaveLength(0);
    expect(versionStorage.clearCalls).toBe(0);
    expect(versionStorage.rawSnapshot).toEqual({ version: 999, savedAt: 1 });

    await future.store.getState().discardDraft();
    expect(versionStorage.clearCalls).toBe(1);
    expect(future.store.getState().draftPersistenceBlocked).toBe(false);
    future.store.getState().close();

    const themeStorage = new FakeDraftStorage();
    const themedDraft = cloneFixture(FROZEN_SESSION_DRAFT_V1);
    const unsupportedSnapshot = {
      ...themedDraft,
      version: 2,
      theme: { id: 'unknown-theme', revision: 1 },
    };
    themeStorage.rawSnapshot = unsupportedSnapshot;
    const unsupportedTheme = createHarness(themeStorage);
    await unsupportedTheme.store.getState().hydrateDraft();

    expect(unsupportedTheme.store.getState().draftError).toMatch(
      /no reconoce el tema/,
    );
    expect(unsupportedTheme.store.getState().draftPersistenceBlocked).toBe(
      true,
    );
    expect(themeStorage.clearCalls).toBe(0);
    expect(themeStorage.snapshot).toBeNull();
    expect(themeStorage.rawSnapshot).toBe(unsupportedSnapshot);
    unsupportedTheme.store.getState().close();
  });

  it('discards malformed drafts and reports load failures without blocking editing', async () => {
    const invalidStorage = new FakeDraftStorage();
    invalidStorage.rawSnapshot = { version: 2, savedAt: 1 };
    const corrupted = createHarness(invalidStorage);
    await corrupted.store.getState().hydrateDraft();

    expect(corrupted.store.getState().sessionHydrated).toBe(true);
    expect(corrupted.store.getState().draftRecovered).toBe(false);
    expect(corrupted.store.getState().draftStatus).toBe('idle');
    expect(corrupted.store.getState().draftError).toMatch(
      /no se pudo recuperar/i,
    );
    expect(invalidStorage.clearCalls).toBeGreaterThan(0);
    expect(corrupted.store.getState().images).toEqual({});
    corrupted.store.getState().close();

    const failingStorage = new FakeDraftStorage();
    failingStorage.loadError = new Error('lectura fallida');
    const failing = createHarness(failingStorage);
    await failing.store.getState().hydrateDraft();

    expect(failing.store.getState().sessionHydrated).toBe(true);
    expect(failing.store.getState().draftStatus).toBe('error');
    expect(failing.store.getState().draftError).toMatch(
      /No se pudo leer el borrador/,
    );

    await importOne(failing, 'despues.jpg');
    expect(failing.store.getState().images['image-1']).toBeDefined();
    failing.store.getState().close();
  });

  it('keeps the previous valid version 1 draft and assets when replacing it is interrupted', async () => {
    const storage = new FakeDraftStorage();
    seedFrozenV1Draft(storage);
    const harness = createHarness(storage);
    await harness.store.getState().hydrateDraft();
    const beforeAssets = new Map(storage.assets);
    const beforeSavedAt = FROZEN_SESSION_DRAFT_V1.savedAt;
    storage.saveError = Object.assign(new Error('quota exceeded'), {
      name: 'QuotaExceededError',
    });

    harness.store.getState().setSheetTheme({ id: 'classic', revision: 1 });
    await harness.store.getState().flushDraftSave();

    expect(harness.store.getState().draftStatus).toBe('error');
    expect(harness.store.getState().draftError).toMatch(/lleno/);
    expect(harness.store.getState().theme).toEqual({
      id: 'classic',
      revision: 1,
    });
    expect(storage.rawSnapshot).toEqual(FROZEN_SESSION_DRAFT_V1);
    expect(storage.rawSnapshot).toMatchObject({
      version: 1,
      savedAt: beforeSavedAt,
    });
    expect(storage.assets).toEqual(beforeAssets);
    harness.store.getState().close();

    storage.saveError = null;
    const retry = createHarness(storage);
    await retry.store.getState().hydrateDraft();
    expect(retry.store.getState().theme).toEqual({ id: 'none', revision: 1 });
    expect(retry.store.getState().characters['character-1']?.name).toBe(
      'José Peña',
    );
    retry.store.getState().close();
  });

  it('removes replaced and removed assets after saving the new manifest', async () => {
    const storage = new FakeDraftStorage();
    const harness = createHarness(storage);
    await harness.store.getState().hydrateDraft();
    await importOne(harness, 'uno.jpg');
    await importOne(harness, 'dos.jpg');
    harness.store.getState().selectCharacter('character-1');
    harness.store.getState().selectCharacter('character-2');
    await harness.store.getState().flushDraftSave();
    expect(storage.assets.size).toBe(2);

    const oldImageId =
      harness.store.getState().characters['character-1']!.imageId;
    await harness.store
      .getState()
      .replaceCharacter('character-1', makeFile('reemplazo.jpg'));
    const newImageId =
      harness.store.getState().characters['character-1']!.imageId;
    await harness.store.getState().flushDraftSave();

    expect(newImageId).not.toBe(oldImageId);
    expect(storage.assets.has(oldImageId)).toBe(false);
    expect(storage.assets.has(newImageId)).toBe(true);
    expect(storage.snapshot!.images[oldImageId]).toBeUndefined();
    expect(storage.snapshot!.images[newImageId]).toBeDefined();
    expect(storage.deleteCalls).toContainEqual([oldImageId]);

    const secondImageId =
      harness.store.getState().characters['character-2']!.imageId;
    harness.store.getState().removeCharacter('character-2');
    await harness.store.getState().flushDraftSave();
    expect(storage.assets.has(secondImageId)).toBe(false);
    expect(storage.snapshot!.images[secondImageId]).toBeUndefined();

    harness.store.getState().removeCharacter('character-1');
    await harness.store.getState().flushDraftSave();
    expect(harness.store.getState().images).toEqual({});
    expect(storage.snapshot).toBeNull();
    expect(storage.assets.size).toBe(0);
    harness.store.getState().close();
  });

  it('exposes quota errors, keeps work in memory and succeeds after retrying', async () => {
    const storage = new FakeDraftStorage();
    const harness = createHarness(storage);
    await harness.store.getState().hydrateDraft();
    storage.putError = Object.assign(new Error('quota exceeded'), {
      name: 'QuotaExceededError',
    });

    await importOne(harness, 'foto.jpg');
    harness.store.getState().selectCharacter('character-1');
    harness.store.getState().setCharacterName('character-1', 'Ana');
    await harness.store.getState().flushDraftSave();

    expect(harness.store.getState().draftStatus).toBe('error');
    expect(harness.store.getState().draftError).toMatch(
      /almacenamiento del navegador está lleno/,
    );
    expect(storage.snapshot).toBeNull();
    expect(harness.store.getState().characters['character-1']!.name).toBe(
      'Ana',
    );

    storage.putError = null;
    harness.store.getState().retryDraftSave();
    await harness.store.getState().flushDraftSave();

    expect(harness.store.getState().draftStatus).toBe('saved');
    expect(harness.store.getState().draftError).toBeNull();
    expect(storage.snapshot).not.toBeNull();
    expect(storage.snapshot!.characters['character-1']!.name).toBe('Ana');
    expect(storage.assets.size).toBe(1);
    harness.store.getState().close();
  });

  it('discards the draft and resets state without a pending save resurrecting it', async () => {
    const storage = new FakeDraftStorage();
    const harness = createHarness(storage);
    await harness.store.getState().hydrateDraft();
    await importOne(harness, 'foto.jpg');
    harness.store.getState().selectCharacter('character-1');
    harness.store.getState().setCharacterName('character-1', 'Ana');
    harness.store.getState().setSheetTheme({ id: 'stickers', revision: 1 });
    harness.store.getState().setIncludeTitleBar(false);
    harness.store.getState().setColorGridLines(false);
    harness.store.getState().setIncludeCutMarks(true);
    harness.store.getState().setSheetTitle('Temporal');
    await harness.store.getState().flushDraftSave();
    expect(storage.snapshot).not.toBeNull();
    const callsBefore = storage.saveCalls.length;

    await harness.store.getState().discardDraft();

    expect(storage.snapshot).toBeNull();
    expect(storage.assets.size).toBe(0);
    expect(storage.clearCalls).toBeGreaterThan(0);
    expect(harness.revokedUrls).toHaveLength(1);
    const state = harness.store.getState();
    expect(state.images).toEqual({});
    expect(state.characters).toEqual({});
    expect(state.slots.every((slot) => slot === null)).toBe(true);
    expect(state.theme).toEqual({ id: 'mystery', revision: 1 });
    expect(state.includeTitleBar).toBe(true);
    expect(state.colorGridLines).toBe(true);
    expect(state.includeCutMarks).toBe(false);
    expect(state.sheetTitle).toBe('GuessBoard');
    expect(state.draftRecovered).toBe(false);
    expect(state.draftSavedAt).toBeNull();
    expect(state.draftStatus).toBe('idle');
    expect(state.draftError).toBeNull();

    await harness.store.getState().flushDraftSave();
    expect(storage.saveCalls).toHaveLength(callsBefore);
    expect(storage.snapshot).toBeNull();
    harness.store.getState().close();
  });

  it('does not let an in-flight save resurrect a discarded draft', async () => {
    const storage = new FakeDraftStorage();
    const originalSave = storage.saveSnapshot.bind(storage);
    let releaseSave!: () => void;
    const saveGate = new Promise<void>((resolve) => {
      releaseSave = resolve;
    });
    let blockNextSave = true;
    storage.saveSnapshot = async (snapshot) => {
      if (blockNextSave) {
        blockNextSave = false;
        await saveGate;
      }
      await originalSave(snapshot);
    };
    const harness = createHarness(storage);
    await harness.store.getState().hydrateDraft();
    await importOne(harness, 'foto.jpg');
    harness.store.getState().selectCharacter('character-1');

    const flushPromise = harness.store.getState().flushDraftSave();
    const discardPromise = harness.store.getState().discardDraft();
    releaseSave();
    await Promise.all([flushPromise, discardPromise]);

    expect(storage.snapshot).toBeNull();
    expect(storage.assets.size).toBe(0);
    expect(harness.store.getState().images).toEqual({});
    expect(harness.store.getState().characters).toEqual({});
    harness.store.getState().close();
  });

  it('reports a failed discard without resetting the current session', async () => {
    const storage = new FakeDraftStorage();
    const harness = createHarness(storage);
    await harness.store.getState().hydrateDraft();
    await importOne(harness, 'foto.jpg');
    harness.store.getState().selectCharacter('character-1');
    await harness.store.getState().flushDraftSave();
    storage.clearError = new Error('clear failed');

    await harness.store.getState().discardDraft();

    expect(harness.store.getState().images['image-1']).toBeDefined();
    expect(harness.store.getState().draftStatus).toBe('error');
    expect(harness.store.getState().draftError).toMatch(
      /No se pudo descartar el borrador/,
    );
    expect(storage.snapshot).not.toBeNull();
    harness.store.getState().close();
  });

  it('does not clear or overwrite the stored draft when a store is closed', async () => {
    const storage = new FakeDraftStorage();
    const first = createHarness(storage);
    await first.store.getState().hydrateDraft();
    await importOne(first, 'foto.jpg');
    first.store.getState().selectCharacter('character-1');
    await first.store.getState().flushDraftSave();
    const saved = storage.snapshot;
    const savedAssets = new Map(storage.assets);

    first.store.getState().close();

    expect(storage.snapshot).toBe(saved);
    expect(storage.assets.size).toBe(savedAssets.size);
    expect(storage.clearCalls).toBe(0);

    const second = createHarness(storage);
    await second.store.getState().hydrateDraft();
    expect(second.store.getState().images['image-1']).toBeDefined();
    expect(second.store.getState().draftRecovered).toBe(true);
    second.store.getState().close();
  });
});
