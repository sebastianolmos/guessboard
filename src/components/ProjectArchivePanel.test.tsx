import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import JSZip from 'jszip';
import { describe, expect, it, vi } from 'vitest';
import { downloadBlob } from '../browser/downloadFile';
import { UnsupportedImageFormatError } from '../browser/imageDecoder';
import {
  createProjectArchive,
  parseProjectArchive,
} from '../browser/projectArchive';
import { createMainSlots, type ImageRecord } from '../domain/session';
import type { SessionDraftSource } from '../domain/sessionDraft';
import { SessionProvider } from '../session/SessionProvider';
import {
  createSessionStore,
  type SessionDependencies,
} from '../session/sessionStore';
import { ProjectArchivePanel } from './ProjectArchivePanel';

vi.mock('../browser/downloadFile', () => ({
  downloadBlob: vi.fn(),
}));

const mockedDownloadBlob = vi.mocked(downloadBlob);

const FIXTURES = {
  a: { format: 'jpeg' as const, width: 1200, height: 800 },
  b: { format: 'png' as const, width: 800, height: 600 },
};

function createHarness() {
  const counters = new Map<string, number>();
  let nextThumbnail = 0;
  const revokedUrls: string[] = [];
  const decodeImage = vi.fn<SessionDependencies['decodeImage']>(
    async (blob) => {
      const text = await blob.text();
      const key = text.replace(/^img-/, '');
      const fixture = FIXTURES[key as keyof typeof FIXTURES];

      if (!fixture) {
        throw new UnsupportedImageFormatError();
      }

      return {
        ...fixture,
        thumbnail: new Blob([`thumb-${key}`], { type: 'image/jpeg' }),
      };
    },
  );
  const store = createSessionStore({
    decodeImage,
    createThumbnailUrl: () => `blob:thumbnail-${(nextThumbnail += 1)}`,
    revokeThumbnailUrl: (url) => {
      revokedUrls.push(url);
    },
    createId: (prefix) => {
      const next = (counters.get(prefix) ?? 0) + 1;
      counters.set(prefix, next);
      return `${prefix}-${next}`;
    },
    draftStorage: null,
  });

  return { store, revokedUrls };
}

function makeImportFile(key: 'a' | 'b'): File {
  return new File([`img-${key}`], `${key}.jpg`, { type: 'image/jpeg' });
}

function makeArchiveSource(): SessionDraftSource {
  const slots = createMainSlots();
  slots[3] = 'character-1';
  const images: Record<string, ImageRecord> = {
    'image-1': {
      id: 'image-1',
      fileName: 'b.png',
      format: 'png',
      width: 800,
      height: 600,
      original: new Blob(['img-b'], { type: 'image/png' }),
      thumbnail: new Blob(['thumb-b'], { type: 'image/jpeg' }),
      thumbnailUrl: 'blob:unused',
    },
  };

  return {
    images,
    characters: {
      'character-1': {
        id: 'character-1',
        imageId: 'image-1',
        name: 'Ana',
        focalPoint: { x: 0.4, y: 0.6 },
        zoom: 1.5,
      },
    },
    slots,
    activeView: 'editor',
    activeCharacterId: 'character-1',
    visibleSide: 'blue',
    includeCutMarks: false,
    includeTitleBar: true,
    colorGridLines: true,
    sheetTitle: 'Otro proyecto',
  };
}

function fileInput(): HTMLInputElement {
  return screen.getByLabelText(
    'Elegir archivo de proyecto',
  ) as HTMLInputElement;
}

function openProjectMenu(): HTMLElement {
  fireEvent.click(screen.getByRole('button', { name: 'Proyecto' }));

  return screen.getByRole('menu', { name: 'Proyecto' });
}

