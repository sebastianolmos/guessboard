import type { RgbColor } from './calibrationDrawing';
import { GUESSBOARD_CROP_TARGETS, type CropTargets } from './crop';
import {
  GUESSBOARD_LABEL_TARGETS,
  PROVISIONAL_FONT_ASCENDER,
  PROVISIONAL_FONT_DESCENDER,
  evaluateNameFit,
  layoutLabelText,
  measureLabelTextWidthUnits,
  type LabelFitBlocker,
  type LabelShape,
  type LabelTargets,
} from './nameFit';
import type { Point, Rect, Size } from './primitives';
import type { PrintFontId, ThemedFontId } from './printFonts';
import type { SceneCell, SheetScene } from './scene';
import type { CharacterRecord, ImageRecord } from './session';
import {
  CREDIT_FONT_SIZE_PT,
  CREDIT_LINK_PADDING_PT,
  CUT_MARK_GAP_MM,
  CUT_MARK_LENGTH_MM,
  CUT_MARK_THICKNESS_MM,
  DEFAULT_COLOR_GRID_LINES,
  DEFAULT_INCLUDE_TITLE_BAR,
  DEFAULT_SHEET_TITLE,
  SHEET_BORDER_THICKNESS_MM,
  SHEET_CREDIT_URL,
  SHEET_SIDE_COLORS,
  SHEET_TITLE_TEXT_COLOR,
  buildCutMarkSegments,
  createSheetCreditText,
  deriveSceneCreditTextRect,
  deriveSceneTitleBarRect,
  deriveSheetExportTask,
  evaluateSheetTitle,
  layoutTitleText,
  type SheetTitleFit,
} from './sheetDrawing';
import type { SheetSide } from './template';

export type SheetThemeId =
  'none' | 'mystery' | 'explorers' | 'stickers' | 'galaxy' | 'classic';

export type ThemedSheetThemeId = Exclude<SheetThemeId, 'none'>;

export interface SheetThemeSelection {
  id: SheetThemeId;
  revision: number;
}

export const SHEET_THEME_REVISION = 1;

export const SHEET_THEME_IDS: readonly SheetThemeId[] = [
  'mystery',
  'explorers',
  'stickers',
  'galaxy',
  'classic',
  'none',
];

export const DEFAULT_SHEET_THEME: SheetThemeSelection = {
  id: 'none',
  revision: SHEET_THEME_REVISION,
};

export const MISTERIO_SHEET_THEME: SheetThemeSelection = {
  id: 'mystery',
  revision: SHEET_THEME_REVISION,
};

/**
 * Reserved for GB-09 new-work initialization. Live creation keeps the legacy
 * Sin tema setting until the picker and default are activated together.
 */
export const NEW_SESSION_SHEET_THEME: SheetThemeSelection =
  MISTERIO_SHEET_THEME;

export function createNewSessionSheetTheme(): SheetThemeSelection {
  return {
    id: NEW_SESSION_SHEET_THEME.id,
    revision: NEW_SESSION_SHEET_THEME.revision,
  };
}

export function isSheetThemeId(value: unknown): value is SheetThemeId {
  return (
    typeof value === 'string' &&
    (SHEET_THEME_IDS as readonly string[]).includes(value)
  );
}

export function isSupportedSheetThemeSelection(
  value: unknown,
): value is SheetThemeSelection {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }

  const record = value as Record<string, unknown>;
  const keys = Object.keys(record);

  return (
    keys.length === 2 &&
    Object.hasOwn(record, 'id') &&
    Object.hasOwn(record, 'revision') &&
    isSheetThemeId(record.id) &&
    record.revision === SHEET_THEME_REVISION
  );
}

export function copySheetThemeSelection(
  selection: SheetThemeSelection,
): SheetThemeSelection {
  return { id: selection.id, revision: selection.revision };
}

export const EXPLORADORES_SHEET_THEME: SheetThemeSelection = {
  id: 'explorers',
  revision: SHEET_THEME_REVISION,
};

export const STICKERS_SHEET_THEME: SheetThemeSelection = {
  id: 'stickers',
  revision: SHEET_THEME_REVISION,
};

export const GALAXIA_SHEET_THEME: SheetThemeSelection = {
  id: 'galaxy',
  revision: SHEET_THEME_REVISION,
};

export const CLASICO_SHEET_THEME: SheetThemeSelection = {
  id: 'classic',
  revision: SHEET_THEME_REVISION,
};

export const THEMED_SHEET_THEME_SELECTIONS: readonly SheetThemeSelection[] = [
  MISTERIO_SHEET_THEME,
  EXPLORADORES_SHEET_THEME,
  STICKERS_SHEET_THEME,
  GALAXIA_SHEET_THEME,
  CLASICO_SHEET_THEME,
];

export const SHEET_THEME_CHOICES: readonly SheetThemeSelection[] = [
  ...THEMED_SHEET_THEME_SELECTIONS,
  DEFAULT_SHEET_THEME,
];

export class UnsupportedSheetThemeError extends Error {
  readonly selection: SheetThemeSelection;

  constructor(selection: SheetThemeSelection) {
    super('Esta versión no reconoce el tema del proyecto.');
    this.name = 'UnsupportedSheetThemeError';
    this.selection = selection;
  }
}

export interface SheetThemeCorePalette {
  paper: RgbColor;
  pattern: RgbColor;
  blue: RgbColor;
  red: RgbColor;
  nameInk: RgbColor;
  captions: RgbColor;
}

export type MysteryPalette = SheetThemeCorePalette;

export interface ExplorersPalette extends SheetThemeCorePalette {
  forest: RgbColor;
  leaf: RgbColor;
  lightLeaf: RgbColor;
  ivory: RgbColor;
  deepGreen: RgbColor;
  midGreen: RgbColor;
  brightGreen: RgbColor;
}

export interface StickersPalette extends SheetThemeCorePalette {
  shadow: RgbColor;
  pink: RgbColor;
  yellow: RgbColor;
  turquoise: RgbColor;
  white: RgbColor;
}

export interface GalaxyPalette extends SheetThemeCorePalette {
  cyan: RgbColor;
  yellow: RgbColor;
  white: RgbColor;
  constellation: RgbColor;
  faintStar: RgbColor;
}

export interface ClassicPalette extends SheetThemeCorePalette {
  dots: RgbColor;
  charcoal: RgbColor;
}

export interface NoneSheetThemeDefinition {
  kind: 'legacy';
  id: 'none';
  revision: 1;
  name: 'Sin tema';
  nameFont: 'helvetica';
  titleFont: 'helvetica';
  sideColors: Record<SheetSide, RgbColor>;
  creditColor: RgbColor;
}

export interface ThemedSheetThemeBase {
  kind: 'themed';
  revision: 1;
  name: string;
  nameFont: ThemedFontId;
  titleFont: ThemedFontId;
  sideColors: Record<SheetSide, RgbColor>;
  creditColor: RgbColor;
}

export interface MysterySheetThemeDefinition extends ThemedSheetThemeBase {
  id: 'mystery';
  name: 'Misterio';
  nameFont: 'fredoka-semibold';
  titleFont: 'fredoka-bold';
  palette: MysteryPalette;
}

export interface ExplorersSheetThemeDefinition extends ThemedSheetThemeBase {
  id: 'explorers';
  name: 'Exploradores';
  nameFont: 'nunito-extrabold';
  titleFont: 'baloo2-extrabold';
  palette: ExplorersPalette;
}

export interface StickersSheetThemeDefinition extends ThemedSheetThemeBase {
  id: 'stickers';
  name: 'Stickers';
  nameFont: 'fredoka-bold';
  titleFont: 'lilita-one';
  palette: StickersPalette;
}

export interface GalaxySheetThemeDefinition extends ThemedSheetThemeBase {
  id: 'galaxy';
  name: 'Galaxia';
  nameFont: 'barlow-semicondensed-bold';
  titleFont: 'barlow-condensed-black-italic';
  palette: GalaxyPalette;
}

export interface ClassicSheetThemeDefinition extends ThemedSheetThemeBase {
  id: 'classic';
  name: 'Clásico';
  nameFont: 'atkinson-hyperlegible-bold';
  titleFont: 'nunito-extrabold';
  palette: ClassicPalette;
}

export type ThemedSheetThemeDefinition =
  | MysterySheetThemeDefinition
  | ExplorersSheetThemeDefinition
  | StickersSheetThemeDefinition
  | GalaxySheetThemeDefinition
  | ClassicSheetThemeDefinition;

export type ResolvedSheetTheme =
  NoneSheetThemeDefinition | ThemedSheetThemeDefinition;

const BLACK: RgbColor = { r: 0, g: 0, b: 0 };
const WHITE: RgbColor = { r: 1, g: 1, b: 1 };
const CREDIT_DARK: RgbColor = rgbFromHex('#101C3F');

function rgbFromHex(hex: string): RgbColor {
  const value = hex.replace('#', '');
  return {
    r: Number.parseInt(value.slice(0, 2), 16) / 255,
    g: Number.parseInt(value.slice(2, 4), 16) / 255,
    b: Number.parseInt(value.slice(4, 6), 16) / 255,
  };
}

