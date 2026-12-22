import { describe, expect, it } from 'vitest';
import { createSheetScene } from './scene';
import { GUESSBOARD_TEMPLATE, SIDE_IDS } from './template';

const characterIds = Array.from(
  { length: 24 },
  (_, index) => `character-${String(index + 1).padStart(2, '0')}`,
);

describe('sheet scene', () => {
  it('derives both grids, labels and shared edges for each side', () => {
    for (const side of SIDE_IDS) {
      const scene = createSheetScene(GUESSBOARD_TEMPLATE, side);
      const order = GUESSBOARD_TEMPLATE.sides[side].secretOrder;

      expect(scene.side).toBe(side);
      expect(scene.page).toBe(GUESSBOARD_TEMPLATE.sides[side].page);
      expect(scene.sheet).toEqual({ x: 0, y: 0, width: 271, height: 192 });
      expect(scene.main.cells).toHaveLength(24);
      expect(scene.secret.cells).toHaveLength(24);
      expect(scene.main.sharedEdges).toHaveLength(0);
      expect(scene.secret.sharedEdges).toHaveLength(22);

      scene.main.cells.forEach((cell, index) => {
        expect(cell.kind).toBe('main');
        expect(cell.index).toBe(index);
        expect(cell.mainPosition).toBe(index + 1);
        expect(cell.row).toBe(Math.floor(index / 8));
        expect(cell.column).toBe(index % 8);
        expect(cell.characterId).toBeNull();
      });

      scene.secret.cells.forEach((cell, index) => {
        expect(cell.kind).toBe('secret');
        expect(cell.index).toBe(index);
        expect(cell.mainPosition).toBe(order[index]);
        expect(cell.row).toBe(Math.floor(index / 12));
        expect(cell.column).toBe(index % 12);
        expect(cell.characterId).toBeNull();
      });
    }
  });

  it('keeps the same main order on both sides while secret order differs', () => {
    const blue = createSheetScene(GUESSBOARD_TEMPLATE, 'blue');
    const red = createSheetScene(GUESSBOARD_TEMPLATE, 'red');

    const blueMain = blue.main.cells.map((cell) => cell.mainPosition);
    const redMain = red.main.cells.map((cell) => cell.mainPosition);
    expect(blueMain).toEqual(redMain);
    expect(blueMain).toEqual(
      Array.from({ length: 24 }, (_, index) => index + 1),
    );

    const blueSecret = blue.secret.cells.map((cell) => cell.mainPosition);
    const redSecret = red.secret.cells.map((cell) => cell.mainPosition);
    expect(blueSecret).toEqual([...GUESSBOARD_TEMPLATE.sides.blue.secretOrder]);
    expect(redSecret).toEqual([...GUESSBOARD_TEMPLATE.sides.red.secretOrder]);
    expect(blueSecret).not.toEqual(redSecret);
  });

  it('resolves stable character IDs across both grids and both sides', () => {
    const appearances = new Map<string, number>();

    for (const side of SIDE_IDS) {
      const scene = createSheetScene(GUESSBOARD_TEMPLATE, side, {
        main: characterIds,
      });
      const order = GUESSBOARD_TEMPLATE.sides[side].secretOrder;

      scene.main.cells.forEach((cell, index) => {
        expect(cell.characterId).toBe(characterIds[index]);
        appearances.set(
          cell.characterId!,
          (appearances.get(cell.characterId!) ?? 0) + 1,
        );
      });

      scene.secret.cells.forEach((cell, index) => {
        const expectedId = characterIds[order[index]! - 1];
        expect(cell.characterId).toBe(expectedId);
        appearances.set(
          cell.characterId!,
          (appearances.get(cell.characterId!) ?? 0) + 1,
        );
      });

      expect(scene.secret.cells[0]!.mainPosition).toBe(order[0]);
    }

    expect(appearances.size).toBe(24);
    for (const id of characterIds) {
      expect(appearances.get(id)).toBe(4);
    }
    expect(
      [...appearances.values()].reduce((total, count) => total + count, 0),
    ).toBe(96);
  });

  it('keeps empty placements as null character references', () => {
    const scene = createSheetScene(GUESSBOARD_TEMPLATE, 'blue', {
      main: [characterIds[0]!, null],
    });

    expect(scene.main.cells[0]!.characterId).toBe('character-01');
    expect(scene.main.cells[1]!.characterId).toBeNull();
    expect(
      scene.secret.cells.find((cell) => cell.mainPosition === 1)!.characterId,
    ).toBe('character-01');
    expect(
      scene.secret.cells.filter((cell) => cell.characterId === null),
    ).toHaveLength(23);
  });
});
