import { evaluateNameFit, type NameFit } from './nameFit';
import type { CharacterRecord, ImageRecord } from './session';

export const CROP_PENDING_BLOCKER = 'Encuadre pendiente de confirmar.';
export const IMAGE_MISSING_BLOCKER =
  'La imagen del personaje no está disponible.';

export interface CharacterReadiness {
  characterId: string;
  position: number | null;
  nameFit: NameFit;
  nameReady: boolean;
  cropReady: boolean;
  imageReady: boolean;
  ready: boolean;
  blockers: string[];
}

export interface ReadinessSummary {
  slotCount: number;
  selectedCount: number;
  cropConfirmedCount: number;
  nameReadyCount: number;
  readyCount: number;
  ready: boolean;
  characters: CharacterReadiness[];
}

export function evaluateCharacterReadiness(
  character: CharacterRecord,
  image: ImageRecord | undefined,
  position: number | null = null,
): CharacterReadiness {
  const nameFit = evaluateNameFit(character.name);
  const imageReady = image !== undefined;
  const cropReady = character.cropConfirmed;
  const nameReady = nameFit.ready;
  const blockers: string[] = [];

  if (!imageReady) {
    blockers.push(IMAGE_MISSING_BLOCKER);
  }

  if (!cropReady) {
    blockers.push(CROP_PENDING_BLOCKER);
  }

  blockers.push(...nameFit.blockers);

  return {
    characterId: character.id,
    position,
    nameFit,
    nameReady,
    cropReady,
    imageReady,
    ready: imageReady && cropReady && nameReady,
    blockers,
  };
}

export function deriveReadiness(
  slots: readonly (string | null)[],
  characters: Record<string, CharacterRecord>,
  images: Record<string, ImageRecord>,
): ReadinessSummary {
  const seen = new Set<string>();
  const entries: CharacterReadiness[] = [];

  slots.forEach((characterId, index) => {
    if (!characterId || seen.has(characterId)) {
      return;
    }

    const character = characters[characterId];

    if (!character) {
      return;
    }

    seen.add(characterId);
    entries.push(
      evaluateCharacterReadiness(
        character,
        images[character.imageId],
        index + 1,
      ),
    );
  });

  const selectedCount = entries.length;
  const cropConfirmedCount = entries.filter((entry) => entry.cropReady).length;
  const nameReadyCount = entries.filter((entry) => entry.nameReady).length;
  const readyCount = entries.filter((entry) => entry.ready).length;
  const slotCount = slots.length;

  return {
    slotCount,
    selectedCount,
    cropConfirmedCount,
    nameReadyCount,
    readyCount,
    ready:
      slotCount > 0 && selectedCount === slotCount && readyCount === slotCount,
    characters: entries,
  };
}