const MISTERIO_PALETTE: MysteryPalette = {
  paper: rgbFromHex('#E4FAF4'),
  pattern: rgbFromHex('#9DE2D5'),
  blue: rgbFromHex('#1746C4'),
  red: rgbFromHex('#D52D3D'),
  nameInk: rgbFromHex('#101C3F'),
  captions: rgbFromHex('#FFFFFF'),
};

const EXPLORERS_PALETTE: ExplorersPalette = {
  paper: rgbFromHex('#126451'),
  pattern: rgbFromHex('#37977B'),
  blue: rgbFromHex('#153D97'),
  red: rgbFromHex('#C52C39'),
  nameInk: rgbFromHex('#10213D'),
  captions: rgbFromHex('#FFF5D9'),
  forest: rgbFromHex('#126451'),
  leaf: rgbFromHex('#37977B'),
  lightLeaf: rgbFromHex('#83BF86'),
  ivory: rgbFromHex('#FFF5D9'),
  deepGreen: rgbFromHex('#207861'),
  midGreen: rgbFromHex('#2A8568'),
  brightGreen: rgbFromHex('#51AA7B'),
};

const STICKERS_PALETTE: StickersPalette = {
  paper: rgbFromHex('#C8C4FE'),
  pattern: rgbFromHex('#FF9FC2'),
  blue: rgbFromHex('#4834A8'),
  red: rgbFromHex('#C52B58'),
  nameInk: rgbFromHex('#29205B'),
  captions: rgbFromHex('#FFFFFF'),
  shadow: rgbFromHex('#8D64E8'),
  pink: rgbFromHex('#FF9FC2'),
  yellow: rgbFromHex('#FFE36A'),
  turquoise: rgbFromHex('#57E0CB'),
  white: rgbFromHex('#FFFFFF'),
};

const GALAXY_PALETTE: GalaxyPalette = {
  paper: rgbFromHex('#101C47'),
  pattern: rgbFromHex('#20E9F5'),
  blue: rgbFromHex('#2454D8'),
  red: rgbFromHex('#CF2447'),
  nameInk: rgbFromHex('#101C47'),
  captions: rgbFromHex('#FFFFFF'),
  cyan: rgbFromHex('#20E9F5'),
  yellow: rgbFromHex('#FFDA32'),
  white: rgbFromHex('#FFFFFF'),
  constellation: rgbFromHex('#375384'),
  faintStar: rgbFromHex('#8FC8FF'),
};

const CLASSIC_PALETTE: ClassicPalette = {
  paper: rgbFromHex('#FFFFFF'),
  pattern: rgbFromHex('#D8D5CC'),
  blue: rgbFromHex('#173E87'),
  red: rgbFromHex('#C2372A'),
  nameInk: rgbFromHex('#19202C'),
  captions: rgbFromHex('#FFFFFF'),
  dots: rgbFromHex('#D8D5CC'),
  charcoal: rgbFromHex('#19202C'),
};

const NONE_THEME: NoneSheetThemeDefinition = {
  kind: 'legacy',
  id: 'none',
  revision: 1,
  name: 'Sin tema',
  nameFont: 'helvetica',
  titleFont: 'helvetica',
  sideColors: SHEET_SIDE_COLORS,
  creditColor: BLACK,
};

export const MISTERIO_THEME: MysterySheetThemeDefinition = {
  kind: 'themed',
  id: 'mystery',
  revision: 1,
  name: 'Misterio',
  nameFont: 'fredoka-semibold',
  titleFont: 'fredoka-bold',
  palette: MISTERIO_PALETTE,
  sideColors: {
    blue: MISTERIO_PALETTE.blue,
    red: MISTERIO_PALETTE.red,
  },
  creditColor: MISTERIO_PALETTE.nameInk,
};

export const EXPLORADORES_THEME: ExplorersSheetThemeDefinition = {
  kind: 'themed',
  id: 'explorers',
  revision: 1,
  name: 'Exploradores',
  nameFont: 'nunito-extrabold',
  titleFont: 'baloo2-extrabold',
  palette: EXPLORERS_PALETTE,
  sideColors: {
    blue: EXPLORERS_PALETTE.blue,
    red: EXPLORERS_PALETTE.red,
  },
  creditColor: WHITE,
};

export const STICKERS_THEME: StickersSheetThemeDefinition = {
  kind: 'themed',
  id: 'stickers',
  revision: 1,
  name: 'Stickers',
  nameFont: 'fredoka-bold',
  titleFont: 'lilita-one',
  palette: STICKERS_PALETTE,
  sideColors: {
    blue: STICKERS_PALETTE.blue,
    red: STICKERS_PALETTE.red,
  },
  creditColor: CREDIT_DARK,
};

export const GALAXIA_THEME: GalaxySheetThemeDefinition = {
  kind: 'themed',
  id: 'galaxy',
  revision: 1,
  name: 'Galaxia',
  nameFont: 'barlow-semicondensed-bold',
  titleFont: 'barlow-condensed-black-italic',
  palette: GALAXY_PALETTE,
  sideColors: {
    blue: GALAXY_PALETTE.blue,
    red: GALAXY_PALETTE.red,
  },
  creditColor: WHITE,
};

export const CLASICO_THEME: ClassicSheetThemeDefinition = {
  kind: 'themed',
  id: 'classic',
  revision: 1,
  name: 'Clásico',
  nameFont: 'atkinson-hyperlegible-bold',
  titleFont: 'nunito-extrabold',
  palette: CLASSIC_PALETTE,
  sideColors: {
    blue: CLASSIC_PALETTE.blue,
    red: CLASSIC_PALETTE.red,
  },
  creditColor: CREDIT_DARK,
};

export const THEMED_SHEET_THEMES: readonly ThemedSheetThemeDefinition[] = [
  MISTERIO_THEME,
  EXPLORADORES_THEME,
  STICKERS_THEME,
  GALAXIA_THEME,
  CLASICO_THEME,
];

export function resolveSheetTheme(
  selection: SheetThemeSelection = DEFAULT_SHEET_THEME,
): ResolvedSheetTheme {
  if (selection.revision !== SHEET_THEME_REVISION) {
    throw new UnsupportedSheetThemeError(selection);
  }

  switch (selection.id) {
    case 'none':
      return NONE_THEME;
    case 'mystery':
      return MISTERIO_THEME;
    case 'explorers':
      return EXPLORADORES_THEME;
    case 'stickers':
      return STICKERS_THEME;
    case 'galaxy':
      return GALAXIA_THEME;
    case 'classic':
      return CLASICO_THEME;
    default:
      throw new UnsupportedSheetThemeError(selection);
  }
}

export function getSheetThemeNameFont(
  selection: SheetThemeSelection = DEFAULT_SHEET_THEME,
): PrintFontId {
  return resolveSheetTheme(selection).nameFont;
}

export function getSheetThemeTitleFont(
  selection: SheetThemeSelection = DEFAULT_SHEET_THEME,
): PrintFontId {
  return resolveSheetTheme(selection).titleFont;
}

export type ThemePathCommand =
  | { type: 'M'; x: number; y: number }
  | { type: 'L'; x: number; y: number }
  | {
      type: 'C';
      c1x: number;
      c1y: number;
      c2x: number;
      c2y: number;
      x: number;
      y: number;
    }
  | { type: 'Z' };

export interface ThemePathOperation {
  kind: 'path';
  role: string;
  key: string;
  commands: ThemePathCommand[];
  fill?: RgbColor;
  stroke?: RgbColor;
  strokeWidth?: number;
  lineCap?: 'butt' | 'round' | 'square';
  lineJoin?: 'miter' | 'round' | 'bevel';
  fillRule?: 'nonzero' | 'evenodd';
  clipRect?: Rect;
}

export interface ThemeRectOperation {
  kind: 'rect';
  role: string;
  key: string;
  rect: Rect;
  fill?: RgbColor;
  stroke?: RgbColor;
  strokeWidth?: number;
  clipRect?: Rect;
}

export interface ThemeLineOperation {
  kind: 'line';
  role: string;
  key: string;
  start: Point;
  end: Point;
  thickness: number;
  color: RgbColor;
  clipRect?: Rect;
}

export interface ThemeImageOperation {
  kind: 'image';
  role: 'cell-image';
  key: string;
  clipRect?: Rect;
  characterId: string;
  shape: LabelShape;
  mainPosition: number;
  cellIndex: number;
  rect: Rect;
  cropRect: Rect;
  sourceWidth: number;
  sourceHeight: number;
  targetPixels: Size;
  outputPixels: Size;
}

export interface ThemeTextOperation {
  kind: 'text';
  role: string;
  key: string;
  clipRect?: Rect;
  text: string;
  font: PrintFontId;
  fontSizePt: number;
  color: RgbColor;
  /** Center of the advance-box baseline in sheet millimeters. */
  center: Point;
  widthMm: number;
  rotation: 0 | 90;
  characterId?: string;
  shape?: LabelShape;
  mainPosition?: number;
  cellIndex?: number;
  url?: string;
  linkRect?: Rect;
}

