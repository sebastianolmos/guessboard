import type { ProjectManifestV1 } from '../../src/domain/projectManifest';
import type { SessionDraftSnapshotV1 } from '../../src/domain/sessionDraft';

function deepFreeze<T>(value: T): T {
  if (typeof value !== 'object' || value === null) {
    return value;
  }

  for (const child of Object.values(value as Record<string, unknown>)) {
    deepFreeze(child);
  }

  return Object.freeze(value);
}

const SLOTS_V1 = [
  'character-1',
  null,
  'character-2',
  null,
  null,
  null,
  null,
  null,
  null,
  null,
  null,
  null,
  null,
  null,
  null,
  null,
  null,
  null,
  null,
  null,
  null,
  null,
  null,
  null,
];

/**
 * Frozen version 1 project manifest captured from the legacy format without
 * any theme field. Keep this literal independent from the production writers.
 */
export const FROZEN_PROJECT_MANIFEST_V1: ProjectManifestV1 = deepFreeze({
  format: 'guessboard-project',
  version: 1,
  name: 'Animales de José',
  savedAt: 1700000000000,
  template: { id: 'guessboard-extra', revision: 1 },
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
    'character-extra': {
      id: 'character-extra',
      imageId: 'image-2',
      name: 'Extra sin casilla',
      focalPoint: { x: 0.4, y: 0.6 },
      zoom: 1.2,
    },
  },
  slots: SLOTS_V1,
  activeView: 'sheet',
  activeCharacterId: 'character-1',
  visibleSide: 'red',
  includeCutMarks: true,
  includeTitleBar: false,
  colorGridLines: false,
  sheetTitle: 'Mundo de José',
});

/** Frozen version 1 draft manifest with no theme field. */
export const FROZEN_SESSION_DRAFT_V1: SessionDraftSnapshotV1 = deepFreeze({
  version: 1,
  savedAt: 1700000001000,
  templateId: 'guessboard-extra',
  templateRevision: 1,
  images: {
    'image-1': {
      id: 'image-1',
      fileName: 'foto.jpg',
      format: 'jpeg',
      width: 1200,
      height: 800,
    },
    'image-2': {
      id: 'image-2',
      fileName: 'mapa.png',
      format: 'png',
      width: 640,
      height: 480,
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
    'character-extra': {
      id: 'character-extra',
      imageId: 'image-2',
      name: 'Extra sin casilla',
      focalPoint: { x: 0.4, y: 0.6 },
      zoom: 1.2,
    },
  },
  slots: SLOTS_V1,
  activeView: 'sheet',
  activeCharacterId: 'character-1',
  visibleSide: 'red',
  includeCutMarks: true,
  includeTitleBar: false,
  colorGridLines: false,
  sheetTitle: 'Mundo de José',
});

export const FROZEN_PROJECT_IMAGES_V1 = deepFreeze({
  'image-1': {
    path: 'images/image-1.jpg',
    bytes: 'frozen-original-jpeg-bytes',
    type: 'image/jpeg',
  },
  'image-2': {
    path: 'images/image-2.png',
    bytes: 'frozen-original-png-bytes',
    type: 'image/png',
  },
});

export const FROZEN_INVALID_PROJECT_MANIFESTS_V1 = deepFreeze({
  corruptShape: { ...FROZEN_PROJECT_MANIFEST_V1, extra: true },
  withTheme: {
    ...FROZEN_PROJECT_MANIFEST_V1,
    theme: { id: 'none', revision: 1 },
  },
  missingCharacterReference: {
    ...FROZEN_PROJECT_MANIFEST_V1,
    characters: {
      ...FROZEN_PROJECT_MANIFEST_V1.characters,
      'character-1': {
        ...FROZEN_PROJECT_MANIFEST_V1.characters['character-1']!,
        imageId: 'missing-image',
      },
    },
  },
  duplicateSlot: {
    ...FROZEN_PROJECT_MANIFEST_V1,
    slots: FROZEN_PROJECT_MANIFEST_V1.slots.map((slot, index) =>
      index === 1 ? 'character-1' : slot,
    ),
  },
  badImagePath: {
    ...FROZEN_PROJECT_MANIFEST_V1,
    images: {
      ...FROZEN_PROJECT_MANIFEST_V1.images,
      'image-1': {
        ...FROZEN_PROJECT_MANIFEST_V1.images['image-1']!,
        path: '../images/image-1.jpg',
      },
    },
  },
  wrongVersion: { ...FROZEN_PROJECT_MANIFEST_V1, version: 3 },
});

export const FROZEN_INVALID_SESSION_DRAFTS_V1 = deepFreeze({
  corruptShape: { ...FROZEN_SESSION_DRAFT_V1, savedAt: 'not-a-number' },
  withTheme: {
    ...FROZEN_SESSION_DRAFT_V1,
    theme: { id: 'none', revision: 1 },
  },
  missingCharacterReference: {
    ...FROZEN_SESSION_DRAFT_V1,
    characters: {
      ...FROZEN_SESSION_DRAFT_V1.characters,
      'character-1': {
        ...FROZEN_SESSION_DRAFT_V1.characters['character-1']!,
        imageId: 'missing-image',
      },
    },
  },
  duplicateSlot: {
    ...FROZEN_SESSION_DRAFT_V1,
    slots: FROZEN_SESSION_DRAFT_V1.slots.map((slot, index) =>
      index === 1 ? 'character-1' : slot,
    ),
  },
  wrongTemplate: {
    ...FROZEN_SESSION_DRAFT_V1,
    templateRevision: 99,
  },
  wrongVersion: { ...FROZEN_SESSION_DRAFT_V1, version: 3 },
});

export function cloneFixture<T>(value: T): T {
  return structuredClone(value);
}
