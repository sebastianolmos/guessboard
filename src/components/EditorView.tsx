import type { RefObject } from 'react';
import styles from '../App.module.css';
import { MAIN_SLOT_COUNT, getSelectedCount } from '../domain/session';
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

  const selectedCount = getSelectedCount(slots);
  const activeCharacter = activeCharacterId
    ? characters[activeCharacterId]
    : undefined;
  const activeImage = activeCharacter
    ? images[activeCharacter.imageId]
    : undefined;

  return (
    <section className={styles.panel} aria-labelledby="editor-heading">
      <div>
        <h2
          id="editor-heading"
          className={styles.panelTitle}
          tabIndex={-1}
          ref={headingRef}
        >
          Editor
        </h2>
        <p className={styles.panelText}>
          Ajusta el encuadre individual de cada personaje para las dos formas de
          la lámina. La edición de nombres llegará en el próximo incremento y tu
          sesión se conserva mientras cambias de vista.
        </p>
      </div>

      <div className={styles.progressCard}>
        <div className={styles.progressHeader}>
          <span className={styles.progressLabel}>Progreso de selección</span>
          <p className={styles.progressValue}>
            {selectedCount} de {MAIN_SLOT_COUNT} personajes seleccionados
          </p>
        </div>
        {activeCharacter ? (
          <p className={styles.sectionText}>
            Personaje activo: <strong>{activeCharacter.name}</strong>.
          </p>
        ) : (
          <p className={styles.sectionText}>
            Selecciona un personaje en la Galería para verlo como personaje
            activo.
          </p>
        )}
        <div className={styles.bulkActions}>
          <button
            type="button"
            className={styles.secondaryButton}
            onClick={() => setActiveView('gallery')}
          >
            Ir a la Galería
          </button>
        </div>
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
            Selecciona un personaje en la Galería para ajustar su encuadre.
          </p>
        </div>
      )}
    </section>
  );
}
