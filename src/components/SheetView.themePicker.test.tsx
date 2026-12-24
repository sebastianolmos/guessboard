import { useRef } from 'react';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  SessionDraftAsset,
  SessionDraftSnapshot,
  SessionDraftStorage,
  StoredSessionDraft,
} from '../domain/sessionDraft';
import { SessionProvider } from '../session/SessionProvider';
import {
  createSessionStore,
  type SessionDependencies,
  type SessionStore,
} from '../session/sessionStore';
import { SheetView } from './SheetView';

const { mockLoadThemeBrowserFonts } = vi.hoisted(() => ({
  mockLoadThemeBrowserFonts: vi.fn(),
}));

vi.mock('../browser/themeBrowserFonts', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('../browser/themeBrowserFonts')>();
  return {
    ...actual,
    loadThemeBrowserFonts: mockLoadThemeBrowserFonts,
  };
});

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

class MemoryDraftStorage implements SessionDraftStorage {
  snapshot: unknown = null;
  readonly assets = new Map<string, SessionDraftAsset>();
  saveCalls = 0;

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
    this.saveCalls += 1;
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

function sessionSnapshot(storage: MemoryDraftStorage): SessionDraftSnapshot {
  return storage.snapshot as SessionDraftSnapshot;
}

async function createReadyStore(
  storage: SessionDraftStorage | null,
  names?: readonly string[],
): Promise<SessionStore> {
  let nextThumbnail = 0;
  let nextId = 0;
  const decodeImage = vi.fn<SessionDependencies['decodeImage']>(async () => ({
    format: 'jpeg' as const,
    width: 1200,
    height: 800,
    thumbnail: new Blob(['thumbnail'], { type: 'image/jpeg' }),
  }));
  const store = createSessionStore({
    draftStorage: storage,
    decodeImage,
    createThumbnailUrl: () => `blob:thumbnail-${(nextThumbnail += 1)}`,
    revokeThumbnailUrl: vi.fn(),
    createId: (prefix) => `${prefix}-${(nextId += 1)}`,
  });

  if (storage) {
    await store.getState().hydrateDraft();
  }

  const files = Array.from({ length: 24 }, (_, index) => {
    const name = names?.[index] ?? `P${String(index + 1).padStart(2, '0')}`;
    return new File([`image-${index}`], `${name}.jpg`, {
      type: 'image/jpeg',
    });
  });

  await store.getState().importFiles(files);
  store.getState().setActiveView('sheet');
  return store;
}

function renderSheet(store: SessionStore) {
  function Host() {
    const headingRef = useRef<HTMLHeadingElement>(null);
    return <SheetView headingRef={headingRef} />;
  }

  return render(
    <SessionProvider store={store}>
      <Host />
    </SessionProvider>,
  );
}

function radioNames(): string[] {
  return screen
    .getAllByRole('radio')
    .map((radio) => radio.getAttribute('aria-label') ?? '');
}

describe('sheet theme picker', () => {
  beforeEach(() => {
    mockLoadThemeBrowserFonts.mockReset();
    mockLoadThemeBrowserFonts.mockResolvedValue(undefined);
    Object.defineProperty(document, 'fonts', {
      configurable: true,
      value: {
        load: vi.fn(async () => [{}]),
        check: vi.fn(() => true),
      },
    });
  });

  afterEach(() => {
    Reflect.deleteProperty(document, 'fonts');
  });

  it('replaces the inspector with six radio choices, previews live, cancels cleanly and commits only on Usar tema', async () => {
    const storage = new MemoryDraftStorage();
    const store = await createReadyStore(storage);
    act(() => {
      store.getState().setSheetTitle('Mis amigos');
      store.getState().setIncludeTitleBar(false);
      store.getState().setColorGridLines(false);
      store.getState().setIncludeCutMarks(true);
    });
    await act(async () => {
      await store.getState().flushDraftSave();
    });
    const savedBefore = storage.saveCalls;
    const snapshotBefore = sessionSnapshot(storage);
    renderSheet(store);

    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Descargar PDF' }),
      ).toBeEnabled(),
    );
    expect(screen.getByText('Misterio')).toBeInTheDocument();
    expect(screen.getByTestId('sheet-preview')).toHaveAttribute(
      'data-theme',
      'mystery',
    );

    const trigger = screen.getByRole('button', { name: 'Cambiar tema' });
    fireEvent.click(trigger);

    expect(
      screen.queryByRole('button', { name: 'Descargar PDF' }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByLabelText('Título de la lámina'),
    ).not.toBeInTheDocument();
    const group = screen.getByRole('radiogroup', { name: 'Elige un tema' });
    expect(radioNames()).toEqual([
      'Misterio',
      'Exploradores',
      'Stickers',
      'Galaxia',
      'Clásico',
      'Sin tema',
    ]);
    expect(within(group).getByText('Menos tinta')).toBeInTheDocument();
    expect(within(group).getByText('Diseño original')).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Misterio' })).toBeChecked();
    await waitFor(() =>
      expect(screen.getByRole('radio', { name: 'Misterio' })).toHaveFocus(),
    );

    fireEvent.keyDown(screen.getByRole('radio', { name: 'Misterio' }), {
      key: 'ArrowRight',
    });
    expect(screen.getByRole('radio', { name: 'Exploradores' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Exploradores' })).toHaveFocus();
    expect(screen.getByTestId('sheet-preview')).toHaveAttribute(
      'data-theme',
      'explorers',
    );

    fireEvent.click(screen.getByRole('radio', { name: 'Stickers' }));
    expect(screen.getByRole('radio', { name: 'Stickers' })).toBeChecked();
    expect(screen.getByTestId('sheet-preview')).toHaveAttribute(
      'data-theme',
      'stickers',
    );
    expect(store.getState().theme).toEqual({ id: 'mystery', revision: 1 });
    expect(storage.saveCalls).toBe(savedBefore);
    expect(sessionSnapshot(storage)).toBe(snapshotBefore);

    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Usar tema' })).toBeEnabled(),
    );
    fireEvent.keyDown(screen.getByRole('radio', { name: 'Stickers' }), {
      key: 'Escape',
    });

    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Cambiar tema' }),
      ).toHaveFocus(),
    );
    expect(screen.getByTestId('sheet-preview')).toHaveAttribute(
      'data-theme',
      'mystery',
    );
    expect(store.getState().theme).toEqual({ id: 'mystery', revision: 1 });
    expect(storage.saveCalls).toBe(savedBefore);

    fireEvent.click(screen.getByRole('button', { name: 'Cambiar tema' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Clásico' }));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Usar tema' })).toBeEnabled(),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Usar tema' }));

    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Cambiar tema' }),
      ).toHaveFocus(),
    );
    expect(screen.getByTestId('sheet-preview')).toHaveAttribute(
      'data-theme',
      'classic',
    );
    expect(screen.getByText('Clásico')).toBeInTheDocument();
    expect(
      screen.getByText('Tema aplicado a las dos láminas'),
    ).toBeInTheDocument();
    expect(store.getState().theme).toEqual({ id: 'classic', revision: 1 });
    expect(store.getState().sheetTitle).toBe('Mis amigos');
    expect(store.getState().includeTitleBar).toBe(false);
    expect(store.getState().colorGridLines).toBe(false);
    expect(store.getState().includeCutMarks).toBe(true);

    await act(async () => {
      await store.getState().flushDraftSave();
    });
    expect(sessionSnapshot(storage).theme).toEqual({
      id: 'classic',
      revision: 1,
    });
    expect(sessionSnapshot(storage).sheetTitle).toBe('Mis amigos');
    expect(sessionSnapshot(storage).includeTitleBar).toBe(false);
    expect(sessionSnapshot(storage).colorGridLines).toBe(false);
    store.getState().close();
  }, 20_000);

  it('previews fit warnings, keeps invalid names editable and blocks export until correction or Sin tema', async () => {
    const store = await createReadyStore(null);
    const firstId = store.getState().slots[0]!;
    act(() => {
      store.getState().setCharacterName(firstId, 'Sofía Wenceslao');
    });
    renderSheet(store);

    await waitFor(() =>
      expect(screen.getByText('Corregir nombres')).toBeInTheDocument(),
    );
    expect(
      screen.getByRole('button', { name: 'Descargar PDF' }),
    ).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: 'Cambiar tema' }));
    expect(
      await screen.findByText(
        /^Con este tema hay 1 personaje con etiquetas que no se pueden imprimir/,
      ),
    ).toBeInTheDocument();
    expect(
      screen
        .getByTestId('sheet-preview')
        .querySelector('[data-role="blocker-text"]'),
    ).toHaveTextContent('No cabe');
    expect(store.getState().characters[firstId]?.name).toBe('Sofía Wenceslao');

    fireEvent.click(screen.getByRole('radio', { name: 'Sin tema' }));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Usar tema' })).toBeEnabled(),
    );
    expect(
      screen.queryByText(
        /^Con este tema hay 1 personaje con etiquetas que no se pueden imprimir/,
      ),
    ).not.toBeInTheDocument();
    expect(screen.getByTestId('sheet-preview')).not.toHaveAttribute(
      'data-theme',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Usar tema' }));

    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Descargar PDF' }),
      ).toBeEnabled(),
    );
    expect(store.getState().theme).toEqual({ id: 'none', revision: 1 });
    expect(store.getState().characters[firstId]?.name).toBe('Sofía Wenceslao');

    fireEvent.click(screen.getByRole('button', { name: 'Cambiar tema' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Misterio' }));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Usar tema' })).toBeEnabled(),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Usar tema' }));
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Descargar PDF' }),
      ).toBeDisabled(),
    );
    expect(store.getState().characters[firstId]?.name).toBe('Sofía Wenceslao');
    fireEvent.click(screen.getByRole('button', { name: 'Corregir nombres' }));
    expect(store.getState().activeView).toBe('editor');
    expect(store.getState().editorFocusRequest).toEqual({
      characterId: firstId,
      field: 'name',
    });
    store.getState().close();
  });

  it('ignores stale font loads when choices change quickly', async () => {
    const store = await createReadyStore(null);
    renderSheet(store);
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Descargar PDF' }),
      ).toBeEnabled(),
    );

    const pending = new Map<string, Deferred<void>>();
    mockLoadThemeBrowserFonts.mockImplementation(
      (selection: { id: string }) => {
        if (selection.id === 'mystery') {
          return Promise.resolve();
        }

        const deferred = createDeferred<void>();
        pending.set(selection.id, deferred);
        return deferred.promise;
      },
    );

    fireEvent.click(screen.getByRole('button', { name: 'Cambiar tema' }));
    fireEvent.keyDown(screen.getByRole('radio', { name: 'Misterio' }), {
      key: 'ArrowRight',
    });
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Usar tema' })).toBeDisabled(),
    );
    expect(screen.getByText('Cargando fuentes del tema…')).toBeInTheDocument();

    fireEvent.keyDown(screen.getByRole('radio', { name: 'Exploradores' }), {
      key: 'ArrowRight',
    });
    expect(screen.getByTestId('sheet-preview')).toHaveAttribute(
      'data-theme',
      'stickers',
    );

    await act(async () => {
      pending.get('stickers')!.resolve();
    });
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Usar tema' })).toBeEnabled(),
    );
    expect(screen.getByTestId('sheet-preview')).toHaveAttribute(
      'data-theme',
      'stickers',
    );

    await act(async () => {
      pending.get('explorers')!.reject(new Error('stale load failed'));
    });
    expect(screen.getByTestId('sheet-preview')).toHaveAttribute(
      'data-theme',
      'stickers',
    );
    expect(screen.getByRole('button', { name: 'Usar tema' })).toBeEnabled();
    expect(
      screen.queryByText(/No se pudieron cargar las fuentes/),
    ).not.toBeInTheDocument();
    expect(store.getState().theme).toEqual({ id: 'mystery', revision: 1 });
    store.getState().close();
  });

  it('keeps the last working selection on tentative font failure and offers Reintentar and Sin tema', async () => {
    const store = await createReadyStore(null);
    renderSheet(store);
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Descargar PDF' }),
      ).toBeEnabled(),
    );

    let explorersAttempts = 0;
    mockLoadThemeBrowserFonts.mockImplementation(
      async (selection: { id: string }) => {
        if (selection.id === 'explorers' && explorersAttempts === 0) {
          explorersAttempts += 1;
          throw new Error('missing font');
        }

        if (selection.id === 'stickers') {
          throw new Error('missing font');
        }
      },
    );

    fireEvent.click(screen.getByRole('button', { name: 'Cambiar tema' }));
    fireEvent.keyDown(screen.getByRole('radio', { name: 'Misterio' }), {
      key: 'ArrowRight',
    });
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No se pudieron cargar las fuentes del tema. Reintenta o elige Sin tema.',
    );
    expect(screen.getByTestId('sheet-preview')).toHaveAttribute(
      'data-theme',
      'mystery',
    );
    expect(screen.getByRole('button', { name: 'Usar tema' })).toBeDisabled();
    expect(store.getState().theme).toEqual({ id: 'mystery', revision: 1 });

    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Usar tema' })).toBeEnabled(),
    );
    expect(screen.getByTestId('sheet-preview')).toHaveAttribute(
      'data-theme',
      'explorers',
    );

    fireEvent.keyDown(screen.getByRole('radio', { name: 'Exploradores' }), {
      key: 'ArrowRight',
    });
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No se pudieron cargar las fuentes del tema. Reintenta o elige Sin tema.',
    );
    expect(screen.getByTestId('sheet-preview')).toHaveAttribute(
      'data-theme',
      'mystery',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Sin tema' }));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Usar tema' })).toBeEnabled(),
    );
    expect(screen.getByTestId('sheet-preview')).not.toHaveAttribute(
      'data-theme',
    );
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    store.getState().close();
  });

  it('waits for committed theme faces before announcing readiness and allows retry', async () => {
    let attempts = 0;
    mockLoadThemeBrowserFonts.mockImplementation(async () => {
      attempts += 1;

      if (attempts === 1) {
        throw new Error('missing font');
      }
    });
    const store = await createReadyStore(null);
    renderSheet(store);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No se pudieron cargar las fuentes del tema. Reintenta o elige Sin tema.',
    );
    expect(
      screen.queryByText('¡Tu lámina está lista!'),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Descargar PDF' }),
    ).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    await waitFor(() =>
      expect(screen.getByText('¡Tu lámina está lista!')).toBeInTheDocument(),
    );
    expect(screen.getByRole('button', { name: 'Descargar PDF' })).toBeEnabled();
    expect(store.getState().theme).toEqual({ id: 'mystery', revision: 1 });
    store.getState().close();
  });

  it('offers Sin tema from the committed font error without changing before the action', async () => {
    mockLoadThemeBrowserFonts.mockRejectedValue(new Error('missing font'));
    const store = await createReadyStore(null);
    renderSheet(store);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No se pudieron cargar las fuentes del tema. Reintenta o elige Sin tema.',
    );
    expect(store.getState().theme).toEqual({ id: 'mystery', revision: 1 });
    fireEvent.click(screen.getByRole('button', { name: 'Sin tema' }));

    await waitFor(() =>
      expect(screen.getByText('¡Tu lámina está lista!')).toBeInTheDocument(),
    );
    expect(store.getState().theme).toEqual({ id: 'none', revision: 1 });
    expect(screen.getByTestId('sheet-preview')).not.toHaveAttribute(
      'data-theme',
    );
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    store.getState().close();
  });
});
