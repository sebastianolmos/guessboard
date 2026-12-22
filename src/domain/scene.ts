import {
  deriveGridGeometry,
  type GridCellGeometry,
  type GridGeometry,
} from './geometry';
import { createSideMapping, type SideMapping } from './permutations';
import type { LineSegment, Rect } from './primitives';
import type { BoardTemplate, SheetSide } from './template';

export interface CharacterPlacements {
  /** Zero-based main positions holding a stable character ID or empty. */
  main: readonly (string | null)[];
}

export interface SceneCell {
  kind: 'main' | 'secret';
  index: number;
  row: number;
  column: number;
  /** One-based main position represented by this slot. */
  mainPosition: number;
  characterId: string | null;
  cell: Rect;
  image: Rect;
  label: Rect;
}

export interface SceneGrid {
  kind: 'main' | 'secret';
  geometry: GridGeometry;
  cells: SceneCell[];
  borderSegments: LineSegment[];
  sharedEdges: LineSegment[];
}

export interface SheetScene {
  side: SheetSide;
  page: number;
  templateId: string;
  templateRevision: number;
  sheet: Rect;
  mapping: SideMapping;
  main: SceneGrid;
  secret: SceneGrid;
}

export function createSheetScene(
  template: BoardTemplate,
  side: SheetSide,
  placements?: CharacterPlacements,
): SheetScene {
  const mapping = createSideMapping(template, side);
  const mainGeometry = deriveGridGeometry(template.main, template.sheet);
  const secretGeometry = deriveGridGeometry(template.secret, template.sheet);
  const mainCharacters = placements?.main ?? [];

  const mainCells = mainGeometry.cells.map((geometry) =>
    toSceneCell(
      'main',
      geometry,
      geometry.index + 1,
      mainCharacters[geometry.index] ?? null,
    ),
  );

  const secretCells = secretGeometry.cells.map((geometry) => {
    const mainIndex = mapping.secretToMain[geometry.index];

    if (mainIndex === undefined) {
      throw new Error(`Missing mapping for secret slot ${geometry.index}.`);
    }

    return toSceneCell(
      'secret',
      geometry,
      mainIndex + 1,
      mainCharacters[mainIndex] ?? null,
    );
  });

  return {
    side,
    page: mapping.page,
    templateId: template.id,
    templateRevision: template.revision,
    sheet: {
      x: 0,
      y: 0,
      width: template.sheet.width,
      height: template.sheet.height,
    },
    mapping,
    main: {
      kind: 'main',
      geometry: mainGeometry,
      cells: mainCells,
      borderSegments: mainGeometry.borderSegments,
      sharedEdges: mainGeometry.sharedEdges,
    },
    secret: {
      kind: 'secret',
      geometry: secretGeometry,
      cells: secretCells,
      borderSegments: secretGeometry.borderSegments,
      sharedEdges: secretGeometry.sharedEdges,
    },
  };
}

function toSceneCell(
  kind: 'main' | 'secret',
  geometry: GridCellGeometry,
  mainPosition: number,
  characterId: string | null,
): SceneCell {
  return {
    kind,
    index: geometry.index,
    row: geometry.row,
    column: geometry.column,
    mainPosition,
    characterId,
    cell: { ...geometry.cell },
    image: { ...geometry.image },
    label: { ...geometry.label },
  };
}
