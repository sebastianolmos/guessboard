import { describe, expect, it } from 'vitest';
import {
  MAIN_SLOT_COUNT,
  createMainSlots,
  deselectCharacterInSlots,
  findFirstEmptySlot,
  getSelectedCount,
  isCharacterSelected,
  selectCharacterInSlots,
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
});