export type ThemedSheetOperation =
  | ThemePathOperation
  | ThemeRectOperation
  | ThemeLineOperation
  | ThemeImageOperation
  | ThemeTextOperation;

export interface ThemedBlockedCell {
  shape: LabelShape;
  mainPosition: number;
  cellIndex: number;
  characterId: string;
  blocker: LabelFitBlocker;
}

export interface ThemedSheetPlan {
  theme: ThemedSheetThemeDefinition;
  side: SheetSide;
  sheet: Rect;
  operations: ThemedSheetOperation[];
  blockedCells: ThemedBlockedCell[];
  title: SheetTitleFit | null;
}

export interface ThemedSheetContent {
  characters: Record<string, CharacterRecord>;
  images: Record<string, ImageRecord>;
  includeCutMarks?: boolean;
  includeTitleBar?: boolean;
  colorGridLines?: boolean;
  title?: string;
  cropTargets?: CropTargets;
  labelTargets?: LabelTargets;
  creditYear?: number;
}

const MM_PER_POINT = 25.4 / 72;

export function themePathToSvgPath(
  commands: readonly ThemePathCommand[],
): string {
  return commands
    .map((command) => {
      if (command.type === 'Z') {
        return 'Z';
      }

      if (command.type === 'M' || command.type === 'L') {
        return `${command.type} ${formatNumber(command.x)} ${formatNumber(command.y)}`;
      }

      return `C ${formatNumber(command.c1x)} ${formatNumber(command.c1y)} ${formatNumber(command.c2x)} ${formatNumber(command.c2y)} ${formatNumber(command.x)} ${formatNumber(command.y)}`;
    })
    .join(' ');
}

function formatNumber(value: number): string {
  return String(Number(value.toFixed(4)));
}

interface ThemePathTransform {
  x: number;
  y: number;
  scale: number;
  rotationDeg: number;
  flipX?: boolean;
}

function transformPoint(point: Point, transform: ThemePathTransform): Point {
  const radians = (transform.rotationDeg * Math.PI) / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  const scaledX = (transform.flipX ? -point.x : point.x) * transform.scale;
  const scaledY = point.y * transform.scale;

  return {
    x: transform.x + scaledX * cos - scaledY * sin,
    y: transform.y + scaledX * sin + scaledY * cos,
  };
}

function transformCommands(
  commands: readonly ThemePathCommand[],
  transform: ThemePathTransform,
): ThemePathCommand[] {
  return commands.map((command) => {
    if (command.type === 'Z') {
      return command;
    }

    if (command.type === 'M' || command.type === 'L') {
      const point = transformPoint(command, transform);
      return { type: command.type, x: point.x, y: point.y };
    }

    const c1 = transformPoint({ x: command.c1x, y: command.c1y }, transform);
    const c2 = transformPoint({ x: command.c2x, y: command.c2y }, transform);
    const end = transformPoint({ x: command.x, y: command.y }, transform);

    return {
      type: 'C',
      c1x: c1.x,
      c1y: c1.y,
      c2x: c2.x,
      c2y: c2.y,
      x: end.x,
      y: end.y,
    };
  });
}

function getCommandsBounds(commands: readonly ThemePathCommand[]): Rect {
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;

  function include(x: number, y: number) {
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  }

  for (const command of commands) {
    if (command.type === 'Z') {
      continue;
    }

    if (command.type === 'C') {
      include(command.c1x, command.c1y);
      include(command.c2x, command.c2y);
    }

    include(command.x, command.y);
  }

  return {
    x: minX,
    y: minY,
    width: maxX - minX,
    height: maxY - minY,
  };
}

function expandRect(rect: Rect, amount: number): Rect {
  return {
    x: rect.x - amount,
    y: rect.y - amount,
    width: rect.width + amount * 2,
    height: rect.height + amount * 2,
  };
}

function rectsIntersect(left: Rect, right: Rect): boolean {
  return (
    left.x < right.x + right.width &&
    left.x + left.width > right.x &&
    left.y < right.y + right.height &&
    left.y + left.height > right.y
  );
}

function roundedRectCommands(rect: Rect, radius: number): ThemePathCommand[] {
  const r = Math.max(0, Math.min(radius, rect.width / 2, rect.height / 2));
  const k = 0.5522847498;
  const x = rect.x;
  const y = rect.y;
  const right = x + rect.width;
  const bottom = y + rect.height;

  if (r === 0) {
    return [
      { type: 'M', x, y },
      { type: 'L', x: right, y },
      { type: 'L', x: right, y: bottom },
      { type: 'L', x, y: bottom },
      { type: 'Z' },
    ];
  }

  return [
    { type: 'M', x: x + r, y },
    { type: 'L', x: right - r, y },
    {
      type: 'C',
      c1x: right - r * (1 - k),
      c1y: y,
      c2x: right,
      c2y: y + r * (1 - k),
      x: right,
      y: y + r,
    },
    { type: 'L', x: right, y: bottom - r },
    {
      type: 'C',
      c1x: right,
      c1y: bottom - r * (1 - k),
      c2x: right - r * (1 - k),
      c2y: bottom,
      x: right - r,
      y: bottom,
    },
    { type: 'L', x: x + r, y: bottom },
    {
      type: 'C',
      c1x: x + r * (1 - k),
      c1y: bottom,
      c2x: x,
      c2y: bottom - r * (1 - k),
      x,
      y: bottom - r,
    },
    { type: 'L', x, y: y + r },
    {
      type: 'C',
      c1x: x,
      c1y: y + r * (1 - k),
      c2x: x + r * (1 - k),
      c2y: y,
      x: x + r,
      y,
    },
    { type: 'Z' },
  ];
}

function circleCommands(center: Point, radius: number): ThemePathCommand[] {
  const k = 0.5522847498 * radius;
  const cx = center.x;
  const cy = center.y;

  return [
    { type: 'M', x: cx - radius, y: cy },
    {
      type: 'C',
      c1x: cx - radius,
      c1y: cy - k,
      c2x: cx - k,
      c2y: cy - radius,
      x: cx,
      y: cy - radius,
    },
    {
      type: 'C',
      c1x: cx + k,
      c1y: cy - radius,
      c2x: cx + radius,
      c2y: cy - k,
      x: cx + radius,
      y: cy,
    },
    {
      type: 'C',
      c1x: cx + radius,
      c1y: cy + k,
      c2x: cx + k,
      c2y: cy + radius,
      x: cx,
      y: cy + radius,
    },
    {
      type: 'C',
      c1x: cx - k,
      c1y: cy + radius,
      c2x: cx - radius,
      c2y: cy + k,
      x: cx - radius,
      y: cy,
    },
    { type: 'Z' },
  ];
}

const QUESTION_CURVE: readonly ThemePathCommand[] = [
  { type: 'M', x: -1.28, y: -1.35 },
  {
    type: 'C',
    c1x: -0.91,
    c1y: -2.69,
    c2x: 1.34,
    c2y: -2.55,
    x: 1.34,
    y: -1.21,
  },
  {
    type: 'C',
    c1x: 1.34,
    c1y: -0.16,
    c2x: 0,
    c2y: -0.3,
    x: 0,
    y: 0.72,
  },
];

const STAR_SHAPE: readonly ThemePathCommand[] = [
  { type: 'M', x: 0, y: -1 },
  {
    type: 'C',
    c1x: 0.15,
    c1y: -0.22,
    c2x: 0.22,
    c2y: -0.15,
    x: 0.84,
    y: 0,
  },
  {
    type: 'C',
    c1x: 0.22,
    c1y: 0.15,
    c2x: 0.15,
    c2y: 0.22,
    x: 0,
    y: 1,
  },
  {
    type: 'C',
    c1x: -0.15,
    c1y: 0.22,
    c2x: -0.22,
    c2y: 0.15,
    x: -0.84,
    y: 0,
  },
  {
    type: 'C',
    c1x: -0.22,
    c1y: -0.15,
    c2x: -0.15,
    c2y: -0.22,
    x: 0,
    y: -1,
  },
  { type: 'Z' },
];

const MISTERIO_PATTERN_BANDS = [
  {
    y: 3.95,
    questionScale: 0.66,
    starScale: 1.23,
    startsWithQuestion: true,
    firstTiltDeg: 15,
    secondTiltDeg: -17,
  },
  {
    y: 70.2,
    questionScale: 1,
    starScale: 2.1,
    startsWithQuestion: false,
    firstTiltDeg: 15,
    secondTiltDeg: -17,
  },
  {
    y: 111.625,
    questionScale: 0.84,
    starScale: 1.74,
    startsWithQuestion: true,
    firstTiltDeg: -17,
    secondTiltDeg: 15,
  },
  {
    y: 150.975,
    questionScale: 0.84,
    starScale: 1.74,
    startsWithQuestion: false,
    firstTiltDeg: -17,
    secondTiltDeg: 15,
  },
  {
    y: 188.6,
    questionScale: 0.66,
    starScale: 1.23,
    startsWithQuestion: true,
    firstTiltDeg: 15,
    secondTiltDeg: -17,
  },
] as const;

