import { useState, type RefObject } from 'react';
import styles from '../App.module.css';
import { useSessionStore } from '../session/sessionContext';
import { ModalDialog } from './ModalDialog';

interface ConfirmNewSessionDialogProps {
  returnFocusRef?: RefObject<HTMLElement | null>;
  onClose: (discarded: boolean) => void;
}

export function ConfirmNewSessionDialog({
  returnFocusRef,
  onClose,
}: ConfirmNewSessionDialogProps) {
  const discardDraft = useSessionStore((state) => state.discardDraft);
  const [busy, setBusy] = useState(false);

  async function handleConfirm() {
    if (busy) {
      return;
    }

    setBusy(true);

    try {
      await discardDraft();
    } finally {
      setBusy(false);
      onClose(true);
    }
  }

  return (
    <ModalDialog
      title="¿Empezar una lámina nueva?"
      role="alertdialog"
      dismissible={!busy}
      returnFocusRef={returnFocusRef}
      onClose={() => onClose(false)}
    >
      <p className={styles.dialogText}>
        Se borrará el borrador guardado en este dispositivo y la sesión actual.
        Esta acción no se puede deshacer.
      </p>
      <div className={styles.dialogActions}>
        <button
          type="button"
          className={styles.secondaryButton}
          disabled={busy}
          onClick={() => onClose(false)}
        >
          Cancelar
        </button>
        <button
          type="button"
          className={styles.dangerButton}
          disabled={busy}
          onClick={() => void handleConfirm()}
        >
          {busy ? 'Borrando…' : 'Borrar borrador y empezar'}
        </button>
      </div>
    </ModalDialog>
  );
}