describe('ProjectArchivePanel', () => {
  it('saves a named project and confirms, validates, cancels and replaces when opening', async () => {
    mockedDownloadBlob.mockClear();
    const harness = createHarness();
    render(
      <SessionProvider store={harness.store}>
        <ProjectArchivePanel />
      </SessionProvider>,
    );

    expect(fileInput()).toHaveAttribute('tabindex', '-1');

    const initialMenu = openProjectMenu();
    expect(
      within(initialMenu).getByRole('menuitem', { name: 'Guardar proyecto' }),
    ).toBeDisabled();
    expect(
      within(initialMenu).getByText(
        'Añade alguna imagen para guardar un proyecto.',
      ),
    ).toBeInTheDocument();
    expect(
      within(initialMenu).getByText(
        'Puedes continuar en este navegador. Guarda una copia del proyecto para conservarlo.',
      ),
    ).toBeInTheDocument();
    fireEvent.click(
      within(initialMenu).getByRole('menuitem', { name: 'Ayuda' }),
    );
    const helpDialog = screen.getByRole('dialog', { name: 'Ayuda' });
    expect(
      within(helpDialog).getByText(
        /El borrador temporal vive en este navegador/,
      ),
    ).toBeInTheDocument();
    expect(
      within(helpDialog).getByText(
        /proyectos con tema se guardan como versión 2/,
      ),
    ).toBeInTheDocument();
    fireEvent.click(within(helpDialog).getByRole('button', { name: 'Cerrar' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Proyecto' })).toHaveFocus(),
    );

    await act(async () => {
      await harness.store.getState().importFiles([makeImportFile('a')]);
    });
    await act(async () => {
      harness.store.getState().selectCharacter('character-1');
      harness.store.getState().setCharacterName('character-1', 'José Peña');
      harness.store.getState().setSheetTitle('Actual');
    });

    const menu = openProjectMenu();
    fireEvent.click(
      within(menu).getByRole('menuitem', { name: 'Guardar proyecto' }),
    );
    const saveDialog = screen.getByRole('dialog', { name: 'Guardar proyecto' });
    const nameInput = within(saveDialog).getByLabelText('Nombre del proyecto');
    expect(nameInput).toHaveValue('guessboard');
    expect(
      within(saveDialog).getByText('guessboard.guessboard'),
    ).toBeInTheDocument();
    expect(nameInput).toHaveFocus();

    fireEvent.change(nameInput, { target: { value: 'Mi proyecto' } });
    expect(
      within(saveDialog).getByText('Mi proyecto.guessboard'),
    ).toBeInTheDocument();

    fireEvent.click(
      within(saveDialog).getByRole('button', { name: 'Guardar proyecto' }),
    );

    expect(
      await screen.findByText(
        'Proyecto guardado como «Mi proyecto.guessboard».',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Proyecto' })).toHaveFocus(),
    );
    expect(mockedDownloadBlob).toHaveBeenCalledTimes(1);
    const [savedBlob, savedFilename] = mockedDownloadBlob.mock.calls[0]!;
    expect(savedFilename).toBe('Mi proyecto.guessboard');
    const savedArchive = await parseProjectArchive(savedBlob);
    expect(savedArchive.ok).toBe(true);

    if (savedArchive.ok) {
      expect(savedArchive.archive.manifest.name).toBe('Mi proyecto');
      expect(savedArchive.archive.manifest.version).toBe(2);
      expect(savedArchive.archive.manifest.theme).toEqual({
        id: 'mystery',
        revision: 1,
      });
      expect(savedArchive.archive.manifest.sheetTitle).toBe('Actual');
      expect(
        savedArchive.archive.manifest.characters['character-1']!.name,
      ).toBe('José Peña');
    }

    const beforeInvalidImages = harness.store.getState().images;
    fireEvent.change(fileInput(), {
      target: { files: [new File(['not a zip'], 'roto.guessboard')] },
    });

    const confirmDialog = screen.getByRole('alertdialog', {
      name: 'Confirmar apertura de proyecto',
    });
    expect(confirmDialog).toHaveTextContent('roto.guessboard');
    expect(
      within(confirmDialog).getByRole('button', { name: 'Cancelar' }),
    ).toHaveFocus();
    fireEvent.click(
      within(confirmDialog).getByRole('button', { name: 'Cancelar' }),
    );
    expect(
      screen.getByText(
        'Apertura de proyecto cancelada. La sesión actual no ha cambiado.',
      ),
    ).toBeInTheDocument();
    expect(harness.store.getState().images).toBe(beforeInvalidImages);
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Proyecto' })).toHaveFocus(),
    );

    fireEvent.change(fileInput(), {
      target: { files: [new File(['not a zip'], 'roto.guessboard')] },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Abrir y reemplazar' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      /no es un proyecto de GuessBoard válido/i,
    );
    expect(
      screen.getByRole('alertdialog', {
        name: 'Confirmar apertura de proyecto',
      }),
    ).toBeInTheDocument();
    expect(harness.store.getState().images).toBe(beforeInvalidImages);
    expect(harness.store.getState().sheetTitle).toBe('Actual');
    expect(harness.revokedUrls).toEqual([]);
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));

    const archiveBlob = await createProjectArchive(makeArchiveSource(), 'Otro');
    fireEvent.change(fileInput(), {
      target: {
        files: [new File([archiveBlob], 'otro.guessboard')],
      },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Abrir y reemplazar' }));

    expect(
      await screen.findByText('Proyecto «Otro» abierto.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    openProjectMenu();
    fireEvent.click(screen.getByRole('menuitem', { name: 'Guardar proyecto' }));
    expect(screen.getByLabelText('Nombre del proyecto')).toHaveValue('Otro');
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(harness.store.getState().sheetTitle).toBe('Otro proyecto');
    expect(harness.store.getState().activeView).toBe('editor');
    expect(harness.store.getState().characters['character-1']!.name).toBe(
      'Ana',
    );
    expect(harness.store.getState().images['image-1']!.fileName).toBe('b.png');
    expect(harness.revokedUrls).toHaveLength(1);
    harness.store.getState().close();
  });

  it('opens directly without confirmation when there is no active work and reports incompatible files', async () => {
    const harness = createHarness();
    render(
      <SessionProvider store={harness.store}>
        <ProjectArchivePanel />
      </SessionProvider>,
    );

    const archiveBlob = await createProjectArchive(makeArchiveSource(), 'Otro');
    fireEvent.change(fileInput(), {
      target: {
        files: [new File([archiveBlob], 'otro.guessboard')],
      },
    });

    expect(
      await screen.findByText('Proyecto «Otro» abierto.'),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('alertdialog', {
        name: 'Confirmar apertura de proyecto',
      }),
    ).not.toBeInTheDocument();
    expect(harness.store.getState().characters['character-1']!.name).toBe(
      'Ana',
    );

    const menu = openProjectMenu();
    expect(
      within(menu).getByRole('menuitem', { name: 'Guardar proyecto' }),
    ).toBeEnabled();
    fireEvent.keyDown(menu, { key: 'Escape' });
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Proyecto' })).toHaveFocus();

    const incompatibleZip = new JSZip();
    incompatibleZip.file(
      'manifest.json',
      JSON.stringify({ format: 'guessboard-project', version: 3 }),
    );
    const incompatibleBytes = await incompatibleZip.generateAsync({
      type: 'uint8array',
    });
    fireEvent.change(fileInput(), {
      target: {
        files: [new File([incompatibleBytes.slice()], 'futuro.guessboard')],
      },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Abrir y reemplazar' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      /versión o una plantilla incompatible/i,
    );
    expect(harness.store.getState().characters['character-1']!.name).toBe(
      'Ana',
    );
    harness.store.getState().close();
  });

  it('confirms before starting a new sheet and resets the session on confirmation', async () => {
    const harness = createHarness();
    render(
      <SessionProvider store={harness.store}>
        <ProjectArchivePanel />
      </SessionProvider>,
    );

    await act(async () => {
      await harness.store.getState().importFiles([makeImportFile('a')]);
    });
    expect(Object.keys(harness.store.getState().characters)).toHaveLength(1);

    const menu = openProjectMenu();
    fireEvent.click(
      within(menu).getByRole('menuitem', { name: 'Nueva lámina' }),
    );
    const confirmDialog = screen.getByRole('alertdialog', {
      name: '¿Empezar una lámina nueva?',
    });
    expect(
      within(confirmDialog).getByRole('button', { name: 'Cancelar' }),
    ).toHaveFocus();
    fireEvent.click(
      within(confirmDialog).getByRole('button', { name: 'Cancelar' }),
    );
    expect(Object.keys(harness.store.getState().characters)).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Proyecto' })).toHaveFocus();

    openProjectMenu();
    fireEvent.click(screen.getByRole('menuitem', { name: 'Nueva lámina' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    openProjectMenu();
    fireEvent.click(screen.getByRole('menuitem', { name: 'Nueva lámina' }));
    fireEvent.click(
      screen.getByRole('button', { name: 'Borrar borrador y empezar' }),
    );

    await waitFor(() => {
      expect(harness.store.getState().characters).toEqual({});
    });
    expect(harness.store.getState().activeView).toBe('gallery');
    expect(harness.store.getState().slots.filter(Boolean)).toHaveLength(0);
    harness.store.getState().close();
  });

  it('supports keyboard menu navigation and closes the menu with Escape', () => {
    const harness = createHarness();
    render(
      <SessionProvider store={harness.store}>
        <ProjectArchivePanel />
      </SessionProvider>,
    );
    const trigger = screen.getByRole('button', { name: 'Proyecto' });

    trigger.focus();
    fireEvent.keyDown(trigger, { key: 'ArrowDown' });
    const menu = screen.getByRole('menu', { name: 'Proyecto' });
    expect(
      within(menu).getByRole('menuitem', { name: 'Nueva lámina' }),
    ).toHaveFocus();

    fireEvent.keyDown(menu, { key: 'ArrowDown' });
    expect(
      within(menu).getByRole('menuitem', { name: 'Abrir proyecto' }),
    ).toHaveFocus();
    fireEvent.keyDown(menu, { key: 'End' });
    expect(within(menu).getByRole('menuitem', { name: 'Ayuda' })).toHaveFocus();
    fireEvent.keyDown(menu, { key: 'Escape' });
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
    harness.store.getState().close();
  });
});
