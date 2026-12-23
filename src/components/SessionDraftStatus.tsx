import { useState } from 'react';
import styles from '../App.module.css';
import { useSessionStore } from '../session/sessionContext';

export function SessionDraftStatus() {
  const sessionHydrated = useSessionStore((state) => state.sessionHydrated);
  const draftStatus = useSessionStore((state) => state.draftStatus);
  const draftRecovered = useSessionStore((state) => state.draftRecovered);
  const draftError = useSessionStore((state) => state.draftError);
  const hasWork = useSessionStore(
    (state) =>
      Object.keys(state.images).length > 0 ||
      Object.keys(state.characters).length > 0,
  );
  const discardDraft = useSessionStore((state) => state.discardDraft);
  const dismissDraftRecovery = useSessionStore(
    (state) => state.dismissDraftRecovery,
  );
  const retryDraftSave = useSessionStore((state) => state.retryDraftSave);
  const [confirmingDiscard, setConfirmingDiscard] = useState(false);
  const [discarding, setDiscarding] = useState(false);

  if (!sessionHydrated) {
    return null;
  }

  const statusText =
    draftStatus === 'saving'
      ? 'Guardando borrador en este dispositivo…'
      : draftStatus === 'saved'
        ? 'Borrador guardado en este dispositivo.'
        : draftStatus === 'unavailable' && hasWork
          ? 'Este navegador no permite guardar el borrador; si recargas la página se perderá el trabajo.'
          : '';

  async function handleDiscard() {
    setDiscarding(true);

    try {
      await discardDraft();
    } finally {
      setDiscarding(false);
      setConfirmingDiscard(false);
    }
  }

  return (
    <div className={styles.sessionDraftArea}>
      {draftRecovered ? (
        <section className={styles.sessionRecoveryCard} aria-live="polite">
          <div>
            <p className={styles.sessionRecoveryTitle}>
              Sesión recuperada de este dispositivo.
            </p>
            <p className={styles.sectionText}>
              Puedes seguir editando donde lo dejaste. Es un borrador temporal y
              local que se borra al limpiar los datos del sitio.
            </p>
          </div>
          {confirmingDiscard ? (
            <div
              className={styles.sessionRecoveryConfirm}
              role="group"
              aria-label="Confirmar nueva sesión"
            >
              <p className={styles.fieldHint}>
                Se borrará el borrador guardado en este dispositivo y la sesión
                actual.
              </p>
              <div className={styles.sessionDraftActions}>
                <button
                  type="button"
                  className={styles.secondaryButton}
                  onClick={() => setConfirmingDiscard(false)}
                  disabled={discarding}
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  className={styles.dangerButton}
                  onClick={() => void handleDiscard()}
                  disabled={discarding}
                >
                  {discarding ? 'Borrando…' : 'Borrar borrador y empezar'}
                </button>
              </div>
            </div>
          ) : (
            <div className={styles.sessionDraftActions}>
              <button
                type="button"
                className={styles.secondaryButton}
                onClick={() => setConfirmingDiscard(true)}
              >
                Empezar una sesión nueva
              </button>
              <button
                type="button"
                className={styles.secondaryButton}
                onClick={dismissDraftRecovery}
              >
                Ocultar aviso
              </button>
            </div>
          )}
        </section>
      ) : null}

      {draftError ? (
        <p className={styles.sessionDraftError} role="alert">
          <span>{draftError}</span>{' '}
          {draftStatus === 'error' ? (
            <button
              type="button"
              className={styles.secondaryButton}
              onClick={retryDraftSave}
            >
              Reintentar guardado
            </button>
          ) : null}
        </p>
      ) : null}

      {statusText ? (
        <p
          className={styles.sessionDraftStatus}
          aria-live="polite"
          aria-atomic="true"
        >
          {statusText}
        </p>
      ) : null}
    </div>
  );
}
