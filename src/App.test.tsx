import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App';
import { downloadPdf } from './browser/downloadPdf';
import type { DecodedImage } from './browser/imageDecoder';
import { GUESSBOARD_CROP_TARGETS, calculateFraming } from './domain/crop';
import {
  IMPORT_DECODE_MESSAGE,
  IMPORT_UNSUPPORTED_MESSAGE,
} from './domain/importRules';
import type {
  SessionDraftAsset,
  SessionDraftSnapshot,
  SessionDraftStorage,
} from './domain/sessionDraft';
import { GUESSBOARD_TEMPLATE } from './domain/template';
import { createCalibrationPdf } from './pdf/calibrationPdf';
import { createSheetPdf } from './pdf/sheetPdf';
import {
  createSessionStore,
  type SessionDependencies,
} from './session/sessionStore';

vi.mock('./pdf/calibrationPdf', () => ({
  createCalibrationPdf: vi.fn(),
}));

vi.mock('./pdf/sheetPdf', () => ({
  createSheetPdf: vi.fn(),
  SHEET_PDF_FILENAME: 'guessboard-lamina.pdf',
}));

vi.mock('./browser/downloadPdf', () => ({
  downloadPdf: vi.fn(),
}));

const mockedCreateCalibrationPdf = vi.mocked(createCalibrationPdf);
const mockedCreateSheetPdf = vi.mocked(createSheetPdf);
const mockedDownloadPdf = vi.mocked(downloadPdf);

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

function createAppHarness(overrides: Partial<SessionDependencies> = {}) {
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
    ...overrides,
  });

  return {
    store,
    decodeImage,
    createThumbnailUrl,
    revokeThumbnailUrl,
    revokedUrls,
  };
}

function renderApp(harness = createAppHarness()) {
  render(<App store={harness.store} />);
  return harness;
}

function openPrintHelp() {
  fireEvent.click(screen.getByText('Cómo imprimir'));
}

function getImportInput(): HTMLInputElement {
  return screen.getByLabelText('Elegir imágenes') as HTMLInputElement;
}

function cardFor(name: string): HTMLElement {
  const heading = screen.getByRole('heading', { level: 4, name });
  const card = heading.closest('li');

  if (!card) {
    throw new Error(`No card found for ${name}.`);
  }

  return card;
}

function slotPositionFor(name: string): number | null {
  const card = cardFor(name);
  const grid = card.closest('ol[aria-label="Personajes de la lámina"]');
  return grid ? Number(card.getAttribute('data-slot-position')) : null;
}

function isExtraCharacter(name: string): boolean {
  return cardFor(name).closest('ul[aria-label="Imágenes extra"]') !== null;
}

function openCardMenu(name: string) {
  fireEvent.click(screen.getByRole('button', { name: `Acciones de ${name}` }));
}

function chooseCardMenuItem(name: string, label: string) {
  openCardMenu(name);
  fireEvent.click(screen.getByRole('menuitem', { name: label }));
}

function removeFromBoard(name: string) {
  chooseCardMenuItem(name, 'Quitar de la lámina');
}

function addExtraToBoard(name: string) {
  fireEvent.click(
    within(cardFor(name)).getByRole('button', {
      name: `Añadir a ${name} a la lámina`,
    }),
  );
}

function openCapacityDialogForExtra(name: string) {
  fireEvent.click(
    within(cardFor(name)).getByRole('button', {
      name: `Cambiar a ${name} en la lámina`,
    }),
  );
}

function confirmRemovalDialog(name: string) {
  const dialog = screen.getByRole('alertdialog', {
    name: `¿Eliminar a ${name}?`,
  });
  fireEvent.click(
    within(dialog).getByRole('button', { name: 'Eliminar personaje' }),
  );
}

interface PasteEntry {
  kind: 'file' | 'string';
  type: string;
  file?: File;
  text?: string;
}

function createClipboardData(
  entries: PasteEntry[],
  fallbackFiles: File[] = [],
) {
  const items = entries.map((entry) => ({
    kind: entry.kind,
    type: entry.type,
    getAsFile: () => (entry.kind === 'file' ? (entry.file ?? null) : null),
  }));

  return {
    items,
    files: fallbackFiles,
    getData: (format: string) =>
      entries
        .filter((entry) => entry.kind === 'string' && entry.type === format)
        .map((entry) => entry.text ?? '')
        .join(''),
  };
}

function dispatchPaste(
  target: EventTarget,
  clipboardData: ReturnType<typeof createClipboardData>,
): Event {
  const event = new Event('paste', { bubbles: true, cancelable: true });
  Object.defineProperty(event, 'clipboardData', { value: clipboardData });
  target.dispatchEvent(event);
  return event;
}

interface ClipboardReadItemStub {
  types: string[];
  getType: (type: string) => Promise<Blob>;
}

function installNavigatorClipboardStub(stub: {
  clipboard?: { read: () => Promise<ClipboardReadItemStub[]> };
  permissions?: {
    query: (descriptor: { name: string }) => Promise<{ state: string }>;
  };
}): () => void {
  const originalClipboard = Object.getOwnPropertyDescriptor(
    navigator,
    'clipboard',
  );
  const originalPermissions = Object.getOwnPropertyDescriptor(
    navigator,
    'permissions',
  );

  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: stub.clipboard,
  });
  Object.defineProperty(navigator, 'permissions', {
    configurable: true,
    value: stub.permissions,
  });

  return () => {
    if (originalClipboard) {
      Object.defineProperty(navigator, 'clipboard', originalClipboard);
    } else {
      delete (navigator as unknown as Record<string, unknown>).clipboard;
    }

    if (originalPermissions) {
      Object.defineProperty(navigator, 'permissions', originalPermissions);
    } else {
      delete (navigator as unknown as Record<string, unknown>).permissions;
    }
  };
}

describe('App shell and navigation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders the Spanish shell with three accessible view destinations', async () => {
    renderApp();

    expect(screen.getByRole('main')).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 1, name: 'GuessBoard' }),
    ).toBeInTheDocument();
    expect(
      screen.queryByText(/^Crea tus propias hojas de personajes/i),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Proyecto' }),
    ).toBeInTheDocument();

    const navigation = screen.getByRole('navigation', {
      name: 'Vistas de GuessBoard',
    });
    expect(
      within(navigation).getByRole('button', { name: 'Personajes' }),
    ).toHaveAttribute('aria-current', 'step');
    expect(
      within(navigation).getByRole('button', { name: 'Editar' }),
    ).toBeInTheDocument();
    expect(
      within(navigation).getByRole('button', { name: 'Lámina' }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Descargar calibración PDF' }),
    ).not.toBeInTheDocument();

    fireEvent.click(within(navigation).getByRole('button', { name: 'Editar' }));
    const editorHeading = screen.getByRole('heading', {
      level: 2,
      name: 'Editar',
    });
    await waitFor(() => expect(editorHeading).toHaveFocus());
    expect(
      within(navigation).getByRole('button', { name: 'Editar' }),
    ).toHaveAttribute('aria-current', 'step');

    fireEvent.click(within(navigation).getByRole('button', { name: 'Lámina' }));
    const sheetHeading = screen.getByRole('heading', {
      level: 2,
      name: 'Lámina',
    });
    await waitFor(() => expect(sheetHeading).toHaveFocus());
    openPrintHelp();
    expect(
      screen.getByRole('button', { name: 'Descargar calibración PDF' }),
    ).toBeVisible();

    fireEvent.click(
      within(navigation).getByRole('button', { name: 'Personajes' }),
    );
    const galleryHeading = screen.getByRole('heading', {
      level: 2,
      name: 'Crea tu lámina',
    });
    await waitFor(() => expect(galleryHeading).toHaveFocus());
  });

  it('downloads the calibration PDF from the Lámina view', async () => {
    const pdf = new Uint8Array([37, 80, 68, 70]);
    mockedCreateCalibrationPdf.mockResolvedValue(pdf);
    renderApp();

    fireEvent.click(screen.getByRole('button', { name: 'Lámina' }));
    expect(
      screen.queryByRole('button', { name: 'Descargar calibración PDF' }),
    ).not.toBeVisible();
    openPrintHelp();
    expect(
      screen.getByText(
        /Imprime las dos páginas en A4 horizontal al 100 % \(tamaño real\), sin ajustar a la página\./,
      ),
    ).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole('button', { name: 'Descargar calibración PDF' }),
    );

    await waitFor(() => {
      expect(mockedDownloadPdf).toHaveBeenCalledWith(
        pdf,
        'guessboard-calibracion.pdf',
      );
    });
    expect(
      await screen.findByText(/PDF descargado\. Imprímelo al 100 %/i),
    ).toBeInTheDocument();
  });
});

