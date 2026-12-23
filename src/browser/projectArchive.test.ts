import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_PROJECT_ARCHIVE_LIMITS,
  PROJECT_ARCHIVE_FORMAT,
  PROJECT_ARCHIVE_VERSION,
  PROJECT_MANIFEST_PATH,
  validateProjectManifest,
  type ProjectManifest,
} from '../domain/projectManifest';
import {
  createMainSlots,
  type CharacterRecord,
  type ImageRecord,
} from '../domain/session';
import type { SessionDraftSource } from '../domain/sessionDraft';
import { GUESSBOARD_TEMPLATE } from '../domain/template';
import { createProjectArchive, parseProjectArchive } from './projectArchive';

function makeSource(): SessionDraftSource {
  const slots = createMainSlots();
  slots[0] = 'character-2';
  slots[4] = 'character-1';

  const images: Record<string, ImageRecord> = {
    'image-1': {
      id: 'image-1',
      fileName: 'foto.jpg',
      format: 'jpeg',
      width: 1200,
      height: 800,
      original: new Blob(['original-jpeg-bytes'], { type: 'image/jpeg' }),
      thumbnail: new Blob(['thumbnail-1'], { type: 'image/jpeg' }),
      thumbnailUrl: 'blob:thumbnail-1',
    },
    'image-2': {
      id: 'image-2',
      fileName: 'mapa.png',
      format: 'png',
      width: 640,
      height: 480,
      original: new Blob(['original-png-bytes'], { type: 'image/png' }),
      thumbnail: new Blob(['thumbnail-2'], { type: 'image/png' }),
      thumbnailUrl: 'blob:thumbnail-2',
    },
  };
  const characters: Record<string, CharacterRecord> = {
    'character-1': {
      id: 'character-1',
      imageId: 'image-1',
      name: 'José Peña',
      focalPoint: { x: 0.25, y: 0.75 },
      zoom: 1.8,
    },
    'character-2': {
      id: 'character-2',
      imageId: 'image-2',
      name: 'Ana',
      focalPoint: { x: 0.5, y: 0.5 },
      zoom: 1,
    },
  };

  return {
    images,
    characters,
    slots,
    activeView: 'sheet',
    activeCharacterId: 'character-1',
    visibleSide: 'red',
    includeCutMarks: true,
    includeTitleBar: false,
    colorGridLines: false,
    sheetTitle: 'Mundo de José',
  };
}

async function blobBytes(blob: Blob): Promise<Uint8Array> {
  return new Uint8Array(await blob.arrayBuffer());
}

async function makeZipBlob(
  files: Record<string, string | Uint8Array>,
): Promise<Blob> {
  const zip = new JSZip();

  for (const [path, content] of Object.entries(files)) {
    zip.file(path, content);
  }

  const bytes = await zip.generateAsync({ type: 'uint8array' });
  return new Blob([bytes.slice()], { type: 'application/zip' });
}

async function makeValidManifest(): Promise<ProjectManifest> {
  const source = makeSource();
  const blob = await createProjectArchive(source, 'Animales', 1234);
  const parsed = await parseProjectArchive(blob);

  if (!parsed.ok) {
    throw new Error(`Expected valid archive, got ${parsed.error}.`);
  }

  return parsed.archive.manifest;
}

