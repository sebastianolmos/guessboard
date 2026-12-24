import {
  useCallback,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
  type SVGProps,
} from 'react';
import {
  DndContext,
  DragOverlay,
  MouseSensor,
  TouchSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type Announcements,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import styles from '../App.module.css';
import { GUESSBOARD_CROP_TARGETS, calculateFraming } from '../domain/crop';
import {
  evaluateNameFit,
  layoutCenteredText,
  layoutLabelText,
  type CenteredTextLayout,
  type LabelFitBlockerKind,
} from '../domain/nameFit';
import type { Rect } from '../domain/primitives';
import {
  CREDIT_FONT_SIZE_PT,
  SHEET_CREDIT_URL,
  SHEET_SIDE_COLORS,
  createSheetCreditText,
  deriveSceneCreditTextRect,
  deriveSceneTitleBarRect,
  evaluateSheetTitle,
  layoutTitleText,
} from '../domain/sheetDrawing';
import { getThemedFontCss, type PrintFontId } from '../domain/printFonts';
import {
  DEFAULT_SHEET_THEME,
  buildThemedSheetPlan,
  resolveSheetTheme,
  themePathToSvgPath,
  type SheetThemeSelection,
  type ThemedSheetOperation,
  type ThemedSheetThemeDefinition,
} from '../domain/sheetTheme';
import {
  createSheetScene,
  type SceneCell,
  type SceneGrid,
} from '../domain/scene';
import {
  getCharacterDisplayName,
  type CharacterRecord,
  type ImageRecord,
} from '../domain/session';
import { GUESSBOARD_TEMPLATE, type SheetSide } from '../domain/template';

const SHEET_FONT_FAMILY = 'Helvetica, Arial, sans-serif';
const SHEET_BLOCKER_FONT_SIZE_PT = 6;
const SHEET_PLACEHOLDER_FONT_SIZE_PT = 6;
const DRAG_CLICK_SUPPRESSION_MS = 400;
const BLOCKER_SHEET_MESSAGES: Record<LabelFitBlockerKind, string> = {
  blank: 'Nombre vacío',
  'missing-glyphs': 'No imprimible',
  overflow: 'No cabe',
};

const SIDE_DESCRIPTIONS: Record<SheetSide, string> = {
  blue: 'azul',
  red: 'rojo',
};
const SHEET_INK_CSS = '#111827';

function rgbToCss(color: { r: number; g: number; b: number }): string {
  return `rgb(${Math.round(color.r * 255)}, ${Math.round(color.g * 255)}, ${Math.round(color.b * 255)})`;
}

interface SheetPreviewProps {
  side: SheetSide;
  slots: readonly (string | null)[];
  characters: Record<string, CharacterRecord>;
  images: Record<string, ImageRecord>;
  selectedPosition: number | null;
  onSelectPosition: (positionIndex: number) => void;
  onSwapPositions: (fromIndex: number, toIndex: number) => void;
  onCancelSelection: () => void;
  onDragStart: () => void;
  onDragCancel: () => void;
  includeTitleBar: boolean;
  colorGridLines: boolean;
  title: string;
  theme?: SheetThemeSelection;
}

interface SheetGridProps {
  grid: SceneGrid;
  characters: Record<string, CharacterRecord>;
  images: Record<string, ImageRecord>;
  selectedPosition?: number | null;
  onSelectPosition?: (positionIndex: number) => void;
  renderArtwork?: boolean;
  nameFont?: PrintFontId;
}

interface SheetCellProps {
  cell: SceneCell;
  characters: Record<string, CharacterRecord>;
  images: Record<string, ImageRecord>;
  interactive?: boolean;
  selected?: boolean;
  onSelectPosition?: (positionIndex: number) => void;
  renderArtwork?: boolean;
  nameFont?: PrintFontId;
}

function getPositionIndex(data: unknown): number | null {
  if (typeof data !== 'object' || data === null) {
    return null;
  }

  const value = (data as { positionIndex?: unknown }).positionIndex;

  return typeof value === 'number' && Number.isInteger(value) ? value : null;
}

const DND_ACCESSIBILITY: {
  screenReaderInstructions: { draggable: string };
  announcements: Announcements;
} = {
  screenReaderInstructions: {
    draggable:
      'Para mover una casilla con el teclado, selecciónala con Intro o Espacio y elige otra casilla principal. Con ratón, arrástrala; en pantalla táctil, mantén pulsada la casilla.',
  },
  announcements: {
    onDragStart({ active }) {
      const positionIndex = getPositionIndex(active.data.current);

      return positionIndex === null
        ? undefined
        : `Arrastrando la posición ${positionIndex + 1}.`;
    },
    onDragOver({ active, over }) {
      const positionIndex = getPositionIndex(active.data.current);
      const overPositionIndex = over
        ? getPositionIndex(over.data.current)
        : null;

      return positionIndex !== null &&
        overPositionIndex !== null &&
        positionIndex !== overPositionIndex
        ? `Posición ${positionIndex + 1} sobre la posición ${overPositionIndex + 1}.`
        : undefined;
    },
    onDragEnd({ active, over }) {
      const positionIndex = getPositionIndex(active.data.current);
      const overPositionIndex = over
        ? getPositionIndex(over.data.current)
        : null;

      if (
        positionIndex === null ||
        overPositionIndex === null ||
        positionIndex === overPositionIndex
      ) {
        return 'Movimiento cancelado. Las posiciones no han cambiado.';
      }

      return `Intercambiadas las posiciones ${positionIndex + 1} y ${overPositionIndex + 1}.`;
    },
    onDragCancel({ active }) {
      const positionIndex = getPositionIndex(active.data.current);

      return positionIndex === null
        ? 'Movimiento cancelado. Las posiciones no han cambiado.'
        : `Movimiento cancelado en la posición ${positionIndex + 1}. Las posiciones no han cambiado.`;
    },
  },
};

export function SheetPreview(props: SheetPreviewProps) {
  const theme = resolveSheetTheme(props.theme ?? DEFAULT_SHEET_THEME);

  if (theme.kind === 'legacy') {
    return <LegacySheetPreview {...props} />;
  }

  return <ThemedSheetPreview {...props} theme={theme} />;
}

function LegacySheetPreview({
  side,
  slots,
  characters,
  images,
  selectedPosition,
  onSelectPosition,
  onSwapPositions,
  onCancelSelection,
  onDragStart,
  onDragCancel,
  includeTitleBar,
  colorGridLines,
  title,
}: SheetPreviewProps) {
  const scene = createSheetScene(GUESSBOARD_TEMPLATE, side, { main: slots });
  const sideDescription = SIDE_DESCRIPTIONS[side];
  const sideColor = SHEET_SIDE_COLORS[side];
  const sideColorCss = rgbToCss(sideColor);
  const gridLineColor = colorGridLines ? sideColorCss : SHEET_INK_CSS;
  const titleBarRect = deriveSceneTitleBarRect(scene);
  const titleFit = includeTitleBar
    ? evaluateSheetTitle(title, titleBarRect)
    : null;
  const titleLayout =
    titleFit?.fits && titleFit.fontSizePt !== null
      ? layoutTitleText(titleBarRect, titleFit.fontSizePt)
      : null;
  const creditRect = deriveSceneCreditTextRect(scene);
  const creditLayout = layoutTitleText(creditRect, CREDIT_FONT_SIZE_PT);
  const creditText = createSheetCreditText();
  const [draggedPosition, setDraggedPosition] = useState<number | null>(null);
  const suppressClickUntilRef = useRef(0);
  const sensors = useSensors(
    useSensor(MouseSensor, {
      activationConstraint: { distance: 6 },
    }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 220, tolerance: 8 },
    }),
  );
  const draggedCharacterId =
    draggedPosition !== null ? (slots[draggedPosition] ?? null) : null;
  const draggedCharacter = draggedCharacterId
    ? characters[draggedCharacterId]
    : undefined;
  const draggedImage = draggedCharacter
    ? images[draggedCharacter.imageId]
    : undefined;

  function handleDragStart(event: DragStartEvent) {
    const positionIndex = getPositionIndex(event.active.data.current);

    if (positionIndex === null) {
      return;
    }

    setDraggedPosition(positionIndex);
    onDragStart();
  }

  function handleDragEnd(event: DragEndEvent) {
    const fromIndex = getPositionIndex(event.active.data.current);
    const toIndex = event.over
      ? getPositionIndex(event.over.data.current)
      : null;

    setDraggedPosition(null);
    suppressClickUntilRef.current = Date.now() + DRAG_CLICK_SUPPRESSION_MS;

    if (fromIndex === null || toIndex === null || fromIndex === toIndex) {
      onDragCancel();
      return;
    }

    onSwapPositions(fromIndex, toIndex);
  }

  function handleDragCancel() {
    setDraggedPosition(null);
    suppressClickUntilRef.current = Date.now() + DRAG_CLICK_SUPPRESSION_MS;
    onDragCancel();
  }

  function handleSheetClickCapture(event: ReactMouseEvent<SVGSVGElement>) {
    if (Date.now() < suppressClickUntilRef.current) {
      suppressClickUntilRef.current = 0;
      event.preventDefault();
      event.stopPropagation();
    }
  }

  return (
    <DndContext
      sensors={sensors}
      accessibility={DND_ACCESSIBILITY}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
      onDragCancel={handleDragCancel}
    >
      <figure className={styles.sheetPreview}>
        <figcaption className={styles.visuallyHidden}>
          Vista previa de la lámina, lado {sideDescription}
        </figcaption>
        <div className={styles.sheetFrame}>
          <svg
            className={styles.sheetCanvas}
            viewBox={`0 0 ${scene.sheet.width} ${scene.sheet.height}`}
            style={{
              aspectRatio: `${scene.sheet.width} / ${scene.sheet.height}`,
            }}
            role="group"
            aria-label={`Lámina lado ${sideDescription}`}
            data-testid="sheet-preview"
            data-side={side}
            data-sheet-width={scene.sheet.width}
            data-sheet-height={scene.sheet.height}
            onClickCapture={handleSheetClickCapture}
            onKeyDown={(event) => {
              if (event.key === 'Escape' && selectedPosition !== null) {
                event.preventDefault();
                event.stopPropagation();
                onCancelSelection();
              }
            }}
          >
            <rect
              x={0}
              y={0}
              width={scene.sheet.width}
              height={scene.sheet.height}
              fill="#ffffff"
              stroke="#94a3b8"
              strokeWidth={0.2}
            />
            {titleFit?.fits && titleLayout ? (
              <g
                data-role="title-bar"
                data-side={side}
                data-title={titleFit.text}
              >
                <rect
                  data-role="title-bar-background"
                  x={titleBarRect.x}
                  y={titleBarRect.y}
                  width={titleBarRect.width}
                  height={titleBarRect.height}
                  fill={sideColorCss}
                />
                <text
                  data-role="title-bar-text"
                  x={titleLayout.centerX}
                  y={titleLayout.virtualBaselineY}
                  transform={`rotate(-90 ${titleLayout.centerX} ${titleLayout.centerY})`}
                  fontSize={titleLayout.fontSizeMm}
                  textAnchor="middle"
                  fontFamily={SHEET_FONT_FAMILY}
                  fill="#ffffff"
                >
                  {titleFit.text}
                </text>
              </g>
            ) : null}
            <a
              href={SHEET_CREDIT_URL}
              target="_blank"
              rel="noopener noreferrer"
              data-role="credit-link"
              aria-label={`${creditText} — abrir ${SHEET_CREDIT_URL}`}
            >
              <rect
                data-role="credit-link-hitbox"
                x={creditRect.x}
                y={creditRect.y}
                width={creditRect.width}
                height={creditRect.height}
                fill="transparent"
                pointerEvents="all"
              />
              <text
                data-role="credit-text"
                x={creditLayout.centerX}
                y={creditLayout.virtualBaselineY}
                transform={`rotate(-90 ${creditLayout.centerX} ${creditLayout.centerY})`}
                fontSize={creditLayout.fontSizeMm}
                textAnchor="middle"
                fontFamily={SHEET_FONT_FAMILY}
                fill={SHEET_INK_CSS}
              >
                {creditText}
              </text>
            </a>
            <SheetGrid
              grid={scene.main}
              characters={characters}
              images={images}
              selectedPosition={selectedPosition}
              onSelectPosition={onSelectPosition}
            />
            <SheetGrid
              grid={scene.secret}
              characters={characters}
              images={images}
            />
            <GridBorders grid={scene.main} color={gridLineColor} />
            <GridBorders grid={scene.secret} color={gridLineColor} />
          </svg>
        </div>
      </figure>
      <DragOverlay dropAnimation={null}>
        {draggedPosition !== null ? (
          <div className={styles.sheetDragOverlay}>
            {draggedImage ? (
              <img
                className={styles.sheetDragOverlayImage}
                src={draggedImage.thumbnailUrl}
                alt=""
                draggable={false}
              />
            ) : null}
            <span className={styles.sheetDragOverlayPosition}>
              Posición {draggedPosition + 1}
            </span>
            <strong className={styles.sheetDragOverlayName}>
              {draggedCharacter
                ? getCharacterDisplayName(draggedCharacter.name)
                : 'Vacío'}
            </strong>
          </div>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}

function SheetGrid({
  grid,
  characters,
  images,
  selectedPosition = null,
  onSelectPosition,
  renderArtwork = true,
  nameFont,
}: SheetGridProps) {
  const interactive = grid.kind === 'main' && onSelectPosition !== undefined;

  return (
    <g data-testid={`sheet-grid-${grid.kind}`} data-grid={grid.kind}>
      {grid.cells.map((cell) => (
        <SheetCell
          key={`${grid.kind}-${cell.index}`}
          cell={cell}
          characters={characters}
          images={images}
          interactive={interactive}
          selected={interactive && selectedPosition === cell.index}
          onSelectPosition={onSelectPosition}
          renderArtwork={renderArtwork}
          nameFont={nameFont}
        />
      ))}
    </g>
  );
}

function ThemedSheetPreview({
  side,
  slots,
  characters,
  images,
  selectedPosition,
  onSelectPosition,
  onSwapPositions,
  onCancelSelection,
  onDragStart,
  onDragCancel,
  includeTitleBar,
  colorGridLines,
  title,
  theme,
}: SheetPreviewProps & { theme: ThemedSheetThemeDefinition }) {
  const scene = createSheetScene(GUESSBOARD_TEMPLATE, side, { main: slots });
  const plan = buildThemedSheetPlan(scene, theme, {
    characters,
    images,
    includeTitleBar,
    colorGridLines,
    title,
  });
  const sideDescription = SIDE_DESCRIPTIONS[side];
  const [draggedPosition, setDraggedPosition] = useState<number | null>(null);
  const suppressClickUntilRef = useRef(0);
  const sensors = useSensors(
    useSensor(MouseSensor, {
      activationConstraint: { distance: 6 },
    }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 220, tolerance: 8 },
    }),
  );
  const rawClipId = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const baseClipId = `sheet-theme-clip-${rawClipId}`;
  const clipEntries: { id: string; rect: Rect }[] = [];
  const clipIdByKey = new Map<string, string>();

  for (const operation of plan.operations) {
    if (!operation.clipRect) {
      continue;
    }

    const key = themedRectKey(operation.clipRect);

    if (!clipIdByKey.has(key)) {
      const id = `${baseClipId}-${clipEntries.length}`;
      clipIdByKey.set(key, id);
      clipEntries.push({ id, rect: operation.clipRect });
    }
  }

  const operationNodes: ReactNode[] = [];

  for (let index = 0; index < plan.operations.length; index += 1) {
    const operation = plan.operations[index]!;
    const clipRect = operation.clipRect;

    if (clipRect) {
      const key = themedRectKey(clipRect);
      const clipId = clipIdByKey.get(key)!;
      const grouped: ReactNode[] = [];
      let cursor = index;

      while (cursor < plan.operations.length) {
        const candidate = plan.operations[cursor]!;

        if (!candidate.clipRect || themedRectKey(candidate.clipRect) !== key) {
          break;
        }

        grouped.push(
          renderThemedOperation(candidate, characters, images, candidate.key),
        );
        cursor += 1;
      }

      operationNodes.push(
        <g
          key={`clip-${key}-${index}`}
          clipPath={`url(#${clipId})`}
          pointerEvents="none"
        >
          {grouped}
        </g>,
      );
      index = cursor - 1;
    } else {
      operationNodes.push(
        renderThemedOperation(operation, characters, images, operation.key),
      );
    }
  }

  const draggedCharacterId =
    draggedPosition !== null ? (slots[draggedPosition] ?? null) : null;
  const draggedCharacter = draggedCharacterId
    ? characters[draggedCharacterId]
    : undefined;
  const draggedImage = draggedCharacter
    ? images[draggedCharacter.imageId]
    : undefined;

  function handleDragStart(event: DragStartEvent) {
    const positionIndex = getPositionIndex(event.active.data.current);

    if (positionIndex === null) {
      return;
    }

    setDraggedPosition(positionIndex);
    onDragStart();
  }

  function handleDragEnd(event: DragEndEvent) {
    const fromIndex = getPositionIndex(event.active.data.current);
    const toIndex = event.over
      ? getPositionIndex(event.over.data.current)
      : null;

    setDraggedPosition(null);
    suppressClickUntilRef.current = Date.now() + DRAG_CLICK_SUPPRESSION_MS;

    if (fromIndex === null || toIndex === null || fromIndex === toIndex) {
      onDragCancel();
      return;
    }

    onSwapPositions(fromIndex, toIndex);
  }

  function handleDragCancel() {
    setDraggedPosition(null);
    suppressClickUntilRef.current = Date.now() + DRAG_CLICK_SUPPRESSION_MS;
    onDragCancel();
  }

  function handleSheetClickCapture(event: ReactMouseEvent<SVGSVGElement>) {
    if (Date.now() < suppressClickUntilRef.current) {
      suppressClickUntilRef.current = 0;
      event.preventDefault();
      event.stopPropagation();
    }
  }

  return (
    <DndContext
      sensors={sensors}
      accessibility={DND_ACCESSIBILITY}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
      onDragCancel={handleDragCancel}
    >
      <figure className={styles.sheetPreview}>
        <figcaption className={styles.visuallyHidden}>
          Vista previa de la lámina, lado {sideDescription}
        </figcaption>
        <div className={styles.sheetFrame}>
          <svg
            className={styles.sheetCanvas}
            viewBox={`0 0 ${scene.sheet.width} ${scene.sheet.height}`}
            style={{
              aspectRatio: `${scene.sheet.width} / ${scene.sheet.height}`,
            }}
            role="group"
            aria-label={`Lámina lado ${sideDescription}`}
            data-testid="sheet-preview"
            data-side={side}
            data-sheet-width={scene.sheet.width}
            data-sheet-height={scene.sheet.height}
            data-theme={theme.id}
            data-theme-revision={theme.revision}
            onClickCapture={handleSheetClickCapture}
            onKeyDown={(event) => {
              if (event.key === 'Escape' && selectedPosition !== null) {
                event.preventDefault();
                event.stopPropagation();
                onCancelSelection();
              }
            }}
          >
            <defs>
              {clipEntries.map((entry) => (
                <clipPath key={entry.id} id={entry.id}>
                  <rect
                    x={entry.rect.x}
                    y={entry.rect.y}
                    width={entry.rect.width}
                    height={entry.rect.height}
                  />
                </clipPath>
              ))}
            </defs>
            {operationNodes}
            <SheetGrid
              grid={scene.main}
              characters={characters}
              images={images}
              selectedPosition={selectedPosition}
              onSelectPosition={onSelectPosition}
              renderArtwork={false}
              nameFont={theme.nameFont}
            />
            <SheetGrid
              grid={scene.secret}
              characters={characters}
              images={images}
              renderArtwork={false}
              nameFont={theme.nameFont}
            />
          </svg>
        </div>
      </figure>
      <DragOverlay dropAnimation={null}>
        {draggedPosition !== null ? (
          <div className={styles.sheetDragOverlay}>
            {draggedImage ? (
              <img
                className={styles.sheetDragOverlayImage}
                src={draggedImage.thumbnailUrl}
                alt=""
                draggable={false}
              />
            ) : null}
            <span className={styles.sheetDragOverlayPosition}>
              Posición {draggedPosition + 1}
            </span>
            <strong className={styles.sheetDragOverlayName}>
              {draggedCharacter
                ? getCharacterDisplayName(draggedCharacter.name)
                : 'Vacío'}
            </strong>
          </div>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}

const MM_PER_POINT_PREVIEW = 25.4 / 72;

function themedRectKey(rect: Rect): string {
  return `${rect.x}|${rect.y}|${rect.width}|${rect.height}`;
}

function renderThemedOperation(
  operation: ThemedSheetOperation,
  characters: Record<string, CharacterRecord>,
  images: Record<string, ImageRecord>,
  key: string,
): ReactNode {
  if (operation.kind === 'path') {
    return (
      <path
        key={key}
        data-role={operation.role}
        data-key={operation.key}
        d={themePathToSvgPath(operation.commands)}
        fill={operation.fill ? rgbToCss(operation.fill) : 'none'}
        fillRule={operation.fillRule}
        stroke={operation.stroke ? rgbToCss(operation.stroke) : undefined}
        strokeWidth={operation.strokeWidth}
        strokeLinecap={operation.lineCap}
        strokeLinejoin={operation.lineJoin}
        pointerEvents="none"
      />
    );
  }

  if (operation.kind === 'rect') {
    return (
      <rect
        key={key}
        data-role={operation.role}
        data-key={operation.key}
        x={operation.rect.x}
        y={operation.rect.y}
        width={operation.rect.width}
        height={operation.rect.height}
        fill={operation.fill ? rgbToCss(operation.fill) : 'none'}
        stroke={operation.stroke ? rgbToCss(operation.stroke) : undefined}
        strokeWidth={operation.strokeWidth}
        pointerEvents="none"
      />
    );
  }

  if (operation.kind === 'line') {
    return (
      <line
        key={key}
        data-role={operation.role}
        data-key={operation.key}
        x1={operation.start.x}
        y1={operation.start.y}
        x2={operation.end.x}
        y2={operation.end.y}
        stroke={rgbToCss(operation.color)}
        strokeWidth={operation.thickness}
        strokeLinecap="butt"
        pointerEvents="none"
      />
    );
  }

  if (operation.kind === 'image') {
    const character = characters[operation.characterId];
    const image = character ? images[character.imageId] : undefined;

    if (!image) {
      return null;
    }

    return (
      <svg
        key={key}
        data-role="cell-image"
        data-key={operation.key}
        data-character-id={operation.characterId}
        data-shape={operation.shape}
        data-main-position={operation.mainPosition}
        data-cell-index={operation.cellIndex}
        data-source-width={operation.sourceWidth}
        data-source-height={operation.sourceHeight}
        x={operation.rect.x}
        y={operation.rect.y}
        width={operation.rect.width}
        height={operation.rect.height}
        viewBox={`${operation.cropRect.x} ${operation.cropRect.y} ${operation.cropRect.width} ${operation.cropRect.height}`}
        preserveAspectRatio="none"
        overflow="hidden"
        pointerEvents="none"
      >
        <image
          href={image.thumbnailUrl}
          x={0}
          y={0}
          width={operation.sourceWidth}
          height={operation.sourceHeight}
          preserveAspectRatio="none"
        />
        <rect
          data-role="cell-image-bounds"
          x={operation.cropRect.x}
          y={operation.cropRect.y}
          width={operation.cropRect.width}
          height={operation.cropRect.height}
          fill="none"
          pointerEvents="none"
        />
      </svg>
    );
  }

  const themedFont =
    operation.font === 'helvetica' ? null : getThemedFontCss(operation.font);
  const fontFamily = themedFont ? themedFont.fontFamily : SHEET_FONT_FAMILY;
  const fontWeight = themedFont ? themedFont.fontWeight : undefined;
  const fontStyle = themedFont ? themedFont.fontStyle : undefined;
  const text = (
    <text
      key={key}
      data-role={operation.role}
      data-key={operation.key}
      data-character-id={operation.characterId}
      data-shape={operation.shape}
      data-main-position={operation.mainPosition}
      data-cell-index={operation.cellIndex}
      x={operation.center.x - operation.widthMm / 2}
      y={operation.center.y}
      transform={
        operation.rotation === 90
          ? `rotate(-90 ${operation.center.x} ${operation.center.y})`
          : undefined
      }
      fontSize={operation.fontSizePt * MM_PER_POINT_PREVIEW}
      fontFamily={fontFamily}
      fontWeight={fontWeight}
      fontStyle={fontStyle}
      fill={rgbToCss(operation.color)}
      textAnchor="start"
      style={{ fontKerning: 'none', fontVariantLigatures: 'none' }}
      pointerEvents={operation.url ? undefined : 'none'}
    >
      {operation.text}
    </text>
  );

  if (operation.url && operation.linkRect) {
    return (
      <a
        key={key}
        href={operation.url}
        target="_blank"
        rel="noopener noreferrer"
        data-role="credit-link"
        aria-label={`${operation.text} — abrir ${operation.url}`}
      >
        <rect
          data-role="credit-link-hitbox"
          x={operation.linkRect.x}
          y={operation.linkRect.y}
          width={operation.linkRect.width}
          height={operation.linkRect.height}
          fill="transparent"
          pointerEvents="all"
        />
        {text}
      </a>
    );
  }

  return text;
}

function EmptyPlaceholder({
  cell,
  characterPresent,
  layout,
}: {
  cell: SceneCell;
  characterPresent: boolean;
  layout: CenteredTextLayout;
}) {
  return (
    <g data-role="empty-placeholder">
      <rect
        data-role="placeholder-box"
        x={cell.image.x}
        y={cell.image.y}
        width={cell.image.width}
        height={cell.image.height}
        fill="#f8fafc"
        stroke="#94a3b8"
        strokeWidth={0.25}
        strokeDasharray="1.2 0.8"
      />
      <text
        data-role="placeholder-text"
        x={layout.centerX}
        y={layout.baselineY}
        fontSize={layout.fontSizeMm}
        textAnchor="middle"
        fontFamily={SHEET_FONT_FAMILY}
        fill="#64748b"
      >
        {characterPresent ? 'Sin imagen' : 'Vacío'}
      </text>
    </g>
  );
}

function GridBorders({ grid, color }: { grid: SceneGrid; color: string }) {
  return (
    <g data-role="grid-borders" data-grid={grid.kind} aria-hidden="true">
      {grid.borderSegments.map((segment, index) => (
        <line
          key={`${grid.kind}-border-${index}`}
          data-role="border-line"
          x1={segment.start.x}
          y1={segment.start.y}
          x2={segment.end.x}
          y2={segment.end.y}
          stroke={color}
          strokeWidth={0.35}
          strokeLinecap="square"
        />
      ))}
    </g>
  );
}

function SheetCell({
  cell,
  characters,
  images,
  interactive = false,
  selected = false,
  onSelectPosition,
  renderArtwork = true,
  nameFont = 'helvetica',
}: SheetCellProps) {
  const character = cell.characterId ? characters[cell.characterId] : undefined;
  const image = character ? images[character.imageId] : undefined;
  const nameFit = character
    ? evaluateNameFit(character.name, undefined, nameFont)
    : null;
  const labelFit = nameFit
    ? cell.kind === 'main'
      ? nameFit.main
      : nameFit.secret
    : null;
  const framing =
    character && image
      ? calculateFraming(
          { width: image.width, height: image.height },
          GUESSBOARD_CROP_TARGETS,
          { focalPoint: character.focalPoint, zoom: character.zoom },
        )
      : null;
  const cropRect = framing
    ? cell.kind === 'main'
      ? framing.main
      : framing.secret
    : null;
  const displayName = character
    ? getCharacterDisplayName(character.name)
    : 'Vacío';
  const positionLabel =
    cell.kind === 'main'
      ? `Principal ${cell.index + 1}`
      : `Secreta ${cell.index + 1} (posición principal ${cell.mainPosition})`;
  const blocker = labelFit?.blocker ?? null;
  let status: 'empty' | 'ready' | 'blocked' = 'empty';

  if (character) {
    status = image && labelFit?.fits && !blocker ? 'ready' : 'blocked';
  }

  const statusDetails = character
    ? blocker
      ? ` — ${blocker.shortMessage}`
      : image
        ? ''
        : ' — Sin imagen'
    : '';
  const accessibleLabel = `${positionLabel}: ${displayName}${statusDetails}`;
  const labelLayout = labelFit ? layoutLabelText(labelFit, cell.label) : null;
  const blockerLayout = blocker
    ? layoutCenteredText(cell.label, SHEET_BLOCKER_FONT_SIZE_PT)
    : null;
  const placeholderLayout = layoutCenteredText(
    cell.image,
    SHEET_PLACEHOLDER_FONT_SIZE_PT,
  );
  const draggableEnabled = interactive && Boolean(character);
  const {
    listeners,
    setNodeRef: setDraggableNodeRef,
    isDragging,
  } = useDraggable({
    id: `sheet-${cell.kind}-${cell.index}`,
    data: { positionIndex: cell.index },
    disabled: !draggableEnabled,
  });
  const { setNodeRef: setDroppableNodeRef, isOver } = useDroppable({
    id: `sheet-${cell.kind}-${cell.index}`,
    data: { positionIndex: cell.index },
    disabled: !interactive,
  });
  const setNodeRef = useCallback(
    (node: SVGGElement | null) => {
      if (!interactive) {
        return;
      }

      const element = node as unknown as HTMLElement | null;
      setDroppableNodeRef(element);
      setDraggableNodeRef(draggableEnabled ? element : null);
    },
    [draggableEnabled, interactive, setDraggableNodeRef, setDroppableNodeRef],
  );
  const activatorProps = (
    draggableEnabled && listeners ? listeners : {}
  ) as SVGProps<SVGGElement>;
  const cellClassName = [
    styles.sheetCell,
    interactive ? styles.sheetCellInteractive : '',
    selected ? styles.sheetCellSelected : '',
    isDragging ? styles.sheetCellDragging : '',
    isOver && !isDragging ? styles.sheetCellOver : '',
  ]
    .filter(Boolean)
    .join(' ');
  const handleKeyDown = (event: KeyboardEvent<SVGGElement>) => {
    if (!interactive) {
      return;
    }

    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      onSelectPosition?.(cell.index);
    }
  };

  return (
    <g
      ref={setNodeRef}
      role={interactive ? 'button' : 'group'}
      tabIndex={interactive ? 0 : undefined}
      aria-label={accessibleLabel}
      aria-pressed={interactive ? selected : undefined}
      aria-describedby={interactive ? 'sheet-rearrange-help' : undefined}
      className={cellClassName}
      onClick={interactive ? () => onSelectPosition?.(cell.index) : undefined}
      onKeyDown={interactive ? handleKeyDown : undefined}
      {...activatorProps}
      data-cell-kind={cell.kind}
      data-cell-index={cell.index}
      data-main-position={cell.mainPosition}
      data-character-id={character?.id ?? ''}
      data-cell-status={status}
      data-swap-source={interactive ? (selected ? 'true' : 'false') : undefined}
      data-draggable={
        interactive ? (draggableEnabled ? 'true' : 'false') : undefined
      }
      data-drop-target={
        interactive ? (isOver && !isDragging ? 'true' : 'false') : undefined
      }
      data-label-x={cell.label.x}
      data-label-y={cell.label.y}
      data-label-width={cell.label.width}
      data-label-height={cell.label.height}
    >
      <title>{accessibleLabel}</title>
      {renderArtwork ? (
        character && image && cropRect ? (
          <svg
            className={styles.sheetCellImage}
            x={cell.image.x}
            y={cell.image.y}
            width={cell.image.width}
            height={cell.image.height}
            viewBox={`${cropRect.x} ${cropRect.y} ${cropRect.width} ${cropRect.height}`}
            preserveAspectRatio="none"
            overflow="hidden"
            data-role="cell-image"
            data-source-width={image.width}
            data-source-height={image.height}
          >
            <image
              href={image.thumbnailUrl}
              x={0}
              y={0}
              width={image.width}
              height={image.height}
              preserveAspectRatio="none"
            />
            <rect
              data-role="cell-image-bounds"
              x={cropRect.x}
              y={cropRect.y}
              width={cropRect.width}
              height={cropRect.height}
              fill="none"
              pointerEvents="none"
            />
          </svg>
        ) : (
          <EmptyPlaceholder
            cell={cell}
            characterPresent={Boolean(character)}
            layout={placeholderLayout}
          />
        )
      ) : !character || !image ? (
        <EmptyPlaceholder
          cell={cell}
          characterPresent={Boolean(character)}
          layout={placeholderLayout}
        />
      ) : null}

      {character && labelFit ? (
        labelLayout ? (
          renderArtwork ? (
            <text
              data-role="label-text"
              x={labelLayout.centerX}
              y={labelLayout.baselineY}
              fontSize={labelLayout.fontSizeMm}
              textAnchor="middle"
              fontFamily={SHEET_FONT_FAMILY}
              fill="#111827"
            >
              {labelFit.text}
            </text>
          ) : null
        ) : blockerLayout ? (
          <g
            data-role="label-blocker"
            data-blocker-kind={blocker?.kind ?? 'overflow'}
          >
            <rect
              data-role="blocker-band"
              x={cell.label.x}
              y={cell.label.y}
              width={cell.label.width}
              height={cell.label.height}
              fill="#fef2f2"
            />
            <text
              data-role="blocker-text"
              x={blockerLayout.centerX}
              y={blockerLayout.baselineY}
              fontSize={blockerLayout.fontSizeMm}
              textAnchor="middle"
              fontFamily={SHEET_FONT_FAMILY}
              fontWeight="700"
              fill="#b91c1c"
            >
              {blocker
                ? BLOCKER_SHEET_MESSAGES[blocker.kind]
                : 'Revisar nombre'}
            </text>
          </g>
        ) : null
      ) : null}

      {interactive ? (
        <>
          {selected || isOver ? (
            <rect
              data-role="cell-swap-highlight"
              x={cell.cell.x}
              y={cell.cell.y}
              width={cell.cell.width}
              height={cell.cell.height}
              fill={selected ? '#2563eb' : '#16a34a'}
              fillOpacity={0.14}
              stroke={selected ? '#1d4ed8' : '#15803d'}
              strokeWidth={0.7}
              pointerEvents="none"
            />
          ) : null}
          <rect
            data-role="cell-swap-surface"
            x={cell.cell.x}
            y={cell.cell.y}
            width={cell.cell.width}
            height={cell.cell.height}
            fill="transparent"
            pointerEvents="all"
          />
          <rect
            data-role="cell-focus-ring"
            className={styles.sheetCellFocusRing}
            x={cell.cell.x + 0.35}
            y={cell.cell.y + 0.35}
            width={Math.max(cell.cell.width - 0.7, 0)}
            height={Math.max(cell.cell.height - 0.7, 0)}
            fill="none"
            strokeWidth={0.7}
            pointerEvents="none"
          />
        </>
      ) : null}
    </g>
  );
}
