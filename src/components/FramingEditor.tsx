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
  DEFAULT_SHEET_THEME,
  resolveSheetTheme,
  type SheetThemeSelection,
} from '../domain/sheetTheme';
import {
  SessionStoreContext,
  useSessionStore,
} from '../session/sessionContext';
import { CropPreview } from './CropPreview';
import { Icon } from './Icon';
import { NameEditor } from './NameEditor';

interface FramingEditorProps {
  character: CharacterRecord;
  image: ImageRecord;
  theme?: SheetThemeSelection;
}

const CROPPER_DISPLAY_HEIGHT = 244;

function formatZoom(zoom: number): string {
  return zoom.toFixed(1).replace('.', ',');
}

function roundZoom(zoom: number): number {
  return Math.round(zoom * 100) / 100;
}

interface EditorObjectUrlEntry {
  url: string;
  references: number;
}

const editorObjectUrls = new WeakMap<Blob, EditorObjectUrlEntry>();

function acquireEditorImageUrl(blob: Blob): string | null {
  if (typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
    return null;
  }

  const existing = editorObjectUrls.get(blob);

  if (existing) {
    existing.references += 1;
    return existing.url;
  }

  try {
    const url = URL.createObjectURL(blob);
    editorObjectUrls.set(blob, { url, references: 1 });
    return url;
  } catch {
    return null;
  }
}

function releaseEditorImageUrl(blob: Blob, url: string): void {
  const entry = editorObjectUrls.get(blob);

  if (!entry || entry.url !== url) {
    return;
  }

  entry.references -= 1;

  if (entry.references > 0) {
    return;
  }

  editorObjectUrls.delete(blob);

  if (typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
    URL.revokeObjectURL(url);
  }
}

function useEditorImageUrl(image: ImageRecord): string {
  const [objectUrl] = useState<string | null>(() =>
    image.format === 'gif' ? null : acquireEditorImageUrl(image.original),
  );

  useEffect(() => {
    if (!objectUrl) {
      return;
    }

    return () => {
      releaseEditorImageUrl(image.original, objectUrl);
    };
  }, [image.original, objectUrl]);

  return objectUrl ?? image.thumbnailUrl;
}

