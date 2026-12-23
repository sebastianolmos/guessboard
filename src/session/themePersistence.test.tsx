import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { PDFDocument } from 'pdf-lib';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import App from '../App';
import { createProjectArchive } from '../browser/projectArchive';
import { SheetPreview } from '../components/SheetPreview';
import { evaluateNameFit } from '../domain/nameFit';
import { THEME_FONT_FACES, type ThemedFontId } from '../domain/printFonts';
import { createMainSlots } from '../domain/session';
import {
  validateSessionDraftResult,
  type SessionDraftAsset,
  type SessionDraftSnapshot,
  type SessionDraftSource,
  type SessionDraftStorage,
  type StoredSessionDraft,
} from '../domain/sessionDraft';
import type { SheetImageRenderer } from '../browser/sheetImageRenderer';
import { GUESSBOARD_TEMPLATE } from '../domain/template';
import { createSheetPdf } from '../pdf/sheetPdf';
import type { ThemeFontAssets } from '../pdf/themeFonts';
import { createSessionStore, type SessionStore } from './sessionStore';

const TINY_PNG = Uint8Array.from(
  Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAFgwJ/lM3G7wAAAABJRU5ErkJggg==',
    'base64',
  ),
);

function readThemeFonts(): ThemeFontAssets {
  const assets: ThemeFontAssets = {};

  for (const [fontId, face] of Object.entries(THEME_FONT_FACES) as [
    ThemedFontId,
    (typeof THEME_FONT_FACES)[ThemedFontId],
  ][]) {
    assets[fontId] = new Uint8Array(
      readFileSync(resolve(process.cwd(), 'public/fonts', face.file)),
    );
  }

  return assets;
}

class MemoryDraftStorage implements SessionDraftStorage {
  snapshot: unknown = null;
  readonly assets = new Map<string, SessionDraftAsset>();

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
    this.snapshot = snapshot;
  }

  async putAsset(asset: SessionDraftAsset): Promise<void> {
    this.assets.set(asset.imageId, asset);
  }

  async deleteAssets(imageIds: readonly string[]): Promise<void> {
    for (const imageId of imageIds) {
      this.assets.delete(imageId);
    }
  }

  async clear(): Promise<void> {
    this.snapshot = null;
    this.assets.clear();
  }
}

function makeThemedDraft(
  themeId: 'galaxy' | 'mystery',
  options: {
    firstName?: string;
    activeView?: 'gallery' | 'editor' | 'sheet';
  } = {},
): {
  snapshot: SessionDraftSnapshot;
  assets: Map<string, SessionDraftAsset>;
} {
  const slots = createMainSlots();
  const images: SessionDraftSnapshot['images'] = {};
  const characters: SessionDraftSnapshot['characters'] = {};
  const assets = new Map<string, SessionDraftAsset>();

  for (let index = 0; index < 24; index += 1) {
    const suffix = String(index + 1).padStart(2, '0');
    const imageId = `image-${suffix}`;
    const characterId = `character-${suffix}`;
    images[imageId] = {
      id: imageId,
      fileName: `foto-${suffix}.png`,
      format: 'png',
      width: 1200,
      height: 800,
    };
    characters[characterId] = {
      id: characterId,
      imageId,
      name:
        index === 0
          ? (options.firstName ?? 'Personaje 1')
          : `Personaje ${index + 1}`,
      focalPoint: { x: 0.5, y: 0.5 },
      zoom: 1,
    };
    slots[index] = characterId;
    assets.set(imageId, {
      imageId,
      original: new Blob([`original-${suffix}`], { type: 'image/png' }),
      thumbnail: new Blob([`thumbnail-${suffix}`], { type: 'image/png' }),
    });
  }

  return {
    snapshot: {
      version: 2,
      savedAt: 1234,
      templateId: GUESSBOARD_TEMPLATE.id,
      templateRevision: GUESSBOARD_TEMPLATE.revision,
      theme: { id: themeId, revision: 1 },
      images,
      characters,
      slots,
      activeView: options.activeView ?? 'sheet',
      activeCharacterId: 'character-01',
      visibleSide: 'blue',
      includeCutMarks: false,
      includeTitleBar: true,
      colorGridLines: true,
      sheetTitle: 'Mi colección',
    },
    assets,
  };
}

