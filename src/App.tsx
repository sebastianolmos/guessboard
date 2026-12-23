import { useEffect, useRef, useState } from 'react';
import styles from './App.module.css';
import { Brand } from './components/Brand';
import { EditorView } from './components/EditorView';
import { GalleryView } from './components/GalleryView';
import {
  ProjectArchivePanel,
  type ProjectArchiveHandle,
} from './components/ProjectArchivePanel';
import { SessionDraftNotices } from './components/SessionDraftNotices';
import { SessionDraftStatus } from './components/SessionDraftStatus';
import { SheetView } from './components/SheetView';
import type { ViewId } from './domain/session';
import { SessionProvider } from './session/SessionProvider';
import { useSessionStore } from './session/sessionContext';
import { createSessionStore, type SessionStore } from './session/sessionStore';

const VIEW_OPTIONS: readonly { id: ViewId; label: string }[] = [
  { id: 'gallery', label: 'Personajes' },
  { id: 'editor', label: 'Editar' },
  { id: 'sheet', label: 'Lámina' },
];

interface AppProps {
  store?: SessionStore;
}

export default function App({ store }: AppProps = {}) {
  const [ownedStore, setOwnedStore] = useState<SessionStore | null>(null);

  useEffect(() => {
    if (store) {
      return undefined;
    }

    const created = createSessionStore();
    // One-time creation of the owned store: state is set once on mount so the
    // store can be closed on unmount. StrictMode's simulated remount closes the
    // first, unused instance and creates a fresh one, so the session survives.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setOwnedStore(created);

    return () => {
      created.getState().close();
    };
  }, [store]);

  const activeStore = store ?? ownedStore;

  useEffect(() => {
    if (!activeStore) {
      return;
    }

    void activeStore.getState().hydrateDraft();
  }, [activeStore]);

  useEffect(() => {
    if (!activeStore) {
      return undefined;
    }

    function handlePageHide() {
      void activeStore?.getState().flushDraftSave();
    }

    function handleVisibilityChange() {
      if (document.visibilityState === 'hidden') {
        void activeStore?.getState().flushDraftSave();
      }
    }

    window.addEventListener('pagehide', handlePageHide);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      window.removeEventListener('pagehide', handlePageHide);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [activeStore]);

  if (!activeStore) {
    return null;
  }

  return (
    <SessionProvider store={activeStore}>
      <SessionShell />
    </SessionProvider>
  );
}

function SessionShell() {
  const activeView = useSessionStore((state) => state.activeView);
  const setActiveView = useSessionStore((state) => state.setActiveView);
  const sessionHydrated = useSessionStore((state) => state.sessionHydrated);
  const hasEditorFocusRequest = useSessionStore(
    (state) => state.editorFocusRequest !== null,
  );
  const draftStatus = useSessionStore((state) => state.draftStatus);
  const hasSessionWork = useSessionStore(
    (state) => Object.keys(state.characters).length > 0,
  );
  const hasInFlightWork = useSessionStore(
    (state) =>
      state.importReport.some(
        (item) => item.status === 'queued' || item.status === 'processing',
      ) || Object.keys(state.pendingReplacements).length > 0,
  );
  const shouldWarnBeforeUnload =
    hasInFlightWork || (hasSessionWork && draftStatus !== 'saved');
  const headingRef = useRef<HTMLHeadingElement>(null);
  const previousViewRef = useRef(activeView);
  const projectPanelRef = useRef<ProjectArchiveHandle>(null);

  useEffect(() => {
    if (previousViewRef.current !== activeView) {
      const focusHandledByEditor =
        activeView === 'editor' && hasEditorFocusRequest;
      previousViewRef.current = activeView;

      if (!focusHandledByEditor) {
        headingRef.current?.focus();
      }
    }
  }, [activeView, hasEditorFocusRequest]);

  useEffect(() => {
    if (!shouldWarnBeforeUnload) {
      return;
    }

    function handleBeforeUnload(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = '';
    }

    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [shouldWarnBeforeUnload]);

  return (
    <main className={styles.shell}>
      <header className={styles.siteHeader}>
        <div className={styles.headerInner}>
          <Brand />
          <nav className={styles.viewNav} aria-label="Vistas de GuessBoard">
            {VIEW_OPTIONS.map((view, index) => (
              <button
                key={view.id}
                type="button"
                className={styles.navButton}
                aria-current={activeView === view.id ? 'step' : undefined}
                onClick={() => setActiveView(view.id)}
              >
                <span className={styles.navStepNumber} aria-hidden="true">
                  {index + 1}
                </span>
                <span>{view.label}</span>
              </button>
            ))}
          </nav>
          <div className={styles.headerActions}>
            <SessionDraftStatus />
            <ProjectArchivePanel ref={projectPanelRef} />
          </div>
        </div>
      </header>

      <div
        className={`${styles.workspace} ${
          activeView === 'editor' ? styles.workspaceEditor : ''
        } ${activeView === 'sheet' ? styles.workspaceSheet : ''}`}
      >
        {!sessionHydrated ? (
          <section className={styles.panel} aria-live="polite">
            <p className={styles.sectionText}>
              Recuperando la sesión guardada en este dispositivo…
            </p>
          </section>
        ) : (
          <>
            <SessionDraftNotices
              onRequestSaveProject={() =>
                projectPanelRef.current?.openSaveDialog()
              }
            />
            {activeView === 'gallery' ? (
              <GalleryView headingRef={headingRef} />
            ) : null}
            {activeView === 'editor' ? (
              <EditorView headingRef={headingRef} />
            ) : null}
            {activeView === 'sheet' ? (
              <SheetView headingRef={headingRef} />
            ) : null}
          </>
        )}
      </div>
    </main>
  );
}
