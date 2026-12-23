import JSZip from 'jszip';
import { describe, expect, it, vi } from 'vitest';
import {
  FROZEN_PROJECT_IMAGES_V1,
  FROZEN_PROJECT_MANIFEST_V1,
  cloneFixture,
} from '../../tests/fixtures/persistence';
import {
  UnsupportedImageFormatError,
  type DecodedImage,
} from '../browser/imageDecoder';
import {
  createProjectArchive,
  parseProjectArchive,
} from '../browser/projectArchive';
import {
  DEFAULT_PROJECT_ARCHIVE_LIMITS,
  PROJECT_ARCHIVE_FORMAT,
  PROJECT_ARCHIVE_VERSION,
  PROJECT_MANIFEST_PATH,
  type ProjectArchiveLimits,
} from '../domain/projectManifest';
import { createMainSlots } from '../domain/session';
import type {
  SessionDraftAsset,
  SessionDraftSnapshot,
  SessionDraftStorage,
  StoredSessionDraft,
} from '../domain/sessionDraft';
import { createSessionStore, type SessionDependencies } from './sessionStore';

class FakeDraftStorage implements SessionDraftStorage {
  snapshot: SessionDraftSnapshot | null = null;
  readonly assets = new Map<string, SessionDraftAsset>();
  saveCalls: SessionDraftSnapshot[] = [];
  deleteCalls: string[][] = [];
  clearCalls = 0;

  async load(): Promise<StoredSessionDraft | null> {
    if (!this.snapshot) {
      return null;
    }

    return {
      snapshot: this.snapshot,
      assets: Object.fromEntries(this.assets),
    };
  }

  async saveSnapshot(snapshot: SessionDraftSnapshot): Promise<void> {
    this.saveCalls.push(snapshot);
    this.snapshot = snapshot;
  }

  async putAsset(asset: SessionDraftAsset): Promise<void> {
    this.assets.set(asset.imageId, asset);
  }

  async deleteAssets(imageIds: readonly string[]): Promise<void> {
    this.deleteCalls.push([...imageIds]);

    for (const imageId of imageIds) {
      this.assets.delete(imageId);
    }
  }

  async clear(): Promise<void> {
    this.clearCalls += 1;
    this.snapshot = null;
    this.assets.clear();
  }
}

const DECODED_BY_CONTENT: Record<
  string,
  { format: 'jpeg' | 'png' | 'webp'; width: number; height: number }
> = {
  a: { format: 'jpeg', width: 1200, height: 800 },
  b: { format: 'png', width: 800, height: 600 },
  c: { format: 'webp', width: 640, height: 480 },
  d: { format: 'jpeg', width: 900, height: 700 },
  e: { format: 'png', width: 500, height: 400 },
};

async function contentKey(blob: Blob): Promise<string> {
  const text = await blob.text();
  return text.replace(/^img-/, '');
}

function makeImportFile(key: string): File {
  const fixture = DECODED_BY_CONTENT[key]!;
  const extension = fixture.format === 'jpeg' ? 'jpg' : fixture.format;
  const mime =
    fixture.format === 'jpeg'
      ? 'image/jpeg'
      : fixture.format === 'png'
        ? 'image/png'
        : 'image/webp';

  return new File([`img-${key}`], `${key}.${extension}`, { type: mime });
}

function createHarness(
  storage: FakeDraftStorage | null = null,
  limits: ProjectArchiveLimits = DEFAULT_PROJECT_ARCHIVE_LIMITS,
  decodeOverride?: SessionDependencies['decodeImage'],
) {
  const counters = new Map<string, number>();
  let nextThumbnail = 0;
  const revokedUrls: string[] = [];
  const decodeImage = vi.fn<SessionDependencies['decodeImage']>(
    async (blob) => {
      const key = await contentKey(blob);
      const fixture = DECODED_BY_CONTENT[key];

      if (!fixture) {
        throw new UnsupportedImageFormatError();
      }

      return {
        ...fixture,
        thumbnail: new Blob([`thumb-${key}`], { type: 'image/jpeg' }),
      };
    },
  );

  if (decodeOverride) {
    decodeImage.mockImplementation(decodeOverride);
  }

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
    projectArchiveLimits: limits,
  });

  return {
    store,
    decodeImage,
    createThumbnailUrl,
    revokeThumbnailUrl,
    revokedUrls,
  };
}

