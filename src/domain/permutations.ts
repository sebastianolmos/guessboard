import type { BoardTemplate, SheetSide } from './template';

export interface SideMapping {
  side: SheetSide;
  page: number;
  mainCount: number;
  /** One-based main positions in secret slot order. */
  secretOrder: readonly number[];
  /** Zero-based main index for each zero-based secret slot. */
  secretToMain: readonly number[];
  /** Zero-based secret slot for each zero-based main index. */
  mainToSecret: readonly number[];
}

export function isPermutation(
  order: readonly number[],
  count: number,
): boolean {
  if (order.length !== count) {
    return false;
  }

  const seen = new Array<boolean>(count).fill(false);

  for (const value of order) {
    if (!Number.isInteger(value) || value < 1 || value > count) {
      return false;
    }

    if (seen[value - 1]) {
      return false;
    }

    seen[value - 1] = true;
  }

  return seen.every(Boolean);
}

export function createSideMapping(
  template: BoardTemplate,
  side: SheetSide,
): SideMapping {
  const mainCount = template.main.rows * template.main.columns;
  const secretCount = template.secret.rows * template.secret.columns;

  if (mainCount !== secretCount) {
    throw new Error(
      `Main and secret grids must have the same slot count (${mainCount} !== ${secretCount}).`,
    );
  }

  const sideInput = template.sides[side];

  if (!isPermutation(sideInput.secretOrder, mainCount)) {
    throw new Error(
      `Side "${side}" secret order must be a permutation of 1..${mainCount}.`,
    );
  }

  const secretToMain = sideInput.secretOrder.map((value) => value - 1);
  const mainToSecret = new Array<number>(mainCount);

  secretToMain.forEach((mainIndex, secretIndex) => {
    mainToSecret[mainIndex] = secretIndex;
  });

  return {
    side,
    page: sideInput.page,
    mainCount,
    secretOrder: [...sideInput.secretOrder],
    secretToMain,
    mainToSecret,
  };
}