export function buildThemedSheetPlan(
  scene: SheetScene,
  theme: ThemedSheetThemeDefinition,
  content: ThemedSheetContent,
): ThemedSheetPlan {
  const cropTargets = content.cropTargets ?? GUESSBOARD_CROP_TARGETS;
  const labelTargets = content.labelTargets ?? GUESSBOARD_LABEL_TARGETS;
  const includeTitleBar = content.includeTitleBar ?? DEFAULT_INCLUDE_TITLE_BAR;
  const colorGridLines = content.colorGridLines ?? DEFAULT_COLOR_GRID_LINES;
  const title = content.title ?? DEFAULT_SHEET_TITLE;
  const sideColor = theme.sideColors[scene.side];
  const borderColor = colorGridLines ? sideColor : BLACK;
  const operations: ThemedSheetOperation[] = [];
  const blockedCells: ThemedBlockedCell[] = [];
  const titleBarRect = deriveSceneTitleBarRect(scene);
  const titleFit = includeTitleBar
    ? evaluateSheetTitle(title, titleBarRect, theme.titleFont)
    : null;

  const creditRect = deriveSceneCreditTextRect(scene);
  const creditText = createSheetCreditText(content.creditYear);
  const creditLayout = layoutTitleText(creditRect, CREDIT_FONT_SIZE_PT);
  const creditWidthMm =
    (measureLabelTextWidthUnits(creditText) / 1000) *
    CREDIT_FONT_SIZE_PT *
    MM_PER_POINT;
  const creditCenter = {
    x: creditLayout.centerX + creditLayout.baselineOffsetMm,
    y: creditLayout.centerY,
  };
  const creditAscentMm =
    (PROVISIONAL_FONT_ASCENDER / 1000) * CREDIT_FONT_SIZE_PT * MM_PER_POINT;
  const creditDescentMm =
    (Math.abs(PROVISIONAL_FONT_DESCENDER) / 1000) *
    CREDIT_FONT_SIZE_PT *
    MM_PER_POINT;
  const creditPaddingMm = CREDIT_LINK_PADDING_PT * MM_PER_POINT;
  const creditLinkRect: Rect = {
    x: creditCenter.x - creditAscentMm - creditPaddingMm,
    y: creditCenter.y - creditWidthMm / 2 - creditPaddingMm,
    width: creditAscentMm + creditDescentMm + creditPaddingMm * 2,
    height: creditWidthMm + creditPaddingMm * 2,
  };
  const firstMainLeft = scene.main.geometry.margins.left;
  const creditClearLeft = Math.max(0, creditRect.x - 0.3);
  const creditClearRight = Math.min(
    firstMainLeft - 0.8,
    creditRect.x + creditRect.width + 0.3,
  );
  const creditClearRect: Rect = {
    x: creditClearLeft,
    y: creditCenter.y - (creditWidthMm / 2 + 8),
    width: Math.max(0, creditClearRight - creditClearLeft),
    height: creditWidthMm + 16,
  };
  const titleBarProtection = expandRect(titleBarRect, 0.4);
  const protectedPatternRects = [
    expandRect(creditClearRect, 0.5),
    titleBarProtection,
  ];

  operations.push({
    kind: 'rect',
    role: 'sheet-base',
    key: 'sheet-base',
    rect: scene.sheet,
    fill: theme.palette.paper,
  });

  operations.push(
    ...buildThemePatternOperations(scene, theme, protectedPatternRects),
  );

  if (includeTitleBar && titleFit?.fits && titleFit.fontSizePt !== null) {
    operations.push({
      kind: 'path',
      role: 'title-tab',
      key: 'title-tab',
      commands: roundedRectCommands(titleBarRect, getTitleTabRadius(theme)),
      fill: sideColor,
    });

    const titleLayout = layoutTitleText(
      titleBarRect,
      titleFit.fontSizePt,
      theme.titleFont,
      titleFit.text,
    );
    operations.push({
      kind: 'text',
      role: 'title-text',
      key: 'title-text',
      text: titleFit.text,
      font: theme.titleFont,
      fontSizePt: titleFit.fontSizePt,
      color: SHEET_TITLE_TEXT_COLOR,
      center: {
        x: titleLayout.centerX + titleLayout.baselineOffsetMm,
        y: titleLayout.centerY,
      },
      widthMm: titleFit.advanceWidthMm ?? 0,
      rotation: 90,
    });
  }

  operations.push({
    kind: 'rect',
    role: 'credit-clear',
    key: 'credit-clear',
    rect: creditClearRect,
    fill: theme.palette.paper,
  });
  operations.push({
    kind: 'text',
    role: 'credit-text',
    key: 'credit-text',
    text: creditText,
    font: 'helvetica',
    fontSizePt: CREDIT_FONT_SIZE_PT,
    color: theme.creditColor,
    center: creditCenter,
    widthMm: creditWidthMm,
    rotation: 90,
    url: SHEET_CREDIT_URL,
    linkRect: creditLinkRect,
  });

  for (const cell of scene.main.cells) {
    operations.push(
      ...buildMainCellBackingOperations(
        theme,
        cell,
        borderColor,
        colorGridLines,
      ),
    );

    const character = cell.characterId
      ? content.characters[cell.characterId]
      : undefined;
    const image = character ? content.images[character.imageId] : undefined;

    if (character && image) {
      operations.push(...buildMainPortraitBackingOperations(theme, cell));

      const task = deriveSheetExportTask(character, image, 'main', cropTargets);
      operations.push({
        kind: 'image',
        role: 'cell-image',
        key: task.key,
        characterId: character.id,
        shape: 'main',
        mainPosition: cell.mainPosition,
        cellIndex: cell.index,
        rect: { ...cell.image },
        cropRect: task.cropRect,
        sourceWidth: task.sourceWidth,
        sourceHeight: task.sourceHeight,
        targetPixels: task.targetPixels,
        outputPixels: task.outputPixels,
      });
    }

    operations.push(...buildMainNameplateOperations(theme, cell, borderColor));

    if (character) {
      const nameFit = evaluateNameFit(
        character.name,
        labelTargets,
        theme.nameFont,
      );
      const labelFit = nameFit.main;
      const layout = layoutLabelText(labelFit, cell.label);

      if (labelFit.fits && labelFit.fontSizePt !== null && layout) {
        operations.push({
          kind: 'text',
          role: 'label-text',
          key: `${character.id}:main:label`,
          text: labelFit.text,
          font: theme.nameFont,
          fontSizePt: labelFit.fontSizePt,
          color: theme.palette.nameInk,
          center: { x: layout.centerX, y: layout.baselineY },
          widthMm: labelFit.advanceWidthMm ?? 0,
          rotation: 0,
          characterId: character.id,
          shape: 'main',
          mainPosition: cell.mainPosition,
          cellIndex: cell.index,
        });
      } else {
        blockedCells.push({
          shape: 'main',
          mainPosition: cell.mainPosition,
          cellIndex: cell.index,
          characterId: character.id,
          blocker: labelFit.blocker ?? {
            kind: 'overflow',
            shortMessage: 'No cabe en la etiqueta',
            message: 'El nombre no cabe en la etiqueta principal.',
          },
        });
      }
    }
  }

  const secretRows = new Map<number, typeof scene.secret.cells>();
  for (const cell of scene.secret.cells) {
    const rowCells = secretRows.get(cell.row) ?? [];
    rowCells.push(cell);
    secretRows.set(cell.row, rowCells);
  }

  for (const row of [...secretRows.keys()].sort((a, b) => a - b)) {
    const rowCells = secretRows.get(row) ?? [];
    const first = rowCells[0];

    if (!first) {
      continue;
    }

    const rowRect: Rect = {
      x: first.cell.x,
      y: first.cell.y,
      width: scene.secret.geometry.extent.width,
      height: first.cell.height,
    };
    operations.push({
      kind: 'rect',
      role: 'secret-row-backing',
      key: `secret-row-backing-${row}`,
      rect: rowRect,
      fill: getSecretRowBackingFill(theme),
    });

    for (const cell of rowCells) {
      const character = cell.characterId
        ? content.characters[cell.characterId]
        : undefined;
      const image = character ? content.images[character.imageId] : undefined;

      if (character && image) {
        operations.push(...buildSecretPortraitBackingOperations(theme, cell));

        const task = deriveSheetExportTask(
          character,
          image,
          'secret',
          cropTargets,
        );
        operations.push({
          kind: 'image',
          role: 'cell-image',
          key: task.key,
          characterId: character.id,
          shape: 'secret',
          mainPosition: cell.mainPosition,
          cellIndex: cell.index,
          rect: { ...cell.image },
          cropRect: task.cropRect,
          sourceWidth: task.sourceWidth,
          sourceHeight: task.sourceHeight,
          targetPixels: task.targetPixels,
          outputPixels: task.outputPixels,
        });
      }

      if (character) {
        const nameFit = evaluateNameFit(
          character.name,
          labelTargets,
          theme.nameFont,
        );
        const labelFit = nameFit.secret;
        const layout = layoutLabelText(labelFit, cell.label);

        if (labelFit.fits && labelFit.fontSizePt !== null && layout) {
          operations.push({
            kind: 'text',
            role: 'label-text',
            key: `${character.id}:secret:label`,
            text: labelFit.text,
            font: theme.nameFont,
            fontSizePt: labelFit.fontSizePt,
            color: theme.palette.nameInk,
            center: { x: layout.centerX, y: layout.baselineY },
            widthMm: labelFit.advanceWidthMm ?? 0,
            rotation: 0,
            characterId: character.id,
            shape: 'secret',
            mainPosition: cell.mainPosition,
            cellIndex: cell.index,
          });
        } else {
          blockedCells.push({
            shape: 'secret',
            mainPosition: cell.mainPosition,
            cellIndex: cell.index,
            characterId: character.id,
            blocker: labelFit.blocker ?? {
              kind: 'overflow',
              shortMessage: 'No cabe en la etiqueta',
              message: 'El nombre no cabe en la etiqueta secreta.',
            },
          });
        }
      }
    }

    const verticals = rowCells.length + 1;
    for (let column = 0; column < verticals; column += 1) {
      const x = rowRect.x + column * scene.secret.geometry.pitch.x;
      operations.push({
        kind: 'line',
        role: 'secret-border',
        key: `secret-border-${row}-v${column}`,
        start: { x, y: rowRect.y },
        end: { x, y: rowRect.y + rowRect.height },
        thickness: 0.35,
        color: borderColor,
      });
    }

    const halfStroke = 0.35 / 2;
    for (const y of [rowRect.y, rowRect.y + rowRect.height]) {
      operations.push({
        kind: 'line',
        role: 'secret-border',
        key: `secret-border-${row}-h${y === rowRect.y ? 'top' : 'bottom'}`,
        start: { x: rowRect.x - halfStroke, y },
        end: { x: rowRect.x + rowRect.width + halfStroke, y },
        thickness: 0.35,
        color: borderColor,
      });
    }

    const separatorY = rowRect.y + first.image.height;
    operations.push({
      kind: 'line',
      role: 'secret-separator',
      key: `secret-separator-${row}`,
      start: { x: rowRect.x, y: separatorY },
      end: { x: rowRect.x + rowRect.width, y: separatorY },
      thickness: 0.22,
      color: borderColor,
    });
  }

  operations.push({
    kind: 'rect',
    role: 'sheet-border',
    key: 'sheet-border',
    rect: scene.sheet,
    stroke: BLACK,
    strokeWidth: SHEET_BORDER_THICKNESS_MM,
  });

  if (content.includeCutMarks) {
    for (const [index, segment] of buildCutMarkSegments(
      { width: scene.sheet.width, height: scene.sheet.height },
      CUT_MARK_GAP_MM,
      CUT_MARK_LENGTH_MM,
    ).entries()) {
      operations.push({
        kind: 'line',
        role: 'cut-mark',
        key: `cut-mark-${index}`,
        start: segment.start,
        end: segment.end,
        thickness: CUT_MARK_THICKNESS_MM,
        color: BLACK,
      });
    }
  }

  return {
    theme,
    side: scene.side,
    sheet: { ...scene.sheet },
    operations,
    blockedCells,
    title: titleFit,
  };
}

