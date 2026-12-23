import { describe, expect, it } from 'vitest';
import {
  FALLBACK_CHARACTER_NAME,
  MAIN_SLOT_COUNT,
  createMainSlots,
  deselectCharacterInSlots,
  findFirstEmptySlot,
  findNeighborCharacterId,
  getCharacterDisplayName,
  getSelectedCount,
  isCharacterSelected,
  listCharactersNewestFirst,
  listSelectedCharacters,
  selectAllCharactersInSlots,
  selectCharacterInSlots,
  swapSlots,
} from './session';

describe('session slot rules', () => {
  it('derives 24 main positions from the shared template', () => {
    expect(MAIN_SLOT_COUNT).toBe(24);
    expect(createMainSlots()).toHaveLength(24);
    expect(createMainSlots().every((slot) => slot === null)).toBe(true);
  });

  it('selects into the first empty position', () => {
    const slots = createMainSlots();
    const first = selectCharacterInSlots(slots, 'character-a');

    expect(first.ok).toBe(true);
    if (!first.ok) {
      return;
    }
    expect(first.position).toBe(0);
    expect(first.slots[0]).toBe('character-a');

    const second = selectCharacterInSlots(first.slots, 'character-b');
    expect(second.ok).toBe(true);
    if (!second.ok) {
      return;
    }
    expect(second.position).toBe(1);
    expect(second.slots.slice(0, 3)).toEqual([
      'character-a',
      'character-b',
      null,
    ]);
  });

  it('fills an earlier hole before appending at the end', () => {
    const selected = selectCharacterInSlots(createMainSlots(), 'character-a');

    expect(selected.ok).toBe(true);
    if (!selected.ok) {
      return;
    }

    const withoutFirst = deselectCharacterInSlots(
      selected.slots,
      'character-a',
    );
    const next = selectCharacterInSlots(withoutFirst, 'character-b');

    expect(next.ok).toBe(true);
    if (!next.ok) {
      return;
    }
    expect(next.position).toBe(0);
    expect(next.slots[0]).toBe('character-b');
  });

  it('rejects duplicate selections without changing slots', () => {
    const selected = selectCharacterInSlots(createMainSlots(), 'character-a');

    expect(selected.ok).toBe(true);
    if (!selected.ok) {
      return;
    }

    const duplicate = selectCharacterInSlots(selected.slots, 'character-a');

    expect(duplicate).toEqual({ ok: false, reason: 'already-selected' });
    expect(findFirstEmptySlot(selected.slots)).toBe(1);
    expect(getSelectedCount(selected.slots)).toBe(1);
    expect(isCharacterSelected(selected.slots, 'character-a')).toBe(true);
  });

  it('rejects a 25th selection with the limit reason', () => {
    let slots = createMainSlots();
    let lastResult: ReturnType<typeof selectCharacterInSlots> | undefined;

    for (let index = 0; index < MAIN_SLOT_COUNT; index += 1) {
      lastResult = selectCharacterInSlots(slots, `character-${index}`);
      if (!lastResult.ok) {
        throw new Error('Expected selection to fit.');
      }
      slots = lastResult.slots;
    }

    expect(getSelectedCount(slots)).toBe(24);
    expect(findFirstEmptySlot(slots)).toBe(-1);
    expect(selectCharacterInSlots(slots, 'character-extra')).toEqual({
      ok: false,
      reason: 'limit',
    });
  });

  it('lists characters newest first without mutating the source order', () => {
    const characters = {
      'character-a': { id: 'character-a' },
      'character-b': { id: 'character-b' },
      'character-c': { id: 'character-c' },
    };

    expect(
      listCharactersNewestFirst(characters).map((item) => item.id),
    ).toEqual(['character-c', 'character-b', 'character-a']);
    expect(Object.keys(characters)).toEqual([
      'character-a',
      'character-b',
      'character-c',
    ]);
  });

  it('lists selected characters in slot order with holes and display fallbacks', () => {
    const slots: (string | null)[] = createMainSlots(5);
    slots[0] = 'character-a';
    slots[2] = 'character-b';
    slots[4] = 'missing';
    const characters = {
      'character-a': { id: 'character-a', name: '  Ana  ' },
      'character-b': { id: 'character-b', name: '   ' },
    };

    expect(listSelectedCharacters(slots, characters)).toEqual([
      { position: 1, character: characters['character-a'] },
      { position: 3, character: characters['character-b'] },
    ]);
    expect(getCharacterDisplayName('  Ana  ')).toBe('Ana');
    expect(getCharacterDisplayName(' \t ')).toBe(FALLBACK_CHARACTER_NAME);
    expect(getCharacterDisplayName('')).toBe(FALLBACK_CHARACTER_NAME);
  });

  it('finds previous and next neighbors without wrapping', () => {
    const ids = ['a', 'b', 'c'];

    expect(findNeighborCharacterId(ids, 'b', -1)).toBe('a');
    expect(findNeighborCharacterId(ids, 'b', 1)).toBe('c');
    expect(findNeighborCharacterId(ids, 'a', -1)).toBeNull();
    expect(findNeighborCharacterId(ids, 'c', 1)).toBeNull();
    expect(findNeighborCharacterId(ids, null, 1)).toBeNull();
    expect(findNeighborCharacterId(ids, 'missing', -1)).toBeNull();
    expect(findNeighborCharacterId(ids, 'missing', 1)).toBeNull();
  });

  it('bulk selects newest characters, preserves positions and caps at slot count', () => {
    const slots: (string | null)[] = createMainSlots(4);
    slots[0] = 'character-b';
    slots[2] = 'character-older';

    const result = selectAllCharactersInSlots(slots, [
      'character-d',
      'character-c',
      'character-b',
      'character-a',
      'character-extra',
    ]);

    expect(result).toEqual([
      'character-b',
      'character-d',
      'character-c',
      'character-a',
    ]);
    expect(slots).toEqual(['character-b', null, 'character-older', null]);
  });

  it('swaps two positions without mutating the source slots', () => {
    const slots: (string | null)[] = ['a', 'b', 'c', 'd'];

    const swapped = swapSlots(slots, 0, 2);

    expect(swapped).toEqual(['c', 'b', 'a', 'd']);
    expect(swapped).not.toBe(slots);
    expect(slots).toEqual(['a', 'b', 'c', 'd']);
    expect(swapSlots(swapped, 0, 2)).toEqual(slots);
  });

  it('swaps occupied and empty positions and ignores invalid or no-op swaps', () => {
    const slots: (string | null)[] = ['a', null, 'c', null];

    expect(swapSlots(slots, 0, 1)).toEqual([null, 'a', 'c', null]);
    expect(swapSlots(slots, 1, 3)).toEqual(['a', null, 'c', null]);
    expect(swapSlots(slots, 0, 0)).toBe(slots);
    expect(swapSlots(slots, -1, 1)).toBe(slots);
    expect(swapSlots(slots, 0, slots.length)).toBe(slots);
    expect(swapSlots(slots, 0.5, 1)).toBe(slots);
    expect(swapSlots(slots, Number.NaN, 1)).toBe(slots);
  });
});
