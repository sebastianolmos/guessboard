import { useEffect, useRef, useState } from 'react';
import styles from '../App.module.css';
import { useSessionStore } from '../session/sessionContext';
import { ConfirmNewSessionDialog } from './ConfirmNewSessionDialog';
import { Icon } from './Icon';

interface SessionDraftNoticesProps {
  onRequestSaveProject?: () => void;
}

export function SessionDraftNotices({
  onRequestSaveProject,
}: SessionDraftNoticesProps) {
  const sessionHydrated = useSessionStore((state) => state.sessionHydrated);
  const draftStatus = useSessionStore((state) => state.draftStatus);
  const draftRecovered = useSessionStore((state) => state.draftRecovered);
  const draftError = useSessionStore((state) => state.draftError);
  const draftPersistenceBlocked = useSessionStore(
    (state) => state.draftPersistenceBlocked,
  );
  const hasWork = useSessionStore(
    (state) =>
      Object.keys(state.images).length > 0 ||
      Object.keys(state.characters).length > 0,
  );
  const dismissDraftRecovery = useSessionStore(
    (state) => state.dismissDraftRecovery,
  );
  const retryDraftSave = useSessionStore((state) => state.retryDraftSave);
  const [confirmingDiscard, setConfirmingDiscard] = useState(false);
  const [focusHeadingRequest, setFocusHeadingRequest] = useState(0);
  const startNewButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (focusHeadingRequest === 0) {
      return;
    }

    document.getElementById('gallery-heading')?.focus();
  }, [focusHeadingRequest]);

  if (!sessionHydrated) {
    return null;
  }

  const hasNotice =
    draftRecovered ||
    (draftStatus === 'unavailable' && hasWork) ||
    draftError !== null ||
    confirmingDiscard;

  if (!hasNotice) {
    return null;
  }

  return (
    <div className={styles.draftNotices}>
      {draftRecovered ? (
        <section className={styles.recoveryBanner} aria-live="polite">
          <span className={styles.recoveryIcon}>
            <Icon name="checkCircle" size={20} />
          </span>
          <div className={styles.recoveryContent}>
            <p className={styles.recoveryTitle}>Recuperamos tu borrador</p>
            <p className={styles.recoveryText}>
              Puedes continuar en este navegador. Guarda una copia del proyecto
              para conservarlo.
            </p>
            <div className={styles.noticeActions}>
              <button
                ref={startNewButtonRef}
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
          </div>
        </section>
      ) : null}

      {draftStatus === 'unavailable' && hasWork ? (
        <div className={styles.draftWarning} aria-live="polite">
          <Icon name="alert" size={20} />
          <div className={styles.draftNoticeContent}>
            <p className={styles.draftNoticeText}>
              Este navegador no permite guardar el borrador; si recargas la
              página se perderá el trabajo.
            </p>
            <p className={styles.draftNoticeHint}>
              Guarda una copia del proyecto para conservarlo.
            </p>
            {onRequestSaveProject ? (
              <div className={styles.noticeActions}>
                <button
                  type="button"
                  className={styles.secondaryButton}
                  onClick={onRequestSaveProject}
                >
                  Guardar proyecto
                </button>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}

      {draftError ? (
        <div className={styles.draftError} role="alert">
          <Icon name="alert" size={20} />
          <div className={styles.draftNoticeContent}>
            <p className={styles.draftNoticeText}>{draftError}</p>
            {draftStatus === 'error' ||
            (draftStatus === 'unavailable' && hasWork) ? (
              <div className={styles.noticeActions}>
                {draftStatus === 'error' && !draftPersistenceBlocked ? (
                  <button
                    type="button"
                    className={styles.secondaryButton}
                    onClick={retryDraftSave}
                  >
                    Reintentar guardado
                  </button>
                ) : null}
                {hasWork && onRequestSaveProject ? (
                  <button
                    type="button"
                    className={styles.secondaryButton}
                    onClick={onRequestSaveProject}
                  >
                    Guardar proyecto
                  </button>
                ) : null}
              </div>
            ) : null}
          </div>
        </div>
      ) : null}

      {confirmingDiscard ? (
        <ConfirmNewSessionDialog
          returnFocusRef={startNewButtonRef}
          onClose={(discarded) => {
            setConfirmingDiscard(false);

            if (discarded) {
              setFocusHeadingRequest((request) => request + 1);
            }
          }}
        />
      ) : null}
    </div>
  );
}
