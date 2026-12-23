import { describe, expect, it } from 'vitest';
import {
  createMainSlots,
  type CharacterRecord,
  type ImageRecord,
} from './session';
import {
  SESSION_DRAFT_VERSION,
  createSessionDraftSnapshot,
  validateSessionDraft,
  type SessionDraftSource,
} from './sessionDraft';
import { GUESSBOARD_TEMPLATE } from './template';

function makeSource(): SessionDraftSource {
  const images: Record<string, ImageRecord> = {
    'image-1': {
      id: 'image-1',
      fileName: 'foto.jpg',
      format: 'jpeg',
      width: 1200,
      height: 800,
      original: new Blob(['original'], { type: 'image/jpeg' }),
      thumbnail: new Blob(['thumbnail'], { type: 'image/jpeg' }),
      thumbnailUrl: 'blob:thumbnail-1',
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
  };
  const slots = createMainSlots();
  slots[2] = 'character-1';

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
    sheetTitle: 'Animales',
  };
}

describe('session draft snapshot', () => {
  it('serializes metadata and layout without image blobs or object URLs', () => {
    const snapshot = createSessionDraftSnapshot(makeSource(), 1234);

    expect(snapshot).toEqual({
      version: SESSION_DRAFT_VERSION,
      savedAt: 1234,
      templateId: GUESSBOARD_TEMPLATE.id,
      templateRevision: GUESSBOARD_TEMPLATE.revision,
      images: {
        'image-1': {
          id: 'image-1',
          fileName: 'foto.jpg',
          format: 'jpeg',
          width: 1200,
          height: 800,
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
      },
      slots: expect.arrayContaining(['character-1']),
      activeView: 'sheet',
      activeCharacterId: 'character-1',
      visibleSide: 'red',
      includeCutMarks: true,
      includeTitleBar: false,
      colorGridLines: false,
      sheetTitle: 'Animales',
    });
    expect(snapshot.slots).toHaveLength(24);
    expect(snapshot.slots[2]).toBe('character-1');
    expect(
      Object.values(snapshot.images).some((image) =>
        Object.hasOwn(image, 'original'),
      ),
    ).toBe(false);
    expect(
      Object.values(snapshot.images).some((image) =>
        Object.hasOwn(image, 'thumbnailUrl'),
      ),
    ).toBe(false);
  });

  it('validates and copies a saved snapshot', () => {
    const snapshot = createSessionDraftSnapshot(makeSource(), 1234);
    const validated = validateSessionDraft(snapshot);

    expect(validated).toEqual(snapshot);
    expect(validated).not.toBe(snapshot);
    expect(validated!.characters['character-1']!.focalPoint).not.toBe(
      snapshot.characters['character-1']!.focalPoint,
    );
    expect(validated!.slots).not.toBe(snapshot.slots);
  });

  it('rejects corrupt, incompatible and reference-broken drafts', () => {
    const snapshot = createSessionDraftSnapshot(makeSource(), 1234);

    expect(validateSessionDraft(null)).toBeNull();
    expect(validateSessionDraft('draft')).toBeNull();
    expect(validateSessionDraft({ ...snapshot, version: 2 })).toBeNull();
    expect(
      validateSessionDraft({ ...snapshot, templateId: 'other-template' }),
    ).toBeNull();
    expect(
      validateSessionDraft({ ...snapshot, templateRevision: 99 }),
    ).toBeNull();
    expect(
      validateSessionDraft({ ...snapshot, slots: snapshot.slots.slice(0, 3) }),
    ).toBeNull();
    expect(
      validateSessionDraft({ ...snapshot, activeView: 'unknown' }),
    ).toBeNull();
    expect(
      validateSessionDraft({ ...snapshot, visibleSide: 'green' }),
    ).toBeNull();
    expect(
      validateSessionDraft({ ...snapshot, includeCutMarks: 'yes' }),
    ).toBeNull();
    expect(validateSessionDraft({ ...snapshot, sheetTitle: 42 })).toBeNull();
    expect(
      validateSessionDraft({
        ...snapshot,
        activeCharacterId: 'missing-character',
      }),
    ).toBeNull();

    const missingImage = structuredClone(snapshot);
    delete missingImage.images['image-1'];
    expect(validateSessionDraft(missingImage)).toBeNull();

    const invalidImage = structuredClone(snapshot);
    invalidImage.images['image-1']!.width = 0;
    expect(validateSessionDraft(invalidImage)).toBeNull();

    const invalidFormat = structuredClone(snapshot);
    (invalidFormat.images['image-1'] as { format: string }).format = 'svg';
    expect(validateSessionDraft(invalidFormat)).toBeNull();

    const invalidCharacter = structuredClone(snapshot);
    invalidCharacter.characters['character-1']!.focalPoint.x = 1.5;
    expect(validateSessionDraft(invalidCharacter)).toBeNull();

    const invalidZoom = structuredClone(snapshot);
    invalidZoom.characters['character-1']!.zoom = 99;
    expect(validateSessionDraft(invalidZoom)).toBeNull();

    const invalidCharacterImage = structuredClone(snapshot);
    invalidCharacterImage.characters['character-1']!.imageId = 'missing-image';
    expect(validateSessionDraft(invalidCharacterImage)).toBeNull();

    const duplicateSlots = structuredClone(snapshot);
    duplicateSlots.slots[0] = 'character-1';
    expect(validateSessionDraft(duplicateSlots)).toBeNull();

    const missingCharacterSlot = structuredClone(snapshot);
    missingCharacterSlot.slots[0] = 'missing-character';
    expect(validateSessionDraft(missingCharacterSlot)).toBeNull();

    const empty = structuredClone(snapshot);
    empty.images = {};
    empty.characters = {};
    empty.slots = createMainSlots();
    empty.activeCharacterId = null;
    expect(validateSessionDraft(empty)).toBeNull();
  });
});
