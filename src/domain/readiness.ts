import { evaluateNameFit, type NameFit } from './nameFit';
import type { CharacterRecord, ImageRecord } from './session';
import {
  DEFAULT_SHEET_THEME,
  getSheetThemeNameFont,
  type SheetThemeSelection,
} from './sheetTheme';

export const IMAGE_MISSING_BLOCKER =
  'La imagen del personaje no está disponible.';

export interface CharacterReadiness {
  characterId: string;
  position: number | null;
  nameFit: NameFit;
  nameReady: boolean;
  imageReady: boolean;
  ready: boolean;
  blockers: string[];
}

export interface ReadinessSummary {
  slotCount: number;
  selectedCount: number;
  nameReadyCount: number;
  readyCount: number;
  ready: boolean;
  characters: CharacterReadiness[];
}

export function evaluateCharacterReadiness(
  character: CharacterRecord,
  image: ImageRecord | undefined,
  position: number | null = null,
  theme: SheetThemeSelection = DEFAULT_SHEET_THEME,
): CharacterReadiness {
  const nameFit = evaluateNameFit(
    character.name,
    undefined,
    getSheetThemeNameFont(theme),
  );
  const imageReady = image !== undefined;
  const nameReady = nameFit.ready;
  const blockers: string[] = [];

  if (!imageReady) {
    blockers.push(IMAGE_MISSING_BLOCKER);
  }

  blockers.push(...nameFit.blockers);

  return {
    characterId: character.id,
    position,
    nameFit,
    nameReady,
    imageReady,
    ready: imageReady && nameReady,
    blockers,
  };
}

export function deriveReadiness(
  slots: readonly (string | null)[],
  characters: Record<string, CharacterRecord>,
  images: Record<string, ImageRecord>,
  theme: SheetThemeSelection = DEFAULT_SHEET_THEME,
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
        theme,
      ),
    );
  });

  const selectedCount = entries.length;
  const nameReadyCount = entries.filter((entry) => entry.nameReady).length;
  const readyCount = entries.filter((entry) => entry.ready).length;
  const slotCount = slots.length;

  return {
    slotCount,
    selectedCount,
    nameReadyCount,
    readyCount,
    ready:
      slotCount > 0 && selectedCount === slotCount && readyCount === slotCount,
    characters: entries,
  };
}