async function importAndWait(
  harness: ReturnType<typeof createHarness>,
  keys: readonly string[],
) {
  await harness.store
    .getState()
    .importFiles(keys.map((key) => makeImportFile(key)));
}

async function makeArchiveBlob(
  manifest: unknown,
  files: Record<string, string | Uint8Array> = {},
): Promise<Blob> {
  const zip = new JSZip();
  zip.file(PROJECT_MANIFEST_PATH, JSON.stringify(manifest));

  for (const [path, content] of Object.entries(files)) {
    zip.file(path, content);
  }

  const bytes = await zip.generateAsync({ type: 'uint8array' });
  return new Blob([bytes.slice()], { type: 'application/zip' });
}

describe('local project store actions', () => {
  it('round-trips the complete session, original images and refreshes the draft', async () => {
    const storage = new FakeDraftStorage();
    const first = createHarness(storage);
    await first.store.getState().hydrateDraft();
    await importAndWait(first, ['a', 'b', 'c']);
    first.store.getState().swapSlots(0, 1);
    first.store.getState().setCharacterName('character-1', 'José Peña');
    first.store
      .getState()
      .setCharacterFraming('character-1', { x: 0.25, y: 0.7 }, 2);
    first.store.getState().setCharacterName('character-3', 'Ana');
    first.store.getState().setActiveCharacter('character-1');
    first.store.getState().setActiveView('sheet');
    first.store.getState().setVisibleSide('red');
    first.store.getState().setIncludeCutMarks(true);
    first.store.getState().setIncludeTitleBar(false);
    first.store.getState().setColorGridLines(false);
    first.store.getState().setSheetTitle('Mundo de José');
    first.store.getState().setSheetTheme({ id: 'explorers', revision: 1 });
    await first.store.getState().flushDraftSave();

    const originalSnapshots = Object.fromEntries(
      await Promise.all(
        Object.entries(first.store.getState().images).map(
          async ([id, image]) => [id, await image.original.text()],
        ),
      ),
    );
    const exportResult = await first.store
      .getState()
      .exportProject('Mi Proyecto.GUESSBOARD');

    expect(exportResult.ok).toBe(true);

    if (!exportResult.ok) {
      return;
    }

    expect(exportResult.fileName).toBe('Mi Proyecto.guessboard');
    expect(exportResult.projectName).toBe('Mi Proyecto');

    const archive = await parseProjectArchive(exportResult.blob);
    expect(archive.ok).toBe(true);
    if (archive.ok) {
      expect(archive.archive.manifest.version).toBe(PROJECT_ARCHIVE_VERSION);
      expect(archive.archive.manifest.theme).toEqual({
        id: 'explorers',
        revision: 1,
      });
    }
    first.store.getState().close();

    const secondStorage = new FakeDraftStorage();
    const second = createHarness(secondStorage);
    await second.store.getState().hydrateDraft();
    await importAndWait(second, ['e', 'd', 'e', 'd']);
    second.store.getState().selectCharacter('character-1');
    await second.store.getState().flushDraftSave();
    const oldUrl = second.store.getState().images['image-1']!.thumbnailUrl;
    const oldAssetId = Object.keys(second.store.getState().images)[3]!;
    expect(oldAssetId).toBe('image-4');
    expect(secondStorage.assets.has(oldAssetId)).toBe(true);

    const openResult = await second.store
      .getState()
      .openProject(exportResult.blob);

    expect(openResult).toEqual({
      ok: true,
      projectName: 'Mi Proyecto',
      savedAt: expect.any(Number),
    });

    const restored = second.store.getState();
    expect(Object.keys(restored.images)).toEqual([
      'image-1',
      'image-2',
      'image-3',
    ]);
    expect(Object.keys(restored.characters)).toEqual([
      'character-1',
      'character-2',
      'character-3',
    ]);
    expect(restored.images['image-2']).toBeDefined();
    expect(restored.images['image-1']!.fileName).toBe('a.jpg');
    expect(restored.images['image-1']!.format).toBe('jpeg');
    expect(restored.images['image-1']!.width).toBe(1200);
    expect(restored.images['image-1']!.height).toBe(800);
    expect(restored.images['image-2']!.format).toBe('png');
    expect(restored.images['image-3']!.format).toBe('webp');

    for (const [imageId, originalText] of Object.entries(originalSnapshots)) {
      expect(await restored.images[imageId]!.original.text()).toBe(
        originalText,
      );
    }

    expect(await restored.images['image-1']!.thumbnail.text()).toBe('thumb-a');
    expect(await restored.images['image-3']!.thumbnail.text()).toBe('thumb-c');
    expect(restored.images['image-1']!.thumbnailUrl).not.toBe(oldUrl);
    expect(second.revokedUrls).toContain(oldUrl);
    expect(restored.characters['character-1']).toEqual({
      id: 'character-1',
      imageId: 'image-1',
      name: 'José Peña',
      focalPoint: { x: 0.25, y: 0.7 },
      zoom: 2,
    });
    expect(restored.characters['character-2']).toEqual({
      id: 'character-2',
      imageId: 'image-2',
      name: 'b',
      focalPoint: { x: 0.5, y: 0.5 },
      zoom: 1,
    });
    expect(restored.characters['character-3']!.name).toBe('Ana');
    expect(restored.slots.slice(0, 3)).toEqual([
      'character-2',
      'character-1',
      'character-3',
    ]);
    expect(restored.slots).toHaveLength(24);
    expect(restored.activeView).toBe('sheet');
    expect(restored.activeCharacterId).toBe('character-1');
    expect(restored.visibleSide).toBe('red');
    expect(restored.theme).toEqual({ id: 'explorers', revision: 1 });
    expect(restored.includeCutMarks).toBe(true);
    expect(restored.includeTitleBar).toBe(false);
    expect(restored.colorGridLines).toBe(false);
    expect(restored.sheetTitle).toBe('Mundo de José');
    expect(restored.importReport).toEqual([]);
    expect(restored.pendingReplacements).toEqual({});
    expect(restored.characterErrors).toEqual({});
    expect(restored.selectionNotice).toBeNull();
    expect(restored.draftRecovered).toBe(false);

    await second.store.getState().flushDraftSave();
    expect(secondStorage.snapshot).not.toBeNull();
    expect(secondStorage.snapshot!.version).toBe(2);
    expect(secondStorage.snapshot!.theme).toEqual({
      id: 'explorers',
      revision: 1,
    });
    expect(secondStorage.snapshot!.sheetTitle).toBe('Mundo de José');
    expect(Object.keys(secondStorage.snapshot!.images)).toEqual([
      'image-1',
      'image-2',
      'image-3',
    ]);
    expect(secondStorage.assets.has(oldAssetId)).toBe(false);
    expect(secondStorage.assets.size).toBe(3);
    expect(secondStorage.deleteCalls).toContainEqual([oldAssetId]);
    second.store.getState().close();
  });

  it('opens a frozen version 1 archive as Sin tema revision 1 without losing extras, holes or edits', async () => {
    const manifest = cloneFixture(FROZEN_PROJECT_MANIFEST_V1);
    const files: Record<string, string | Uint8Array> = {};
    for (const image of Object.values(FROZEN_PROJECT_IMAGES_V1)) {
      files[image.path] = image.bytes;
    }
    const archive = await makeArchiveBlob(manifest, files);
    const storage = new FakeDraftStorage();
    const harness = createHarness(
      storage,
      DEFAULT_PROJECT_ARCHIVE_LIMITS,
      async (blob) => {
        const text = await blob.text();
        if (text === 'frozen-original-jpeg-bytes') {
          return {
            format: 'jpeg',
            width: 1200,
            height: 800,
            thumbnail: new Blob(['thumb-frozen-1'], { type: 'image/jpeg' }),
          };
        }
        if (text === 'frozen-original-png-bytes') {
          return {
            format: 'png',
            width: 640,
            height: 480,
            thumbnail: new Blob(['thumb-frozen-2'], { type: 'image/jpeg' }),
          };
        }
        throw new UnsupportedImageFormatError();
      },
    );
    await harness.store.getState().hydrateDraft();
    const opened = await harness.store.getState().openProject(archive);

    expect(opened).toEqual({
      ok: true,
      projectName: 'Animales de José',
      savedAt: 1700000000000,
    });
    const state = harness.store.getState();
    expect(state.theme).toEqual({ id: 'none', revision: 1 });
    expect(state.characters['character-extra']?.name).toBe('Extra sin casilla');
    expect(state.slots[1]).toBeNull();
    expect(state.characters['character-1']).toEqual({
      id: 'character-1',
      imageId: 'image-1',
      name: 'José Peña',
      focalPoint: { x: 0.25, y: 0.75 },
      zoom: 1.8,
    });
    expect(state.visibleSide).toBe('red');
    expect(state.includeCutMarks).toBe(true);
    expect(state.includeTitleBar).toBe(false);
    expect(state.colorGridLines).toBe(false);
    expect(state.sheetTitle).toBe('Mundo de José');
    await harness.store.getState().flushDraftSave();
    expect(storage.snapshot?.version).toBe(2);
    expect(storage.snapshot?.theme).toEqual({ id: 'none', revision: 1 });
    harness.store.getState().close();
  });

  it('reports an empty project without building an archive', async () => {
    const harness = createHarness(null);

    expect(await harness.store.getState().exportProject('Vacío')).toEqual({
      ok: false,
      error: 'empty',
    });
  });

  it('preserves restored generic names and holes without renaming or auto-filling them', async () => {
    const first = createHarness(null);
    await importAndWait(first, ['a', 'b']);
    first.store.getState().setCharacterName('character-1', 'Sin nombre');
    first.store.getState().setCharacterName('character-2', 'image');
    first.store.getState().deselectCharacter('character-2');

    const exported = await first.store.getState().exportProject('Restaurado');
    expect(exported.ok).toBe(true);

    if (!exported.ok) {
      return;
    }

    first.store.getState().close();

    const second = createHarness(null);
    const opened = await second.store.getState().openProject(exported.blob);
    expect(opened.ok).toBe(true);

    const restored = second.store.getState();
    expect(restored.characters['character-1']?.name).toBe('Sin nombre');
    expect(restored.characters['character-2']?.name).toBe('image');
    expect(restored.slots.slice(0, 3)).toEqual(['character-1', null, null]);
    expect(Object.keys(restored.characters)).toHaveLength(2);
    second.store.getState().close();
  });

  it('ignores stale import completions after opening a project', async () => {
    const exporter = createHarness(null);
    await importAndWait(exporter, ['a']);
    const exported = await exporter.store.getState().exportProject('Abierto');
    expect(exported.ok).toBe(true);

    if (!exported.ok) {
      return;
    }

    exporter.store.getState().close();

    let resolveLateDecode!: (value: DecodedImage) => void;
    const lateDecode = new Promise<DecodedImage>((resolve) => {
      resolveLateDecode = resolve;
    });
    const decoder = vi.fn<SessionDependencies['decodeImage']>(async (blob) => {
      const key = await contentKey(blob);

      if (key === 'tarde') {
        return lateDecode;
      }

      const fixture = DECODED_BY_CONTENT[key];

      if (!fixture) {
        throw new UnsupportedImageFormatError();
      }

      return {
        ...fixture,
        thumbnail: new Blob([`thumb-${key}`], { type: 'image/jpeg' }),
      };
    });
    const importer = createHarness(
      null,
      DEFAULT_PROJECT_ARCHIVE_LIMITS,
      decoder,
    );
    const oldImport = importer.store
      .getState()
      .importFiles([
        new File(['img-tarde'], 'tarde.jpg', { type: 'image/jpeg' }),
      ]);

    await vi.waitFor(() => expect(decoder).toHaveBeenCalledTimes(1));
    const opened = await importer.store.getState().openProject(exported.blob);
    expect(opened.ok).toBe(true);

    resolveLateDecode({
      format: 'jpeg',
      width: 999,
      height: 999,
      thumbnail: new Blob(['thumb-tarde'], { type: 'image/jpeg' }),
    });
    await oldImport;

    const state = importer.store.getState();
    expect(Object.keys(state.characters)).toEqual(['character-1']);
    expect(state.characters['character-1']?.name).toBe('a');
    expect(state.slots.slice(0, 2)).toEqual(['character-1', null]);
    expect(Object.keys(state.images)).toEqual(['image-1']);
    expect(state.importReport).toEqual([]);
    expect(importer.createThumbnailUrl).toHaveBeenCalledTimes(1);
    importer.store.getState().close();
  });

  it('rejects malformed, oversized, incompatible, undecodable and mismatched archives without losing work', async () => {
    const storage = new FakeDraftStorage();
    const limits: ProjectArchiveLimits = {
      ...DEFAULT_PROJECT_ARCHIVE_LIMITS,
      maxArchiveBytes: 1024 * 1024,
    };
    const harness = createHarness(storage, limits);
    await harness.store.getState().hydrateDraft();
    await importAndWait(harness, ['a']);
    harness.store.getState().selectCharacter('character-1');
    harness.store.getState().setCharacterName('character-1', 'Trabajo actual');
    harness.store.getState().setSheetTheme({ id: 'galaxy', revision: 1 });
    await harness.store.getState().flushDraftSave();

    const beforeState = harness.store.getState();
    const beforeSaved = storage.snapshot;
    const beforeSaveCalls = storage.saveCalls.length;
    const beforeRevoked = [...harness.revokedUrls];

    const malformed = await harness.store
      .getState()
      .openProject(new Blob(['not a zip']));
    expect(malformed).toEqual({ ok: false, error: 'malformed' });

    const templateArchive = await harness.store
      .getState()
      .exportProject('Actual');
    expect(templateArchive.ok).toBe(true);
    const validBlob = templateArchive.ok ? templateArchive.blob : new Blob();

    const oversizedHarness = createHarness(null, {
      ...DEFAULT_PROJECT_ARCHIVE_LIMITS,
      maxArchiveBytes: 10,
    });
    const oversized = await oversizedHarness.store
      .getState()
      .openProject(validBlob);
    expect(oversized).toEqual({ ok: false, error: 'oversized' });
    oversizedHarness.store.getState().close();

    const incompatible = await harness.store.getState().openProject(
      await makeArchiveBlob({
        format: PROJECT_ARCHIVE_FORMAT,
        version: 3,
      }),
    );
    expect(incompatible).toEqual({ ok: false, error: 'incompatible' });

    const legacyArchive = await harness.store
      .getState()
      .exportProject('Actual');
    expect(legacyArchive.ok).toBe(true);
    const currentBlob = legacyArchive.ok ? legacyArchive.blob : new Blob();
    const currentManifest = JSON.parse(
      await (
        await JSZip.loadAsync(await currentBlob.arrayBuffer())
      )
        .file(PROJECT_MANIFEST_PATH)!
        .async('string'),
    ) as Record<string, unknown>;
    const unsupportedTheme = await harness.store.getState().openProject(
      await makeArchiveBlob({
        ...currentManifest,
        theme: { id: 'unknown-theme', revision: 1 },
      }),
    );
    expect(unsupportedTheme).toEqual({
      ok: false,
      error: 'unsupported-theme',
    });
    const unsupportedRevision = await harness.store.getState().openProject(
      await makeArchiveBlob({
        ...currentManifest,
        theme: { id: 'galaxy', revision: 2 },
      }),
    );
    expect(unsupportedRevision).toEqual({
      ok: false,
      error: 'unsupported-theme',
    });

    const undecodableSource = {
      images: {
        'image-1': {
          id: 'image-1',
          fileName: 'rota.jpg',
          format: 'jpeg' as const,
          width: 100,
          height: 100,
          original: new Blob(['unknown']),
          thumbnail: new Blob(['thumb']),
          thumbnailUrl: 'blob:old',
        },
      },
      characters: {
        'character-1': {
          id: 'character-1',
          imageId: 'image-1',
          name: 'Rota',
          focalPoint: { x: 0.5, y: 0.5 },
          zoom: 1,
        },
      },
      slots: createMainSlots(),
      activeView: 'gallery' as const,
      activeCharacterId: null,
      visibleSide: 'blue' as const,
      includeCutMarks: false,
      includeTitleBar: true,
      colorGridLines: true,
      sheetTitle: 'GuessBoard',
    };
    const undecodableArchive = await createProjectArchive(
      undecodableSource,
      'Rota',
    );
    const decodeFailed = await harness.store
      .getState()
      .openProject(undecodableArchive);
    expect(decodeFailed).toEqual({ ok: false, error: 'decode-failed' });

    const mismatchedSource = {
      ...undecodableSource,
      images: {
        'image-1': {
          ...undecodableSource.images['image-1'],
          original: new Blob(['img-a']),
          width: 999,
        },
      },
    };
    const mismatchedArchive = await createProjectArchive(
      mismatchedSource,
      'Descuadrada',
    );
    const mismatch = await harness.store
      .getState()
      .openProject(mismatchedArchive);
    expect(mismatch).toEqual({ ok: false, error: 'malformed' });

    const afterState = harness.store.getState();
    expect(afterState.images).toBe(beforeState.images);
    expect(afterState.characters).toBe(beforeState.characters);
    expect(afterState.slots).toBe(beforeState.slots);
    expect(afterState.characters['character-1']!.name).toBe('Trabajo actual');
    expect(afterState.theme).toBe(beforeState.theme);
    expect(afterState.theme).toEqual({ id: 'galaxy', revision: 1 });
    expect(afterState.activeView).toBe('gallery');
    expect(harness.decodeImage).toHaveBeenCalled();
    expect(harness.revokedUrls).toEqual(beforeRevoked);
    expect(storage.snapshot).toBe(beforeSaved);
    expect(storage.saveCalls).toHaveLength(beforeSaveCalls);
    expect(harness.createThumbnailUrl).toHaveBeenCalledTimes(1);
    harness.store.getState().close();
  });

  it('bounds decode concurrency while opening a project', async () => {
    const exporter = createHarness(null);
    await importAndWait(exporter, ['a', 'b', 'c', 'd', 'e']);
    exporter.store.getState().selectCharacter('character-1');
    const exported = await exporter.store.getState().exportProject('Cinco');
    expect(exported.ok).toBe(true);
    exporter.store.getState().close();

    if (!exported.ok) {
      return;
    }

    const keys = ['a', 'b', 'c', 'd', 'e'] as const;
    const resolvers: Array<() => void> = [];
    let callIndex = 0;
    const decoder = vi.fn<SessionDependencies['decodeImage']>(() => {
      const key = keys[callIndex];
      callIndex += 1;

      if (!key) {
        return Promise.reject(new Error('Unexpected decode call.'));
      }

      const fixture = DECODED_BY_CONTENT[key]!;

      return new Promise<DecodedImage>((resolve) => {
        resolvers.push(() => {
          resolve({
            ...fixture,
            thumbnail: new Blob([`thumb-${key}`], {
              type: 'image/jpeg',
            }),
          });
        });
      });
    });
    const importer = createHarness(
      null,
      DEFAULT_PROJECT_ARCHIVE_LIMITS,
      decoder,
    );
    const openPromise = importer.store.getState().openProject(exported.blob);

    await vi.waitFor(() => {
      expect(decoder).toHaveBeenCalledTimes(3);
    });

    resolvers.shift()?.();
    await vi.waitFor(() => {
      expect(decoder).toHaveBeenCalledTimes(4);
    });

    resolvers.shift()?.();
    await vi.waitFor(() => {
      expect(decoder).toHaveBeenCalledTimes(5);
    });

    resolvers.shift()?.();
    resolvers.shift()?.();
    resolvers.shift()?.();

    const result = await openPromise;
    expect(result.ok).toBe(true);
    expect(decoder).toHaveBeenCalledTimes(5);
    expect(Object.keys(importer.store.getState().images)).toHaveLength(5);
    importer.store.getState().close();
  });
});