export function FramingEditor({
  character,
  image,
  theme = DEFAULT_SHEET_THEME,
}: FramingEditorProps) {
  const resolvedTheme = resolveSheetTheme(theme);
  const setCharacterFraming = useSessionStore(
    (state) => state.setCharacterFraming,
  );
  const resetCharacterFraming = useSessionStore(
    (state) => state.resetCharacterFraming,
  );
  const sessionStore = useContext(SessionStoreContext);
  const editorImageUrl = useEditorImageUrl(image);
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
  const nameFit = evaluateNameFit(
    character.name,
    undefined,
    resolvedTheme.nameFont,
  );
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
    setCharacterFraming(
      character.id,
      currentCharacter().focalPoint,
      roundZoom(nextZoom),
    );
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

  const qualityDetails: string[] = [];
  const affectedViews: string[] = [];

  if (framing.quality.main.lowResolution) {
    const { available, required } = framing.quality.main;
    affectedViews.push('Tablero');
    qualityDetails.push(
      `Vista principal: la zona de recorte ofrece ${Math.floor(available.width)} × ${Math.floor(available.height)} px; se recomiendan ${required.width} × ${required.height} px a ${TARGET_DPI} DPI.`,
    );
  }

  if (framing.quality.secret.lowResolution) {
    const { available, required } = framing.quality.secret;
    affectedViews.push('Tarjeta secreta');
    qualityDetails.push(
      `Vista secreta: la zona de recorte ofrece ${Math.floor(available.width)} × ${Math.floor(available.height)} px; se recomiendan ${required.width} × ${required.height} px a ${TARGET_DPI} DPI.`,
    );
  }

  const defaultFraming = isDefaultFraming({
    focalPoint: framing.focalPoint,
    zoom: framing.zoom,
  });

  return (
    <div className={styles.framingEditor}>
      <section className={styles.framingPanel} aria-label="Ajustar imagen">
        <div className={styles.framingImageGroup}>
          <div className={styles.framingHeader}>
            <h3 className={styles.sectionTitle}>Ajustar imagen</h3>
            <p className={styles.framingDragHint}>
              Arrastra la imagen para moverla.
            </p>
          </div>

          <div className={styles.cropperShell} onKeyDown={handleCropperKeyDown}>
            <div
              className={styles.cropperFrame}
              style={{
                aspectRatio: framing.aspect,
                width: `min(100%, ${Math.round(
                  CROPPER_DISPLAY_HEIGHT * framing.aspect,
                )}px)`,
              }}
            >
              <Cropper
                key={`${character.id}:${image.id}`}
                image={editorImageUrl}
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
                  'aria-label': `Área de encuadre de ${displayName}. Arrastra o usa las flechas para mover la imagen.`,
                }}
              />
            </div>
          </div>

          <div className={styles.framingControls}>
            <div className={styles.zoomControls}>
              <button
                type="button"
                className={`${styles.secondaryButton} ${styles.zoomStepButton}`}
                aria-label="Alejar"
                disabled={framing.zoom <= MIN_ZOOM}
                onClick={() => applyZoom(framing.zoom - ZOOM_STEP)}
              >
                −
              </button>
              <div className={styles.zoomSliderGroup}>
                <label htmlFor={zoomInputId} className={styles.visuallyHidden}>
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
                  onChange={(event) =>
                    applyZoom(Number(event.currentTarget.value))
                  }
                />
                <span className={styles.zoomValue} aria-live="polite">
                  {formatZoom(framing.zoom)}×
                </span>
              </div>
              <button
                type="button"
                className={`${styles.secondaryButton} ${styles.zoomStepButton}`}
                aria-label="Acercar"
                disabled={framing.zoom >= MAX_ZOOM}
                onClick={() => applyZoom(framing.zoom + ZOOM_STEP)}
              >
                +
              </button>
              <button
                type="button"
                className={`${styles.secondaryButton} ${styles.resetFramingButton}`}
                aria-label="Restablecer encuadre"
                disabled={defaultFraming}
                onClick={() => resetCharacterFraming(character.id)}
              >
                <Icon name="retry" size={16} />
                <span>Restablecer</span>
              </button>
            </div>

            <p className={styles.cropperHint}>
              Arrastra o usa las flechas para mover la imagen. Rueda, deslizador
              o teclas + y − para ampliar. Si alejas por debajo de 1×, el
              espacio libre se ve en blanco.
            </p>
          </div>
        </div>
      </section>

      <section className={styles.framingSide} aria-label="Nombre y vistas">
        <NameEditor character={character} nameFit={nameFit} />

        <div className={styles.previewSection}>
          <h3 className={styles.sectionTitle}>Así se verá</h3>
          <div className={styles.previewGrid}>
            <CropPreview
              label="Tablero"
              labelAriaLabel="Etiqueta principal"
              alt={`Vista previa principal de ${displayName}`}
              imageUrl={editorImageUrl}
              source={source}
              rect={framing.main}
              aspect={GUESSBOARD_CROP_TARGETS.main.aspect}
              labelFit={nameFit.main}
              theme={theme}
            />
            <CropPreview
              label="Tarjeta secreta"
              labelAriaLabel="Etiqueta secreta"
              alt={`Vista previa secreta de ${displayName}`}
              imageUrl={editorImageUrl}
              source={source}
              rect={framing.secret}
              aspect={GUESSBOARD_CROP_TARGETS.secret.aspect}
              labelFit={nameFit.secret}
              theme={theme}
            />
          </div>
        </div>

        {qualityDetails.length > 0 ? (
          <div className={styles.qualityBox} aria-live="polite">
            <p className={styles.qualityWarningTitle}>
              <Icon name="alert" size={16} />
              Puede verse borrosa al imprimir. Puedes usarla igual.
            </p>
            <p className={styles.qualityWarningViews}>
              Afecta a {affectedViews.join(' y ')}.
            </p>
            <details className={styles.qualityDetails}>
              <summary>Detalles técnicos</summary>
              <ul className={styles.qualityList}>
                {qualityDetails.map((detail) => (
                  <li key={detail}>{detail}</li>
                ))}
              </ul>
            </details>
          </div>
        ) : null}
      </section>
    </div>
  );
}
