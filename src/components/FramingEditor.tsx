import {
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import Cropper, {
  type MediaSize,
  type Point as CropPoint,
} from 'react-easy-crop';
import styles from '../App.module.css';
import {
  GUESSBOARD_CROP_TARGETS,
  MAX_ZOOM,
  MIN_ZOOM,
  TARGET_DPI,
  ZOOM_STEP,
  calculateFraming,
  clampZoom,
  cropOffsetToFocalPoint,
  focalPointToCropOffset,
  isDefaultFraming,
} from '../domain/crop';
import { evaluateNameFit } from '../domain/nameFit';
import {
  getCharacterDisplayName,
  type CharacterRecord,
  type ImageRecord,
} from '../domain/session';
import {
  SessionStoreContext,
  useSessionStore,
} from '../session/sessionContext';
import { CropPreview } from './CropPreview';
import { NameEditor } from './NameEditor';

interface FramingEditorProps {
  character: CharacterRecord;
  image: ImageRecord;
}

function formatZoom(zoom: number): string {
  return zoom.toFixed(1).replace('.', ',');
}

export function FramingEditor({ character, image }: FramingEditorProps) {
  const setCharacterFraming = useSessionStore(
    (state) => state.setCharacterFraming,
  );
  const resetCharacterFraming = useSessionStore(
    (state) => state.resetCharacterFraming,
  );
  const confirmCharacterCrop = useSessionStore(
    (state) => state.confirmCharacterCrop,
  );
  const sessionStore = useContext(SessionStoreContext);
  const zoomInputId = useId();
  const [mediaSize, setMediaSize] = useState<MediaSize | null>(null);
  const mediaSizeRef = useRef<MediaSize | null>(null);
  const cropRef = useRef<CropPoint>({ x: 0, y: 0 });
  const source = { width: image.width, height: image.height };
  const framing = calculateFraming(source, GUESSBOARD_CROP_TARGETS, {
    focalPoint: character.focalPoint,
    zoom: character.zoom,
  });
  const renderedMediaSize =
    mediaSize && mediaSize.width > 0 && mediaSize.height > 0
      ? { width: mediaSize.width, height: mediaSize.height }
      : null;
  const cropOffset = renderedMediaSize
    ? focalPointToCropOffset(
        framing.focalPoint,
        framing.zoom,
        renderedMediaSize,
      )
    : { x: 0, y: 0 };
  const nameFit = evaluateNameFit(character.name);
  const displayName = getCharacterDisplayName(character.name);

  useEffect(() => {
    cropRef.current = cropOffset;
  });

  function currentCharacter() {
    return sessionStore?.getState().characters[character.id] ?? character;
  }

  function handleMediaSizeChange(nextSize: MediaSize) {
    if (!(nextSize.width > 0) || !(nextSize.height > 0)) {
      return;
    }

    mediaSizeRef.current = nextSize;
    setMediaSize((previous) =>
      previous &&
      Math.abs(previous.width - nextSize.width) < 1e-6 &&
      Math.abs(previous.height - nextSize.height) < 1e-6
        ? previous
        : nextSize,
    );
  }

  function handleCropChange(nextCrop: CropPoint) {
    cropRef.current = nextCrop;

    if (!renderedMediaSize) {
      return;
    }

    const size = mediaSizeRef.current ?? renderedMediaSize;
    const latestZoom = currentCharacter().zoom;
    const focalPoint = cropOffsetToFocalPoint(nextCrop, latestZoom, size);

    setCharacterFraming(character.id, focalPoint, latestZoom);
  }

  function handleZoomChange(nextZoom: number) {
    if (!renderedMediaSize) {
      return;
    }

    const size = mediaSizeRef.current ?? renderedMediaSize;
    const safeZoom = clampZoom(nextZoom);
    const focalPoint = cropOffsetToFocalPoint(cropRef.current, safeZoom, size);

    setCharacterFraming(character.id, focalPoint, safeZoom);
  }

  function applyZoom(nextZoom: number) {
    setCharacterFraming(character.id, currentCharacter().focalPoint, nextZoom);
  }

  function handleCropperKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === '+' || event.key === '=') {
      event.preventDefault();
      applyZoom(framing.zoom + ZOOM_STEP);
    } else if (event.key === '-' || event.key === '_') {
      event.preventDefault();
      applyZoom(framing.zoom - ZOOM_STEP);
    }
  }

  const qualityWarnings: string[] = [];

  if (framing.quality.main.lowResolution) {
    const { available, required } = framing.quality.main;
    qualityWarnings.push(
      `Vista principal: la zona de recorte ofrece ${Math.floor(available.width)} × ${Math.floor(available.height)} px; se recomiendan ${required.width} × ${required.height} px a ${TARGET_DPI} DPI.`,
    );
  }

  if (framing.quality.secret.lowResolution) {
    const { available, required } = framing.quality.secret;
    qualityWarnings.push(
      `Vista secreta: la zona de recorte ofrece ${Math.floor(available.width)} × ${Math.floor(available.height)} px; se recomiendan ${required.width} × ${required.height} px a ${TARGET_DPI} DPI.`,
    );
  }

  const defaultFraming = isDefaultFraming({
    focalPoint: framing.focalPoint,
    zoom: framing.zoom,
  });

  return (
    <div className={styles.framingEditor}>
      <div className={styles.framingPanel}>
        <h3 className={styles.sectionTitle}>Encuadre de {displayName}</h3>
        <p className={styles.sectionText}>
          Escribe el nombre completo y ajusta la zona visible para las dos
          formas de la lámina. El original no se modifica y los cambios se
          conservan al cambiar de personaje o de vista.
        </p>

        <NameEditor character={character} nameFit={nameFit} />

        <div className={styles.cropperShell} onKeyDown={handleCropperKeyDown}>
          <div
            className={styles.cropperFrame}
            style={{ aspectRatio: framing.aspect }}
          >
            <Cropper
              key={`${character.id}:${image.id}`}
              image={image.thumbnailUrl}
              crop={cropOffset}
              zoom={framing.zoom}
              aspect={framing.aspect}
              minZoom={MIN_ZOOM}
              maxZoom={MAX_ZOOM}
              cropShape="rect"
              objectFit="cover"
              restrictPosition
              zoomWithScroll
              keyboardStep={10}
              showGrid
              onCropChange={handleCropChange}
              onZoomChange={handleZoomChange}
              setMediaSize={handleMediaSizeChange}
              classes={{ containerClassName: styles.cropperContainer }}
              cropperProps={{
                role: 'group',
                'aria-label':
                  'Área de encuadre. Arrastra o usa las flechas para mover la imagen.',
              }}
            />
          </div>
        </div>

        <div className={styles.zoomControls}>
          <button
            type="button"
            className={styles.secondaryButton}
            aria-label="Alejar"
            disabled={framing.zoom <= MIN_ZOOM}
            onClick={() => applyZoom(framing.zoom - ZOOM_STEP)}
          >
            −
          </button>
          <div className={styles.zoomSliderGroup}>
            <label htmlFor={zoomInputId} className={styles.zoomLabel}>
              Zoom
            </label>
            <input
              id={zoomInputId}
              type="range"
              className={styles.zoomSlider}
              min={MIN_ZOOM}
              max={MAX_ZOOM}
              step={ZOOM_STEP}
              value={framing.zoom}
              aria-valuetext={`${formatZoom(framing.zoom)} por uno`}
              onChange={(event) => applyZoom(Number(event.currentTarget.value))}
            />
            <span className={styles.zoomValue} aria-live="polite">
              {formatZoom(framing.zoom)}×
            </span>
          </div>
          <button
            type="button"
            className={styles.secondaryButton}
            aria-label="Acercar"
            disabled={framing.zoom >= MAX_ZOOM}
            onClick={() => applyZoom(framing.zoom + ZOOM_STEP)}
          >
            +
          </button>
        </div>

        <p className={styles.cropperHint}>
          Arrastra la imagen o usa las flechas del teclado para desplazarla.
          Amplía con la rueda, el deslizador, los botones + y − o las teclas + y
          −.
        </p>

        <div className={styles.framingActions}>
          <button
            type="button"
            className={styles.primaryButton}
            disabled={character.cropConfirmed}
            onClick={() => confirmCharacterCrop(character.id)}
          >
            Confirmar encuadre
          </button>
          <button
            type="button"
            className={styles.secondaryButton}
            disabled={defaultFraming}
            onClick={() => resetCharacterFraming(character.id)}
          >
            Restablecer encuadre
          </button>
        </div>

        <p
          className={
            character.cropConfirmed
              ? styles.confirmedStatus
              : styles.pendingStatus
          }
          role="status"
        >
          {character.cropConfirmed
            ? 'Encuadre confirmado.'
            : 'Encuadre pendiente de confirmar.'}
        </p>
      </div>

      <div className={styles.framingSide}>
        <div className={styles.previewGrid}>
          <CropPreview
            label="Vista principal"
            labelAriaLabel="Etiqueta principal"
            alt={`Vista previa principal de ${displayName}`}
            imageUrl={image.thumbnailUrl}
            source={source}
            rect={framing.main}
            aspect={GUESSBOARD_CROP_TARGETS.main.aspect}
            labelFit={nameFit.main}
          />
          <CropPreview
            label="Vista secreta"
            labelAriaLabel="Etiqueta secreta"
            alt={`Vista previa secreta de ${displayName}`}
            imageUrl={image.thumbnailUrl}
            source={source}
            rect={framing.secret}
            aspect={GUESSBOARD_CROP_TARGETS.secret.aspect}
            labelFit={nameFit.secret}
          />
        </div>

        <div className={styles.qualityBox} aria-live="polite">
          <h3 className={styles.sectionTitle}>Calidad de impresión</h3>
          {qualityWarnings.length === 0 ? (
            <p className={styles.qualityOk}>
              Resolución suficiente para las dos vistas a {TARGET_DPI} DPI.
            </p>
          ) : (
            <>
              <p className={styles.qualityWarningTitle}>
                Aviso de baja resolución (puedes continuar):
              </p>
              <ul className={styles.qualityList}>
                {qualityWarnings.map((warning) => (
                  <li key={warning}>{warning}</li>
                ))}
              </ul>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
