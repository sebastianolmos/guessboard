import type { CSSProperties, RefObject } from 'react';
import styles from '../App.module.css';
import { GUESSBOARD_CROP_TARGETS, calculateFraming } from '../domain/crop';
import { deriveReadiness } from '../domain/readiness';
import {
  MAIN_SLOT_COUNT,
  findNeighborCharacterId,
  getCharacterDisplayName,
  listSelectedCharacters,
} from '../domain/session';
import { useSessionStore } from '../session/sessionContext';
import { FramingEditor } from './FramingEditor';

interface EditorViewProps {
  headingRef: RefObject<HTMLHeadingElement | null>;
}

export function EditorView({ headingRef }: EditorViewProps) {
  const images = useSessionStore((state) => state.images);
  const characters = useSessionStore((state) => state.characters);
  const slots = useSessionStore((state) => state.slots);
  const activeCharacterId = useSessionStore((state) => state.activeCharacterId);
  const setActiveView = useSessionStore((state) => state.setActiveView);
  const setActiveCharacter = useSessionStore(
    (state) => state.setActiveCharacter,
  );

  const readiness = deriveReadiness(slots, characters, images);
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
  const activeReadiness = activeCharacterId
    ? readiness.characters.find(
        (entry) => entry.characterId === activeCharacterId,
      )
    : undefined;
  const activeDisplayName = activeCharacter
    ? getCharacterDisplayName(activeCharacter.name)
    : '';
  const remainingSelection = MAIN_SLOT_COUNT - readiness.selectedCount;
  const remainingNames = readiness.selectedCount - readiness.nameReadyCount;
  const readinessMessages: string[] = [];

  if (remainingSelection > 0) {
    readinessMessages.push(
      remainingSelection === 1
        ? 'Falta 1 personaje por seleccionar en Personajes.'
        : `Faltan ${remainingSelection} personajes por seleccionar en Personajes.`,
    );
  }

  if (remainingNames > 0) {
    readinessMessages.push(
      remainingNames === 1
        ? 'Hay 1 nombre por corregir en las etiquetas.'
        : `Hay ${remainingNames} nombres por corregir en las etiquetas.`,
    );
  }

  if (readiness.ready) {
    readinessMessages.push('Los 24 personajes están listos para la lámina.');
  }

  const readinessProgress = Math.round(
    (readiness.readyCount / MAIN_SLOT_COUNT) * 100,
  );

  return (
    <section className={styles.panel} aria-labelledby="editor-heading">
      <div>
        <h2
          id="editor-heading"
          className={styles.panelTitle}
          tabIndex={-1}
          ref={headingRef}
        >
          Editar
        </h2>
        <p className={styles.panelText}>
          Edita el nombre completo y el encuadre individual de cada personaje.
          El encuadre se guarda al instante y cada personaje necesita un nombre
          que quepa en las dos etiquetas; tu sesión se conserva mientras cambias
          de vista.
        </p>
      </div>

      <div className={styles.progressCard}>
        <div className={styles.progressHeader}>
          <span className={styles.progressLabel}>Progreso de preparación</span>
          <strong className={styles.progressValue}>
            {readiness.readyCount} de {MAIN_SLOT_COUNT} listos
          </strong>
        </div>
        <div
          className={styles.progressTrack}
          role="progressbar"
          aria-label="Personajes listos"
          aria-valuemin={0}
          aria-valuemax={MAIN_SLOT_COUNT}
          aria-valuenow={readiness.readyCount}
          aria-valuetext={`${readiness.readyCount} de ${MAIN_SLOT_COUNT} personajes listos`}
        >
          <span
            className={styles.progressFill}
            style={{ width: `${readinessProgress}%` }}
          />
        </div>
        <div>
          <span className={styles.progressLabel}>Progreso de selección</span>
          <p className={styles.sectionText}>
            {readiness.selectedCount} de {MAIN_SLOT_COUNT} personajes
            seleccionados
          </p>
        </div>
        <p className={styles.sectionText}>
          Nombres que caben en ambas etiquetas: {readiness.nameReadyCount}.
        </p>
        <ul className={styles.readinessList}>
          {readinessMessages.map((message) => (
            <li key={message}>{message}</li>
          ))}
        </ul>
        <div aria-live="polite">
          {activeCharacter ? (
            <p className={styles.sectionText}>
              Personaje activo: <strong>{activeDisplayName}</strong>
              {activeEntry ? ` (posición ${activeEntry.position})` : ''}.
              {activeReadiness
                ? activeReadiness.ready
                  ? ' Listo.'
                  : ` Pendiente: ${activeReadiness.blockers.join(' ')}`
                : ' Sin seleccionar; no cuenta para la preparación.'}
            </p>
          ) : (
            <p className={styles.sectionText}>
              Selecciona un personaje en Personajes para verlo como personaje
              activo.
            </p>
          )}
        </div>
        <div className={styles.bulkActions}>
          <button
            type="button"
            className={styles.secondaryButton}
            onClick={() => setActiveView('gallery')}
          >
            Ir a Personajes
          </button>
        </div>
      </div>

      <div className={styles.editorNavCard}>
        <div className={styles.editorNavHeader}>
          <div>
            <h3 className={styles.sectionTitle}>Navegación entre personajes</h3>
            <p className={styles.sectionText}>
              Usa Anterior y Siguiente o elige una miniatura para cambiar de
              personaje sin perder los cambios.
            </p>
          </div>
          <div className={styles.editorNavButtons}>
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
              Anterior
            </button>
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
            </button>
          </div>
        </div>

        {selectedEntries.length > 0 ? (
          <ul
            className={styles.characterStrip}
            aria-label="Personajes seleccionados"
          >
            {selectedEntries.map(({ character, position }) => {
              const image = images[character.imageId];
              const displayName = getCharacterDisplayName(character.name);
              const isActive = character.id === activeCharacterId;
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
                    type="button"
                    className={`${styles.characterJump} ${
                      isActive ? styles.characterJumpActive : ''
                    }`}
                    aria-pressed={isActive}
                    aria-label={`Posición ${position}: ${displayName}`}
                    onClick={() => setActiveCharacter(character.id)}
                  >
                    <span className={styles.characterJumpPosition}>
                      {position}
                    </span>
                    {image && thumbnailStyle ? (
                      <span
                        className={styles.characterJumpThumbnailFrame}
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
                    ) : null}
                    <span className={styles.characterJumpName}>
                      {displayName}
                    </span>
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
      </div>

      {activeCharacter && activeImage ? (
        <FramingEditor
          key={`${activeCharacter.id}:${activeImage.id}`}
          character={activeCharacter}
          image={activeImage}
        />
      ) : (
        <div className={styles.placeholderCard}>
          <p className={styles.sectionText}>
            {selectedEntries.length > 0
              ? 'Elige un personaje en la lista para ajustar su encuadre.'
              : 'Selecciona un personaje en Personajes para ajustar su encuadre.'}
          </p>
        </div>
      )}
    </section>
  );
}
