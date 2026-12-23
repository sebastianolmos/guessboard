import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type RefObject,
} from 'react';
import styles from '../App.module.css';
import { GUESSBOARD_CROP_TARGETS, calculateFraming } from '../domain/crop';
import { deriveReadiness } from '../domain/readiness';
import {
  MAIN_SLOT_COUNT,
  findNeighborCharacterId,
  getCharacterDisplayName,
  listSelectedCharacters,
} from '../domain/session';
import type { SheetThemeSelection } from '../domain/sheetTheme';
import { useSessionStore } from '../session/sessionContext';
import { FramingEditor } from './FramingEditor';
import { Icon } from './Icon';

interface EditorViewProps {
  headingRef: RefObject<HTMLHeadingElement | null>;
  theme?: SheetThemeSelection;
}

export function EditorView({ headingRef, theme }: EditorViewProps) {
  const images = useSessionStore((state) => state.images);
  const characters = useSessionStore((state) => state.characters);
  const slots = useSessionStore((state) => state.slots);
  const storeTheme = useSessionStore((state) => state.theme);
  const activeTheme = theme ?? storeTheme;
  const activeCharacterId = useSessionStore((state) => state.activeCharacterId);
  const setActiveView = useSessionStore((state) => state.setActiveView);
  const setActiveCharacter = useSessionStore(
    (state) => state.setActiveCharacter,
  );
  const nameCorrectionFlow = useSessionStore(
    (state) => state.nameCorrectionFlow,
  );
  const openCharacterInEditor = useSessionStore(
    (state) => state.openCharacterInEditor,
  );
  const stripRef = useRef<HTMLUListElement>(null);
  const activeThumbRef = useRef<HTMLButtonElement>(null);
  const [canScrollStripLeft, setCanScrollStripLeft] = useState(false);
  const [canScrollStripRight, setCanScrollStripRight] = useState(false);

  const readiness = deriveReadiness(slots, characters, images, activeTheme);
  const readinessByCharacterId = new Map(
    readiness.characters.map((entry) => [entry.characterId, entry]),
  );
  const selectedEntries = listSelectedCharacters(slots, characters);
  const orderedCharacterIds = selectedEntries.map(
    (entry) => entry.character.id,
  );
  const previousCharacterId = findNeighborCharacterId(
    orderedCharacterIds,
    activeCharacterId,
    -1,
  );
  const nextCharacterId = findNeighborCharacterId(
    orderedCharacterIds,
    activeCharacterId,
    1,
  );
  const activeEntry = selectedEntries.find(
    (entry) => entry.character.id === activeCharacterId,
  );
  const activeCharacter = activeCharacterId
    ? characters[activeCharacterId]
    : undefined;
  const activeImage = activeCharacter
    ? images[activeCharacter.imageId]
    : undefined;
  const activeCounterLabel = activeEntry
    ? `Personaje ${activeEntry.position} de ${MAIN_SLOT_COUNT}`
    : 'Personaje de Imágenes extra';
  const pendingNameEntries = readiness.characters.filter(
    (entry) => !entry.nameReady,
  );
  const activeReadinessIndex = readiness.characters.findIndex(
    (entry) => entry.characterId === activeCharacterId,
  );
  const nextPendingNameId =
    pendingNameEntries.find(
      (entry) =>
        entry.characterId !== activeCharacterId &&
        (readiness.characters.indexOf(entry) > activeReadinessIndex ||
          activeReadinessIndex === -1),
    )?.characterId ??
    pendingNameEntries.find((entry) => entry.characterId !== activeCharacterId)
      ?.characterId ??
    null;
  const correctionSummary =
    pendingNameEntries.length === 0
      ? 'Todos los nombres están listos.'
      : pendingNameEntries.length === 1
        ? 'Queda 1 nombre por corregir.'
        : `Quedan ${pendingNameEntries.length} nombres por corregir.`;

  const updateStripScrollState = useCallback(() => {
    const strip = stripRef.current;

    if (!strip) {
      return;
    }

    const scrollThreshold = 4;
    setCanScrollStripLeft(strip.scrollLeft > scrollThreshold);
    setCanScrollStripRight(
      strip.scrollLeft + strip.clientWidth <
        strip.scrollWidth - scrollThreshold,
    );
  }, []);

  useEffect(() => {
    updateStripScrollState();
    window.addEventListener('resize', updateStripScrollState);

    return () => window.removeEventListener('resize', updateStripScrollState);
  }, [activeCharacterId, selectedEntries.length, updateStripScrollState]);

  useEffect(() => {
    const activeThumb = activeThumbRef.current;

    if (activeThumb && typeof activeThumb.scrollIntoView === 'function') {
      activeThumb.scrollIntoView({
        block: 'nearest',
        inline: 'nearest',
      });
    }

    updateStripScrollState();
  }, [activeCharacterId, selectedEntries.length, updateStripScrollState]);

  function scrollStrip(direction: -1 | 1) {
    const strip = stripRef.current;

    if (!strip) {
      return;
    }

    const distance = Math.max(198, Math.round(strip.clientWidth * 0.6));

    if (typeof strip.scrollBy === 'function') {
      strip.scrollBy({ left: direction * distance, behavior: 'auto' });
    } else {
      strip.scrollLeft += direction * distance;
    }

    updateStripScrollState();
  }

  if (!activeCharacter || !activeImage) {
    return (
      <section className={styles.editorView} aria-labelledby="editor-heading">
        <h2
          id="editor-heading"
          className={styles.visuallyHidden}
          tabIndex={-1}
          ref={headingRef}
        >
          Editar
        </h2>
        <div className={styles.editorEmpty}>
          <h3 className={styles.sectionTitle}>
            {selectedEntries.length === 0
              ? 'Aún no hay personajes'
              : 'Elige un personaje'}
          </h3>
          <p className={styles.sectionText}>
            {selectedEntries.length === 0
              ? 'Añade imágenes en Personajes para editar su nombre y encuadre.'
              : 'Selecciona un personaje en Personajes para ajustar su nombre y encuadre.'}
          </p>
          <button
            type="button"
            className={styles.primaryButton}
            onClick={() => setActiveView('gallery')}
          >
            <Icon name="arrowLeft" size={20} />
            Ir a Personajes
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className={styles.editorView} aria-labelledby="editor-heading">
      <h2
        id="editor-heading"
        className={styles.visuallyHidden}
        tabIndex={-1}
        ref={headingRef}
      >
        Editar
      </h2>

      {nameCorrectionFlow ? (
        <div
          className={styles.editorCorrectionBar}
          aria-label="Corrección de nombres"
        >
          <p className={styles.editorCorrectionSummary} role="status">
            Corrigiendo nombres. {correctionSummary}
          </p>
          <div className={styles.editorCorrectionActions}>
            {nextPendingNameId ? (
              <button
                type="button"
                className={styles.secondaryButton}
                onClick={() => openCharacterInEditor(nextPendingNameId, 'name')}
              >
                Siguiente pendiente
              </button>
            ) : null}
            <button
              type="button"
              className={
                nextPendingNameId
                  ? styles.secondaryButton
                  : styles.primaryButton
              }
              onClick={() => setActiveView('sheet')}
            >
              Volver a mi lámina
            </button>
          </div>
        </div>
      ) : null}

      <div className={styles.editorTopBar}>
        <button
          type="button"
          className={styles.secondaryButton}
          disabled={!previousCharacterId}
          onClick={() => {
            if (previousCharacterId) {
              setActiveCharacter(previousCharacterId);
            }
          }}
        >
          <Icon name="arrowLeft" size={20} />
          Anterior
        </button>
        <p
          className={styles.editorCounterTitle}
          aria-live="polite"
          aria-atomic="true"
        >
          {activeCounterLabel}
        </p>
        <button
          type="button"
          className={styles.secondaryButton}
          disabled={!nextCharacterId}
          onClick={() => {
            if (nextCharacterId) {
              setActiveCharacter(nextCharacterId);
            }
          }}
        >
          Siguiente
          <Icon name="arrowRight" size={20} />
        </button>
      </div>

      <FramingEditor
        key={`${activeCharacter.id}:${activeImage.id}`}
        character={activeCharacter}
        image={activeImage}
        theme={activeTheme}
      />

      <div className={styles.editorStripBar}>
        <button
          type="button"
          className={`${styles.secondaryButton} ${styles.stripScrollButton}`}
          aria-label="Desplazar miniaturas a la izquierda"
          disabled={!canScrollStripLeft}
          onClick={() => scrollStrip(-1)}
        >
          <Icon name="arrowLeft" size={20} />
        </button>
        {selectedEntries.length > 0 ? (
          <ul
            ref={stripRef}
            className={styles.characterStrip}
            aria-label="Personajes seleccionados"
            onScroll={updateStripScrollState}
          >
            {selectedEntries.map(({ character, position }) => {
              const image = images[character.imageId];
              const displayName = getCharacterDisplayName(character.name);
              const isActive = character.id === activeCharacterId;
              const entryReadiness = readinessByCharacterId.get(character.id);
              const hasIssue = !entryReadiness?.ready;
              const issueLabel = !image
                ? 'imagen no disponible'
                : !entryReadiness?.nameReady
                  ? 'nombre por corregir'
                  : 'revisar personaje';
              let thumbnailStyle: CSSProperties | null = null;

              if (image) {
                const source = { width: image.width, height: image.height };
                const framing = calculateFraming(
                  source,
                  GUESSBOARD_CROP_TARGETS,
                  {
                    focalPoint: character.focalPoint,
                    zoom: character.zoom,
                  },
                );
                const rect = framing.main;

                thumbnailStyle = {
                  left: `${(-rect.x / rect.width) * 100}%`,
                  top: `${(-rect.y / rect.height) * 100}%`,
                  width: `${(source.width / rect.width) * 100}%`,
                  height: `${(source.height / rect.height) * 100}%`,
                };
              }

              return (
                <li key={character.id}>
                  <button
                    ref={isActive ? activeThumbRef : undefined}
                    type="button"
                    className={`${styles.characterJump} ${
                      isActive ? styles.characterJumpActive : ''
                    }`}
                    aria-pressed={isActive}
                    aria-label={`Posición ${position}: ${displayName}${
                      hasIssue ? ` (${issueLabel})` : ''
                    }`}
                    onClick={() => setActiveCharacter(character.id)}
                  >
                    {image && thumbnailStyle ? (
                      <span className={styles.characterJumpThumbnailFrame}>
                        <span
                          className={styles.characterJumpCrop}
                          style={{
                            aspectRatio: GUESSBOARD_CROP_TARGETS.main.aspect,
                          }}
                        >
                          <img
                            className={styles.characterJumpThumbnailImage}
                            src={image.thumbnailUrl}
                            alt=""
                            style={thumbnailStyle}
                            draggable={false}
                          />
                        </span>
                      </span>
                    ) : (
                      <span className={styles.characterJumpMissing}>
                        <Icon name="alert" size={20} />
                      </span>
                    )}
                    <span
                      className={styles.characterJumpPosition}
                      aria-hidden="true"
                    >
                      {position}
                    </span>
                    {hasIssue ? (
                      <span
                        className={styles.characterJumpIssue}
                        aria-hidden="true"
                      >
                        <Icon name="alert" size={16} />
                      </span>
                    ) : null}
                  </button>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className={styles.sectionText}>
            Selecciona personajes en Personajes para navegar entre ellos.
          </p>
        )}
        <button
          type="button"
          className={`${styles.secondaryButton} ${styles.stripScrollButton}`}
          aria-label="Desplazar miniaturas a la derecha"
          disabled={!canScrollStripRight}
          onClick={() => scrollStrip(1)}
        >
          <Icon name="arrowRight" size={20} />
        </button>
      </div>

      <div className={styles.editorFooter}>
        <button
          type="button"
          className={styles.editorBackButton}
          aria-label="Volver a Personajes"
          onClick={() => setActiveView('gallery')}
        >
          <Icon name="arrowLeft" size={20} />
          Personajes
        </button>
        <button
          type="button"
          className={styles.primaryButton}
          onClick={() => setActiveView('sheet')}
        >
          Ver mi lámina
          <Icon name="arrowRight" size={20} />
        </button>
      </div>
    </section>
  );
}