describe('Gallery imports', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('shows pending progress and adds a thumbnail after decoding', async () => {
    const harness = createAppHarness();
    const pending = createDeferred<DecodedImage>();
    harness.decodeImage.mockImplementationOnce(() => pending.promise);
    renderApp(harness);

    fireEvent.change(getImportInput(), {
      target: { files: [makeFile('foto.jpg')] },
    });

    expect(harness.decodeImage).toHaveBeenCalledTimes(1);
    expect(
      screen.getByText('Procesando imágenes: 0 de 1 terminadas.'),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('progressbar', { name: 'Progreso de importación' }),
    ).toHaveAttribute('value', '0');
    expect(
      screen.getByRole('progressbar', { name: 'Personajes seleccionados' }),
    ).toHaveAttribute('aria-valuenow', '0');

    await act(async () => {
      pending.resolve(decodedImage({ width: 640, height: 480 }));
      await pending.promise;
    });

    expect(
      await screen.findByText('Añadiste un personaje. Ya tienes 1 de 24.'),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 4, name: 'foto' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('img', { name: 'Miniatura de foto' }),
    ).toHaveAttribute('src', 'blob:thumbnail-1');
    expect(screen.getByText('640 × 480 px · JPEG')).toBeInTheDocument();
    expect(slotPositionFor('foto')).toBe(1);
    expect(
      screen.getByRole('button', { name: 'Acciones de foto' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 2, name: 'Tus personajes' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Ver mi lámina' }),
    ).toHaveAttribute('data-emphasis', 'secondary');
    expect(
      screen.getByRole('progressbar', { name: 'Personajes seleccionados' }),
    ).toHaveAttribute('aria-valuenow', '1');
    expect(
      within(cardFor('foto')).getByRole('heading', { level: 4, name: 'foto' }),
    ).toBeVisible();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  });

  it('accepts dropped files and reports individual failures', async () => {
    const harness = createAppHarness();
    harness.decodeImage.mockImplementation(async (blob) => {
      const file = blob as File;

      if (file.name === 'corrupta.png') {
        throw new Error('Bad PNG.');
      }

      return decodedImage({ format: 'png', width: 320, height: 200 });
    });
    renderApp(harness);

    const dropzone = screen.getByRole('group', {
      name: 'Añadir imágenes',
    });
    fireEvent.dragOver(dropzone, {
      dataTransfer: { dropEffect: 'copy' },
    });
    fireEvent.drop(dropzone, {
      dataTransfer: {
        files: [
          makeFile('válida.png', 'image/png'),
          makeFile('corrupta.png', 'image/png'),
          makeFile('notas.txt', 'text/plain'),
        ],
      },
    });

    expect(
      await screen.findByText('Se añadió 1 imagen. No pudimos abrir 2.'),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 4, name: 'válida' }),
    ).toBeInTheDocument();
    expect(screen.getByText('corrupta.png').closest('li')).toHaveTextContent(
      IMPORT_DECODE_MESSAGE,
    );
    expect(screen.getByText('notas.txt').closest('li')).toHaveTextContent(
      IMPORT_UNSUPPORTED_MESSAGE,
    );
    expect(screen.getByText('320 × 200 px · PNG')).toBeInTheDocument();
  });

  it('imports pasted image bytes through the shared pipeline', async () => {
    const harness = createAppHarness();
    harness.decodeImage.mockResolvedValueOnce(
      decodedImage({ format: 'webp', width: 640, height: 480 }),
    );
    renderApp(harness);
    const pasted = new File(
      [new Uint8Array([0x52, 0x49, 0x46, 0x46])],
      'pegada.webp',
      { type: 'image/webp' },
    );

    let event!: Event;
    act(() => {
      event = dispatchPaste(
        window,
        createClipboardData([
          { kind: 'string', type: 'text/html' },
          { kind: 'file', type: 'image/webp', file: pasted },
        ]),
      );
    });

    expect(event.defaultPrevented).toBe(true);
    expect(
      await screen.findByRole('heading', { level: 4, name: 'pegada' }),
    ).toBeInTheDocument();
    expect(screen.getByText('640 × 480 px · WebP')).toBeInTheDocument();
    expect(harness.decodeImage).toHaveBeenCalledWith(pasted);
    expect(
      screen.getByText('Añadiste un personaje. Ya tienes 1 de 24.'),
    ).toBeInTheDocument();
    expect(slotPositionFor('pegada')).toBe(1);
  });

  it('fills 24 positions with 24 rapid generic pastes without extra clicks', async () => {
    const harness = createAppHarness();
    renderApp(harness);

    act(() => {
      for (let index = 0; index < 24; index += 1) {
        dispatchPaste(
          window,
          createClipboardData([
            {
              kind: 'file',
              type: 'image/png',
              file: makeFile('image.png', 'image/png'),
            },
          ]),
        );
      }
    });

    expect(
      await screen.findByText('Añadiste 24 personajes. Ya tienes 24 de 24.'),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('progressbar', { name: 'Personajes seleccionados' }),
    ).toHaveAttribute('aria-valuenow', '24');
    expect(
      screen
        .getAllByRole('heading', { level: 4 })
        .map((heading) => heading.textContent),
    ).toEqual(
      Array.from({ length: 24 }, (_, index) => `Personaje ${index + 1}`),
    );

    for (let number = 1; number <= 24; number += 1) {
      expect(slotPositionFor(`Personaje ${number}`)).toBe(number);
    }
  });

  it('rejects URL-only pastes locally with guidance and ignores plain text without importing or fetching', async () => {
    const harness = createAppHarness();
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    renderApp(harness);

    try {
      for (const entry of [
        {
          kind: 'string' as const,
          type: 'text/uri-list',
          text: 'https://example.invalid/url.png',
        },
        {
          kind: 'string' as const,
          type: 'text/plain',
          text: 'https://example.invalid/url2.png',
        },
        {
          kind: 'string' as const,
          type: 'text/html',
          text: '<a href="https://example.invalid/url3.png">imagen</a>',
        },
      ]) {
        let event!: Event;
        act(() => {
          event = dispatchPaste(window, createClipboardData([entry]));
        });
        expect(event.defaultPrevented).toBe(true);
        expect(await screen.findByRole('alert')).toHaveTextContent(
          'Copiaste un enlace. Haz clic derecho sobre la imagen y elige «Copiar imagen».',
        );
      }

      let plainTextEvent!: Event;
      act(() => {
        plainTextEvent = dispatchPaste(
          window,
          createClipboardData([
            {
              kind: 'string',
              type: 'text/plain',
              text: 'solo texto',
            },
          ]),
        );
      });
      expect(plainTextEvent.defaultPrevented).toBe(false);

      expect(harness.decodeImage).not.toHaveBeenCalled();
      expect(fetchSpy).not.toHaveBeenCalled();
      expect(
        screen.getByRole('heading', { level: 2, name: 'Crea tu lámina' }),
      ).toBeInTheDocument();
      expect(document.querySelectorAll('img')).toHaveLength(0);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('preserves normal paste inside editable fields', () => {
    const harness = createAppHarness();
    renderApp(harness);
    const input = document.createElement('input');
    input.type = 'text';
    document.body.append(input);
    const pasted = makeFile('no-importar.png', 'image/png');

    try {
      let event!: Event;
      act(() => {
        event = dispatchPaste(
          input,
          createClipboardData([
            { kind: 'file', type: 'image/png', file: pasted },
          ]),
        );
      });

      expect(event.defaultPrevented).toBe(false);
      expect(harness.decodeImage).not.toHaveBeenCalled();
      expect(
        screen.getByRole('heading', { level: 2, name: 'Crea tu lámina' }),
      ).toBeInTheDocument();
    } finally {
      input.remove();
    }
  });

  it('reports unsupported pasted image formats individually', async () => {
    const harness = createAppHarness();
    renderApp(harness);
    const svg = new File(['<svg></svg>'], 'vector.svg', {
      type: 'image/svg+xml',
    });

    let event!: Event;
    act(() => {
      event = dispatchPaste(
        window,
        createClipboardData([
          { kind: 'file', type: 'image/svg+xml', file: svg },
        ]),
      );
    });

    expect(event.defaultPrevented).toBe(true);
    expect(
      await screen.findByText('No pudimos abrir 1 imagen.'),
    ).toBeInTheDocument();
    expect(screen.getByText('vector.svg').closest('li')).toHaveTextContent(
      IMPORT_UNSUPPORTED_MESSAGE,
    );
    expect(harness.decodeImage).not.toHaveBeenCalled();
    expect(
      screen.getByRole('heading', { level: 2, name: 'Crea tu lámina' }),
    ).toBeInTheDocument();
  });

  it('keeps more than 24 imports in extras and swaps deliberately at capacity', async () => {
    const harness = createAppHarness();
    renderApp(harness);
    const files = Array.from({ length: 26 }, (_, index) =>
      makeFile(`personaje-${String(index + 1).padStart(2, '0')}.jpg`),
    );

    fireEvent.change(getImportInput(), { target: { files } });

    expect(
      await screen.findByText('Añadiste 26 personajes. Ya tienes 24 de 24.'),
    ).toBeInTheDocument();

    expect(
      screen.getByRole('progressbar', { name: 'Personajes seleccionados' }),
    ).toHaveAttribute('aria-valuenow', '24');
    expect(
      screen.getByRole('heading', { level: 3, name: 'Imágenes extra (2)' }),
    ).toBeInTheDocument();
    expect(isExtraCharacter('personaje-25')).toBe(true);
    expect(isExtraCharacter('personaje-26')).toBe(true);
    expect(slotPositionFor('personaje-01')).toBe(1);
    expect(slotPositionFor('personaje-24')).toBe(24);
    expect(
      screen.getByRole('button', { name: 'Ver mi lámina' }),
    ).toHaveAttribute('data-emphasis', 'primary');
    expect(
      within(cardFor('personaje-25')).getByRole('button', {
        name: 'Cambiar a personaje-25 en la lámina',
      }),
    ).toBeVisible();

    openCapacityDialogForExtra('personaje-25');
    const dialog = screen.getByRole('dialog', {
      name: 'Tu lámina ya tiene 24 personajes. ¿Cuál quieres cambiar?',
    });
    expect(
      within(dialog).getByText(/dejar sitio a «personaje-25»/),
    ).toBeVisible();
    expect(
      within(dialog).getByRole('button', { name: 'Cancelar' }),
    ).toHaveFocus();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
    expect(
      screen.queryByRole('dialog', {
        name: 'Tu lámina ya tiene 24 personajes. ¿Cuál quieres cambiar?',
      }),
    ).not.toBeInTheDocument();
    expect(slotPositionFor('personaje-01')).toBe(1);
    expect(isExtraCharacter('personaje-25')).toBe(true);

    openCapacityDialogForExtra('personaje-25');
    const reopened = screen.getByRole('dialog', {
      name: 'Tu lámina ya tiene 24 personajes. ¿Cuál quieres cambiar?',
    });
    fireEvent.click(
      within(reopened).getByRole('button', {
        name: 'Sustituir a personaje-01 en la posición 1',
      }),
    );

    expect(slotPositionFor('personaje-25')).toBe(1);
    expect(isExtraCharacter('personaje-01')).toBe(true);
    expect(isExtraCharacter('personaje-26')).toBe(true);
    expect(
      screen.getByText(
        '«personaje-25» ocupa la posición 1 y «personaje-01» pasa a Imágenes extra.',
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Acciones de personaje-25' }),
    ).toHaveFocus();
    expect(
      screen.getByRole('progressbar', { name: 'Personajes seleccionados' }),
    ).toHaveAttribute('aria-valuenow', '24');

    removeFromBoard('personaje-24');
    expect(isExtraCharacter('personaje-24')).toBe(true);
    expect(
      screen.getByRole('button', { name: 'Añadir imagen en la posición 24' }),
    ).toBeVisible();
    expect(
      screen.getByRole('progressbar', { name: 'Personajes seleccionados' }),
    ).toHaveAttribute('aria-valuenow', '23');

    addExtraToBoard('personaje-01');
    expect(slotPositionFor('personaje-01')).toBe(24);
    expect(
      screen.getByRole('progressbar', { name: 'Personajes seleccionados' }),
    ).toHaveAttribute('aria-valuenow', '24');
  }, 30_000);
});

describe('Gallery order and bulk selection', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('keeps slot order and moves bulk selections through extras with an explicit consequence', async () => {
    const harness = createAppHarness();
    renderApp(harness);

    fireEvent.change(getImportInput(), {
      target: { files: [makeFile('primera.jpg')] },
    });
    await screen.findByRole('heading', { level: 4, name: 'primera' });

    fireEvent.change(getImportInput(), {
      target: { files: [makeFile('segunda.jpg')] },
    });
    await screen.findByRole('heading', { level: 4, name: 'segunda' });

    expect(
      within(screen.getByRole('list', { name: 'Personajes de la lámina' }))
        .getAllByRole('heading', { level: 4 })
        .map((heading) => heading.textContent),
    ).toEqual(['primera', 'segunda']);
    expect(slotPositionFor('primera')).toBe(1);
    expect(slotPositionFor('segunda')).toBe(2);
    expect(
      screen.queryByRole('heading', { level: 3, name: /^Imágenes extra/ }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Añadir todos los extras' }),
    ).not.toBeInTheDocument();

    fireEvent.click(
      screen.getByRole('button', { name: 'Quitar todos de la lámina' }),
    );
    const bulkDialog = screen.getByRole('alertdialog', {
      name: '¿Quitar todos de la lámina?',
    });
    expect(
      within(bulkDialog).getByText(
        /Se moverán 2 personajes a Imágenes extra y conservarán su nombre y encuadre/,
      ),
    ).toBeVisible();
    expect(
      within(bulkDialog).getByRole('button', { name: 'Cancelar' }),
    ).toHaveFocus();
    fireEvent.click(
      within(bulkDialog).getByRole('button', { name: 'Cancelar' }),
    );
    expect(
      screen.queryByRole('alertdialog', {
        name: '¿Quitar todos de la lámina?',
      }),
    ).not.toBeInTheDocument();
    expect(slotPositionFor('primera')).toBe(1);
    expect(slotPositionFor('segunda')).toBe(2);

    fireEvent.click(
      screen.getByRole('button', { name: 'Quitar todos de la lámina' }),
    );
    fireEvent.click(
      within(
        screen.getByRole('alertdialog', {
          name: '¿Quitar todos de la lámina?',
        }),
      ).getByRole('button', { name: 'Quitar todos' }),
    );

    expect(
      screen.getByRole('progressbar', { name: 'Personajes seleccionados' }),
    ).toHaveAttribute('aria-valuenow', '0');
    expect(
      screen.getByRole('heading', { level: 3, name: 'Imágenes extra (2)' }),
    ).toBeInTheDocument();
    expect(isExtraCharacter('primera')).toBe(true);
    expect(isExtraCharacter('segunda')).toBe(true);
    expect(
      screen.queryByRole('button', { name: 'Quitar todos de la lámina' }),
    ).not.toBeInTheDocument();
    expect(
      within(screen.getByRole('list', { name: 'Imágenes extra' }))
        .getAllByRole('heading', { level: 4 })
        .map((heading) => heading.textContent),
    ).toEqual(['segunda', 'primera']);

    fireEvent.click(
      screen.getByRole('button', { name: 'Añadir todos los extras' }),
    );

    expect(
      screen.getByRole('progressbar', { name: 'Personajes seleccionados' }),
    ).toHaveAttribute('aria-valuenow', '2');
    expect(slotPositionFor('segunda')).toBe(1);
    expect(slotPositionFor('primera')).toBe(2);
    expect(
      screen.queryByRole('heading', { level: 3, name: /^Imágenes extra/ }),
    ).not.toBeInTheDocument();
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Acciones de segunda' }),
      ).toHaveFocus(),
    );
  });
});

describe('Gallery clipboard button', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('enables the button only when a granted clipboard contains an image and imports it on click', async () => {
    const harness = createAppHarness();
    harness.decodeImage.mockResolvedValueOnce(
      decodedImage({ format: 'png', width: 30, height: 20 }),
    );
    const getType = vi.fn(async () => new Blob(['png'], { type: 'image/png' }));
    const read = vi.fn(async () => [
      { types: ['text/html', 'image/png'], getType },
    ]);
    const restore = installNavigatorClipboardStub({
      clipboard: { read },
      permissions: { query: async () => ({ state: 'granted' }) },
    });

    try {
      renderApp(harness);
      const pasteButton = screen.getByRole('button', {
        name: 'Pegar imagen',
      });

      await waitFor(() => expect(pasteButton).toBeEnabled());
      expect(
        screen.getByText('Hay una imagen en el portapapeles lista para pegar.'),
      ).toBeInTheDocument();

      fireEvent.click(pasteButton);

      expect(
        await screen.findByRole('heading', {
          level: 4,
          name: 'Personaje 1',
        }),
      ).toBeInTheDocument();
      expect(screen.getByText('30 × 20 px · PNG')).toBeInTheDocument();
      expect(slotPositionFor('Personaje 1')).toBe(1);
      expect(getType).toHaveBeenCalledWith('image/png');
      expect(harness.decodeImage).toHaveBeenCalledTimes(1);
    } finally {
      restore();
    }
  });

  it('disables the button for an empty granted clipboard and rechecks on focus', async () => {
    const imageBlob = new Blob(['png'], { type: 'image/png' });
    const read = vi
      .fn<() => Promise<ClipboardReadItemStub[]>>()
      .mockResolvedValue([{ types: ['text/plain'], getType: vi.fn() }]);
    const restore = installNavigatorClipboardStub({
      clipboard: { read },
      permissions: { query: async () => ({ state: 'granted' }) },
    });

    try {
      renderApp();
      const pasteButton = screen.getByRole('button', {
        name: 'Pegar imagen',
      });

      expect(
        await screen.findByText(/No hay una imagen en el portapapeles/),
      ).toBeInTheDocument();
      expect(pasteButton).toBeDisabled();

      read.mockResolvedValue([
        {
          types: ['image/png'],
          getType: async () => imageBlob,
        },
      ]);
      act(() => {
        window.dispatchEvent(new Event('focus'));
      });

      await waitFor(() => expect(pasteButton).toBeEnabled());
      expect(
        screen.getByText('Hay una imagen en el portapapeles lista para pegar.'),
      ).toBeInTheDocument();
    } finally {
      restore();
    }
  });

  it('explains an empty clipboard or a denied read when permission is still prompt', async () => {
    const read = vi.fn(async () => [] as ClipboardReadItemStub[]);
    const restore = installNavigatorClipboardStub({
      clipboard: { read },
      permissions: { query: async () => ({ state: 'prompt' }) },
    });

    try {
      renderApp();
      const pasteButton = screen.getByRole('button', {
        name: 'Pegar imagen',
      });

      await waitFor(() => expect(pasteButton).toBeEnabled());
      expect(read).not.toHaveBeenCalled();

      fireEvent.click(pasteButton);
      expect(await screen.findByRole('alert')).toHaveTextContent(
        'El portapapeles no contiene una imagen compatible.',
      );
      expect(read).toHaveBeenCalledTimes(1);

      read.mockRejectedValueOnce(
        new DOMException('Blocked.', 'NotAllowedError'),
      );
      fireEvent.click(pasteButton);
      expect(await screen.findByRole('alert')).toHaveTextContent(
        /No se pudo leer el portapapeles\. Permite el acceso/,
      );
    } finally {
      restore();
    }
  });

  it('disables the button with instructions when the browser cannot read the clipboard', () => {
    const restore = installNavigatorClipboardStub({});

    try {
      renderApp();
      const pasteButton = screen.getByRole('button', {
        name: 'Pegar imagen',
      });

      expect(pasteButton).toBeDisabled();
      expect(
        screen.getByText(/no permite leer el portapapeles con un botón/),
      ).toBeInTheDocument();
    } finally {
      restore();
    }
  });
});

