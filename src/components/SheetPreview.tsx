import styles from '../App.module.css';
import { GUESSBOARD_CROP_TARGETS, calculateFraming } from '../domain/crop';
import {
  evaluateNameFit,
  layoutCenteredText,
  layoutLabelText,
  type LabelFitBlockerKind,
} from '../domain/nameFit';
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
const BLOCKER_SHEET_MESSAGES: Record<LabelFitBlockerKind, string> = {
  blank: 'Nombre vacío',
  'missing-glyphs': 'No imprimible',
  overflow: 'No cabe',
};

const SIDE_DESCRIPTIONS: Record<SheetSide, string> = {
  blue: 'azul',
  red: 'rojo',
};

interface SheetPreviewProps {
  side: SheetSide;
  slots: readonly (string | null)[];
  characters: Record<string, CharacterRecord>;
  images: Record<string, ImageRecord>;
}

interface SheetGridProps {
  grid: SceneGrid;
  characters: Record<string, CharacterRecord>;
  images: Record<string, ImageRecord>;
}

interface SheetCellProps {
  cell: SceneCell;
  characters: Record<string, CharacterRecord>;
  images: Record<string, ImageRecord>;
}

export function SheetPreview({
  side,
  slots,
  characters,
  images,
}: SheetPreviewProps) {
  const scene = createSheetScene(GUESSBOARD_TEMPLATE, side, { main: slots });
  const sideDescription = SIDE_DESCRIPTIONS[side];

  return (
    <figure className={styles.sheetPreview}>
      <figcaption className={styles.sheetPreviewHeader}>
        <span className={styles.previewLabel}>Vista previa de la lámina</span>
        <span className={styles.sheetCaption}>
          Lado {sideDescription} · página {scene.page} de 2
        </span>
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
          <SheetGrid
            grid={scene.main}
            characters={characters}
            images={images}
          />
          <SheetGrid
            grid={scene.secret}
            characters={characters}
            images={images}
          />
          <GridBorders grid={scene.main} />
          <GridBorders grid={scene.secret} />
        </svg>
      </div>
    </figure>
  );
}

function SheetGrid({ grid, characters, images }: SheetGridProps) {
  return (
    <g data-testid={`sheet-grid-${grid.kind}`} data-grid={grid.kind}>
      {grid.cells.map((cell) => (
        <SheetCell
          key={`${grid.kind}-${cell.index}`}
          cell={cell}
          characters={characters}
          images={images}
        />
      ))}
    </g>
  );
}

function GridBorders({ grid }: { grid: SceneGrid }) {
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
          stroke="#111827"
          strokeWidth={0.35}
          strokeLinecap="square"
        />
      ))}
    </g>
  );
}

function SheetCell({ cell, characters, images }: SheetCellProps) {
  const character = cell.characterId ? characters[cell.characterId] : undefined;
  const image = character ? images[character.imageId] : undefined;
  const nameFit = character ? evaluateNameFit(character.name) : null;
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

  return (
    <g
      role="group"
      aria-label={accessibleLabel}
      data-cell-kind={cell.kind}
      data-cell-index={cell.index}
      data-main-position={cell.mainPosition}
      data-character-id={character?.id ?? ''}
      data-cell-status={status}
      data-label-x={cell.label.x}
      data-label-y={cell.label.y}
      data-label-width={cell.label.width}
      data-label-height={cell.label.height}
    >
      <title>{accessibleLabel}</title>
      {character && image && cropRect ? (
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
            x={placeholderLayout.centerX}
            y={placeholderLayout.baselineY}
            fontSize={placeholderLayout.fontSizeMm}
            textAnchor="middle"
            fontFamily={SHEET_FONT_FAMILY}
            fill="#64748b"
          >
            {character ? 'Sin imagen' : 'Vacío'}
          </text>
        </g>
      )}

      {character && labelFit ? (
        labelLayout ? (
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
    </g>
  );
}