function nameplateCommands(cell: SceneCellLike): ThemePathCommand[] {
  const left = cell.cell.x - 0.4;
  const right = cell.cell.x + cell.cell.width + 0.4;
  const top = cell.label.y;
  const radius = 1.8;
  const bottom = top + radius;
  const k = 0.5522847498;

  return [
    { type: 'M', x: left, y: bottom },
    {
      type: 'C',
      c1x: left,
      c1y: top + radius * (1 - k),
      c2x: left + radius * (1 - k),
      c2y: top,
      x: left + radius,
      y: top,
    },
    { type: 'L', x: right - radius, y: top },
    {
      type: 'C',
      c1x: right - radius * (1 - k),
      c1y: top,
      c2x: right,
      c2y: top + radius * (1 - k),
      x: right,
      y: bottom,
    },
  ];
}

type SceneCellLike = {
  cell: Rect;
  label: Rect;
};

function buildMisterioPattern(
  scene: SheetScene,
  patternColor: RgbColor,
  sparkColor: RgbColor,
  protectedRects: readonly Rect[],
): ThemedSheetOperation[] {
  const operations: ThemedSheetOperation[] = [];
  const sheet = scene.sheet;
  const clipRect = { ...sheet };
  let keyCounter = 0;

  function nextKey(role: string): string {
    keyCounter += 1;
    return `${role}-${keyCounter}`;
  }

  function isProtected(
    commands: readonly ThemePathCommand[],
    padding = 0,
  ): boolean {
    const bounds = expandRect(getCommandsBounds(commands), padding);
    return protectedRects.some((rect) => rectsIntersect(bounds, rect));
  }

  function addStar(
    role: string,
    center: Point,
    scale: number,
    fill: RgbColor,
    rotationDeg = 0,
  ) {
    const commands = transformCommands(STAR_SHAPE, {
      x: center.x,
      y: center.y,
      scale,
      rotationDeg,
    });

    if (isProtected(commands)) {
      return;
    }

    operations.push({
      kind: 'path',
      role,
      key: nextKey(role),
      commands,
      fill,
      fillRule: 'nonzero',
      clipRect,
    });
  }

  function addDot(role: string, center: Point, radius: number, fill: RgbColor) {
    const commands = circleCommands(center, radius);

    if (isProtected(commands)) {
      return;
    }

    operations.push({
      kind: 'path',
      role,
      key: nextKey(role),
      commands,
      fill,
      clipRect,
    });
  }

  function addQuestion(
    role: string,
    center: Point,
    scale: number,
    rotationDeg: number,
  ) {
    const transform = {
      x: center.x,
      y: center.y,
      scale,
      rotationDeg,
    };
    const curve = transformCommands(QUESTION_CURVE, transform);
    const dot = circleCommands(
      transformPoint({ x: 0, y: 2.08 }, transform),
      0.46 * scale,
    );

    if (isProtected(curve, (0.83 * scale) / 2) || isProtected(dot)) {
      return;
    }

    operations.push({
      kind: 'path',
      role: `${role}-curve`,
      key: nextKey(`${role}-curve`),
      commands: curve,
      stroke: patternColor,
      strokeWidth: 0.83 * scale,
      lineCap: 'round',
      lineJoin: 'round',
      clipRect,
    });
    operations.push({
      kind: 'path',
      role: `${role}-dot`,
      key: nextKey(`${role}-dot`),
      commands: dot,
      fill: patternColor,
      clipRect,
    });
  }

  const bandStartX = 6.6;
  const bandPitch = 15.75;
  const bandColumns = 17;

  for (const band of MISTERIO_PATTERN_BANDS) {
    let questionOrdinal = 0;

    for (let column = 0; column < bandColumns; column += 1) {
      const x = bandStartX + column * bandPitch;
      const center = { x, y: band.y };
      const isQuestion = band.startsWithQuestion
        ? column % 2 === 0
        : column % 2 === 1;

      if (isQuestion) {
        const rotationDeg =
          questionOrdinal % 2 === 0 ? band.firstTiltDeg : band.secondTiltDeg;
        addQuestion(
          'pattern-question',
          center,
          band.questionScale,
          rotationDeg,
        );
        questionOrdinal += 1;
        addDot(
          'pattern-dot',
          { x: x + 5.3, y: band.y + 1 },
          0.38,
          patternColor,
        );
        addStar(
          'pattern-white-spark',
          { x: x + 10.6, y: band.y - 0.7 },
          0.9,
          sparkColor,
        );
      } else {
        addStar('pattern-star', center, band.starScale, patternColor);
        addDot(
          'pattern-dot',
          { x: x + 5.3, y: band.y - 1 },
          0.38,
          patternColor,
        );
        addStar(
          'pattern-white-spark',
          { x: x + 10.6, y: band.y + 0.7 },
          0.9,
          sparkColor,
        );
      }
    }
  }

  const mainRow0 = scene.main.cells.filter((cell) => cell.row === 0);
  const mainGapColumns: number[] = [];

  for (let column = 0; column < mainRow0.length - 1; column += 1) {
    const cell = mainRow0[column]!;
    const next = mainRow0[column + 1]!;
    mainGapColumns.push(
      cell.cell.x +
        cell.cell.width +
        (next.cell.x - cell.cell.x - cell.cell.width) / 2,
    );
  }

  if (mainRow0.length > 0) {
    const last = mainRow0[mainRow0.length - 1]!;
    mainGapColumns.push(
      last.cell.x +
        last.cell.width +
        (sheet.width - last.cell.x - last.cell.width) / 2,
    );
  }

  const mainRowCenters = Array.from(
    new Set(scene.main.cells.map((cell) => cell.row)),
  )
    .sort((a, b) => a - b)
    .map((row) => {
      const cell = scene.main.cells.find((candidate) => candidate.row === row)!;
      return cell.cell.y + cell.cell.height / 2;
    });

  for (const [rowIndex, rowY] of mainRowCenters.entries()) {
    for (const [columnIndex, x] of mainGapColumns.entries()) {
      const isQuestion = (rowIndex + columnIndex) % 2 === 0;

      if (isQuestion) {
        addQuestion('pattern-gap-question', { x, y: rowY }, 0.65, -12);
      } else {
        addStar('pattern-gap-star', { x, y: rowY }, 1.31, patternColor);
      }

      addDot('pattern-gap-dot', { x, y: rowY - 10 }, 0.39, patternColor);
      addDot('pattern-gap-dot', { x, y: rowY + 10 }, 0.39, patternColor);
    }
  }

  const secretRow0 = scene.secret.cells.find((cell) => cell.row === 0);
  const secretRow1 = scene.secret.cells.find((cell) => cell.row === 1);
  if (secretRow0) {
    const secretGapY = secretRow1
      ? secretRow0.cell.y +
        secretRow0.cell.height +
        (secretRow1.cell.y - secretRow0.cell.y - secretRow0.cell.height) / 2
      : secretRow0.cell.y + secretRow0.cell.height + 2.475;
    const starStartX = 20;
    const starPitch = 21.6;
    const starCount = 12;

    for (let index = 0; index < starCount; index += 1) {
      const x = starStartX + index * starPitch;
      addStar('pattern-secret-star', { x, y: secretGapY }, 1.16, patternColor);

      if (index < starCount - 1) {
        addDot(
          'pattern-secret-dot',
          { x: x + starPitch / 2, y: secretGapY },
          0.4,
          patternColor,
        );
      }
    }
  }

  return operations;
}