describe('Gallery replacement, navigation and removal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rolls back a failed replacement, commits a valid one and retains state across views', async () => {
    const harness = createAppHarness();
    renderApp(harness);

    fireEvent.change(getImportInput(), {
      target: { files: [makeFile('original.jpg')] },
    });
    await screen.findByRole('heading', { level: 4, name: 'original' });
    expect(slotPositionFor('original')).toBe(1);

    const replaceInput = screen.getByLabelText('Cambiar imagen de original');
    harness.decodeImage.mockRejectedValueOnce(new Error('Bad replacement.'));
    fireEvent.change(replaceInput, {
      target: { files: [makeFile('rota.jpg')] },
    });

    expect(await screen.findByRole('alert')).toHaveTextContent(
      IMPORT_DECODE_MESSAGE,
    );
    expect(screen.getByText('1200 × 800 px · JPEG')).toBeInTheDocument();
    expect(slotPositionFor('original')).toBe(1);
    expect(harness.revokedUrls).toHaveLength(0);

    harness.decodeImage.mockResolvedValueOnce(
      decodedImage({ format: 'png', width: 320, height: 200 }),
    );
    fireEvent.change(screen.getByLabelText('Cambiar imagen de original'), {
      target: { files: [makeFile('nueva.png', 'image/png')] },
    });

    expect(await screen.findByText('320 × 200 px · PNG')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(slotPositionFor('original')).toBe(1);
    expect(harness.revokedUrls).toEqual(['blob:thumbnail-1']);
    expect(
      screen.getByRole('img', { name: 'Miniatura de original' }),
    ).toHaveAttribute('src', 'blob:thumbnail-2');

    fireEvent.click(screen.getByRole('button', { name: 'Editar' }));
    expect(await screen.findByText('Personaje 1 de 24')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Posición 1: original' }),
    ).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(screen.getByRole('button', { name: 'Lámina' }));
    expect(
      await screen.findByText('1 de 24 personajes seleccionados'),
    ).toBeInTheDocument();
    openPrintHelp();
    expect(
      screen.getByRole('button', { name: 'Descargar calibración PDF' }),
    ).toBeVisible();

    fireEvent.click(screen.getByRole('button', { name: 'Personajes' }));
    expect(
      await screen.findByRole('heading', { level: 4, name: 'original' }),
    ).toBeInTheDocument();
    expect(slotPositionFor('original')).toBe(1);
    expect(
      screen.getByRole('img', { name: 'Miniatura de original' }),
    ).toHaveAttribute('src', 'blob:thumbnail-2');
    expect(harness.revokedUrls).toHaveLength(1);
  });

  it('moves a character to extras and confirms permanent deletion for board and extra cards', async () => {
    const harness = createAppHarness();
    renderApp(harness);

    fireEvent.change(getImportInput(), {
      target: { files: [makeFile('uno.jpg'), makeFile('dos.jpg')] },
    });
    await screen.findByRole('heading', { level: 4, name: 'uno' });
    removeFromBoard('dos');
    expect(isExtraCharacter('dos')).toBe(true);
    expect(
      screen.getByRole('heading', { level: 3, name: 'Imágenes extra (1)' }),
    ).toBeInTheDocument();

    openCardMenu('dos');
    fireEvent.click(
      screen.getByRole('menuitem', { name: 'Eliminar de la biblioteca' }),
    );
    const extraDialog = screen.getByRole('alertdialog');
    expect(
      within(extraDialog).getByRole('heading', { name: '¿Eliminar a dos?' }),
    ).toBeInTheDocument();
    expect(
      within(extraDialog).getByRole('button', { name: 'Cancelar' }),
    ).toHaveFocus();
    fireEvent.click(
      within(extraDialog).getByRole('button', { name: 'Cancelar' }),
    );
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Acciones de dos' }),
    ).toHaveFocus();

    chooseCardMenuItem('dos', 'Eliminar de la biblioteca');
    confirmRemovalDialog('dos');
    expect(
      screen.queryByRole('heading', { level: 4, name: 'dos' }),
    ).not.toBeInTheDocument();
    expect(harness.revokedUrls).toEqual(['blob:thumbnail-2']);

    chooseCardMenuItem('uno', 'Eliminar de la biblioteca');
    const dialog = await screen.findByRole('alertdialog');
    expect(
      within(dialog).getByRole('heading', { name: '¿Eliminar a uno?' }),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByRole('button', { name: 'Cancelar' }),
    ).toHaveFocus();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 4, name: 'uno' }),
    ).toBeInTheDocument();
    expect(slotPositionFor('uno')).toBe(1);

    chooseCardMenuItem('uno', 'Eliminar de la biblioteca');
    const reopenedDialog = await screen.findByRole('alertdialog');
    fireEvent.keyDown(reopenedDialog, { key: 'Escape' });
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Acciones de uno' }),
    ).toHaveFocus();

    chooseCardMenuItem('uno', 'Eliminar de la biblioteca');
    const finalDialog = screen.getByRole('alertdialog');
    fireEvent.click(
      within(finalDialog).getByRole('button', { name: 'Eliminar personaje' }),
    );

    expect(
      screen.queryByRole('heading', { level: 4, name: 'uno' }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 2, name: 'Crea tu lámina' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('progressbar', { name: 'Personajes seleccionados' }),
    ).toHaveAttribute('aria-valuenow', '0');
    expect(harness.revokedUrls).toEqual([
      'blob:thumbnail-2',
      'blob:thumbnail-1',
    ]);
    await waitFor(() =>
      expect(
        screen.getByRole('heading', { level: 2, name: 'Crea tu lámina' }),
      ).toHaveFocus(),
    );
  });

  it('requests an unload warning only while session work exists', async () => {
    const harness = createAppHarness();
    renderApp(harness);

    const emptyEvent = new Event('beforeunload', { cancelable: true });
    expect(window.dispatchEvent(emptyEvent)).toBe(true);
    expect(emptyEvent.defaultPrevented).toBe(false);

    fireEvent.change(getImportInput(), {
      target: { files: [makeFile('foto.jpg')] },
    });
    await screen.findByRole('heading', { level: 4, name: 'foto' });

    const dirtyEvent = new Event('beforeunload', { cancelable: true });
    expect(window.dispatchEvent(dirtyEvent)).toBe(false);
    expect(dirtyEvent.defaultPrevented).toBe(true);

    removeFromBoard('foto');
    chooseCardMenuItem('foto', 'Eliminar de la biblioteca');
    confirmRemovalDialog('foto');
    await screen.findByRole('heading', { level: 2, name: 'Crea tu lámina' });

    const cleanEvent = new Event('beforeunload', { cancelable: true });
    expect(window.dispatchEvent(cleanEvent)).toBe(true);
  });

  it('requests an unload warning while an import is still pending', async () => {
    const harness = createAppHarness();
    const pending = createDeferred<DecodedImage>();
    harness.decodeImage.mockImplementationOnce(() => pending.promise);
    renderApp(harness);

    fireEvent.change(getImportInput(), {
      target: { files: [makeFile('foto.jpg')] },
    });

    const pendingEvent = new Event('beforeunload', { cancelable: true });
    expect(window.dispatchEvent(pendingEvent)).toBe(false);
    expect(pendingEvent.defaultPrevented).toBe(true);

    await act(async () => {
      pending.resolve(decodedImage());
      await pending.promise;
    });
  });
});

describe('Editor framing', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  async function importAndOpenEditor(
    harness = createAppHarness(),
    name = 'foto',
  ) {
    renderApp(harness);
    fireEvent.change(getImportInput(), {
      target: { files: [makeFile(`${name}.jpg`)] },
    });
    await screen.findByRole('heading', { level: 4, name });
    fireEvent.click(screen.getByRole('button', { name: 'Editar' }));
    await screen.findByRole('heading', { level: 2, name: 'Editar' });
    return harness;
  }

  it('uses the original image for framing and previews while keeping thumbnails in the strip', async () => {
    const originalCreateObjectURL = URL.createObjectURL;
    const originalRevokeObjectURL = URL.revokeObjectURL;
    let nextOriginalUrl = 0;
    const createObjectURL = vi.fn(() => {
      nextOriginalUrl += 1;
      return `blob:original-${nextOriginalUrl}`;
    });
    const revokeObjectURL = vi.fn();

    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      writable: true,
      value: createObjectURL,
    });
    Object.defineProperty(URL, 'revokeObjectURL', {
      configurable: true,
      writable: true,
      value: revokeObjectURL,
    });

    try {
      const harness = await importAndOpenEditor();
      const characterId = Object.keys(harness.store.getState().characters)[0]!;
      const original =
        harness.store.getState().images[
          harness.store.getState().characters[characterId]!.imageId
        ]!.original;

      await waitFor(() => {
        expect(
          screen.getByRole('img', { name: 'Vista previa principal de foto' }),
        ).toHaveAttribute('src', 'blob:original-1');
      });
      expect(
        screen.getByRole('img', { name: 'Vista previa secreta de foto' }),
      ).toHaveAttribute('src', 'blob:original-1');
      expect(
        screen.getByTestId('container').querySelector('img'),
      ).toHaveAttribute('src', 'blob:original-1');
      expect(createObjectURL).toHaveBeenCalledTimes(1);
      expect(createObjectURL).toHaveBeenCalledWith(original);

      const jumpImage = screen
        .getByRole('button', { name: 'Posición 1: foto' })
        .querySelector('img');
      expect(jumpImage).toHaveAttribute('src', 'blob:thumbnail-1');

      fireEvent.click(screen.getByRole('button', { name: 'Personajes' }));
      await waitFor(() => {
        expect(revokeObjectURL).toHaveBeenCalledWith('blob:original-1');
      });
    } finally {
      if (originalCreateObjectURL) {
        Object.defineProperty(URL, 'createObjectURL', {
          configurable: true,
          writable: true,
          value: originalCreateObjectURL,
        });
      } else {
        delete (URL as unknown as Record<string, unknown>).createObjectURL;
      }
      if (originalRevokeObjectURL) {
        Object.defineProperty(URL, 'revokeObjectURL', {
          configurable: true,
          writable: true,
          value: originalRevokeObjectURL,
        });
      } else {
        delete (URL as unknown as Record<string, unknown>).revokeObjectURL;
      }
    }
  });

  it('shows two live previews, applies framing immediately to previews and thumbnails, and resets it', async () => {
    const harness = await importAndOpenEditor();
    const characterId = Object.keys(harness.store.getState().characters)[0]!;
    const original =
      harness.store.getState().images[
        harness.store.getState().characters[characterId]!.imageId
      ]!.original;

    const previewImage = screen.getByRole('img', {
      name: 'Vista previa principal de foto',
    });
    expect(previewImage).toBeInTheDocument();
    expect(previewImage).toHaveAttribute('src', 'blob:thumbnail-1');
    expect(
      screen.getByRole('img', { name: 'Vista previa secreta de foto' }),
    ).toHaveAttribute('src', 'blob:thumbnail-1');
    const cropperContainer = screen.getByTestId('container');
    expect(cropperContainer).toBeInTheDocument();
    expect(cropperContainer.querySelector('img')).toHaveAttribute(
      'src',
      'blob:thumbnail-1',
    );
    const jumpButton = screen.getByRole('button', {
      name: 'Posición 1: foto',
    });
    const jumpImage = jumpButton.querySelector('img');
    expect(jumpImage).not.toBeNull();
    expect(jumpImage).toHaveAttribute('src', 'blob:thumbnail-1');
    expect(screen.getByLabelText('Zoom')).toHaveValue('1');
    expect(screen.getByText('1,0×')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Confirmar encuadre' }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Restablecer encuadre' }),
    ).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Alejar' })).toBeEnabled();
    expect(
      screen.queryByText(/Puede verse borrosa al imprimir/),
    ).not.toBeInTheDocument();

    const mainPreview = screen.getByRole('img', {
      name: 'Vista previa principal de foto',
    });
    const initialMainStyle = {
      left: mainPreview.style.left,
      top: mainPreview.style.top,
      width: mainPreview.style.width,
      height: mainPreview.style.height,
    };
    expect(jumpImage?.style.left).toBe(initialMainStyle.left);
    expect(jumpImage?.style.top).toBe(initialMainStyle.top);
    expect(jumpImage?.style.width).toBe(initialMainStyle.width);
    expect(jumpImage?.style.height).toBe(initialMainStyle.height);

    fireEvent.change(screen.getByLabelText('Zoom'), {
      target: { value: '2' },
    });

    expect(screen.getByLabelText('Zoom')).toHaveValue('2');
    expect(screen.getByText('2,0×')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Restablecer encuadre' }),
    ).toBeEnabled();
    expect(harness.store.getState().characters[characterId]?.zoom).toBeCloseTo(
      2,
      12,
    );
    expect(mainPreview.style.width).not.toBe(initialMainStyle.width);
    expect(mainPreview.style.left).not.toBe(initialMainStyle.left);
    expect(jumpImage?.style.left).toBe(mainPreview.style.left);
    expect(jumpImage?.style.top).toBe(mainPreview.style.top);
    expect(jumpImage?.style.width).toBe(mainPreview.style.width);
    expect(jumpImage?.style.height).toBe(mainPreview.style.height);
    expect(
      harness.store.getState().images[
        harness.store.getState().characters[characterId]!.imageId
      ]!.original,
    ).toBe(original);

    fireEvent.click(screen.getByRole('button', { name: 'Acercar' }));
    expect(screen.getByText('2,1×')).toBeInTheDocument();
    expect(jumpImage?.style.width).toBe(mainPreview.style.width);
    fireEvent.click(screen.getByRole('button', { name: 'Alejar' }));
    expect(screen.getByText('2,0×')).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole('button', { name: 'Restablecer encuadre' }),
    );

    expect(screen.getByLabelText('Zoom')).toHaveValue('1');
    expect(screen.getByText('1,0×')).toBeInTheDocument();
    expect(mainPreview.style.left).toBe(initialMainStyle.left);
    expect(mainPreview.style.top).toBe(initialMainStyle.top);
    expect(mainPreview.style.width).toBe(initialMainStyle.width);
    expect(mainPreview.style.height).toBe(initialMainStyle.height);
    expect(jumpImage?.style.left).toBe(initialMainStyle.left);
    expect(jumpImage?.style.width).toBe(initialMainStyle.width);
    expect(
      screen.getByRole('button', { name: 'Restablecer encuadre' }),
    ).toBeDisabled();
  });

  it('zooms out below 1 with white margins in previews and the navigation thumbnail', async () => {
    const harness = await importAndOpenEditor();
    const characterId = Object.keys(harness.store.getState().characters)[0]!;
    const slider = screen.getByLabelText('Zoom');
    const resetButton = screen.getByRole('button', {
      name: 'Restablecer encuadre',
    });

    expect(slider).toHaveAttribute('min', '0.2');
    expect(slider).toHaveAttribute('max', '4.5');
    expect(screen.getByText(/Si alejas por debajo de 1×/)).toBeInTheDocument();

    fireEvent.change(slider, { target: { value: '0.5' } });

    expect(slider).toHaveValue('0.5');
    expect(screen.getByText('0,5×')).toBeInTheDocument();
    expect(resetButton).toBeEnabled();
    expect(harness.store.getState().characters[characterId]?.zoom).toBe(0.5);
    expect(
      harness.store.getState().characters[characterId]?.focalPoint,
    ).toEqual({ x: 0.5, y: 0.5 });

    const mainPreview = screen.getByRole('img', {
      name: 'Vista previa principal de foto',
    });
    const secretPreview = screen.getByRole('img', {
      name: 'Vista previa secreta de foto',
    });
    const jumpImage = screen
      .getByRole('button', { name: 'Posición 1: foto' })
      .querySelector('img');

    expect(jumpImage).not.toBeNull();

    for (const preview of [mainPreview, secretPreview, jumpImage!]) {
      expect(Number.parseFloat(preview.style.left)).toBeGreaterThan(0);
      expect(Number.parseFloat(preview.style.top)).toBeGreaterThan(0);
      expect(Number.parseFloat(preview.style.width)).toBeLessThan(100);
      expect(Number.parseFloat(preview.style.height)).toBeLessThan(100);
    }

    expect(jumpImage?.style.left).toBe(mainPreview.style.left);
    expect(jumpImage?.style.top).toBe(mainPreview.style.top);
    expect(jumpImage?.style.width).toBe(mainPreview.style.width);
    expect(jumpImage?.style.height).toBe(mainPreview.style.height);

    fireEvent.change(slider, { target: { value: '0.2' } });

    expect(screen.getByText('0,2×')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Alejar' })).toBeDisabled();

    fireEvent.click(resetButton);

    expect(slider).toHaveValue('1');
    expect(screen.getByText('1,0×')).toBeInTheDocument();
    expect(harness.store.getState().characters[characterId]?.zoom).toBe(1);
    expect(resetButton).toBeDisabled();
  });

  it('keeps framing across navigation and view changes without confirmation', async () => {
    const harness = await importAndOpenEditor();
    const characterId = Object.keys(harness.store.getState().characters)[0]!;

    fireEvent.change(screen.getByLabelText('Zoom'), {
      target: { value: '2' },
    });
    const preview = screen.getByRole('img', {
      name: 'Vista previa secreta de foto',
    });
    const savedStyle = {
      left: preview.style.left,
      top: preview.style.top,
      width: preview.style.width,
      height: preview.style.height,
    };
    const jumpImage = screen
      .getByRole('button', { name: 'Posición 1: foto' })
      .querySelector('img');
    const savedJumpStyle = {
      left: jumpImage?.style.left,
      top: jumpImage?.style.top,
      width: jumpImage?.style.width,
      height: jumpImage?.style.height,
    };

    fireEvent.click(screen.getByRole('button', { name: 'Personajes' }));
    await screen.findByRole('heading', { level: 2, name: 'Tus personajes' });
    expect(
      screen.getByRole('img', { name: 'Miniatura de foto' }),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Editar' }));
    await screen.findByRole('heading', { level: 2, name: 'Editar' });

    expect(screen.getByLabelText('Zoom')).toHaveValue('2');
    expect(screen.getByText('2,0×')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Confirmar encuadre' }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    const restoredPreview = screen.getByRole('img', {
      name: 'Vista previa secreta de foto',
    });
    expect(restoredPreview.style.left).toBe(savedStyle.left);
    expect(restoredPreview.style.top).toBe(savedStyle.top);
    expect(restoredPreview.style.width).toBe(savedStyle.width);
    expect(restoredPreview.style.height).toBe(savedStyle.height);
    const restoredJumpImage = screen
      .getByRole('button', { name: 'Posición 1: foto' })
      .querySelector('img');
    expect(restoredJumpImage?.style.left).toBe(savedJumpStyle.left);
    expect(restoredJumpImage?.style.top).toBe(savedJumpStyle.top);
    expect(restoredJumpImage?.style.width).toBe(savedJumpStyle.width);
    expect(restoredJumpImage?.style.height).toBe(savedJumpStyle.height);
    expect(harness.store.getState().characters[characterId]?.zoom).toBeCloseTo(
      2,
      12,
    );
  });

  it('warns about low resolution per preview without blocking editing', async () => {
    const harness = createAppHarness();
    harness.decodeImage.mockResolvedValueOnce(
      decodedImage({ width: 300, height: 200 }),
    );
    await importAndOpenEditor(harness, 'pequena');

    expect(
      screen.getByText('Puede verse borrosa al imprimir. Puedes usarla igual.'),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Afecta a Tablero y Tarjeta secreta.'),
    ).toBeInTheDocument();
    const technicalDetails = screen.getByText('Detalles técnicos');
    expect(technicalDetails).toBeInTheDocument();
    const detailsElement = technicalDetails.closest('details');
    expect(detailsElement).not.toHaveAttribute('open');
    expect(
      screen.getByText(
        /Vista principal: la zona de recorte ofrece 219 × 200 px; se recomiendan 301 × 274 px a 300 DPI\./,
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        /Vista secreta: la zona de recorte ofrece 204 × 200 px; se recomiendan 244 × 239 px a 300 DPI\./,
      ),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Confirmar encuadre' }),
    ).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Acercar' }));
    expect(screen.getByLabelText('Zoom')).toHaveValue('1.1');
  });

  it('adds low resolution warnings when zooming a large image', async () => {
    await importAndOpenEditor();

    expect(
      screen.queryByText(/Puede verse borrosa al imprimir/),
    ).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Zoom'), {
      target: { value: '4' },
    });
    expect(
      screen.getByText('Puede verse borrosa al imprimir. Puedes usarla igual.'),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Afecta a Tablero y Tarjeta secreta.'),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        /Vista principal: la zona de recorte ofrece 219 × 200 px; se recomiendan 301 × 274 px a 300 DPI\./,
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        /Vista secreta: la zona de recorte ofrece 204 × 200 px; se recomiendan 244 × 239 px a 300 DPI\./,
      ),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Confirmar encuadre' }),
    ).not.toBeInTheDocument();
  });
});

