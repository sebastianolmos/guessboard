import type { Point, Size } from './primitives';

export type SheetSide = 'blue' | 'red';

export type LabelOrientation = 'upright';

export interface GridInput {
  rows: number;
  columns: number;
  origin: Point;
  cell: Size;
  gap: Point;
  label: Size;
}

export interface SideInput {
  page: number;
  /** One-based main positions read left to right, then top to bottom. */
  secretOrder: readonly number[];
}

export interface BoardTemplate {
  id: string;
  revision: number;
  sheet: Size;
  orientation: LabelOrientation;
  main: GridInput;
  secret: GridInput;
  sides: Record<SheetSide, SideInput>;
}

export const GUESSBOARD_TEMPLATE: BoardTemplate = {
  id: 'guessboard-extra',
  revision: 1,
  sheet: { width: 271, height: 192 },
  orientation: 'upright',
  main: {
    rows: 3,
    columns: 8,
    origin: { x: 18, y: 78 },
    cell: { width: 25.5, height: 27.9 },
    gap: { x: 6, y: 11.45 },
    label: { width: 21.5, height: 4.7 },
  },
  secret: {
    rows: 2,
    columns: 12,
    origin: { x: 15.7, y: 7.7 },
    cell: { width: 20.7, height: 24.9 },
    gap: { x: 0, y: 4.95 },
    label: { width: 19.5, height: 4.7 },
  },
  sides: {
    blue: {
      page: 1,
      secretOrder: [
        21, 15, 3, 20, 16, 1, 19, 10, 14, 8, 4, 9, 12, 13, 2, 17, 24, 18, 5, 6,
        23, 22, 11, 7,
      ],
    },
    red: {
      page: 2,
      secretOrder: [
        4, 1, 22, 7, 6, 11, 3, 15, 17, 16, 5, 20, 14, 9, 8, 23, 10, 19, 21, 2,
        13, 24, 18, 12,
      ],
    },
  },
};

export const SIDE_IDS: readonly SheetSide[] = ['blue', 'red'];
