import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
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

describe('ProjectArchivePanel', () => {
  it('saves a named project and confirms, validates, cancels and replaces when opening', async () => {
    mockedDownloadBlob.mockClear();
    const harness = createHarness();
    render(
      <SessionProvider store={harness.store}>
        <ProjectArchivePanel />
      </SessionProvider>,
    );

    expect(
      screen.getByRole('button', { name: 'Guardar proyecto' }),
    ).toBeDisabled();
    expect(screen.getByText('guessboard.guessboard')).toBeInTheDocument();

    await act(async () => {
      await harness.store.getState().importFiles([makeImportFile('a')]);
    });
    await act(async () => {
      harness.store.getState().selectCharacter('character-1');
      harness.store.getState().setCharacterName('character-1', 'José Peña');
      harness.store.getState().setSheetTitle('Actual');
    });

    fireEvent.change(screen.getByLabelText('Nombre del proyecto'), {
      target: { value: 'Mi proyecto' },
    });
    expect(screen.getByText('Mi proyecto.guessboard')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Guardar proyecto' }));

    expect(
      await screen.findByText(
        'Proyecto guardado como «Mi proyecto.guessboard».',
      ),
    ).toBeInTheDocument();
    expect(mockedDownloadBlob).toHaveBeenCalledTimes(1);
    const [savedBlob, savedFilename] = mockedDownloadBlob.mock.calls[0]!;
    expect(savedFilename).toBe('Mi proyecto.guessboard');
    const savedArchive = await parseProjectArchive(savedBlob);
    expect(savedArchive.ok).toBe(true);

    if (savedArchive.ok) {
      expect(savedArchive.archive.manifest.name).toBe('Mi proyecto');
      expect(savedArchive.archive.manifest.sheetTitle).toBe('Actual');
      expect(
        savedArchive.archive.manifest.characters['character-1']!.name,
      ).toBe('José Peña');
    }

    const beforeInvalidImages = harness.store.getState().images;
    fireEvent.change(fileInput(), {
      target: { files: [new File(['not a zip'], 'roto.guessboard')] },
    });

    const confirmGroup = screen.getByRole('group', {
      name: 'Confirmar apertura de proyecto',
    });
    expect(confirmGroup).toHaveTextContent('roto.guessboard');
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(
      screen.getByText(
        'Apertura de proyecto cancelada. La sesión actual no ha cambiado.',
      ),
    ).toBeInTheDocument();
    expect(harness.store.getState().images).toBe(beforeInvalidImages);

    fireEvent.change(fileInput(), {
      target: { files: [new File(['not a zip'], 'roto.guessboard')] },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Abrir y reemplazar' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      /no es un proyecto de GuessBoard válido/i,
    );
    expect(harness.store.getState().images).toBe(beforeInvalidImages);
    expect(harness.store.getState().sheetTitle).toBe('Actual');
    expect(harness.revokedUrls).toEqual([]);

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
    expect(screen.getByLabelText('Nombre del proyecto')).toHaveValue('Otro');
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
      screen.queryByRole('group', { name: 'Confirmar apertura de proyecto' }),
    ).not.toBeInTheDocument();
    expect(harness.store.getState().characters['character-1']!.name).toBe(
      'Ana',
    );

    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: 'Guardar proyecto' }),
      ).toBeEnabled();
    });

    const incompatibleZip = new JSZip();
    incompatibleZip.file(
      'manifest.json',
      JSON.stringify({ format: 'guessboard-project', version: 2 }),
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
});