describe('Editor names, navigation and readiness', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  async function importSelectedAndOpenEditor(names: readonly string[]) {
    const harness = createAppHarness();
    renderApp(harness);

    fireEvent.change(getImportInput(), {
      target: {
        files: names.map((name) => makeFile(`${name}.jpg`)),
      },
    });

    for (const name of names) {
      await screen.findByRole('heading', { level: 4, name });
    }

    fireEvent.click(screen.getByRole('button', { name: 'Editar' }));
    await screen.findByRole('heading', { level: 2, name: 'Editar' });

    return harness;
  }

  it('edits full Spanish names in both previews, navigates and keeps edits', async () => {
    const harness = await importSelectedAndOpenEditor([
      'ana',
      'bruno',
      'carla',
    ]);
    const list = screen.getByRole('list', { name: 'Personajes seleccionados' });
    expect(within(list).getAllByRole('button')).toHaveLength(3);

    function getNameInput() {
      return screen.getByLabelText('Nombre completo') as HTMLInputElement;
    }

    const nameInput = getNameInput();
    expect(nameInput).toHaveValue('carla');

    fireEvent.click(screen.getByRole('button', { name: 'Posición 1: ana' }));
    expect(getNameInput()).toHaveValue('ana');
    expect(screen.getByRole('button', { name: 'Anterior' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Siguiente' })).toBeEnabled();

    const rawName = '  José Peña  ';
    fireEvent.change(getNameInput(), { target: { value: rawName } });

    const characters = harness.store.getState().characters;
    const anaId = harness.store.getState().slots[0]!;
    expect(characters[anaId]?.name).toBe(rawName);
    expect(getNameInput()).toHaveValue(rawName);

    expect(
      screen.getByRole('group', { name: 'Etiqueta principal' }),
    ).toHaveTextContent('José Peña');
    expect(
      screen.getByRole('group', { name: 'Etiqueta secreta' }),
    ).toHaveTextContent('José Peña');
    expect(screen.getByText('Tablero')).toBeInTheDocument();
    expect(screen.getByText('Tarjeta secreta')).toBeInTheDocument();
    expect(screen.getByText('Personaje 1 de 24')).toBeInTheDocument();
    const currentNameInput = getNameInput();
    expect(currentNameInput).toHaveAttribute('aria-invalid', 'false');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    const nameHelpId = currentNameInput.getAttribute('aria-describedby');
    expect(nameHelpId).toBeTruthy();
    expect(document.getElementById(nameHelpId!)).toHaveTextContent(
      'Se usa en Tablero y Tarjeta secreta.',
    );
    expect(
      screen.getByRole('button', { name: 'Posición 1: José Peña' }),
    ).toHaveAttribute('aria-pressed', 'true');
    expect(
      screen.queryByRole('button', { name: 'Confirmar encuadre' }),
    ).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Siguiente' }));
    expect(getNameInput()).toHaveValue('bruno');
    expect(screen.getByText('Personaje 2 de 24')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Anterior' }));
    expect(getNameInput()).toHaveValue(rawName);
    expect(
      screen.getByRole('group', { name: 'Etiqueta principal' }),
    ).toHaveTextContent('José Peña');
    expect(screen.getByText('Personaje 1 de 24')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Anterior' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Siguiente' })).toBeEnabled();

    fireEvent.click(screen.getByRole('button', { name: 'Posición 3: carla' }));
    expect(getNameInput()).toHaveValue('carla');
    expect(screen.getByText('Personaje 3 de 24')).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole('button', { name: 'Posición 1: José Peña' }),
    );
    expect(getNameInput()).toHaveValue(rawName);
    expect(screen.getByText('Personaje 1 de 24')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Confirmar encuadre' }),
    ).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Personajes' }));
    await screen.findByRole('heading', { level: 2, name: 'Tus personajes' });
    expect(
      screen.getByRole('heading', { level: 4, name: 'José Peña' }),
    ).toBeInTheDocument();
    const originalImage =
      harness.store.getState().images[characters[anaId]!.imageId]!;
    expect(originalImage.fileName).toBe('ana.jpg');

    fireEvent.click(screen.getByRole('button', { name: 'Editar' }));
    await screen.findByRole('heading', { level: 2, name: 'Editar' });
    expect(getNameInput()).toHaveValue(rawName);
    expect(
      screen.getByRole('group', { name: 'Etiqueta principal' }),
    ).toHaveTextContent('José Peña');
    expect(
      screen.getByRole('group', { name: 'Etiqueta secreta' }),
    ).toHaveTextContent('José Peña');
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('shows clear blockers for long, blank and non-printable names', async () => {
    const harness = await importSelectedAndOpenEditor(['foto']);
    const nameInput = screen.getByLabelText(
      'Nombre completo',
    ) as HTMLInputElement;
    const mainLabel = screen.getByRole('group', { name: 'Etiqueta principal' });
    const secretLabel = screen.getByRole('group', { name: 'Etiqueta secreta' });
    const characterId = harness.store.getState().slots[0]!;

    const longName = 'Alejandra Maximiliana de la Fuente';
    fireEvent.change(nameInput, { target: { value: longName } });
    expect(nameInput).toHaveValue(longName);
    expect(harness.store.getState().characters[characterId]?.name).toBe(
      longName,
    );
    expect(mainLabel).toHaveTextContent('No cabe en la etiqueta');
    expect(mainLabel).not.toHaveTextContent(longName);
    expect(secretLabel).toHaveTextContent('No cabe en la etiqueta');
    expect(screen.getByRole('alert')).toHaveTextContent(
      'El nombre es muy largo. Prueba uno más corto.',
    );
    expect(nameInput).toHaveAttribute('aria-invalid', 'true');
    expect(
      screen.getByRole('button', {
        name: `Posición 1: ${longName} (nombre por corregir)`,
      }),
    ).toHaveAttribute('aria-pressed', 'true');
    expect(
      screen.queryByText(/encuadre por confirmar/),
    ).not.toBeInTheDocument();

    fireEvent.change(nameInput, { target: { value: '   ' } });
    expect(mainLabel).toHaveTextContent('Nombre vacío');
    expect(secretLabel).toHaveTextContent('Nombre vacío');
    expect(screen.getByRole('alert')).toHaveTextContent('Escribe un nombre.');
    expect(
      screen.getByRole('button', {
        name: 'Posición 1: Sin nombre (nombre por corregir)',
      }),
    ).toBeInTheDocument();

    fireEvent.change(nameInput, { target: { value: 'Ana 😀' } });
    expect(mainLabel).toHaveTextContent('Caracteres no imprimibles');
    expect(secretLabel).toHaveTextContent('Caracteres no imprimibles');
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Este símbolo no se puede imprimir: 😀. Prueba otro.',
    );

    fireEvent.change(nameInput, { target: { value: 'Ana' } });
    expect(mainLabel).toHaveTextContent('Ana');
    expect(secretLabel).toHaveTextContent('Ana');
    expect(nameInput).toHaveAttribute('aria-invalid', 'false');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Posición 1: Ana' }),
      ).toHaveAttribute('aria-pressed', 'true'),
    );
  });

  it('navigates a partial selected list and reports remaining readiness', async () => {
    const harness = createAppHarness();
    renderApp(harness);
    fireEvent.change(getImportInput(), {
      target: {
        files: [makeFile('uno.jpg'), makeFile('dos.jpg'), makeFile('tres.jpg')],
      },
    });

    for (const name of ['uno', 'dos', 'tres']) {
      await screen.findByRole('heading', { level: 4, name });
    }

    removeFromBoard('tres');
    removeFromBoard('dos');
    addExtraToBoard('dos');
    fireEvent.click(screen.getByRole('button', { name: 'Editar' }));
    await screen.findByRole('heading', { level: 2, name: 'Editar' });

    const list = screen.getByRole('list', { name: 'Personajes seleccionados' });
    expect(within(list).getAllByRole('button')).toHaveLength(2);
    expect(
      screen.queryByRole('button', { name: /Posición 3:/ }),
    ).not.toBeInTheDocument();
    expect(screen.getByLabelText('Nombre completo')).toHaveValue('dos');
    expect(screen.getByText('Personaje 2 de 24')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Posición 2: dos' }),
    ).toHaveAttribute('aria-pressed', 'true');
    expect(
      screen.queryByText(/encuadre por confirmar/),
    ).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Siguiente' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Anterior' }));
    expect(screen.getByLabelText('Nombre completo')).toHaveValue('uno');
    expect(screen.getByText('Personaje 1 de 24')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Anterior' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Siguiente' })).toBeEnabled();
  });

  it('shows an empty invitation with a return path and links to the sheet', async () => {
    renderApp();

    fireEvent.click(screen.getByRole('button', { name: 'Editar' }));
    await waitFor(() =>
      expect(
        screen.getByRole('heading', { level: 2, name: 'Editar' }),
      ).toHaveFocus(),
    );
    expect(screen.getByText('Aún no hay personajes')).toBeInTheDocument();
    expect(
      screen.getByText(
        'Añade imágenes en Personajes para editar su nombre y encuadre.',
      ),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Ir a Personajes' }));
    await screen.findByRole('heading', { level: 2, name: 'Crea tu lámina' });
  });

  it('navigates to the sheet from the focused editor footer', async () => {
    await importSelectedAndOpenEditor(['ana', 'bruno']);

    const sheetButton = screen.getByRole('button', {
      name: 'Ver mi lámina',
    });
    expect(sheetButton).toBeEnabled();
    fireEvent.click(sheetButton);
    await screen.findByRole('heading', { level: 2, name: 'Lámina' });
    expect(
      screen.getByRole('heading', { level: 2, name: 'Lámina' }),
    ).toHaveFocus();
  });
});

