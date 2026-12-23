import { useId } from 'react';
import styles from '../App.module.css';
import {
  LABEL_BASE_FONT_SIZE_PT,
  PROVISIONAL_FONT_NOTE,
  formatMeasurement,
  type LabelFit,
  type NameFit,
} from '../domain/nameFit';
import type { CharacterRecord } from '../domain/session';
import { useSessionStore } from '../session/sessionContext';

interface NameEditorProps {
  character: CharacterRecord;
  nameFit: NameFit;
}

function labelFitTitle(fit: LabelFit): string {
  return fit.shape === 'main' ? 'Etiqueta principal' : 'Etiqueta secreta';
}

function describeLabelFit(fit: LabelFit): string {
  const title = labelFitTitle(fit);
  const usableWidth = formatMeasurement(fit.usableWidthMm);

  if (fit.blocker) {
    return `${title}: ${fit.blocker.message}`;
  }

  const size = formatMeasurement(fit.fontSizePt ?? LABEL_BASE_FONT_SIZE_PT);
  const width = formatMeasurement(fit.widthMm);

  return fit.shrunk
    ? `${title}: cabe reduciendo a ${size} pt (ocupa ${width} mm de ${usableWidth} mm disponibles).`
    : `${title}: cabe a ${size} pt (ocupa ${width} mm de ${usableWidth} mm disponibles).`;
}

export function NameEditor({ character, nameFit }: NameEditorProps) {
  const setCharacterName = useSessionStore((state) => state.setCharacterName);
  const inputId = useId();
  const feedbackId = useId();

  return (
    <div className={styles.nameEditor}>
      <div className={styles.nameField}>
        <label htmlFor={inputId} className={styles.fieldLabel}>
          Nombre completo
        </label>
        <input
          id={inputId}
          type="text"
          className={styles.textInput}
          value={character.name}
          autoComplete="off"
          spellCheck={false}
          aria-invalid={!nameFit.ready}
          aria-describedby={feedbackId}
          onChange={(event) =>
            setCharacterName(character.id, event.currentTarget.value)
          }
        />
        <p className={styles.fieldHint}>
          Se usa completo en las dos etiquetas y se conserva al cambiar de
          personaje o de vista.
        </p>
      </div>

      <div id={feedbackId} className={styles.nameFeedback} aria-live="polite">
        <h3 className={styles.sectionTitle}>Ajuste de las etiquetas</h3>
        <ul className={styles.fitList}>
          <li className={nameFit.main.fits ? styles.fitOk : styles.fitBlocker}>
            {describeLabelFit(nameFit.main)}
          </li>
          <li
            className={nameFit.secret.fits ? styles.fitOk : styles.fitBlocker}
          >
            {describeLabelFit(nameFit.secret)}
          </li>
        </ul>
        <p className={styles.fieldHint}>{PROVISIONAL_FONT_NOTE}</p>
      </div>
    </div>
  );
}
