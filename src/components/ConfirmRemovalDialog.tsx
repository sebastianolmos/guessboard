import { useEffect, useId, useRef, type KeyboardEvent } from 'react';
import styles from '../App.module.css';

interface ConfirmRemovalDialogProps {
  characterName: string;
  inBoard?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export function ConfirmRemovalDialog({
  characterName,
  inBoard = true,
  onCancel,
  onConfirm,
}: ConfirmRemovalDialogProps) {
  const titleId = useId();
  const descriptionId = useId();
  const cancelRef = useRef<HTMLButtonElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    cancelRef.current?.focus();
  }, []);

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape') {
      event.preventDefault();
      onCancel();
      return;
    }

    if (event.key !== 'Tab') {
      return;
    }

    const first = cancelRef.current;
    const last = confirmRef.current;

    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last?.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first?.focus();
    }
  }

  return (
    <div
      className={styles.backdrop}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          onCancel();
        }
      }}
    >
      <div
        className={styles.dialog}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        onKeyDown={handleKeyDown}
      >
        <h3 id={titleId} className={styles.dialogTitle}>
          ¿Eliminar a {characterName}?
        </h3>
        <p id={descriptionId} className={styles.dialogText}>
          {inBoard
            ? 'Se quitará de la biblioteca y se liberará su posición de selección. Esta acción no se puede deshacer.'
            : 'Se quitará de la biblioteca. Esta acción no se puede deshacer.'}
        </p>
        <div className={styles.dialogActions}>
          <button
            ref={cancelRef}
            type="button"
            className={styles.secondaryButton}
            onClick={onCancel}
          >
            Cancelar
          </button>
          <button
            ref={confirmRef}
            type="button"
            className={styles.dangerButton}
            onClick={onConfirm}
          >
            Eliminar personaje
          </button>
        </div>
      </div>
    </div>
  );
}
