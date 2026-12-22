import type { RefObject } from 'react';
import styles from '../App.module.css';
import { MAIN_SLOT_COUNT, getSelectedCount } from '../domain/session';
import { useSessionStore } from '../session/sessionContext';
import { CalibrationSection } from './CalibrationSection';

interface SheetViewProps {
  headingRef: RefObject<HTMLHeadingElement | null>;
}

export function SheetView({ headingRef }: SheetViewProps) {
  const slots = useSessionStore((state) => state.slots);
  const setActiveView = useSessionStore((state) => state.setActiveView);
  const selectedCount = getSelectedCount(slots);

  return (
    <section className={styles.panel} aria-labelledby="sheet-heading">
      <h2
        id="sheet-heading"
        className={styles.panelTitle}
        tabIndex={-1}
        ref={headingRef}
      >
        Lámina
      </h2>
      <p className={styles.panelText}>
        La vista de la lámina y la edición de posiciones llegarán en los
        próximos incrementos. Mientras tanto, puedes comprobar la escala de
        impresión con la página de calibración.
      </p>

      <div className={styles.placeholderCard}>
        <p className={styles.progressValue}>
          {selectedCount} de {MAIN_SLOT_COUNT} personajes seleccionados
        </p>
        <p className={styles.sectionText}>
          La selección de la Galería se conserva al cambiar de vista.
        </p>
        <button
          type="button"
          className={styles.secondaryButton}
          onClick={() => setActiveView('gallery')}
        >
          Ir a la Galería
        </button>
      </div>

      <CalibrationSection />
    </section>
  );
}