describe('local project archives', () => {
  it('builds a versioned ZIP and parses back exact metadata and original bytes', async () => {
    const source = makeSource();
    const archiveBlob = await createProjectArchive(source, 'Animales', 1234);
    const zip = await JSZip.loadAsync(await blobBytes(archiveBlob));

    expect(Object.keys(zip.files).sort()).toEqual([
      'images/image-1.jpg',
      'images/image-2.png',
      'manifest.json',
    ]);

    const manifestText = await zip.file(PROJECT_MANIFEST_PATH)!.async('string');
    const rawManifest = JSON.parse(manifestText) as ProjectManifest;
    expect(rawManifest.format).toBe(PROJECT_ARCHIVE_FORMAT);
    expect(rawManifest.version).toBe(PROJECT_ARCHIVE_VERSION);
    expect(rawManifest.name).toBe('Animales');
    expect(rawManifest.savedAt).toBe(1234);
    expect(rawManifest.template).toEqual({
      id: GUESSBOARD_TEMPLATE.id,
      revision: GUESSBOARD_TEMPLATE.revision,
    });
    expect(rawManifest.images['image-1']!.path).toBe('images/image-1.jpg');
    expect(rawManifest.images['image-2']!.path).toBe('images/image-2.png');
    expect(JSON.stringify(rawManifest)).not.toContain('thumbnail');
    expect(JSON.stringify(rawManifest)).not.toContain('thumbnailUrl');

    const parsed = await parseProjectArchive(archiveBlob);

    expect(parsed.ok).toBe(true);

    if (!parsed.ok) {
      return;
    }

    expect(parsed.archive.manifest).toEqual(rawManifest);
    expect(validateProjectManifest(rawManifest)).toEqual({
      ok: true,
      manifest: rawManifest,
    });
    expect(Object.keys(parsed.archive.images)).toEqual(['image-1', 'image-2']);
    expect(await parsed.archive.images['image-1']!.text()).toBe(
      'original-jpeg-bytes',
    );
    expect(await parsed.archive.images['image-2']!.text()).toBe(
      'original-png-bytes',
    );
    expect(parsed.archive.images['image-1']!.type).toBe('image/jpeg');
    expect(parsed.archive.images['image-2']!.type).toBe('image/png');
  });

  it('rejects non-ZIP, malformed and structurally invalid archives', async () => {
    const manifest = await makeValidManifest();
    const bytes = new Uint8Array([1, 2, 3, 4]);

    expect(await parseProjectArchive(new Blob(['not a zip']))).toEqual({
      ok: false,
      error: 'malformed',
    });

    expect(
      await parseProjectArchive(await makeZipBlob({ 'other.txt': 'hello' })),
    ).toEqual({ ok: false, error: 'malformed' });

    expect(
      await parseProjectArchive(
        await makeZipBlob({ [PROJECT_MANIFEST_PATH]: '{not json' }),
      ),
    ).toEqual({ ok: false, error: 'malformed' });

    expect(
      await parseProjectArchive(
        await makeZipBlob({
          [PROJECT_MANIFEST_PATH]: JSON.stringify({ ...manifest, extra: 1 }),
        }),
      ),
    ).toEqual({ ok: false, error: 'malformed' });

    expect(
      await parseProjectArchive(
        await makeZipBlob({
          [PROJECT_MANIFEST_PATH]: JSON.stringify(manifest),
          'images/image-1.jpg': bytes,
        }),
      ),
    ).toEqual({ ok: false, error: 'malformed' });

    expect(
      await parseProjectArchive(
        await makeZipBlob({
          [PROJECT_MANIFEST_PATH]: JSON.stringify(manifest),
          'images/image-1.jpg': bytes,
          'images/image-2.png': bytes,
          'images/extra.jpg': bytes,
        }),
      ),
    ).toEqual({ ok: false, error: 'malformed' });

    const unsafeZip = new JSZip();
    unsafeZip.file(PROJECT_MANIFEST_PATH, JSON.stringify(manifest));
    unsafeZip.file('images/image-1.jpg', bytes);
    unsafeZip.file('images/image-2.png', bytes);
    unsafeZip.file('../escape.txt', 'oops');
    const unsafeBytes = await unsafeZip.generateAsync({ type: 'uint8array' });

    expect(
      await parseProjectArchive(
        new Blob([unsafeBytes.slice()], { type: 'application/zip' }),
      ),
    ).toEqual({ ok: false, error: 'malformed' });
  });

  it('rejects incompatible versions and templates', async () => {
    const manifest = await makeValidManifest();

    expect(
      await parseProjectArchive(
        await makeZipBlob({
          [PROJECT_MANIFEST_PATH]: JSON.stringify({ ...manifest, version: 2 }),
        }),
      ),
    ).toEqual({ ok: false, error: 'incompatible' });

    expect(
      await parseProjectArchive(
        await makeZipBlob({
          [PROJECT_MANIFEST_PATH]: JSON.stringify({
            ...manifest,
            template: { id: 'other-template', revision: 1 },
          }),
        }),
      ),
    ).toEqual({ ok: false, error: 'incompatible' });

    expect(
      await parseProjectArchive(
        await makeZipBlob({
          [PROJECT_MANIFEST_PATH]: JSON.stringify({
            ...manifest,
            template: { id: GUESSBOARD_TEMPLATE.id, revision: 99 },
          }),
        }),
      ),
    ).toEqual({ ok: false, error: 'incompatible' });
  });

  it('enforces archive, manifest, uncompressed and image-count limits', async () => {
    const source = makeSource();
    const archiveBlob = await createProjectArchive(source, 'Animales', 1234);

    expect(
      await parseProjectArchive(archiveBlob, {
        ...DEFAULT_PROJECT_ARCHIVE_LIMITS,
        maxArchiveBytes: 10,
      }),
    ).toEqual({ ok: false, error: 'oversized' });

    expect(
      await parseProjectArchive(archiveBlob, {
        ...DEFAULT_PROJECT_ARCHIVE_LIMITS,
        maxManifestBytes: 10,
      }),
    ).toEqual({ ok: false, error: 'oversized' });

    expect(
      await parseProjectArchive(archiveBlob, {
        ...DEFAULT_PROJECT_ARCHIVE_LIMITS,
        maxUncompressedBytes: 10,
      }),
    ).toEqual({ ok: false, error: 'oversized' });

    expect(
      await parseProjectArchive(archiveBlob, {
        ...DEFAULT_PROJECT_ARCHIVE_LIMITS,
        maxImages: 1,
      }),
    ).toEqual({ ok: false, error: 'oversized' });
  });
});
