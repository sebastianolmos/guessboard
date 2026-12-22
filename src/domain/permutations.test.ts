import { describe, expect, it } from 'vitest';
import { createSideMapping, isPermutation } from './permutations';
import { GUESSBOARD_TEMPLATE, type BoardTemplate } from './template';

const BLUE_ORDER = [
  21, 15, 3, 20, 16, 1, 19, 10, 14, 8, 4, 9, 12, 13, 2, 17, 24, 18, 5, 6, 23,
  22, 11, 7,
];

const RED_ORDER = [
  4, 1, 22, 7, 6, 11, 3, 15, 17, 16, 5, 20, 14, 9, 8, 23, 10, 19, 21, 2, 13, 24,
  18, 12,
];

describe('secret order permutations', () => {
  it('uses the supplied blue and red orders exactly', () => {
    expect(GUESSBOARD_TEMPLATE.sides.blue.secretOrder).toEqual(BLUE_ORDER);
    expect(GUESSBOARD_TEMPLATE.sides.red.secretOrder).toEqual(RED_ORDER);
    expect(GUESSBOARD_TEMPLATE.sides.blue.page).toBe(1);
    expect(GUESSBOARD_TEMPLATE.sides.red.page).toBe(2);
  });

  it('maps both sides as bijections and inverts the mapping exactly', () => {
    for (const side of ['blue', 'red'] as const) {
      const order = side === 'blue' ? BLUE_ORDER : RED_ORDER;
      const mapping = createSideMapping(GUESSBOARD_TEMPLATE, side);

      expect(isPermutation(mapping.secretOrder, 24)).toBe(true);
      expect([...mapping.secretOrder].sort((a, b) => a - b)).toEqual(
        Array.from({ length: 24 }, (_, index) => index + 1),
      );
      expect(mapping.secretToMain).toEqual(order.map((value) => value - 1));
      expect(mapping.mainToSecret).toHaveLength(24);

      for (let mainIndex = 0; mainIndex < 24; mainIndex += 1) {
        const secretIndex = mapping.mainToSecret[mainIndex]!;
        expect(mapping.secretToMain[secretIndex]).toBe(mainIndex);
        expect(order[secretIndex]).toBe(mainIndex + 1);
      }
    }
  });

  it('rejects invalid permutations and mismatched slot counts', () => {
    expect(isPermutation(BLUE_ORDER, 24)).toBe(true);
    expect(isPermutation([1, 1, 3], 3)).toBe(false);
    expect(isPermutation([1, 2, 4], 3)).toBe(false);
    expect(isPermutation([1, 2], 3)).toBe(false);
    expect(isPermutation([0, 1, 2], 3)).toBe(false);
    expect(isPermutation([1, 2, 3], 4)).toBe(false);

    const invalidOrder: BoardTemplate = {
      ...GUESSBOARD_TEMPLATE,
      sides: {
        ...GUESSBOARD_TEMPLATE.sides,
        blue: { ...GUESSBOARD_TEMPLATE.sides.blue, secretOrder: [1, 2, 2] },
      },
    };
    expect(() => createSideMapping(invalidOrder, 'blue')).toThrow();

    const mismatchedGrids: BoardTemplate = {
      ...GUESSBOARD_TEMPLATE,
      secret: { ...GUESSBOARD_TEMPLATE.secret, rows: 1, columns: 12 },
    };
    expect(() => createSideMapping(mismatchedGrids, 'blue')).toThrow();
  });
});
