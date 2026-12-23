import { describe, expect, it } from 'vitest';
import {
  FROZEN_INVALID_PROJECT_MANIFESTS_V1,
  FROZEN_PROJECT_MANIFEST_V1,
  cloneFixture,
} from '../../tests/fixtures/persistence';
import {
  DEFAULT_PROJECT_ARCHIVE_LIMITS,
  PROJECT_ARCHIVE_FORMAT,
  PROJECT_ARCHIVE_LEGACY_VERSION,
  PROJECT_ARCHIVE_VERSION,
  getProjectArchiveErrorMessage,
  getProjectArchiveFilename,
  normalizeProjectName,
  validateProjectManifest,
  validateProjectManifestV1,
  validateProjectManifestV2,
  type ProjectManifest,
} from './projectManifest';
import { createMainSlots } from './session';
import { GUESSBOARD_TEMPLATE } from './template';

function makeManifest(): ProjectManifest {
  const slots = createMainSlots();
  slots[2] = 'character-1';

  return {
    format: PROJECT_ARCHIVE_FORMAT,
    version: PROJECT_ARCHIVE_VERSION,
    theme: { id: 'mystery', revision: 1 },
    name: 'Animales de José',
    savedAt: 1234,
    template: {
      id: GUESSBOARD_TEMPLATE.id,
      revision: GUESSBOARD_TEMPLATE.revision,
    },
    images: {
      'image-1': {
        id: 'image-1',
        fileName: 'foto.jpg',
        format: 'jpeg',
        width: 1200,
        height: 800,
        path: 'images/image-1.jpg',
      },
      'image-2': {
        id: 'image-2',
        fileName: 'mapa.png',
        format: 'png',
        width: 640,
        height: 480,
        path: 'images/image-2.png',
      },
    },
    characters: {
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
    },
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

describe('project manifest', () => {
  it('validates and copies a complete versioned manifest in order', () => {
    const manifest = makeManifest();
    const result = validateProjectManifest(manifest);

    expect(result.ok).toBe(true);

    if (!result.ok) {
      return;
    }

    expect(result.manifest).toEqual(manifest);
    expect(result.manifest).not.toBe(manifest);
    expect(result.manifest.slots).not.toBe(manifest.slots);
    expect(result.manifest.images['image-1']).not.toBe(
      manifest.images['image-1'],
    );
    expect(result.manifest.characters['character-1']!.focalPoint).not.toBe(
      manifest.characters['character-1']!.focalPoint,
    );
    expect(Object.keys(result.manifest.images)).toEqual(['image-1', 'image-2']);
    expect(Object.keys(result.manifest.characters)).toEqual([
      'character-1',
      'character-2',
    ]);
  });

  it('rejects malformed manifests and broken references', () => {
    const manifest = makeManifest();
    const cases: unknown[] = [
      null,
      'manifest',
      [],
      { ...manifest, format: 'other' },
      { ...manifest, version: '1' },
      { ...manifest, extra: true },
      { ...manifest, name: '' },
      { ...manifest, savedAt: Number.POSITIVE_INFINITY },
      { ...manifest, template: { id: '', revision: 1 } },
      { ...manifest, activeView: 'unknown' },
      { ...manifest, visibleSide: 'green' },
      { ...manifest, includeCutMarks: 'yes' },
      { ...manifest, sheetTitle: 42 },
      { ...manifest, slots: manifest.slots.slice(0, 3) },
    ];

    for (const value of cases) {
      expect(validateProjectManifest(value)).toEqual({
        ok: false,
        error: 'malformed',
      });
    }

    expect(
      validateProjectManifest({
        ...manifest,
        images: {
          ...manifest.images,
          'image-1': { ...manifest.images['image-1']!, id: 'other-id' },
        },
      }),
    ).toEqual({ ok: false, error: 'malformed' });

    expect(
      validateProjectManifest({
        ...manifest,
        images: {
          ...manifest.images,
          'image-1': { ...manifest.images['image-1']!, width: 0 },
        },
      }),
    ).toEqual({ ok: false, error: 'malformed' });

    expect(
      validateProjectManifest({
        ...manifest,
        images: {
          ...manifest.images,
          'image-1': {
            ...manifest.images['image-1']!,
            format: 'png',
          },
        },
      }),
    ).toEqual({ ok: false, error: 'malformed' });

    expect(
      validateProjectManifest({
        ...manifest,
        images: {
          ...manifest.images,
          'image-2': {
            ...manifest.images['image-2']!,
            path: 'images/other.jpg',
          },
        },
      }),
    ).toEqual({ ok: false, error: 'malformed' });

    expect(
      validateProjectManifest({
        ...manifest,
        images: {
          ...manifest.images,
          'image-2': {
            ...manifest.images['image-2']!,
            path: manifest.images['image-1']!.path,
          },
        },
      }),
    ).toEqual({ ok: false, error: 'malformed' });

    expect(
      validateProjectManifest({
        ...manifest,
        images: {
          ...manifest.images,
          'image-1': {
            ...manifest.images['image-1']!,
            path: '../images/image-1.jpg',
          },
        },
      }),
    ).toEqual({ ok: false, error: 'malformed' });

    const protoImages = Object.fromEntries([
      ...Object.entries(manifest.images),
      ['__proto__', { ...manifest.images['image-1']!, id: '__proto__' }],
    ]);
    expect(
      validateProjectManifest({ ...manifest, images: protoImages }),
    ).toEqual({ ok: false, error: 'malformed' });

    expect(
      validateProjectManifest({
        ...manifest,
        characters: {
          ...manifest.characters,
          'character-1': {
            ...manifest.characters['character-1']!,
            imageId: 'missing-image',
          },
        },
      }),
    ).toEqual({ ok: false, error: 'malformed' });

    expect(
      validateProjectManifest({
        ...manifest,
        characters: {
          ...manifest.characters,
          'character-1': {
            ...manifest.characters['character-1']!,
            focalPoint: { x: 1.5, y: 0.5 },
          },
        },
      }),
    ).toEqual({ ok: false, error: 'malformed' });

    expect(
      validateProjectManifest({
        ...manifest,
        characters: {
          ...manifest.characters,
          'character-1': {
            ...manifest.characters['character-1']!,
            zoom: 99,
          },
        },
      }),
    ).toEqual({ ok: false, error: 'malformed' });

    expect(
      validateProjectManifest({
        ...manifest,
        activeCharacterId: 'missing-character',
      }),
    ).toEqual({ ok: false, error: 'malformed' });

    expect(validateProjectManifest({ ...manifest, slots: [] })).toEqual({
      ok: false,
      error: 'malformed',
    });

    const duplicateSlots = [...manifest.slots];
    duplicateSlots[0] = 'character-1';
    expect(
      validateProjectManifest({ ...manifest, slots: duplicateSlots }),
    ).toEqual({ ok: false, error: 'malformed' });

    const missingSlot = [...manifest.slots];
    missingSlot[0] = 'missing-character';
    expect(
      validateProjectManifest({ ...manifest, slots: missingSlot }),
    ).toEqual({ ok: false, error: 'malformed' });

    expect(
      validateProjectManifest({
        ...manifest,
        images: {},
        characters: {},
        slots: createMainSlots(),
        activeCharacterId: null,
      }),
    ).toEqual({ ok: false, error: 'malformed' });
  });

  it('validates frozen version 1 manifests first and migrates them to Sin tema revision 1', () => {
    const source = cloneFixture(FROZEN_PROJECT_MANIFEST_V1);
    const legacy = validateProjectManifestV1(source);
    expect(legacy.ok).toBe(true);

    if (!legacy.ok) {
      return;
    }

    expect(legacy.manifest).toEqual(source);
    expect(legacy.manifest).not.toBe(source);
    expect(legacy.manifest.slots).not.toBe(source.slots);

    const result = validateProjectManifest(source);

    expect(result).toEqual({
      ok: true,
      manifest: {
        ...source,
        version: PROJECT_ARCHIVE_VERSION,
        theme: { id: 'none', revision: 1 },
      },
    });
    expect(FROZEN_PROJECT_MANIFEST_V1.version).toBe(
      PROJECT_ARCHIVE_LEGACY_VERSION,
    );
    expect('theme' in FROZEN_PROJECT_MANIFEST_V1).toBe(false);

    expect(
      validateProjectManifest(
        cloneFixture(FROZEN_INVALID_PROJECT_MANIFESTS_V1.corruptShape),
      ),
    ).toEqual({ ok: false, error: 'malformed' });
    expect(
      validateProjectManifest(
        cloneFixture(FROZEN_INVALID_PROJECT_MANIFESTS_V1.withTheme),
      ),
    ).toEqual({ ok: false, error: 'malformed' });
    expect(
      validateProjectManifest(
        cloneFixture(
          FROZEN_INVALID_PROJECT_MANIFESTS_V1.missingCharacterReference,
        ),
      ),
    ).toEqual({ ok: false, error: 'malformed' });
    expect(
      validateProjectManifest(
        cloneFixture(FROZEN_INVALID_PROJECT_MANIFESTS_V1.duplicateSlot),
      ),
    ).toEqual({ ok: false, error: 'malformed' });
    expect(
      validateProjectManifest(
        cloneFixture(FROZEN_INVALID_PROJECT_MANIFESTS_V1.badImagePath),
      ),
    ).toEqual({ ok: false, error: 'malformed' });
    expect(
      validateProjectManifest(
        cloneFixture(FROZEN_INVALID_PROJECT_MANIFESTS_V1.wrongVersion),
      ),
    ).toEqual({ ok: false, error: 'incompatible' });
  });

  it('validates strict version 2 manifests with every catalog theme and rejects unknown themes safely', () => {
    const manifest = makeManifest();

    for (const theme of [
      { id: 'mystery', revision: 1 },
      { id: 'explorers', revision: 1 },
      { id: 'stickers', revision: 1 },
      { id: 'galaxy', revision: 1 },
      { id: 'classic', revision: 1 },
      { id: 'none', revision: 1 },
    ] as const) {
      expect(validateProjectManifestV2({ ...manifest, theme }).ok).toBe(true);
    }

    for (const theme of [
      { id: 'unknown-theme', revision: 1 },
      { id: 'mystery', revision: 2 },
      { id: 'none', revision: 0 },
    ]) {
      expect(validateProjectManifest({ ...manifest, theme })).toEqual({
        ok: false,
        error: 'unsupported-theme',
      });
    }

    const withoutTheme = Object.fromEntries(
      Object.entries(manifest).filter(([key]) => key !== 'theme'),
    );
    for (const value of [
      withoutTheme,
      { ...manifest, theme: { id: 'mystery' } },
      { ...manifest, theme: { id: 'mystery', revision: '1' } },
      { ...manifest, theme: { id: 'mystery', revision: 1, extra: true } },
      { ...manifest, theme: { id: 7, revision: 1 } },
      { ...manifest, theme: null },
    ]) {
      expect(validateProjectManifest(value)).toEqual({
        ok: false,
        error: 'malformed',
      });
    }

    expect(
      validateProjectManifest({
        ...cloneFixture(FROZEN_PROJECT_MANIFEST_V1),
        theme: { id: 'none', revision: 1 },
      }),
    ).toEqual({ ok: false, error: 'malformed' });
  });

  it('classifies incompatible versions and templates separately', () => {
    const manifest = makeManifest();

    expect(validateProjectManifest({ ...manifest, version: 3 })).toEqual({
      ok: false,
      error: 'incompatible',
    });
    expect(validateProjectManifest({ ...manifest, version: 0 })).toEqual({
      ok: false,
      error: 'incompatible',
    });
    expect(
      validateProjectManifest({
        ...manifest,
        template: { id: 'other-template', revision: 1 },
      }),
    ).toEqual({ ok: false, error: 'incompatible' });
    expect(
      validateProjectManifest({
        ...manifest,
        template: { id: GUESSBOARD_TEMPLATE.id, revision: 99 },
      }),
    ).toEqual({ ok: false, error: 'incompatible' });
  });

  it('applies the configured image limit', () => {
    const manifest = makeManifest();

    expect(
      validateProjectManifest(manifest, {
        ...DEFAULT_PROJECT_ARCHIVE_LIMITS,
        maxImages: 1,
      }),
    ).toEqual({ ok: false, error: 'oversized' });
  });

  it('normalizes project names for safe local filenames', () => {
    expect(normalizeProjectName('  Mi proyecto  ')).toBe('Mi proyecto');
    expect(normalizeProjectName('Proyecto.GUESSBOARD')).toBe('Proyecto');
    expect(normalizeProjectName('José: Peña / 2026?')).toBe(
      'José- Peña - 2026-',
    );
    expect(normalizeProjectName('   ...   ')).toBe('guessboard');
    expect(normalizeProjectName('')).toBe('guessboard');
    expect(normalizeProjectName('a'.repeat(150))).toHaveLength(100);
    expect(getProjectArchiveFilename('Animales')).toBe('Animales.guessboard');
  });

  it('provides clear Spanish messages for every error code', () => {
    for (const code of [
      'malformed',
      'oversized',
      'incompatible',
      'unsupported-theme',
      'decode-failed',
      'write-failed',
      'empty',
    ] as const) {
      expect(getProjectArchiveErrorMessage(code)).not.toBe('');
    }
    expect(getProjectArchiveErrorMessage('cancelled')).toBe('');
    expect(getProjectArchiveErrorMessage('oversized')).toMatch(/256 MiB/);
    expect(getProjectArchiveErrorMessage('unsupported-theme')).toMatch(
      /no reconoce el tema del proyecto/,
    );
  });
});
