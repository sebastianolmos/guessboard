import type { ImageFormat } from './imageFormat';
import { GUESSBOARD_TEMPLATE } from './template';

export type ViewId = 'gallery' | 'editor' | 'sheet';

export interface FocalPoint {
  x: number;
  y: number;
}

export interface CharacterRecord {
  id: string;
  imageId: string;
  name: string;
  focalPoint: FocalPoint;
  zoom: number;
}

export interface ImageRecord {
  id: string;
  fileName: string;
  format: ImageFormat;
  width: number;
  height: number;
  original: Blob;
  thumbnail: Blob;
  thumbnailUrl: string;
}

export interface ImportReportItem {
  id: string;
  fileName: string;
  status: 'queued' | 'processing' | 'imported' | 'failed';
  error?: string;
}

export interface PendingReplacement {
  requestId: string;
  fileName: string;
}

export const MAIN_SLOT_COUNT =
  GUESSBOARD_TEMPLATE.main.rows * GUESSBOARD_TEMPLATE.main.columns;

export const SELECTION_LIMIT_MESSAGE =
  'Ya hay 24 personajes seleccionados. Deselecciona uno antes de añadir otro.';
export const FALLBACK_CHARACTER_NAME = 'Sin nombre';

export interface SelectedCharacterEntry<T> {
  position: number;
  character: T;
}

export function getCharacterDisplayName(name: string): string {
  return name.trim() || FALLBACK_CHARACTER_NAME;
}

export function listSelectedCharacters<T extends { id: string }>(
  slots: readonly (string | null)[],
  characters: Record<string, T>,
): SelectedCharacterEntry<T>[] {
  const seen = new Set<string>();
  const entries: SelectedCharacterEntry<T>[] = [];

  slots.forEach((characterId, index) => {
    if (!characterId || seen.has(characterId)) {
      return;
    }

    const character = characters[characterId];

    if (!character) {
      return;
    }

    seen.add(characterId);
    entries.push({ position: index + 1, character });
  });

  return entries;
}

export function findNeighborCharacterId(
  orderedCharacterIds: readonly string[],
  activeCharacterId: string | null,
  direction: -1 | 1,
): string | null {
  if (!activeCharacterId) {
    return null;
  }

  const index = orderedCharacterIds.indexOf(activeCharacterId);

  if (index === -1) {
    return null;
  }

  return orderedCharacterIds[index + direction] ?? null;
}

export type SelectCharacterResult =
  | { ok: true; slots: (string | null)[]; position: number }
  | { ok: false; reason: 'already-selected' | 'limit' };

export function createMainSlots(
  count: number = MAIN_SLOT_COUNT,
): (string | null)[] {
  return Array.from({ length: count }, () => null);
}

export function listCharactersNewestFirst<T>(
  characters: Record<string, T>,
): T[] {
  return Object.values(characters).reverse();
}

export function selectAllCharactersInSlots(
  slots: readonly (string | null)[],
  characterIdsNewestFirst: readonly string[],
): (string | null)[] {
  const targetIds = characterIdsNewestFirst.slice(0, slots.length);
  const targetSet = new Set(targetIds);
  const nextSlots = slots.map((slot) =>
    slot !== null && targetSet.has(slot) ? slot : null,
  );
  const presentIds = new Set(
    nextSlots.filter((slot): slot is string => slot !== null),
  );
  const missingIds = targetIds.filter((id) => !presentIds.has(id));
  let missingIndex = 0;

  for (let index = 0; index < nextSlots.length; index += 1) {
    if (nextSlots[index] === null && missingIndex < missingIds.length) {
      nextSlots[index] = missingIds[missingIndex]!;
      missingIndex += 1;
    }
  }

  return nextSlots;
}

export function findFirstEmptySlot(slots: readonly (string | null)[]): number {
  return slots.indexOf(null);
}

export function isCharacterSelected(
  slots: readonly (string | null)[],
  characterId: string,
): boolean {
  return slots.includes(characterId);
}

export function getSelectedCount(slots: readonly (string | null)[]): number {
  return slots.reduce<number>(
    (count, characterId) => count + (characterId === null ? 0 : 1),
    0,
  );
}

export function selectCharacterInSlots(
  slots: readonly (string | null)[],
  characterId: string,
): SelectCharacterResult {
  if (slots.includes(characterId)) {
    return { ok: false, reason: 'already-selected' };
  }

  const position = findFirstEmptySlot(slots);

  if (position === -1) {
    return { ok: false, reason: 'limit' };
  }

  const nextSlots = [...slots];
  nextSlots[position] = characterId;

  return { ok: true, slots: nextSlots, position };
}

export function deselectCharacterInSlots(
  slots: readonly (string | null)[],
  characterId: string,
): (string | null)[] {
  return slots.map((slot) => (slot === characterId ? null : slot));
}

export function swapSlots(
  slots: (string | null)[],
  fromIndex: number,
  toIndex: number,
): (string | null)[] {
  if (
    !Number.isInteger(fromIndex) ||
    !Number.isInteger(toIndex) ||
    fromIndex === toIndex ||
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= slots.length ||
    toIndex >= slots.length
  ) {
    return slots;
  }

  const nextSlots = [...slots];
  const fromCharacterId = nextSlots[fromIndex] ?? null;
  const toCharacterId = nextSlots[toIndex] ?? null;
  nextSlots[fromIndex] = toCharacterId;
  nextSlots[toIndex] = fromCharacterId;

  return nextSlots;
}