function getTitleTabRadius(theme: ThemedSheetThemeDefinition): number {
  switch (theme.id) {
    case 'mystery':
      return 2.3;
    case 'explorers':
      return 1.1;
    case 'stickers':
      return 3.9;
    case 'galaxy':
      return 0.5;
    case 'classic':
      return 0;
  }
}

function getSecretRowBackingFill(theme: ThemedSheetThemeDefinition): RgbColor {
  return theme.id === 'explorers' ? theme.palette.ivory : WHITE;
}

function buildThemePatternOperations(
  scene: SheetScene,
  theme: ThemedSheetThemeDefinition,
  protectedRects: readonly Rect[],
): ThemedSheetOperation[] {
  switch (theme.id) {
    case 'mystery':
      return buildMisterioPattern(
        scene,
        theme.palette.pattern,
        WHITE,
        protectedRects,
      );
    case 'explorers':
      return buildExplorersPattern(scene, theme.palette, protectedRects);
    case 'stickers':
      return buildStickersPattern(scene, theme.palette, protectedRects);
    case 'galaxy':
      return buildGalaxyPattern(scene, theme.palette, protectedRects);
    case 'classic':
      return buildClassicPattern(scene, theme.palette, protectedRects);
  }
}

function buildMainCellBackingOperations(
  theme: ThemedSheetThemeDefinition,
  cell: SceneCell,
  borderColor: RgbColor,
  colorGridLines: boolean,
): ThemedSheetOperation[] {
  switch (theme.id) {
    case 'mystery':
      return [
        {
          kind: 'path',
          role: 'main-frame',
          key: `main-frame-${cell.index}`,
          commands: roundedRectCommands(
            {
              x: cell.cell.x - 0.54,
              y: cell.cell.y - 0.54,
              width: cell.cell.width + 1.08,
              height: cell.cell.height + 1.08,
            },
            1.55,
          ),
          fill: theme.palette.captions,
          stroke: borderColor,
          strokeWidth: 0.38,
          lineJoin: 'round',
        },
      ];
    case 'explorers':
      return [
        {
          kind: 'path',
          role: 'main-frame',
          key: `main-frame-${cell.index}`,
          commands: roundedRectCommands(expandRect(cell.cell, 0.32), 0.8),
          fill: theme.palette.ivory,
          stroke: borderColor,
          strokeWidth: 0.38,
          lineJoin: 'round',
        },
      ];
    case 'stickers': {
      const shadowRect = expandRect(cell.cell, 1.18);
      shadowRect.x += 0.59;
      shadowRect.y += 0.79;

      return [
        {
          kind: 'path',
          role: 'main-frame-shadow',
          key: `main-frame-shadow-${cell.index}`,
          commands: roundedRectCommands(shadowRect, 2.4),
          fill: theme.palette.shadow,
          fillRule: 'nonzero',
          lineJoin: 'round',
        },
        {
          kind: 'path',
          role: 'main-frame-backing',
          key: `main-frame-backing-${cell.index}`,
          commands: roundedRectCommands(expandRect(cell.cell, 1.18), 2.4),
          fill: WHITE,
          lineJoin: 'round',
        },
        {
          kind: 'path',
          role: 'main-frame',
          key: `main-frame-${cell.index}`,
          commands: roundedRectCommands(expandRect(cell.cell, 0.53), 1.55),
          fill: WHITE,
          stroke: borderColor,
          strokeWidth: 0.36,
          lineJoin: 'round',
        },
      ];
    }
    case 'galaxy':
      return [
        {
          kind: 'path',
          role: 'main-frame-rim',
          key: `main-frame-rim-${cell.index}`,
          commands: octagonCommands(expandRect(cell.cell, 1.48), 2.24),
          fill: theme.palette.cyan,
        },
        {
          kind: 'path',
          role: 'main-frame',
          key: `main-frame-${cell.index}`,
          commands: octagonCommands(expandRect(cell.cell, 1.21), 1.94),
          fill: borderColor,
        },
        ...buildGalaxyAccentOperations(cell, theme.palette.yellow),
      ];
    case 'classic':
      return [
        {
          kind: 'path',
          role: 'main-frame',
          key: `main-frame-${cell.index}`,
          commands: roundedRectCommands(cell.cell, 0),
          fill: WHITE,
          stroke: colorGridLines ? theme.palette.charcoal : BLACK,
          strokeWidth: 0.2,
        },
      ];
  }
}

function buildMainPortraitBackingOperations(
  theme: ThemedSheetThemeDefinition,
  cell: SceneCell,
): ThemedSheetOperation[] {
  if (theme.id === 'explorers' || theme.id === 'galaxy') {
    return [
      {
        kind: 'rect',
        role: 'cell-image-backing',
        key: `cell-image-backing-main-${cell.index}`,
        rect: { ...cell.image },
        fill: WHITE,
      },
    ];
  }

  return [];
}

function buildSecretPortraitBackingOperations(
  theme: ThemedSheetThemeDefinition,
  cell: SceneCell,
): ThemedSheetOperation[] {
  if (theme.id === 'explorers') {
    return [
      {
        kind: 'rect',
        role: 'cell-image-backing',
        key: `cell-image-backing-secret-${cell.index}`,
        rect: { ...cell.image },
        fill: WHITE,
      },
    ];
  }

  return [];
}

function buildMainNameplateOperations(
  theme: ThemedSheetThemeDefinition,
  cell: SceneCell,
  borderColor: RgbColor,
): ThemedSheetOperation[] {
  switch (theme.id) {
    case 'mystery':
      return [
        {
          kind: 'path',
          role: 'main-nameplate',
          key: `main-nameplate-${cell.index}`,
          commands: nameplateCommands(cell),
          stroke: borderColor,
          strokeWidth: 0.32,
          lineCap: 'round',
          lineJoin: 'round',
        },
      ];
    case 'explorers':
      return [
        {
          kind: 'line',
          role: 'main-nameplate',
          key: `main-nameplate-${cell.index}`,
          start: { x: cell.cell.x - 0.22, y: cell.label.y },
          end: {
            x: cell.cell.x + cell.cell.width + 0.22,
            y: cell.label.y,
          },
          thickness: 0.28,
          color: borderColor,
        },
      ];
    case 'stickers':
      return [
        {
          kind: 'path',
          role: 'main-nameplate',
          key: `main-nameplate-${cell.index}`,
          commands: roundedRectCommands(
            {
              x: cell.cell.x - 0.39,
              y: cell.label.y,
              width: cell.cell.width + 0.78,
              height: cell.label.height + 0.4,
            },
            2.5,
          ),
          fill: WHITE,
          stroke: borderColor,
          strokeWidth: 0.31,
          lineJoin: 'round',
        },
      ];
    case 'galaxy':
      return [
        {
          kind: 'path',
          role: 'main-nameplate',
          key: `main-nameplate-${cell.index}`,
          commands: galaxyCaptionCommands(cell),
          fill: WHITE,
        },
      ];
    case 'classic': {
      const y = cell.label.y + cell.label.height;

      return [
        {
          kind: 'line',
          role: 'main-nameplate',
          key: `main-nameplate-${cell.index}`,
          start: { x: cell.cell.x - 0.09, y },
          end: { x: cell.cell.x + cell.cell.width + 0.09, y },
          thickness: 0.48,
          color: borderColor,
        },
      ];
    }
  }
}

function polygonCommands(points: readonly Point[]): ThemePathCommand[] {
  const commands: ThemePathCommand[] = [];

  points.forEach((point, index) => {
    commands.push({
      type: index === 0 ? 'M' : 'L',
      x: point.x,
      y: point.y,
    });
  });
  commands.push({ type: 'Z' });
  return commands;
}