function createMemoryStore(
  storage: SessionDraftStorage | null,
  decodeImage = vi.fn(),
): SessionStore {
  let nextThumbnail = 0;
  let nextId = 0;

  return createSessionStore({
    draftStorage: storage,
    decodeImage,
    createThumbnailUrl: () => `blob:thumbnail-${(nextThumbnail += 1)}`,
    revokeThumbnailUrl: vi.fn(),
    createId: (prefix) => `${prefix}-${(nextId += 1)}`,
  });
}

function seededStorage(
  seeded: ReturnType<typeof makeThemedDraft>,
): MemoryDraftStorage {
  const storage = new MemoryDraftStorage();
  storage.snapshot = seeded.snapshot;

  for (const [imageId, asset] of seeded.assets) {
    storage.assets.set(imageId, asset);
  }

  return storage;
}

function makeThemedSource(
  seeded: ReturnType<typeof makeThemedDraft>,
): SessionDraftSource {
  const { snapshot, assets } = seeded;
  const images: SessionDraftSource['images'] = {};

  for (const [imageId, image] of Object.entries(snapshot.images)) {
    const asset = assets.get(imageId)!;
    images[imageId] = {
      ...image,
      original: asset.original,
      thumbnail: asset.thumbnail,
      thumbnailUrl: `blob:${imageId}`,
    };
  }

  return {
    images,
    characters: snapshot.characters,
    slots: snapshot.slots,
    activeView: snapshot.activeView,
    activeCharacterId: snapshot.activeCharacterId,
    visibleSide: snapshot.visibleSide,
    theme: snapshot.theme,
    includeCutMarks: snapshot.includeCutMarks,
    includeTitleBar: snapshot.includeTitleBar,
    colorGridLines: snapshot.colorGridLines,
    sheetTitle: snapshot.sheetTitle,
  };
}

async function expectRestoredThemedWorkflow(store: SessionStore) {
  const dependentName = 'Sofía Wenceslao';
  expect(evaluateNameFit(dependentName).ready).toBe(true);
  expect(
    evaluateNameFit(dependentName, undefined, 'fredoka-semibold'),
  ).toMatchObject({
    ready: false,
  });
  expect(store.getState().theme).toEqual({ id: 'mystery', revision: 1 });

  const navigation = screen.getByRole('navigation', {
    name: 'Vistas de GuessBoard',
  });
  const heading = await screen.findByRole('heading', {
    level: 4,
    name: dependentName,
  });
  const card = heading.closest('li');
  expect(card).not.toBeNull();
  expect(screen.getByText('Hay 1 nombre por corregir.')).toBeInTheDocument();
  expect(
    within(card!).getByText('El nombre es muy largo. Prueba uno más corto.'),
  ).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Ver mi lámina' })).toHaveAttribute(
    'data-emphasis',
    'secondary',
  );

  fireEvent.click(within(card!).getByRole('button', { name: dependentName }));
  const inlineInput = screen.getByRole('textbox', {
    name: `Nombre de ${dependentName}`,
  });
  expect(inlineInput).toHaveAttribute('aria-invalid', 'true');
  expect(
    within(card!).getByText('El nombre es muy largo. Prueba uno más corto.'),
  ).toBeInTheDocument();
  fireEvent.keyDown(inlineInput, { key: 'Escape' });

  fireEvent.click(within(navigation).getByRole('button', { name: 'Editar' }));
  const editorInput = await screen.findByRole('textbox', {
    name: 'Nombre completo',
  });
  expect(editorInput).toHaveValue(dependentName);
  expect(editorInput).toHaveAttribute('aria-invalid', 'true');
  expect(
    screen.getByRole('button', {
      name: `Posición 1: ${dependentName} (nombre por corregir)`,
    }),
  ).toBeInTheDocument();
  const secretBand = screen.getByRole('group', {
    name: 'Etiqueta secreta',
  });
  expect(secretBand).toHaveAttribute('data-theme', 'mystery');
  expect(secretBand).toHaveTextContent('No cabe en la etiqueta');

  fireEvent.click(within(navigation).getByRole('button', { name: 'Lámina' }));
  await screen.findByRole('heading', { level: 2, name: 'Lámina' });
  expect(
    screen.getByText(
      /^Hay 1 personaje con etiquetas que no se pueden imprimir/,
    ),
  ).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Descargar PDF' })).toBeDisabled();
  const preview = screen.getByTestId('sheet-preview');
  expect(preview).toHaveAttribute('data-theme', 'mystery');
  expect(preview.querySelector('[data-role="blocker-text"]')).toHaveTextContent(
    'No cabe',
  );
}

