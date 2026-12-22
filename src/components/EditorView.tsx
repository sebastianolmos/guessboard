import type { RefObject } from 'react';
import styles from '../App.module.css';
import { MAIN_SLOT_COUNT, getSelectedCount } from '../domain/session';
import { useSessionStore } from '../session/sessionContext';

interface EditorViewProps {
  headingRef: RefObject<HTMLHeadingElement | null>;
}

export function EditorView({ headingRef }: EditorViewProps) {
  const characters = useSessionStore((state) => state.characters);
  const slots = useSessionStore((state) => state.slots);
  const activeCharacterId = useSessionStore((state) => state.activeCharacterId);
  const setActiveView = useSessionStore((state) => state.setActiveView);

  const selectedCount = getSelectedCount(slots);
  const activeCharacter = activeCharacterId
    ? characters[activeCharacterId]
    : undefined;

  return (
    <section className={styles.panel} aria-labelledby="editor-heading">
      <h2
        id="editor-heading"
        className={styles.panelTitle}
        tabIndex={-1}
        ref={headingRef}
      >
        Editor
      </h2>
      <p className={styles.panelText}>
        El editor de encuadre y nombres llegará en los próximos incrementos. Tu
        sesión se conserva mientras cambias de vista.
      </p>

      <div className={styles.placeholderCard}>
        <p className={styles.progressValue}>
          {selectedCount} de {MAIN_SLOT_COUNT} personajes seleccionados
        </p>
        {activeCharacter ? (
          <p className={styles.sectionText}>
            Personaje activo: <strong>{activeCharacter.name}</strong>. Aquí
            podrás ajustar su encuadre y su nombre.
          </p>
        ) : (
          <p className={styles.sectionText}>
            Selecciona un personaje en la Galería para verlo como personaje
            activo.
          </p>
        )}
        <button
          type="button"
          className={styles.secondaryButton}
          onClick={() => setActiveView('gallery')}
        >
          Ir a la Galería
        </button>
      </div>
    </section>
  );
}