function octagonCommands(rect: Rect, cut: number): ThemePathCommand[] {
  const c = Math.max(0, Math.min(cut, rect.width / 2, rect.height / 2));
  const left = rect.x;
  const top = rect.y;
  const right = rect.x + rect.width;
  const bottom = rect.y + rect.height;

  return polygonCommands([
    { x: left + c, y: top },
    { x: right - c, y: top },
    { x: right, y: top + c },
    { x: right, y: bottom - c },
    { x: right - c, y: bottom },
    { x: left + c, y: bottom },
    { x: left, y: bottom - c },
    { x: left, y: top + c },
  ]);
}

function galaxyCaptionCommands(cell: SceneCell): ThemePathCommand[] {
  const left = cell.cell.x;
  const right = left + cell.cell.width;
  const top = cell.label.y;
  const bottom = top + cell.label.height;
  const inset = 1.66;

  return polygonCommands([
    { x: left + inset, y: top },
    { x: right, y: top },
    { x: right - inset, y: bottom },
    { x: left, y: bottom },
  ]);
}

function buildGalaxyAccentOperations(
  cell: SceneCell,
  fill: RgbColor,
): ThemedSheetOperation[] {
  const left = cell.cell.x;
  const right = left + cell.cell.width;
  const top = cell.cell.y;
  const bottom = top + cell.cell.height;
  const upperOuter = top - 1.42;
  const upperInner = top - 0.31;
  const lowerInner = bottom + 0.31;
  const lowerOuter = bottom + 1.42;
  const slashes: Point[][] = [
    [
      { x: left + 1.1, y: upperOuter },
      { x: left + 2.4, y: upperOuter },
      { x: left + 1.58, y: upperInner },
      { x: left + 0.28, y: upperInner },
    ],
    [
      { x: left + 3.05, y: upperOuter },
      { x: left + 4.35, y: upperOuter },
      { x: left + 3.53, y: upperInner },
      { x: left + 2.23, y: upperInner },
    ],
    [
      { x: right - 0.28, y: lowerInner },
      { x: right - 1.58, y: lowerInner },
      { x: right - 2.4, y: lowerOuter },
      { x: right - 1.1, y: lowerOuter },
    ],
    [
      { x: right - 2.23, y: lowerInner },
      { x: right - 3.53, y: lowerInner },
      { x: right - 4.35, y: lowerOuter },
      { x: right - 3.05, y: lowerOuter },
    ],
  ];

  return slashes.map((points, index) => ({
    kind: 'path',
    role: 'main-frame-accent',
    key: `main-frame-accent-${cell.index}-${index}`,
    commands: polygonCommands(points),
    fill,
  }));
}

function leafCommands(length: number, width: number): ThemePathCommand[] {
  const halfWidth = width / 2;

  return [
    { type: 'M', x: 0, y: 0 },
    {
      type: 'C',
      c1x: length * 0.22,
      c1y: -halfWidth,
      c2x: length * 0.68,
      c2y: -halfWidth,
      x: length,
      y: 0,
    },
    {
      type: 'C',
      c1x: length * 0.68,
      c1y: halfWidth,
      c2x: length * 0.22,
      c2y: halfWidth,
      x: 0,
      y: 0,
    },
    { type: 'Z' },
  ];
}

function createFernCommands(
  length: number,
  transform: ThemePathTransform,
): { stem: ThemePathCommand[]; leaflets: ThemePathCommand[] } {
  const stem: ThemePathCommand[] = [
    { type: 'M', x: 0, y: 0 },
    {
      type: 'C',
      c1x: length * 0.33,
      c1y: -length * 0.04,
      c2x: length * 0.66,
      c2y: -length * 0.04,
      x: length,
      y: 0,
    },
  ];
  const leaflets: ThemePathCommand[] = [];

  for (let index = 0; index < 7; index += 1) {
    const t = 0.16 + index * 0.11;
    const x = length * t;
    const y = -0.04 * length * 4 * t * (1 - t);
    const leafletLength = length * 0.27 * (1 - 0.45 * t);
    const leafletWidth = leafletLength * 0.38;

    for (const side of [-1, 1]) {
      leaflets.push(
        ...transformCommands(leafCommands(leafletLength, leafletWidth), {
          x,
          y,
          scale: 1,
          rotationDeg: side * 55,
        }),
      );
    }
  }

  leaflets.push(
    ...transformCommands(leafCommands(length * 0.17, length * 0.06), {
      x: length,
      y: 0,
      scale: 1,
      rotationDeg: 0,
    }),
  );

  return {
    stem: transformCommands(stem, transform),
    leaflets: transformCommands(leaflets, transform),
  };
}

function starPolygonCommands(
  points: number,
  outerRadius: number,
  innerRadius: number,
): ThemePathCommand[] {
  const vertices: Point[] = [];

  for (let index = 0; index < points * 2; index += 1) {
    const radius = index % 2 === 0 ? outerRadius : innerRadius;
    const angle = (-90 + (index * 180) / points) * (Math.PI / 180);
    vertices.push({
      x: Math.cos(angle) * radius,
      y: Math.sin(angle) * radius,
    });
  }

  return polygonCommands(vertices);
}

type ThemePathStyle = Pick<
  ThemePathOperation,
  'fill' | 'stroke' | 'strokeWidth' | 'lineCap' | 'lineJoin' | 'fillRule'
>;