describe('restored theme persistence integration', () => {
  it('feeds the restored committed theme to both the SVG preview and the PDF renderer', async () => {
    const storage = new MemoryDraftStorage();
    const seeded = makeThemedDraft('galaxy');
    storage.snapshot = seeded.snapshot;
    for (const [imageId, asset] of seeded.assets) {
      storage.assets.set(imageId, asset);
    }
    expect(validateSessionDraftResult(seeded.snapshot).ok).toBe(true);
    let nextThumbnail = 0;
    let nextId = 0;
    const store = createSessionStore({
      draftStorage: storage,
      decodeImage: vi.fn(),
      createThumbnailUrl: () => `blob:thumbnail-${(nextThumbnail += 1)}`,
      revokeThumbnailUrl: vi.fn(),
      createId: (prefix) => `${prefix}-${(nextId += 1)}`,
    });
    await store.getState().hydrateDraft();
    const restored = store.getState();

    expect(restored.theme).toEqual({ id: 'galaxy', revision: 1 });
    expect(Object.keys(restored.characters)).toHaveLength(24);

    render(
      <SheetPreview
        side={restored.visibleSide}
        slots={restored.slots}
        characters={restored.characters}
        images={restored.images}
        selectedPosition={null}
        onSelectPosition={() => undefined}
        onSwapPositions={() => undefined}
        onCancelSelection={() => undefined}
        onDragStart={() => undefined}
        onDragCancel={() => undefined}
        includeTitleBar={restored.includeTitleBar}
        colorGridLines={restored.colorGridLines}
        title={restored.sheetTitle}
        theme={restored.theme}
      />,
    );

    const preview = screen.getByTestId('sheet-preview');
    expect(preview).toHaveAttribute('data-theme', 'galaxy');
    expect(preview).toHaveAttribute('data-theme-revision', '1');

    const loadThemeFonts = vi.fn(async () => readThemeFonts());
    const renderImage = vi.fn<SheetImageRenderer>(async () => ({
      mimeType: 'image/png' as const,
      bytes: TINY_PNG,
    }));
    const pdfBytes = await createSheetPdf({
      slots: restored.slots,
      characters: restored.characters,
      images: restored.images,
      includeCutMarks: restored.includeCutMarks,
      includeTitleBar: restored.includeTitleBar,
      colorGridLines: restored.colorGridLines,
      title: restored.sheetTitle,
      theme: restored.theme,
      loadThemeFonts,
      renderImage,
    });

    expect(loadThemeFonts).toHaveBeenCalledTimes(1);
    expect(loadThemeFonts).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'galaxy', revision: 1 }),
    );
    expect(renderImage).toHaveBeenCalled();
    expect((await PDFDocument.load(pdfBytes)).getPageCount()).toBe(2);
    store.getState().close();
  }, 30_000);

  it('keeps Personajes validation, inline errors and sheet emphasis aligned with Editor and Lámina after hydrateDraft', async () => {
    const storage = seededStorage(
      makeThemedDraft('mystery', {
        firstName: 'Sofía Wenceslao',
        activeView: 'gallery',
      }),
    );
    const store = createMemoryStore(storage);
    await store.getState().hydrateDraft();
    render(<App store={store} />);

    await expectRestoredThemedWorkflow(store);
    store.getState().close();
  }, 30_000);

  it('keeps Personajes validation, inline errors and sheet emphasis aligned with Editor and Lámina after openProject', async () => {
    const archiveBlob = await createProjectArchive(
      makeThemedSource(
        makeThemedDraft('mystery', {
          firstName: 'Sofía Wenceslao',
          activeView: 'gallery',
        }),
      ),
      'Tema restaurado',
      1234,
    );
    const store = createMemoryStore(
      null,
      vi.fn(async () => ({
        format: 'png' as const,
        width: 1200,
        height: 800,
        thumbnail: new Blob(['thumbnail'], { type: 'image/png' }),
      })),
    );
    const opened = await store.getState().openProject(archiveBlob);
    expect(opened.ok).toBe(true);
    render(<App store={store} />);

    await expectRestoredThemedWorkflow(store);
    store.getState().close();
  }, 30_000);
});
