import type { LineSegment, Point, Rect, Size } from './primitives';
import type { GridInput } from './template';

export interface GridMargins {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface GridCellGeometry {
  index: number;
  row: number;
  column: number;
  cell: Rect;
  image: Rect;
  label: Rect;
}

export interface GridGeometry {
  rows: number;
  columns: number;
  count: number;
  pitch: Point;
  extent: Size;
  margins: GridMargins;
  cells: GridCellGeometry[];
  /** Unique border segments; shared vertical borders appear once. */
  borderSegments: LineSegment[];
  /** Internal borders shared by two adjacent cells. */
  sharedEdges: LineSegment[];
}

export function deriveGridGeometry(grid: GridInput, sheet: Size): GridGeometry {
  const pitch: Point = {
    x: grid.cell.width + grid.gap.x,
    y: grid.cell.height + grid.gap.y,
  };
  const extent: Size = {
    width: grid.columns * pitch.x - grid.gap.x,
    height: grid.rows * pitch.y - grid.gap.y,
  };
  const count = grid.rows * grid.columns;
  const margins: GridMargins = {
    left: grid.origin.x,
    top: grid.origin.y,
    right: sheet.width - grid.origin.x - extent.width,
    bottom: sheet.height - grid.origin.y - extent.height,
  };

  const cells: GridCellGeometry[] = [];

  for (let row = 0; row < grid.rows; row += 1) {
    for (let column = 0; column < grid.columns; column += 1) {
      const x = grid.origin.x + column * pitch.x;
      const y = grid.origin.y + row * pitch.y;
      const cell: Rect = {
        x,
        y,
        width: grid.cell.width,
        height: grid.cell.height,
      };
      const image: Rect = {
        x,
        y,
        width: grid.cell.width,
        height: grid.cell.height - grid.label.height,
      };
      const label: Rect = {
        x: x + (grid.cell.width - grid.label.width) / 2,
        y: y + grid.cell.height - grid.label.height,
        width: grid.label.width,
        height: grid.label.height,
      };

      cells.push({
        index: row * grid.columns + column,
        row,
        column,
        cell,
        image,
        label,
      });
    }
  }

  const borderSegments = deriveBorderSegments(grid, pitch);
  const sharedEdges = deriveSharedEdges(grid, pitch);

  return {
    rows: grid.rows,
    columns: grid.columns,
    count,
    pitch,
    extent,
    margins,
    cells,
    borderSegments,
    sharedEdges,
  };
}

function deriveBorderSegments(grid: GridInput, pitch: Point): LineSegment[] {
  const segments: LineSegment[] = [];
  const verticalSegments = new Set<string>();

  for (let row = 0; row < grid.rows; row += 1) {
    const y = grid.origin.y + row * pitch.y;

    for (let column = 0; column < grid.columns; column += 1) {
      const x = grid.origin.x + column * pitch.x;

      segments.push({
        start: { x, y },
        end: { x: x + grid.cell.width, y },
      });
      segments.push({
        start: { x, y: y + grid.cell.height },
        end: { x: x + grid.cell.width, y: y + grid.cell.height },
      });

      const leftKey = `${coordinateKey(x)}|${coordinateKey(y)}|${coordinateKey(y + grid.cell.height)}`;
      if (!verticalSegments.has(leftKey)) {
        verticalSegments.add(leftKey);
        segments.push({
          start: { x, y },
          end: { x, y: y + grid.cell.height },
        });
      }

      const rightX = x + grid.cell.width;
      const rightKey = `${coordinateKey(rightX)}|${coordinateKey(y)}|${coordinateKey(y + grid.cell.height)}`;
      if (!verticalSegments.has(rightKey)) {
        verticalSegments.add(rightKey);
        segments.push({
          start: { x: rightX, y },
          end: { x: rightX, y: y + grid.cell.height },
        });
      }
    }
  }

  return segments;
}

function coordinateKey(value: number): string {
  return value.toFixed(6);
}

function deriveSharedEdges(grid: GridInput, pitch: Point): LineSegment[] {
  const shared: LineSegment[] = [];

  for (let row = 0; row < grid.rows; row += 1) {
    const y = grid.origin.y + row * pitch.y;

    for (let column = 0; column < grid.columns - 1; column += 1) {
      if (grid.gap.x === 0) {
        const x = grid.origin.x + (column + 1) * pitch.x;
        shared.push({
          start: { x, y },
          end: { x, y: y + grid.cell.height },
        });
      }
    }
  }

  for (let row = 0; row < grid.rows - 1; row += 1) {
    if (grid.gap.y === 0) {
      const y = grid.origin.y + (row + 1) * pitch.y;

      for (let column = 0; column < grid.columns; column += 1) {
        const x = grid.origin.x + column * pitch.x;
        shared.push({
          start: { x, y },
          end: { x: x + grid.cell.width, y },
        });
      }
    }
  }

  return shared;
}