function unionRects(rects: readonly Rect[]): Rect {
  const minX = Math.min(...rects.map((rect) => rect.x));
  const minY = Math.min(...rects.map((rect) => rect.y));
  const maxX = Math.max(...rects.map((rect) => rect.x + rect.width));
  const maxY = Math.max(...rects.map((rect) => rect.y + rect.height));
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

function buildExplorersPattern(
  scene: SheetScene,
  palette: ExplorersPalette,
  protectedRects: readonly Rect[],
): ThemedSheetOperation[] {
  const operations: ThemedSheetOperation[] = [];
  const sheet = scene.sheet;
  const clipRect = { ...sheet };
  let keyCounter = 0;

  function nextKey(role: string): string {
    keyCounter += 1;
    return `${role}-${keyCounter}`;
  }

  function addShape(
    role: string,
    commands: ThemePathCommand[],
    style: ThemePathStyle,
    padding = 0,
  ) {
    const bounds = expandRect(getCommandsBounds(commands), padding);

    if (!rectsIntersect(bounds, sheet)) {
      return;
    }

    if (protectedRects.some((rect) => rectsIntersect(bounds, rect))) {
      return;
    }

    operations.push({
      kind: 'path',
      role,
      key: nextKey(role),
      commands,
      ...style,
      clipRect,
    });
  }

  const tileWidth = 51;
  const tileHeight = 40;
  const rowShift = 21;
  const maxRow = Math.ceil(sheet.height / tileHeight);
  const maxColumn = Math.ceil(sheet.width / tileWidth);

  for (let row = -1; row <= maxRow; row += 1) {
    for (let column = -1; column <= maxColumn; column += 1) {
      const ax = column * tileWidth + (row % 2 !== 0 ? rowShift : 0);
      const ay = row * tileHeight;
      const flipX = (Math.abs(row + column) & 1) === 1;
      const transform = (x: number, y: number, rotationDeg: number) => ({
        x: ax + x,
        y: ay + y,
        scale: 1,
        rotationDeg,
        flipX,
      });

      addShape(
        'pattern-broad-leaf',
        transformCommands(leafCommands(28, 11), transform(7, 29, -65)),
        { fill: palette.deepGreen, fillRule: 'nonzero' },
      );
      addShape(
        'pattern-broad-leaf',
        transformCommands(leafCommands(26, 10), transform(44, 12, 115)),
        { fill: palette.midGreen, fillRule: 'nonzero' },
      );
      addShape(
        'pattern-small-leaf',
        transformCommands(leafCommands(14, 6), transform(27, 34, -20)),
        { fill: palette.lightLeaf, fillRule: 'nonzero' },
      );

      const fern1 = createFernCommands(28, transform(10, 38, -82));
      addShape('pattern-fern-stem', fern1.stem, {
        stroke: palette.brightGreen,
        strokeWidth: 0.48,
        lineCap: 'round',
      });
      addShape('pattern-fern-leaflets', fern1.leaflets, {
        fill: palette.lightLeaf,
        fillRule: 'nonzero',
      });

      const fern2 = createFernCommands(26, transform(48, 38, -102));
      addShape('pattern-fern-stem', fern2.stem, {
        stroke: palette.leaf,
        strokeWidth: 0.46,
        lineCap: 'round',
      });
      addShape('pattern-fern-leaflets', fern2.leaflets, {
        fill: palette.brightGreen,
        fillRule: 'nonzero',
      });
    }
  }

  return operations;
}

function buildStickersPattern(
  scene: SheetScene,
  palette: StickersPalette,
  protectedRects: readonly Rect[],
): ThemedSheetOperation[] {
  const operations: ThemedSheetOperation[] = [];
  const sheet = scene.sheet;
  const clipRect = { ...sheet };
  let keyCounter = 0;

  function nextKey(role: string): string {
    keyCounter += 1;
    return `${role}-${keyCounter}`;
  }

  function isVisibleAndClear(bounds: Rect): boolean {
    return (
      rectsIntersect(bounds, sheet) &&
      !protectedRects.some((rect) => rectsIntersect(bounds, rect))
    );
  }

  function addShape(
    role: string,
    commands: ThemePathCommand[],
    style: ThemePathStyle,
  ) {
    const bounds = getCommandsBounds(commands);

    if (!isVisibleAndClear(bounds)) {
      return;
    }

    operations.push({
      kind: 'path',
      role,
      key: nextKey(role),
      commands,
      ...style,
      clipRect,
    });
  }

  const tileWidth = 41;
  const tileHeight = 31;
  const rowShift = 9;

  for (let row = -1; row <= sheet.height / tileHeight; row += 1) {
    for (let column = -1; column <= sheet.width / tileWidth; column += 1) {
      const ax = column * tileWidth + (row % 2 !== 0 ? rowShift : 0);
      const ay = row * tileHeight;
      const translate = (commands: ThemePathCommand[]) =>
        transformCommands(commands, {
          x: ax,
          y: ay,
          scale: 1,
          rotationDeg: 0,
        });

      addShape(
        'pattern-sticker-star',
        translate(
          transformCommands(starPolygonCommands(5, 2.5, 1.05), {
            x: 6,
            y: 8,
            scale: 1,
            rotationDeg: -8,
          }),
        ),
        {
          fill: palette.yellow,
          stroke: palette.yellow,
          strokeWidth: 0.42,
          lineJoin: 'round',
        },
      );

      const fruitShapes: { role: string; commands: ThemePathCommand[] }[] = [
        {
          role: 'pattern-sticker-fruit',
          commands: translate(circleCommands({ x: 32, y: 21.8 }, 1.8)),
        },
        {
          role: 'pattern-sticker-fruit',
          commands: translate(circleCommands({ x: 34.1, y: 20.8 }, 1.6)),
        },
        {
          role: 'pattern-sticker-fruit-leaf',
          commands: translate(
            transformCommands(leafCommands(2.8, 1.4), {
              x: 34,
              y: 18.4,
              scale: 1,
              rotationDeg: -35,
            }),
          ),
        },
      ];
      const fruitBounds = unionRects(
        fruitShapes.map((shape) => getCommandsBounds(shape.commands)),
      );

      if (isVisibleAndClear(fruitBounds)) {
        for (const shape of fruitShapes) {
          operations.push({
            kind: 'path',
            role: shape.role,
            key: nextKey(shape.role),
            commands: shape.commands,
            fill:
              shape.role === 'pattern-sticker-fruit-leaf'
                ? palette.turquoise
                : palette.pink,
            fillRule: 'nonzero',
            clipRect,
          });
        }
      }

      addShape(
        'pattern-sticker-curl',
        translate([
          { type: 'M', x: 18.8, y: 25.2 },
          {
            type: 'C',
            c1x: 18.2,
            c1y: 23.6,
            c2x: 19.4,
            c2y: 22.4,
            x: 20.9,
            y: 22.4,
          },
          {
            type: 'C',
            c1x: 22.6,
            c1y: 22.4,
            c2x: 23.5,
            c2y: 23.7,
            x: 23.3,
            y: 25.1,
          },
          {
            type: 'C',
            c1x: 23.1,
            c1y: 26.5,
            c2x: 21.6,
            c2y: 27,
            x: 20.4,
            y: 26.3,
          },
          {
            type: 'C',
            c1x: 19.3,
            c1y: 25.6,
            c2x: 19.5,
            c2y: 24.3,
            x: 20.5,
            y: 23.9,
          },
        ]),
        {
          stroke: palette.turquoise,
          strokeWidth: 0.86,
          lineCap: 'round',
          lineJoin: 'round',
        },
      );

      addShape(
        'pattern-sticker-sparkle',
        translate(
          transformCommands(STAR_SHAPE, {
            x: 16,
            y: 6,
            scale: 1.9,
            rotationDeg: 15,
          }),
        ),
        { fill: palette.white },
      );
      addShape(
        'pattern-sticker-sparkle',
        translate(
          transformCommands(STAR_SHAPE, {
            x: 38,
            y: 12,
            scale: 1.5,
            rotationDeg: -12,
          }),
        ),
        { fill: palette.white },
      );
    }
  }

  return operations;
}

function buildGalaxyPattern(
  scene: SheetScene,
  palette: GalaxyPalette,
  protectedRects: readonly Rect[],
): ThemedSheetOperation[] {
  const operations: ThemedSheetOperation[] = [];
  const sheet = scene.sheet;
  const clipRect = { ...sheet };
  let keyCounter = 0;

  function nextKey(role: string): string {
    keyCounter += 1;
    return `${role}-${keyCounter}`;
  }

  function addShape(
    role: string,
    commands: ThemePathCommand[],
    style: ThemePathStyle,
    padding = 0,
  ) {
    const bounds = expandRect(getCommandsBounds(commands), padding);

    if (!rectsIntersect(bounds, sheet)) {
      return;
    }

    if (protectedRects.some((rect) => rectsIntersect(bounds, rect))) {
      return;
    }

    operations.push({
      kind: 'path',
      role,
      key: nextKey(role),
      commands,
      ...style,
      clipRect,
    });
  }

  const tileWidth = 49;
  const tileHeight = 32;
  const rowShift = 18;
  const constellationPoints: readonly Point[] = [
    { x: 4, y: 10 },
    { x: 16, y: 3 },
    { x: 21, y: 9 },
    { x: 34, y: 2 },
    { x: 41, y: 12 },
  ];
  const faintStars: readonly Point[] = [
    { x: 7, y: 20 },
    { x: 14, y: 14 },
    { x: 28, y: 27 },
    { x: 43, y: 8 },
  ];

  for (let row = -1; row <= sheet.height / tileHeight; row += 1) {
    for (let column = -1; column <= sheet.width / tileWidth; column += 1) {
      const ax = column * tileWidth + (row % 2 !== 0 ? rowShift : 0);
      const ay = row * tileHeight;
      const translate = (commands: ThemePathCommand[]) =>
        transformCommands(commands, {
          x: ax,
          y: ay,
          scale: 1,
          rotationDeg: 0,
        });

      const constellationCommands: ThemePathCommand[] = [];
      constellationPoints.forEach((point, index) => {
        constellationCommands.push({
          type: index === 0 ? 'M' : 'L',
          x: point.x,
          y: point.y,
        });
      });
      addShape(
        'pattern-constellation',
        translate(constellationCommands),
        {
          stroke: palette.constellation,
          strokeWidth: 0.17,
          lineCap: 'round',
          lineJoin: 'round',
        },
        0.085,
      );

      for (const point of constellationPoints) {
        addShape(
          'pattern-constellation-node',
          translate(circleCommands(point, 0.38)),
          { fill: palette.cyan },
        );
      }

      for (const point of faintStars) {
        addShape('pattern-faint-star', translate(circleCommands(point, 0.14)), {
          fill: palette.faintStar,
        });
      }

      addShape(
        'pattern-gold-sparkle',
        translate(
          transformCommands(STAR_SHAPE, {
            x: 28,
            y: 21,
            scale: 1.15,
            rotationDeg: 15,
          }),
        ),
        { fill: palette.yellow },
      );
    }
  }

  return operations;
}

function buildClassicPattern(
  scene: SheetScene,
  palette: ClassicPalette,
  protectedRects: readonly Rect[],
): ThemedSheetOperation[] {
  const operations: ThemedSheetOperation[] = [];
  const sheet = scene.sheet;
  const clipRect = { ...sheet };
  const secretRows = new Map<number, SceneCell[]>();

  for (const cell of scene.secret.cells) {
    const rowCells = secretRows.get(cell.row) ?? [];
    rowCells.push(cell);
    secretRows.set(cell.row, rowCells);
  }

  const rowRects: Rect[] = [...secretRows.values()]
    .filter((rowCells) => rowCells.length > 0)
    .map((rowCells) => {
      const first = rowCells[0]!;
      return {
        x: first.cell.x,
        y: first.cell.y,
        width: scene.secret.geometry.extent.width,
        height: first.cell.height,
      };
    });
  const opaqueRects: Rect[] = [
    ...scene.main.cells.map((cell) => cell.cell),
    ...rowRects,
  ];
  const skipRects = [...protectedRects, ...opaqueRects];
  const radius = 0.16;
  const pitch = 3;
  let keyCounter = 0;

  for (let y = 1.5; y <= sheet.height; y += pitch) {
    for (let x = 2; x <= sheet.width; x += pitch) {
      const bounds: Rect = {
        x: x - radius,
        y: y - radius,
        width: radius * 2,
        height: radius * 2,
      };

      if (skipRects.some((rect) => rectsIntersect(bounds, rect))) {
        continue;
      }

      keyCounter += 1;
      operations.push({
        kind: 'path',
        role: 'pattern-dot',
        key: `pattern-dot-${keyCounter}`,
        commands: circleCommands({ x, y }, radius),
        fill: palette.dots,
        clipRect,
      });
    }
  }

  return operations;
}