describe('Sheet preview', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  async function importSelectedAndOpenSheet(names: readonly string[]) {
    const harness = createAppHarness();
    renderApp(harness);
    fireEvent.change(getImportInput(), {
      target: {
        files: names.map((name) => makeFile(`${name}.jpg`)),
      },
    });

    for (const name of names) {
      await screen.findByRole('heading', { level: 4, name });
    }

    fireEvent.click(screen.getByRole('button', { name: 'Lámina' }));
    await screen.findByRole('heading', { level: 2, name: 'Lámina' });
    act(() => {
      harness.store.getState().setSheetTheme({ id: 'none', revision: 1 });
    });
    return harness;
  }

  function getSheetPreview(): Element {
    return screen.getByTestId('sheet-preview');
  }

  function mainPositions(container: Element): number[] {
    return Array.from(
      container.querySelectorAll('[data-cell-kind="main"]'),
      (cell) => Number(cell.getAttribute('data-main-position')),
    );
  }

  function secretPositions(container: Element): number[] {
    return Array.from(
      container.querySelectorAll('[data-cell-kind="secret"]'),
      (cell) => Number(cell.getAttribute('data-main-position')),
    );
  }

  it('renders both complete grids with applied framing and switches upright sides', async () => {
    const harness = await importSelectedAndOpenSheet(['ana', 'bruno', 'carla']);
    const initialState = harness.store.getState();
    const sheet = getSheetPreview();

    expect(sheet).toHaveAttribute('data-side', 'blue');
    expect(screen.getByRole('group', { name: 'Lámina lado azul' })).toBe(sheet);
    expect(screen.getByRole('button', { name: 'Azul' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByRole('button', { name: 'Rojo' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    expect(screen.getByText('Página 1 de 2')).toBeInTheDocument();

    const mainCells = Array.from(
      sheet.querySelectorAll('[data-cell-kind="main"]'),
    );
    const secretCells = Array.from(
      sheet.querySelectorAll('[data-cell-kind="secret"]'),
    );
    expect(mainCells).toHaveLength(24);
    expect(secretCells).toHaveLength(24);
    expect(mainPositions(sheet)).toEqual(
      Array.from({ length: 24 }, (_, index) => index + 1),
    );
    expect(secretPositions(sheet)).toEqual(
      Array.from(GUESSBOARD_TEMPLATE.sides.blue.secretOrder),
    );
    expect(sheet.querySelectorAll('[data-role="cell-image"]')).toHaveLength(6);
    expect(
      sheet.querySelectorAll('[data-role="empty-placeholder"]'),
    ).toHaveLength(42);

    const firstCharacterId = initialState.slots[0]!;
    const secondCharacterId = initialState.slots[1]!;
    const firstCharacter = initialState.characters[firstCharacterId]!;
    const firstImage = initialState.images[firstCharacter.imageId]!;

    expect(mainCells[0]).toHaveAttribute('data-character-id', firstCharacterId);
    expect(mainCells[1]).toHaveAttribute(
      'data-character-id',
      secondCharacterId,
    );
    expect(mainCells[0]).toHaveAttribute('data-cell-status', 'ready');
    expect(
      mainCells[0]?.querySelector('[data-role="label-text"]'),
    ).toHaveTextContent('ana');

    const blueSecretForFirst = secretCells.find(
      (cell) => cell.getAttribute('data-main-position') === '1',
    )!;
    expect(blueSecretForFirst).toHaveAttribute(
      'data-character-id',
      firstCharacterId,
    );
    expect(
      blueSecretForFirst.querySelector('[data-role="label-text"]'),
    ).toHaveTextContent('ana');

    const initialFraming = calculateFraming(
      { width: firstImage.width, height: firstImage.height },
      GUESSBOARD_CROP_TARGETS,
      {
        focalPoint: firstCharacter.focalPoint,
        zoom: firstCharacter.zoom,
      },
    );
    expect(
      mainCells[0]!.querySelector('[data-role="cell-image"]'),
    ).toHaveAttribute(
      'viewBox',
      `${initialFraming.main.x} ${initialFraming.main.y} ${initialFraming.main.width} ${initialFraming.main.height}`,
    );
    expect(
      blueSecretForFirst.querySelector('[data-role="cell-image"]'),
    ).toHaveAttribute(
      'viewBox',
      `${initialFraming.secret.x} ${initialFraming.secret.y} ${initialFraming.secret.width} ${initialFraming.secret.height}`,
    );
    expect(
      mainCells[0]!.querySelector('[data-role="cell-image"] image'),
    ).toHaveAttribute('href', 'blob:thumbnail-1');

    act(() => {
      harness.store
        .getState()
        .setCharacterFraming(firstCharacterId, { x: 0.5, y: 0.5 }, 2);
    });

    const zoomedFraming = calculateFraming(
      { width: firstImage.width, height: firstImage.height },
      GUESSBOARD_CROP_TARGETS,
      { focalPoint: { x: 0.5, y: 0.5 }, zoom: 2 },
    );
    expect(
      mainCells[0]!.querySelector('[data-role="cell-image"]'),
    ).toHaveAttribute(
      'viewBox',
      `${zoomedFraming.main.x} ${zoomedFraming.main.y} ${zoomedFraming.main.width} ${zoomedFraming.main.height}`,
    );
    expect(
      blueSecretForFirst.querySelector('[data-role="cell-image"]'),
    ).toHaveAttribute(
      'viewBox',
      `${zoomedFraming.secret.x} ${zoomedFraming.secret.y} ${zoomedFraming.secret.width} ${zoomedFraming.secret.height}`,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Rojo' }));

    const redSheet = getSheetPreview();
    expect(redSheet).toHaveAttribute('data-side', 'red');
    expect(screen.getByRole('group', { name: 'Lámina lado rojo' })).toBe(
      redSheet,
    );
    expect(screen.getByRole('button', { name: 'Azul' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    expect(screen.getByRole('button', { name: 'Rojo' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByText('Página 2 de 2')).toBeInTheDocument();
    expect(mainPositions(redSheet)).toEqual(
      Array.from({ length: 24 }, (_, index) => index + 1),
    );
    expect(secretPositions(redSheet)).toEqual(
      Array.from(GUESSBOARD_TEMPLATE.sides.red.secretOrder),
    );

    const redSecretForFirst = Array.from(
      redSheet.querySelectorAll('[data-cell-kind="secret"]'),
    ).find((cell) => cell.getAttribute('data-main-position') === '1')!;
    expect(redSecretForFirst).toHaveAttribute(
      'data-character-id',
      firstCharacterId,
    );
    expect(
      redSecretForFirst.querySelector('[data-role="cell-image"]'),
    ).toHaveAttribute(
      'viewBox',
      `${zoomedFraming.secret.x} ${zoomedFraming.secret.y} ${zoomedFraming.secret.width} ${zoomedFraming.secret.height}`,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Personajes' }));
    await screen.findByRole('heading', { level: 2, name: 'Tus personajes' });
    fireEvent.click(screen.getByRole('button', { name: 'Lámina' }));
    await screen.findByRole('heading', { level: 2, name: 'Lámina' });
    expect(getSheetPreview()).toHaveAttribute('data-side', 'red');
  });

  it('keeps incomplete work visible and updates both sides after name edits', async () => {
    const harness = await importSelectedAndOpenSheet(['foto']);
    const characterId = harness.store.getState().slots[0]!;

    expect(
      screen.getByText('1 de 24 personajes seleccionados'),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/^Faltan 23 personajes por seleccionar/),
    ).toBeInTheDocument();

    function characterCells() {
      return Array.from(
        getSheetPreview().querySelectorAll(
          `[data-character-id="${characterId}"]`,
        ),
      );
    }

    expect(characterCells()).toHaveLength(2);
    for (const cell of characterCells()) {
      expect(cell).toHaveAttribute('data-cell-status', 'ready');
      expect(cell.querySelector('[data-role="label-text"]')).toHaveTextContent(
        'foto',
      );
    }

    fireEvent.click(screen.getByRole('button', { name: 'Editar' }));
    await screen.findByRole('heading', { level: 2, name: 'Editar' });
    fireEvent.change(screen.getByLabelText('Nombre completo'), {
      target: { value: '  José Peña  ' },
    });
    fireEvent.change(screen.getByLabelText('Zoom'), {
      target: { value: '2' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Lámina' }));
    await screen.findByRole('heading', { level: 2, name: 'Lámina' });

    for (const cell of characterCells()) {
      expect(cell).toHaveAttribute('data-cell-status', 'ready');
      expect(cell.querySelector('[data-role="label-text"]')).toHaveTextContent(
        'José Peña',
      );
    }

    fireEvent.click(screen.getByRole('button', { name: 'Rojo' }));
    for (const cell of characterCells()) {
      expect(cell).toHaveAttribute('data-cell-status', 'ready');
      expect(cell.querySelector('[data-role="label-text"]')).toHaveTextContent(
        'José Peña',
      );
    }
    expect(screen.getByTestId('sheet-preview')).toHaveAttribute(
      'data-side',
      'red',
    );

    fireEvent.click(screen.getByRole('button', { name: 'Editar' }));
    await screen.findByRole('heading', { level: 2, name: 'Editar' });
    const longName = 'Alejandra Maximiliana de la Fuente';
    fireEvent.change(screen.getByLabelText('Nombre completo'), {
      target: { value: longName },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Lámina' }));
    await screen.findByRole('heading', { level: 2, name: 'Lámina' });

    const checkBlockedCells = () => {
      const cells = characterCells();
      expect(cells).toHaveLength(2);

      for (const cell of cells) {
        expect(cell).toHaveAttribute('data-cell-status', 'blocked');
        expect(
          cell.querySelector('[data-role="label-text"]'),
        ).not.toBeInTheDocument();
        expect(
          cell.querySelector('[data-role="label-blocker"]'),
        ).toHaveAttribute('data-blocker-kind', 'overflow');
        expect(
          cell.querySelector('[data-role="blocker-text"]'),
        ).toHaveTextContent('No cabe');
      }
    };

    checkBlockedCells();
    expect(
      screen.getByText(
        /^Hay 1 personaje con etiquetas que no se pueden imprimir/,
      ),
    ).toBeInTheDocument();
    expect(
      screen
        .getByTestId('sheet-preview')
        .querySelectorAll('[data-role="empty-placeholder"]'),
    ).toHaveLength(46);

    fireEvent.click(screen.getByRole('button', { name: 'Azul' }));
    checkBlockedCells();
  });

  it('uses one labeled side selector and opens an enlarged preview dialog', async () => {
    await importSelectedAndOpenSheet(['ana', 'bruno']);

    const sideSelector = screen.getByRole('group', {
      name: 'Lado de la lámina',
    });
    expect(within(sideSelector).getAllByRole('button')).toHaveLength(2);
    expect(
      within(sideSelector).getByRole('button', { name: 'Azul' }),
    ).toHaveAttribute('aria-pressed', 'true');
    expect(
      within(sideSelector).getByRole('button', { name: 'Rojo' }),
    ).toHaveAttribute('aria-pressed', 'false');
    expect(
      screen.queryByRole('button', { name: /Cambiar a/ }),
    ).not.toBeInTheDocument();

    const expandButton = screen.getByRole('button', { name: 'Ampliar' });
    fireEvent.click(expandButton);
    const dialog = screen.getByRole('dialog', { name: 'Lámina ampliada' });
    expect(dialog).toContainElement(getSheetPreview() as HTMLElement);
    expect(getSheetPreview()).toHaveAttribute('data-side', 'blue');

    fireEvent.click(within(sideSelector).getByRole('button', { name: 'Rojo' }));
    expect(getSheetPreview()).toHaveAttribute('data-side', 'red');

    fireEvent.keyDown(dialog, { key: 'Escape' });
    expect(
      screen.queryByRole('dialog', { name: 'Lámina ampliada' }),
    ).not.toBeInTheDocument();
    expect(expandButton).toHaveFocus();
    expect(getSheetPreview()).toHaveAttribute('data-side', 'red');
  });

  it('corrects pending names in sequence and returns to the preserved sheet side', async () => {
    const harness = await importSelectedAndOpenSheet(['ana', 'bruno']);
    const [anaId, brunoId] = harness.store.getState().slots as [string, string];
    const longName = 'Alejandra Maximiliana de la Fuente';

    act(() => {
      harness.store.getState().setCharacterName(anaId, longName);
      harness.store.getState().setCharacterName(brunoId, longName);
    });
    fireEvent.click(screen.getByRole('button', { name: 'Rojo' }));

    expect(
      screen.getByText(
        /^Hay 2 personajes con etiquetas que no se pueden imprimir/,
      ),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Corregir nombres' }));
    await screen.findByRole('heading', { level: 2, name: 'Editar' });
    expect(harness.store.getState().activeCharacterId).toBe(anaId);
    await waitFor(() =>
      expect(screen.getByLabelText('Nombre completo')).toHaveFocus(),
    );
    expect(
      screen.getByText(/Corrigiendo nombres\. Quedan 2 nombres por corregir\./),
    ).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole('button', { name: 'Siguiente pendiente' }),
    );
    expect(harness.store.getState().activeCharacterId).toBe(brunoId);
    await waitFor(() =>
      expect(screen.getByLabelText('Nombre completo')).toHaveValue(longName),
    );
    expect(screen.getByLabelText('Nombre completo')).toHaveFocus();

    fireEvent.change(screen.getByLabelText('Nombre completo'), {
      target: { value: 'Bruno' },
    });
    fireEvent.click(
      screen.getByRole('button', { name: 'Siguiente pendiente' }),
    );
    expect(harness.store.getState().activeCharacterId).toBe(anaId);
    await waitFor(() =>
      expect(screen.getByLabelText('Nombre completo')).toHaveValue(longName),
    );
    fireEvent.change(screen.getByLabelText('Nombre completo'), {
      target: { value: 'Ana' },
    });
    expect(
      screen.getByText(
        /Corrigiendo nombres\. Todos los nombres están listos\./,
      ),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Siguiente pendiente' }),
    ).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Volver a mi lámina' }));
    await screen.findByRole('heading', { level: 2, name: 'Lámina' });
    expect(getSheetPreview()).toHaveAttribute('data-side', 'red');
    expect(
      screen.queryByText(/etiquetas que no se pueden imprimir/),
    ).not.toBeInTheDocument();
  });
});

describe('Sheet rearrangement', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  async function importSelectedAndOpenSheet(names: readonly string[]) {
    const harness = createAppHarness();
    renderApp(harness);
    fireEvent.change(getImportInput(), {
      target: {
        files: names.map((name) => makeFile(`${name}.jpg`)),
      },
    });

    for (const name of names) {
      await screen.findByRole('heading', { level: 4, name });
    }

    fireEvent.click(screen.getByRole('button', { name: 'Lámina' }));
    await screen.findByRole('heading', { level: 2, name: 'Lámina' });
    act(() => {
      harness.store.getState().setSheetTheme({ id: 'none', revision: 1 });
    });
    return harness;
  }

  function getSheetPreview(): Element {
    return screen.getByTestId('sheet-preview');
  }

  function mainCell(container: Element, index: number): SVGElement {
    const cell = container.querySelector(
      `[data-cell-kind="main"][data-cell-index="${index}"]`,
    );

    if (!cell) {
      throw new Error(`No main cell found at index ${index}.`);
    }

    return cell as SVGElement;
  }

  function secretCellForPosition(
    container: Element,
    mainPosition: number,
  ): Element {
    const cell = container.querySelector(
      `[data-cell-kind="secret"][data-main-position="${mainPosition}"]`,
    );

    if (!cell) {
      throw new Error(
        `No secret cell found for main position ${mainPosition}.`,
      );
    }

    return cell;
  }

  function expectSwappedMappings(
    expectedFirstCharacterId: string,
    expectedSecondCharacterId: string,
    firstLabel: string,
    secondLabel: string,
  ) {
    const sheet = getSheetPreview();
    const firstMain = mainCell(sheet, 0);
    const secondMain = mainCell(sheet, 1);
    const firstSecret = secretCellForPosition(sheet, 1);
    const secondSecret = secretCellForPosition(sheet, 2);

    expect(firstMain).toHaveAttribute(
      'data-character-id',
      expectedFirstCharacterId,
    );
    expect(secondMain).toHaveAttribute(
      'data-character-id',
      expectedSecondCharacterId,
    );
    expect(firstSecret).toHaveAttribute(
      'data-character-id',
      expectedFirstCharacterId,
    );
    expect(secondSecret).toHaveAttribute(
      'data-character-id',
      expectedSecondCharacterId,
    );
    expect(
      firstSecret.querySelector('[data-role="label-text"]'),
    ).toHaveTextContent(firstLabel);
    expect(
      secondSecret.querySelector('[data-role="label-text"]'),
    ).toHaveTextContent(secondLabel);
  }

  it('swaps positions through selection and keyboard on both sides and cancels cleanly', async () => {
    const harness = await importSelectedAndOpenSheet(['ana', 'bruno', 'carla']);
    const initialIds = harness.store.getState().slots.slice(0, 3);
    const [anaId, brunoId, carlaId] = initialIds as [string, string, string];
    const blueSheet = getSheetPreview();
    const firstBlueCell = mainCell(blueSheet, 0);
    const secondBlueCell = mainCell(blueSheet, 1);

    fireEvent.click(firstBlueCell);

    expect(firstBlueCell).toHaveAttribute('aria-pressed', 'true');
    expect(firstBlueCell).toHaveAttribute('data-swap-source', 'true');
    expect(
      screen.getByText(
        /^Posición 1 \(ana\) seleccionada\. Elige otra casilla\./,
      ),
    ).toBeInTheDocument();
    expect(screen.getByText('ana · posición 1')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Editar personaje' }),
    ).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Cancelar' })).toBeEnabled();

    fireEvent.keyDown(firstBlueCell, { key: 'Escape' });

    expect(harness.store.getState().slots.slice(0, 3)).toEqual(initialIds);
    expect(firstBlueCell).toHaveAttribute('aria-pressed', 'false');
    expect(
      screen.getByText(
        /^Selección cancelada\. Las posiciones no han cambiado\./,
      ),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Editar personaje' }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Cancelar' }),
    ).not.toBeInTheDocument();

    fireEvent.click(firstBlueCell);
    fireEvent.click(firstBlueCell);

    expect(harness.store.getState().slots.slice(0, 3)).toEqual(initialIds);

    fireEvent.click(firstBlueCell);
    fireEvent.click(secondBlueCell);

    expect(harness.store.getState().slots.slice(0, 3)).toEqual([
      brunoId,
      anaId,
      carlaId,
    ]);
    expect(
      screen.getByText(
        /^Intercambiadas la posición 1 \(ana\) y la posición 2 \(bruno\)\./,
      ),
    ).toBeInTheDocument();
    expect(secondBlueCell).toHaveAttribute('aria-pressed', 'false');
    expectSwappedMappings(brunoId, anaId, 'bruno', 'ana');

    fireEvent.click(screen.getByRole('button', { name: 'Rojo' }));
    expect(getSheetPreview()).toHaveAttribute('data-side', 'red');
    expectSwappedMappings(brunoId, anaId, 'bruno', 'ana');

    const redSheet = getSheetPreview();
    const firstRedCell = mainCell(redSheet, 0);
    const secondRedCell = mainCell(redSheet, 1);
    firstRedCell.focus();
    expect(firstRedCell).toHaveFocus();
    expect(fireEvent.keyDown(firstRedCell, { key: 'Enter' })).toBe(false);
    expect(firstRedCell).toHaveAttribute('data-swap-source', 'true');
    secondRedCell.focus();
    expect(secondRedCell).toHaveFocus();
    expect(fireEvent.keyDown(secondRedCell, { key: ' ' })).toBe(false);

    expect(harness.store.getState().slots.slice(0, 3)).toEqual(initialIds);
    expect(secondRedCell).toHaveFocus();
    expect(firstRedCell).toHaveAttribute('aria-pressed', 'false');
    expect(
      screen.getByText(
        /^Intercambiadas la posición 1 \(bruno\) y la posición 2 \(ana\)\./,
      ),
    ).toBeInTheDocument();
    expectSwappedMappings(anaId, brunoId, 'ana', 'bruno');

    fireEvent.click(screen.getByRole('button', { name: 'Azul' }));
    expectSwappedMappings(anaId, brunoId, 'ana', 'bruno');
  });

  it('preserves holes when swapping occupied and empty positions', async () => {
    const harness = await importSelectedAndOpenSheet(['foto']);
    const characterId = harness.store.getState().slots[0]!;
    let sheet = getSheetPreview();

    fireEvent.click(mainCell(sheet, 0));
    fireEvent.click(mainCell(sheet, 1));

    expect(harness.store.getState().slots[0]).toBeNull();
    expect(harness.store.getState().slots[1]).toBe(characterId);
    expect(
      screen.getByText(
        /^Intercambiadas la posición 1 \(foto\) y la posición 2 vacía\./,
      ),
    ).toBeInTheDocument();
    expect(mainCell(sheet, 0)).toHaveAttribute('data-cell-status', 'empty');
    expect(mainCell(sheet, 0)).toHaveAttribute('data-character-id', '');
    expect(mainCell(sheet, 1)).toHaveAttribute(
      'data-character-id',
      characterId,
    );
    expect(secretCellForPosition(sheet, 1)).toHaveAttribute(
      'data-character-id',
      '',
    );
    expect(secretCellForPosition(sheet, 2)).toHaveAttribute(
      'data-character-id',
      characterId,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Rojo' }));
    sheet = getSheetPreview();
    expect(mainCell(sheet, 0)).toHaveAttribute('data-character-id', '');
    expect(mainCell(sheet, 1)).toHaveAttribute(
      'data-character-id',
      characterId,
    );
    expect(secretCellForPosition(sheet, 1)).toHaveAttribute(
      'data-character-id',
      '',
    );
    expect(secretCellForPosition(sheet, 2)).toHaveAttribute(
      'data-character-id',
      characterId,
    );

    fireEvent.click(mainCell(sheet, 0));
    expect(screen.getByText(/^Posición 1 vacía seleccionada/)).toBeVisible();
    expect(
      screen.getByRole('button', { name: 'Editar personaje' }),
    ).toBeDisabled();
    fireEvent.click(mainCell(sheet, 1));

    expect(harness.store.getState().slots[0]).toBe(characterId);
    expect(harness.store.getState().slots[1]).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Azul' }));
    sheet = getSheetPreview();
    expect(mainCell(sheet, 0)).toHaveAttribute(
      'data-character-id',
      characterId,
    );
    expect(mainCell(sheet, 1)).toHaveAttribute('data-character-id', '');

    fireEvent.click(mainCell(sheet, 2));
    fireEvent.click(mainCell(sheet, 3));

    const slotsAfterEmptySwap = harness.store.getState().slots;
    expect(
      screen.getByText(
        'Ambas posiciones están vacías; no hay cambios que aplicar.',
      ),
    ).toBeInTheDocument();
    expect(harness.store.getState().slots).toBe(slotsAfterEmptySwap);
  });

  it('reopens framing and name editing by character ID after swaps', async () => {
    const harness = await importSelectedAndOpenSheet(['ana', 'bruno']);
    const [anaId, brunoId] = harness.store.getState().slots as [string, string];

    fireEvent.click(screen.getByRole('button', { name: 'Editar' }));
    await screen.findByRole('heading', { level: 2, name: 'Editar' });
    fireEvent.click(screen.getByRole('button', { name: 'Posición 1: ana' }));
    const rawName = '  José Peña  ';
    fireEvent.change(screen.getByLabelText('Nombre completo'), {
      target: { value: rawName },
    });
    fireEvent.change(screen.getByLabelText('Zoom'), {
      target: { value: '2' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Posición 2: bruno' }));
    expect(screen.getByText('Personaje 2 de 24')).toBeInTheDocument();
    expect(screen.getByLabelText('Nombre completo')).toHaveValue('bruno');
    fireEvent.click(screen.getByRole('button', { name: 'Lámina' }));
    await screen.findByRole('heading', { level: 2, name: 'Lámina' });

    const sheet = getSheetPreview();
    fireEvent.click(mainCell(sheet, 0));
    fireEvent.click(mainCell(sheet, 1));
    expect(harness.store.getState().slots.slice(0, 2)).toEqual([
      brunoId,
      anaId,
    ]);

    const anaCell = mainCell(sheet, 1);
    expect(anaCell).toHaveAttribute('data-character-id', anaId);
    expect(anaCell.querySelector('[data-role="label-text"]')).toHaveTextContent(
      'José Peña',
    );
    fireEvent.click(anaCell);
    fireEvent.click(screen.getByRole('button', { name: 'Editar personaje' }));

    await screen.findByRole('heading', { level: 2, name: 'Editar' });
    expect(harness.store.getState().activeCharacterId).toBe(anaId);
    expect(screen.getByLabelText('Nombre completo')).toHaveValue(rawName);
    expect(screen.getByLabelText('Zoom')).toHaveValue('2');
    expect(screen.getByText('Personaje 2 de 24')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Posición 1: bruno' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Posición 2: José Peña' }),
    ).toBeInTheDocument();
  });

  it('edits a selected character on the red side with a hole and restores the working context', async () => {
    const harness = await importSelectedAndOpenSheet(['ana', 'bruno']);
    const anaId = harness.store.getState().slots[0]!;
    let sheet = getSheetPreview();

    fireEvent.click(mainCell(sheet, 0));
    fireEvent.click(mainCell(sheet, 2));
    expect(harness.store.getState().slots[0]).toBeNull();
    expect(harness.store.getState().slots[2]).toBe(anaId);

    fireEvent.click(screen.getByRole('button', { name: 'Rojo' }));
    sheet = getSheetPreview();
    expect(mainCell(sheet, 0)).toHaveAttribute('data-character-id', '');
    fireEvent.click(mainCell(sheet, 2));
    expect(screen.getByText('ana · posición 3')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Editar personaje' }));
    await screen.findByRole('heading', { level: 2, name: 'Editar' });
    expect(harness.store.getState().activeCharacterId).toBe(anaId);
    fireEvent.change(screen.getByLabelText('Nombre completo'), {
      target: { value: 'Ana María' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Ver mi lámina' }));
    await screen.findByRole('heading', { level: 2, name: 'Lámina' });

    sheet = getSheetPreview();
    expect(sheet).toHaveAttribute('data-side', 'red');
    expect(mainCell(sheet, 0)).toHaveAttribute('data-character-id', '');
    expect(mainCell(sheet, 2)).toHaveAttribute('data-character-id', anaId);
    expect(mainCell(sheet, 2)).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('Ana María · posición 3')).toBeInTheDocument();
    expect(
      mainCell(sheet, 2).querySelector('[data-role="label-text"]'),
    ).toHaveTextContent('Ana María');
    expect(
      secretCellForPosition(sheet, 3).querySelector('[data-role="label-text"]'),
    ).toHaveTextContent('Ana María');
  });
});

describe('Sheet final export', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const readyNames = Array.from(
    { length: 24 },
    (_, index) => `P${String(index + 1).padStart(2, '0')}`,
  );

  async function importNamesAndOpenSheet(names: readonly string[]) {
    const harness = createAppHarness();
    renderApp(harness);
    fireEvent.change(getImportInput(), {
      target: {
        files: names.map((name) => makeFile(`${name}.jpg`)),
      },
    });
    await screen.findByText(
      names.length === 1
        ? 'Añadiste un personaje. Ya tienes 1 de 24.'
        : `Añadiste ${names.length} personajes. Ya tienes ${Math.min(names.length, 24)} de 24.`,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Lámina' }));
    await screen.findByRole('heading', { level: 2, name: 'Lámina' });
    return harness;
  }

  it('disables final export for incomplete work and links blockers to their fixes', async () => {
    await importNamesAndOpenSheet(['foto']);

    expect(
      screen.getByRole('button', { name: 'Descargar PDF' }),
    ).toBeDisabled();
    expect(
      screen.getByText(/^Faltan 23 personajes por seleccionar/),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        /^La descarga se habilita cuando los 24 personajes están completos\./,
      ),
    ).toBeInTheDocument();
    expect(mockedCreateSheetPdf).not.toHaveBeenCalled();

    fireEvent.click(
      screen.getByRole('button', {
        name: 'Añadir personajes',
      }),
    );
    await screen.findByRole('heading', { level: 2, name: 'Tus personajes' });
  }, 30_000);

  it('links blocked names to the character editor and enables export after fixing them', async () => {
    const harness = await importNamesAndOpenSheet(readyNames);
    const blockedCharacterId = harness.store.getState().slots[0]!;
    const longName = 'Alejandra Maximiliana de la Fuente';

    act(() => {
      harness.store.getState().setCharacterName(blockedCharacterId, longName);
    });

    expect(
      screen.getByRole('button', { name: 'Descargar PDF' }),
    ).toBeDisabled();
    expect(
      screen.getByText(
        /^Hay 1 personaje con etiquetas que no se pueden imprimir/,
      ),
    ).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole('button', {
        name: 'Corregir nombres',
      }),
    );
    await screen.findByRole('heading', { level: 2, name: 'Editar' });
    expect(harness.store.getState().activeCharacterId).toBe(blockedCharacterId);
    await waitFor(() =>
      expect(screen.getByLabelText('Nombre completo')).toHaveFocus(),
    );
    expect(
      screen.getByText(/Corrigiendo nombres\. Queda 1 nombre/),
    ).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Nombre completo'), {
      target: { value: 'Ana' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Volver a mi lámina' }));
    await screen.findByRole('heading', { level: 2, name: 'Lámina' });
    expect(screen.getByRole('button', { name: 'Descargar PDF' })).toBeEnabled();
  }, 30_000);

  it('downloads the complete sheet with optional cut marks and keeps the visible side', async () => {
    const deferred = createDeferred<Uint8Array>();
    mockedCreateSheetPdf.mockReturnValue(deferred.promise);
    const harness = await importNamesAndOpenSheet(readyNames);
    const pdfBytes = new Uint8Array([37, 80, 68, 70]);

    fireEvent.click(screen.getByRole('button', { name: 'Rojo' }));
    openPrintHelp();
    expect(
      screen.getByText(
        /Imprime las dos páginas en A4 horizontal al 100 % \(tamaño real\), sin ajustar a la página\./,
      ),
    ).toBeInTheDocument();
    const cutMarks = screen.getByRole('checkbox', {
      name: 'Incluir marcas de corte',
    });
    expect(cutMarks).not.toBeChecked();
    fireEvent.click(cutMarks);
    expect(cutMarks).toBeChecked();
    expect(
      screen.getByText('El PDF incluye las dos láminas.'),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Descargar PDF' }));

    expect(
      screen.getByRole('button', { name: 'Preparando tu PDF…' }),
    ).toBeDisabled();
    expect(
      screen.getByText(/^Preparando tu PDF con las dos páginas/),
    ).toBeInTheDocument();
    expect(mockedCreateSheetPdf).toHaveBeenCalledTimes(1);
    expect(mockedCreateSheetPdf).toHaveBeenCalledWith({
      slots: harness.store.getState().slots,
      characters: harness.store.getState().characters,
      images: harness.store.getState().images,
      includeCutMarks: true,
      includeTitleBar: true,
      colorGridLines: true,
      title: 'GuessBoard',
      theme: { id: 'mystery', revision: 1 },
    });
    expect(mockedDownloadPdf).not.toHaveBeenCalled();

    deferred.resolve(pdfBytes);

    await waitFor(() => {
      expect(mockedDownloadPdf).toHaveBeenCalledWith(
        pdfBytes,
        'guessboard-lamina.pdf',
      );
    });
    expect(
      await screen.findByText(/^¡Tu PDF está listo!$/),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Descargar de nuevo' }),
    ).toBeEnabled();
    expect(screen.getByTestId('sheet-preview')).toHaveAttribute(
      'data-side',
      'red',
    );
  }, 30_000);

  it('recovers from a failed export without losing edits and allows retrying', async () => {
    const pdfBytes = new Uint8Array([37, 80, 68, 70]);
    mockedCreateSheetPdf
      .mockRejectedValueOnce(new Error('render failed'))
      .mockResolvedValueOnce(pdfBytes);
    const harness = await importNamesAndOpenSheet(readyNames);
    const snapshotSlots = [...harness.store.getState().slots];
    const snapshotCharacters = { ...harness.store.getState().characters };

    fireEvent.click(screen.getByRole('button', { name: 'Descargar PDF' }));

    expect(
      await screen.findByText(
        /^No se pudo generar el PDF\. Tus cambios siguen intactos\.$/,
      ),
    ).toBeInTheDocument();
    expect(mockedDownloadPdf).not.toHaveBeenCalled();
    expect(harness.store.getState().slots).toEqual(snapshotSlots);
    expect(harness.store.getState().characters).toEqual(snapshotCharacters);

    const retryButton = screen.getByRole('button', {
      name: 'Reintentar',
    });
    expect(retryButton).toBeEnabled();
    fireEvent.click(retryButton);

    await waitFor(() => {
      expect(mockedDownloadPdf).toHaveBeenCalledWith(
        pdfBytes,
        'guessboard-lamina.pdf',
      );
    });
    expect(screen.getByText(/^¡Tu PDF está listo!$/)).toBeInTheDocument();
    expect(mockedCreateSheetPdf).toHaveBeenCalledTimes(2);
  }, 30_000);

  it('shows title bar and side-colored grids by default and toggles them from the options', async () => {
    const harness = await importNamesAndOpenSheet(readyNames);
    act(() => {
      harness.store.getState().setSheetTheme({ id: 'none', revision: 1 });
    });
    const sheet = screen.getByTestId('sheet-preview');

    expect(
      screen.getByRole('heading', { level: 3, name: 'Opciones' }),
    ).toBeInTheDocument();

    const titleBarOption = screen.getByRole('checkbox', {
      name: 'Mostrar barra de título',
    });
    const gridColorOption = screen.getByRole('checkbox', {
      name: 'Colorear líneas de la cuadrícula',
    });
    expect(titleBarOption).toBeChecked();
    expect(gridColorOption).toBeChecked();

    const currentYear = new Date().getFullYear();
    const creditText = `© ${currentYear} · Creado por solmos.dev`;
    const creditLink = screen.getByRole('link', {
      name: /Creado por solmos\.dev/,
    });
    expect(creditLink).toHaveAttribute('href', 'https://solmos.dev');
    expect(creditLink).toHaveAttribute('target', '_blank');
    expect(creditLink).toHaveAttribute('rel', 'noopener noreferrer');
    expect(creditLink).toHaveTextContent(creditText);

    const titleBar = () => sheet.querySelector('[data-role="title-bar"]');
    const borderLine = () => sheet.querySelector('[data-role="border-line"]');

    expect(titleBar()).toHaveAttribute('data-side', 'blue');
    expect(titleBar()).toHaveAttribute('data-title', 'GuessBoard');
    expect(
      titleBar()!.querySelector('[data-role="title-bar-text"]'),
    ).toHaveTextContent('GuessBoard');
    expect(
      titleBar()!.querySelector('[data-role="title-bar-background"]'),
    ).toHaveAttribute('fill', 'rgb(37, 99, 235)');
    expect(borderLine()).toHaveAttribute('stroke', 'rgb(37, 99, 235)');

    const sideSelector = screen.getByRole('group', {
      name: 'Lado de la lámina',
    });
    expect(within(sideSelector).getAllByRole('button')).toHaveLength(2);
    expect(
      screen.queryByRole('button', { name: /Cambiar a/ }),
    ).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Rojo' }));
    expect(sheet).toHaveAttribute('data-side', 'red');
    expect(screen.getByRole('button', { name: 'Rojo' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(titleBar()).toHaveAttribute('data-side', 'red');
    expect(
      titleBar()!.querySelector('[data-role="title-bar-background"]'),
    ).toHaveAttribute('fill', 'rgb(220, 38, 38)');
    expect(borderLine()).toHaveAttribute('stroke', 'rgb(220, 38, 38)');

    fireEvent.click(titleBarOption);
    expect(titleBar()).toBeNull();
    expect(borderLine()).toHaveAttribute('stroke', 'rgb(220, 38, 38)');
    fireEvent.click(gridColorOption);
    expect(borderLine()).toHaveAttribute('stroke', '#111827');
    expect(titleBar()).toBeNull();

    const pdfBytes = new Uint8Array([37, 80, 68, 70]);
    mockedCreateSheetPdf.mockResolvedValue(pdfBytes);
    fireEvent.click(screen.getByRole('button', { name: 'Descargar PDF' }));
    await waitFor(() => {
      expect(mockedDownloadPdf).toHaveBeenCalledWith(
        pdfBytes,
        'guessboard-lamina.pdf',
      );
    });
    expect(mockedCreateSheetPdf).toHaveBeenCalledWith(
      expect.objectContaining({
        includeTitleBar: false,
        colorGridLines: false,
        title: 'GuessBoard',
      }),
    );
  }, 30_000);

  it('edits and validates the sheet title and sends it to the final export', async () => {
    await importNamesAndOpenSheet(readyNames);
    const pdfBytes = new Uint8Array([37, 80, 68, 70]);
    mockedCreateSheetPdf.mockResolvedValue(pdfBytes);
    const titleInput = screen.getByLabelText('Título de la lámina');

    expect(titleInput).toHaveValue('GuessBoard');
    fireEvent.change(titleInput, { target: { value: 'Animales' } });
    expect(
      screen
        .getByTestId('sheet-preview')
        .querySelector('[data-role="title-text"]'),
    ).toHaveTextContent('Animales');

    fireEvent.click(screen.getByRole('button', { name: 'Descargar PDF' }));
    await waitFor(() => {
      expect(mockedCreateSheetPdf).toHaveBeenCalledWith(
        expect.objectContaining({
          includeTitleBar: true,
          colorGridLines: true,
          title: 'Animales',
        }),
      );
    });

    const longTitle =
      'Alejandra Maximiliana de la Fuente de la Casa de los Niños y Amigos';
    fireEvent.change(titleInput, { target: { value: longTitle } });
    expect(
      screen.getByRole('button', { name: 'Descargar PDF' }),
    ).toBeDisabled();
    expect(screen.getByRole('alert')).toHaveTextContent(
      'El título no cabe en la barra',
    );
    expect(
      screen.getByText(
        /^La descarga se habilita cuando el título de la lámina es imprimible/,
      ),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Corregir título' }));
    expect(titleInput).toHaveFocus();

    fireEvent.click(
      screen.getByRole('checkbox', { name: 'Mostrar barra de título' }),
    );
    expect(screen.getByRole('button', { name: 'Descargar PDF' })).toBeEnabled();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(
      screen
        .getByTestId('sheet-preview')
        .querySelector('[data-role="title-tab"]'),
    ).toBeNull();
  }, 30_000);
});

class MemoryDraftStorage implements SessionDraftStorage {
  snapshot: SessionDraftSnapshot | null = null;
  readonly assets = new Map<string, SessionDraftAsset>();
  saveError: unknown = null;
  clearCalls = 0;

  async load() {
    if (!this.snapshot) {
      return null;
    }

    return {
      snapshot: this.snapshot,
      assets: Object.fromEntries(this.assets),
    };
  }

  async saveSnapshot(snapshot: SessionDraftSnapshot) {
    if (this.saveError) {
      throw this.saveError;
    }

    this.snapshot = snapshot;
  }

  async putAsset(asset: SessionDraftAsset) {
    this.assets.set(asset.imageId, asset);
  }

  async deleteAssets(imageIds: readonly string[]) {
    for (const imageId of imageIds) {
      this.assets.delete(imageId);
    }
  }

  async clear() {
    this.clearCalls += 1;
    this.snapshot = null;
    this.assets.clear();
  }
}

describe('Session draft recovery', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('restores a saved draft with its options and confirms discarding it', async () => {
    const storage = new MemoryDraftStorage();
    const first = createAppHarness({ draftStorage: storage });
    const firstView = render(<App store={first.store} />);

    fireEvent.change(await screen.findByLabelText('Elegir imágenes'), {
      target: { files: [makeFile('foto.jpg')] },
    });
    await screen.findByRole('heading', { level: 4, name: 'foto' });
    const characterId = first.store.getState().slots[0]!;
    act(() => {
      first.store.getState().setCharacterName(characterId, 'José Peña');
      first.store.getState().setSheetTitle('Animales');
      first.store.getState().setIncludeTitleBar(false);
      first.store.getState().setColorGridLines(false);
      first.store.getState().setIncludeCutMarks(true);
    });
    await act(async () => {
      await first.store.getState().flushDraftSave();
    });
    expect(storage.snapshot).not.toBeNull();
    firstView.unmount();
    first.store.getState().close();

    const second = createAppHarness({ draftStorage: storage });
    render(<App store={second.store} />);

    expect(
      await screen.findByText('Recuperamos tu borrador'),
    ).toBeInTheDocument();
    expect(screen.getByText('Borrador guardado')).toBeInTheDocument();
    expect(second.store.getState().characters[characterId]?.name).toBe(
      'José Peña',
    );
    expect(second.store.getState().sheetTitle).toBe('Animales');
    expect(second.store.getState().includeTitleBar).toBe(false);
    expect(second.store.getState().colorGridLines).toBe(false);
    expect(second.store.getState().includeCutMarks).toBe(true);
    const restoredImageId =
      second.store.getState().characters[characterId]?.imageId;
    expect(restoredImageId).toBeDefined();
    expect(second.store.getState().images[restoredImageId!]).toBeDefined();

    fireEvent.click(
      screen.getByRole('button', { name: 'Empezar una sesión nueva' }),
    );
    const newSessionDialog = screen.getByRole('alertdialog', {
      name: '¿Empezar una lámina nueva?',
    });
    expect(newSessionDialog).toBeInTheDocument();
    expect(
      within(newSessionDialog).getByRole('button', { name: 'Cancelar' }),
    ).toHaveFocus();
    fireEvent.click(
      within(newSessionDialog).getByRole('button', { name: 'Cancelar' }),
    );
    expect(
      screen.queryByRole('alertdialog', {
        name: '¿Empezar una lámina nueva?',
      }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Empezar una sesión nueva' }),
    ).toHaveFocus();
    expect(storage.snapshot).not.toBeNull();

    fireEvent.click(
      screen.getByRole('button', { name: 'Empezar una sesión nueva' }),
    );
    fireEvent.click(
      screen.getByRole('button', { name: 'Borrar borrador y empezar' }),
    );

    await waitFor(() => {
      expect(storage.snapshot).toBeNull();
    });
    expect(second.store.getState().images).toEqual({});
    expect(second.store.getState().sheetTitle).toBe('GuessBoard');
    expect(
      screen.queryByText('Recuperamos tu borrador'),
    ).not.toBeInTheDocument();
    expect(screen.getByText('0 de 24')).toBeInTheDocument();
    second.store.getState().close();
  }, 30_000);

  it('shows a quota error, keeps the work and retries saving', async () => {
    const storage = new MemoryDraftStorage();
    storage.saveError = Object.assign(new Error('quota exceeded'), {
      name: 'QuotaExceededError',
    });
    const harness = createAppHarness({ draftStorage: storage });
    render(<App store={harness.store} />);

    fireEvent.change(await screen.findByLabelText('Elegir imágenes'), {
      target: { files: [makeFile('foto.jpg')] },
    });
    await screen.findByRole('heading', { level: 4, name: 'foto' });
    const characterId = harness.store.getState().slots[0]!;
    act(() => {
      harness.store.getState().setCharacterName(characterId, 'Ana');
    });
    await act(async () => {
      await harness.store.getState().flushDraftSave();
    });

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'el almacenamiento del navegador está lleno',
    );
    expect(screen.getByText('No se pudo guardar')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Guardar proyecto' }),
    ).toBeInTheDocument();
    const failingImageId =
      harness.store.getState().characters[characterId]?.imageId;
    expect(harness.store.getState().characters[characterId]?.name).toBe('Ana');
    expect(harness.store.getState().images[failingImageId!]).toBeDefined();
    expect(storage.snapshot).toBeNull();

    storage.saveError = null;
    fireEvent.click(
      screen.getByRole('button', { name: 'Reintentar guardado' }),
    );

    await waitFor(() => {
      expect(harness.store.getState().draftStatus).toBe('saved');
    });
    expect(await screen.findByText('Borrador guardado')).toBeInTheDocument();
    expect(storage.snapshot).not.toBeNull();
    harness.store.getState().close();
  }, 30_000);

  it('stops warning on unload after autosave and warns while changes are pending', async () => {
    const storage = new MemoryDraftStorage();
    const harness = createAppHarness({ draftStorage: storage });
    render(<App store={harness.store} />);

    fireEvent.change(await screen.findByLabelText('Elegir imágenes'), {
      target: { files: [makeFile('foto.jpg')] },
    });
    await screen.findByRole('heading', { level: 4, name: 'foto' });
    const characterId = harness.store.getState().slots[0]!;
    act(() => {
      harness.store.getState().setCharacterName(characterId, 'Ana');
    });

    const pendingEvent = new Event('beforeunload', { cancelable: true });
    expect(window.dispatchEvent(pendingEvent)).toBe(false);
    expect(pendingEvent.defaultPrevented).toBe(true);

    await act(async () => {
      await harness.store.getState().flushDraftSave();
    });

    const savedEvent = new Event('beforeunload', { cancelable: true });
    expect(window.dispatchEvent(savedEvent)).toBe(true);
    expect(savedEvent.defaultPrevented).toBe(false);
    harness.store.getState().close();
  }, 30_000);

  it('warns that the draft is unavailable when the browser cannot store it', async () => {
    const harness = createAppHarness({ draftStorage: null });
    render(<App store={harness.store} />);

    fireEvent.change(await screen.findByLabelText('Elegir imágenes'), {
      target: { files: [makeFile('foto.jpg')] },
    });
    await screen.findByRole('heading', { level: 4, name: 'foto' });

    expect(
      await screen.findByText(/^Este navegador no permite guardar el borrador/),
    ).toBeInTheDocument();
    expect(screen.getByText('No se puede guardar')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Guardar proyecto' }),
    ).toBeInTheDocument();
    harness.store.getState().close();
  });
});

describe('Gallery inline names, menus and extras', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renames inline with Enter, blur and Escape while preserving normal text paste', async () => {
    const harness = createAppHarness();
    renderApp(harness);

    fireEvent.change(getImportInput(), {
      target: { files: [makeFile('luna.jpg')] },
    });
    await screen.findByRole('heading', { level: 4, name: 'luna' });
    const characterId = harness.store.getState().slots[0]!;

    fireEvent.click(
      within(cardFor('luna')).getByRole('button', { name: 'luna' }),
    );
    const input = screen.getByRole('textbox', { name: 'Nombre de luna' });
    expect(input).toHaveFocus();
    expect(input).toHaveValue('luna');
    expect(screen.queryByText('Escribe un nombre.')).not.toBeInTheDocument();

    const callsBeforePaste = harness.decodeImage.mock.calls.length;
    let pasteEvent!: Event;
    act(() => {
      pasteEvent = dispatchPaste(
        input,
        createClipboardData([
          {
            kind: 'file',
            type: 'image/png',
            file: makeFile('no-importar.png', 'image/png'),
          },
        ]),
      );
    });
    expect(pasteEvent.defaultPrevented).toBe(false);
    expect(harness.decodeImage).toHaveBeenCalledTimes(callsBeforePaste);

    fireEvent.change(input, { target: { value: 'Luna Nueva' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(harness.store.getState().characters[characterId]?.name).toBe(
      'Luna Nueva',
    );
    expect(
      screen.getByRole('heading', { level: 4, name: 'Luna Nueva' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Luna Nueva' })).toHaveFocus();

    fireEvent.click(
      within(cardFor('Luna Nueva')).getByRole('button', {
        name: 'Luna Nueva',
      }),
    );
    fireEvent.change(
      screen.getByRole('textbox', { name: 'Nombre de Luna Nueva' }),
      {
        target: { value: 'Temporal' },
      },
    );
    fireEvent.keyDown(
      screen.getByRole('textbox', { name: 'Nombre de Luna Nueva' }),
      { key: 'Escape' },
    );
    expect(harness.store.getState().characters[characterId]?.name).toBe(
      'Luna Nueva',
    );
    expect(
      screen.getByRole('heading', { level: 4, name: 'Luna Nueva' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Luna Nueva' })).toHaveFocus();

    fireEvent.click(
      within(cardFor('Luna Nueva')).getByRole('button', {
        name: 'Luna Nueva',
      }),
    );
    const blurInput = screen.getByRole('textbox', {
      name: 'Nombre de Luna Nueva',
    });
    fireEvent.change(blurInput, { target: { value: 'Mía' } });
    fireEvent.blur(blurInput);
    expect(harness.store.getState().characters[characterId]?.name).toBe('Mía');
    expect(
      screen.getByRole('heading', { level: 4, name: 'Mía' }),
    ).toBeInTheDocument();
  });

  it('shows inline name issues, keeps invalid edits repairable and clears them after fixing', async () => {
    const harness = createAppHarness();
    renderApp(harness);

    fireEvent.change(getImportInput(), {
      target: { files: [makeFile('luna.jpg')] },
    });
    await screen.findByRole('heading', { level: 4, name: 'luna' });
    const characterId = harness.store.getState().slots[0]!;

    fireEvent.click(
      within(cardFor('luna')).getByRole('button', { name: 'luna' }),
    );
    const input = screen.getByRole('textbox', { name: 'Nombre de luna' });
    fireEvent.change(input, { target: { value: '   ' } });
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByText('Escribe un nombre.')).toBeInTheDocument();
    fireEvent.blur(input);

    expect(harness.store.getState().characters[characterId]?.name).toBe('   ');
    expect(screen.getByText('Escribe un nombre.')).toBeInTheDocument();
    expect(screen.getByText('Hay 1 nombre por corregir.')).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 4, name: 'Sin nombre' }),
    ).toBeInTheDocument();

    fireEvent.click(
      within(cardFor('Sin nombre')).getByRole('button', { name: 'Sin nombre' }),
    );
    const longNameInput = screen.getByRole('textbox', {
      name: 'Nombre de Sin nombre',
    });
    const longName = 'Alejandra Maximiliana de la Fuente';
    fireEvent.change(longNameInput, { target: { value: longName } });
    fireEvent.keyDown(longNameInput, { key: 'Enter' });
    expect(harness.store.getState().characters[characterId]?.name).toBe(
      longName,
    );
    expect(
      screen.getByText('El nombre es muy largo. Prueba uno más corto.'),
    ).toBeInTheDocument();

    fireEvent.click(
      within(cardFor(longName)).getByRole('button', { name: longName }),
    );
    const symbolInput = screen.getByRole('textbox', {
      name: `Nombre de ${longName}`,
    });
    fireEvent.change(symbolInput, { target: { value: 'Ana 😀' } });
    fireEvent.keyDown(symbolInput, { key: 'Enter' });
    expect(
      screen.getByText('Este símbolo no se puede imprimir: 😀. Prueba otro.'),
    ).toBeInTheDocument();

    fireEvent.click(
      within(cardFor('Ana 😀')).getByRole('button', { name: 'Ana 😀' }),
    );
    const repairedInput = screen.getByRole('textbox', {
      name: 'Nombre de Ana 😀',
    });
    fireEvent.change(repairedInput, { target: { value: 'Luna' } });
    fireEvent.keyDown(repairedInput, { key: 'Enter' });
    expect(harness.store.getState().characters[characterId]?.name).toBe('Luna');
    expect(screen.queryByText(/por corregir/)).not.toBeInTheDocument();
    expect(
      screen.queryByText(
        /^Este símbolo|^El nombre es muy largo|^Escribe un nombre/,
      ),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 4, name: 'Luna' }),
    ).toBeInTheDocument();
  });

  it('opens the active character in the editor from its portrait and accessible card menu', async () => {
    const harness = createAppHarness();
    renderApp(harness);

    fireEvent.change(getImportInput(), {
      target: { files: [makeFile('luna.jpg'), makeFile('sol.jpg')] },
    });
    await screen.findByRole('heading', { level: 4, name: 'luna' });
    const solId = harness.store.getState().slots[1]!;

    const menuTrigger = screen.getByRole('button', { name: 'Acciones de sol' });
    menuTrigger.focus();
    fireEvent.keyDown(menuTrigger, { key: 'ArrowDown' });
    expect(
      screen.getByRole('menuitem', { name: 'Editar personaje' }),
    ).toHaveFocus();
    expect(
      screen.getAllByRole('menuitem').map((item) => item.textContent),
    ).toEqual([
      'Editar personaje',
      'Cambiar imagen',
      'Quitar de la lámina',
      'Eliminar de la biblioteca',
    ]);
    fireEvent.keyDown(
      screen.getByRole('menuitem', { name: 'Editar personaje' }),
      {
        key: 'Escape',
      },
    );
    expect(
      screen.queryByRole('menu', { name: 'Acciones de sol' }),
    ).not.toBeInTheDocument();
    expect(menuTrigger).toHaveFocus();

    fireEvent.click(
      within(cardFor('sol')).getByRole('button', {
        name: 'Abrir sol en Editar',
      }),
    );
    await waitFor(() =>
      expect(
        screen.getByRole('heading', { level: 2, name: 'Editar' }),
      ).toHaveFocus(),
    );
    expect(harness.store.getState().activeCharacterId).toBe(solId);
    expect(screen.getByLabelText('Nombre completo')).toHaveValue('sol');

    fireEvent.click(screen.getByRole('button', { name: 'Personajes' }));
    await screen.findByRole('heading', { level: 2, name: 'Tus personajes' });
    chooseCardMenuItem('luna', 'Editar personaje');
    await waitFor(() =>
      expect(
        screen.getByRole('heading', { level: 2, name: 'Editar' }),
      ).toHaveFocus(),
    );
    expect(harness.store.getState().activeCharacterId).toBe(
      harness.store.getState().slots[0]!,
    );
  });

  it('returns an extra to an open slot with its identity and framing retained', async () => {
    const harness = createAppHarness();
    renderApp(harness);
    const names = Array.from(
      { length: 25 },
      (_, index) => `p${String(index + 1).padStart(2, '0')}`,
    );

    fireEvent.change(getImportInput(), {
      target: { files: names.map((name) => makeFile(`${name}.jpg`)) },
    });
    await screen.findByText('Añadiste 25 personajes. Ya tienes 24 de 24.');
    const state = harness.store.getState();
    const extraId = Object.keys(state.characters)[24]!;
    const firstId = state.slots[0]!;

    act(() => {
      harness.store.getState().setCharacterName(extraId, 'Mía');
      harness.store
        .getState()
        .setCharacterFraming(extraId, { x: 0.25, y: 0.75 }, 2);
      harness.store
        .getState()
        .setCharacterFraming(firstId, { x: 0.6, y: 0.4 }, 1.5);
    });
    expect(isExtraCharacter('Mía')).toBe(true);

    removeFromBoard('p01');
    expect(isExtraCharacter('p01')).toBe(true);
    addExtraToBoard('Mía');
    expect(slotPositionFor('Mía')).toBe(1);
    const updated = harness.store.getState();
    expect(updated.characters[extraId]).toMatchObject({
      id: extraId,
      name: 'Mía',
      focalPoint: { x: 0.25, y: 0.75 },
      zoom: 2,
    });
    expect(updated.characters[firstId]).toMatchObject({
      id: firstId,
      name: 'p01',
      zoom: 1.5,
    });
    expect(isExtraCharacter('p01')).toBe(true);

    chooseCardMenuItem('Mía', 'Editar personaje');
    await screen.findByRole('heading', { level: 2, name: 'Editar' });
    expect(screen.getByLabelText('Nombre completo')).toHaveValue('Mía');
    expect(screen.getByLabelText('Zoom')).toHaveValue('2');
  });

  it('confirms deletion of an extra only after asking and keeps focus in the extra menu', async () => {
    const harness = createAppHarness();
    renderApp(harness);
    const names = Array.from(
      { length: 25 },
      (_, index) => `p${String(index + 1).padStart(2, '0')}`,
    );

    fireEvent.change(getImportInput(), {
      target: { files: names.map((name) => makeFile(`${name}.jpg`)) },
    });
    await screen.findByText('Añadiste 25 personajes. Ya tienes 24 de 24.');
    expect(isExtraCharacter('p25')).toBe(true);
    chooseCardMenuItem('p25', 'Eliminar de la biblioteca');
    expect(
      screen.getByRole('alertdialog', { name: '¿Eliminar a p25?' }),
    ).toBeInTheDocument();
    expect(
      within(
        screen.getByRole('alertdialog', { name: '¿Eliminar a p25?' }),
      ).getByText(
        'Se quitará de la biblioteca. Esta acción no se puede deshacer.',
      ),
    ).toBeVisible();
    const cancelButton = within(
      screen.getByRole('alertdialog', { name: '¿Eliminar a p25?' }),
    ).getByRole('button', { name: 'Cancelar' });
    expect(cancelButton).toHaveFocus();
    fireEvent.click(cancelButton);
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(isExtraCharacter('p25')).toBe(true);
    expect(
      screen.getByRole('heading', { level: 3, name: 'Imágenes extra (1)' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Acciones de p25' }),
    ).toHaveFocus();
  });
});

describe('Gallery keyboard focus', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('moves focus to a neighbor card after confirming removal of an extra card', async () => {
    const harness = createAppHarness();
    renderApp(harness);

    fireEvent.change(getImportInput(), {
      target: { files: [makeFile('uno.jpg'), makeFile('dos.jpg')] },
    });
    await screen.findByRole('heading', { level: 4, name: 'uno' });
    removeFromBoard('uno');

    chooseCardMenuItem('uno', 'Eliminar de la biblioteca');
    const dialog = screen.getByRole('alertdialog');
    expect(
      within(dialog).getByRole('button', { name: 'Cancelar' }),
    ).toHaveFocus();
    confirmRemovalDialog('uno');

    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Acciones de dos' }),
      ).toHaveFocus(),
    );
  });

  it('moves focus to the gallery heading after removing the last card', async () => {
    const harness = createAppHarness();
    renderApp(harness);

    fireEvent.change(getImportInput(), {
      target: { files: [makeFile('uno.jpg')] },
    });
    await screen.findByRole('heading', { level: 4, name: 'uno' });
    chooseCardMenuItem('uno', 'Eliminar de la biblioteca');
    confirmRemovalDialog('uno');

    await waitFor(() =>
      expect(
        screen.getByRole('heading', { level: 2, name: 'Crea tu lámina' }),
      ).toHaveFocus(),
    );
  });

  it('keeps a stable focus target while a replacement is pending', async () => {
    const harness = createAppHarness();
    renderApp(harness);

    fireEvent.change(getImportInput(), {
      target: { files: [makeFile('original.jpg')] },
    });
    await screen.findByRole('heading', { level: 4, name: 'original' });

    const pending = createDeferred<DecodedImage>();
    harness.decodeImage.mockImplementationOnce(() => pending.promise);

    const replaceInput = screen.getByLabelText('Cambiar imagen de original');
    replaceInput.focus();
    fireEvent.change(replaceInput, {
      target: { files: [makeFile('nueva.jpg')] },
    });

    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Acciones de original' }),
      ).toHaveFocus(),
    );

    await act(async () => {
      pending.resolve(decodedImage());
      await pending.promise;
    });
  });
});
