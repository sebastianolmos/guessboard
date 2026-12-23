import { describe, expect, it } from 'vitest';
import {
  CROP_PENDING_BLOCKER,
  IMAGE_MISSING_BLOCKER,
  deriveReadiness,
  evaluateCharacterReadiness,
} from './readiness';
import {
  createMainSlots,
  type CharacterRecord,
  type ImageRecord,
} from './session';

function makeImage(
  id: string,
  overrides: Partial<ImageRecord> = {},
): ImageRecord {
  return {
    id,
    fileName: `${id}.jpg`,
    format: 'jpeg',
    width: 1200,
    height: 800,
    original: new Blob(['original'], { type: 'image/jpeg' }),
    thumbnailUrl: `blob:${id}`,
    ...overrides,
  };
}

function makeCharacter(
  id: string,
  overrides: Partial<CharacterRecord> = {},
): CharacterRecord {
  return {
    id,
    imageId: `image-${id}`,
    name: 'Ana',
    focalPoint: { x: 0.5, y: 0.5 },
    zoom: 1,
    cropConfirmed: true,
    ...overrides,
  };
}

describe('character readiness', () => {
  it('requires an image, confirmed framing and a printable fitting name', () => {
    const character = makeCharacter('a');
    const image = makeImage('image-a');

    expect(evaluateCharacterReadiness(character, image, 1).ready).toBe(true);

    const missingImage = evaluateCharacterReadiness(character, undefined, 1);
    expect(missingImage.ready).toBe(false);
    expect(missingImage.imageReady).toBe(false);
    expect(missingImage.blockers).toEqual([IMAGE_MISSING_BLOCKER]);

    const pendingCrop = evaluateCharacterReadiness(
      makeCharacter('b', { cropConfirmed: false }),
      image,
      2,
    );
    expect(pendingCrop.ready).toBe(false);
    expect(pendingCrop.cropReady).toBe(false);
    expect(pendingCrop.blockers).toContain(CROP_PENDING_BLOCKER);

    const blankName = evaluateCharacterReadiness(
      makeCharacter('c', { name: '   ' }),
      image,
      3,
    );
    expect(blankName.ready).toBe(false);
    expect(blankName.nameReady).toBe(false);
    expect(blankName.blockers).toContain(
      'El nombre está vacío. Escribe un nombre para el personaje.',
    );

    const longName = evaluateCharacterReadiness(
      makeCharacter('d', { name: 'Alejandra Maximiliana de la Fuente' }),
      image,
      4,
    );
    expect(longName.ready).toBe(false);
    expect(longName.nameReady).toBe(false);
    expect(longName.nameFit.main.fits).toBe(false);
    expect(longName.blockers.length).toBeGreaterThanOrEqual(2);
  });
});

describe('session readiness summary', () => {
  it('reports partial lists with holes in main slot order', () => {
    const characters: Record<string, CharacterRecord> = {
      a: makeCharacter('a', { name: 'Ana' }),
      b: makeCharacter('b', {
        name: '   ',
        cropConfirmed: false,
      }),
    };
    const images: Record<string, ImageRecord> = {
      'image-a': makeImage('image-a'),
      'image-b': makeImage('image-b'),
    };
    const slots = createMainSlots();
    slots[0] = 'a';
    slots[2] = 'b';

    const readiness = deriveReadiness(slots, characters, images);

    expect(readiness.slotCount).toBe(24);
    expect(readiness.selectedCount).toBe(2);
    expect(readiness.cropConfirmedCount).toBe(1);
    expect(readiness.nameReadyCount).toBe(1);
    expect(readiness.readyCount).toBe(1);
    expect(readiness.ready).toBe(false);
    expect(readiness.characters.map((entry) => entry.position)).toEqual([1, 3]);
    expect(readiness.characters[0]?.ready).toBe(true);
    expect(readiness.characters[1]?.blockers).toEqual([
      CROP_PENDING_BLOCKER,
      'El nombre está vacío. Escribe un nombre para el personaje.',
    ]);
  });

  it('ignores empty, missing and duplicate slot references', () => {
    const characters: Record<string, CharacterRecord> = {
      a: makeCharacter('a'),
    };
    const images: Record<string, ImageRecord> = {
      'image-a': makeImage('image-a'),
    };
    const slots = createMainSlots(4);
    slots[0] = 'a';
    slots[1] = 'a';
    slots[2] = 'missing';
    slots[3] = null;

    const readiness = deriveReadiness(slots, characters, images);

    expect(readiness.slotCount).toBe(4);
    expect(readiness.selectedCount).toBe(1);
    expect(readiness.readyCount).toBe(1);
    expect(readiness.ready).toBe(false);
    expect(readiness.characters).toHaveLength(1);
  });

  it('is ready only when every slot is filled by a ready character', () => {
    const characters: Record<string, CharacterRecord> = {};
    const images: Record<string, ImageRecord> = {};
    const slots = createMainSlots();

    slots.forEach((_, index) => {
      const id = `character-${index + 1}`;
      slots[index] = id;
      characters[id] = makeCharacter(id, { name: `Nombre ${index + 1}` });
      images[`image-${id}`] = makeImage(`image-${id}`);
    });

    const readiness = deriveReadiness(slots, characters, images);

    expect(readiness.selectedCount).toBe(24);
    expect(readiness.readyCount).toBe(24);
    expect(readiness.ready).toBe(true);

    characters['character-1'] = {
      ...characters['character-1']!,
      cropConfirmed: false,
    };
    expect(deriveReadiness(slots, characters, images).ready).toBe(false);
  });
});
