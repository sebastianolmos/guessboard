import { useEffect, useRef, useState } from 'react';
import styles from './App.module.css';
import { EditorView } from './components/EditorView';
import { GalleryView } from './components/GalleryView';
import { SheetView } from './components/SheetView';
import {
  MAIN_SLOT_COUNT,
  getSelectedCount,
  type ViewId,
} from './domain/session';
import { SessionProvider } from './session/SessionProvider';
import { useSessionStore } from './session/sessionContext';
import { createSessionStore, type SessionStore } from './session/sessionStore';

const VIEW_OPTIONS: readonly { id: ViewId; label: string }[] = [
  { id: 'gallery', label: 'Galería' },
  { id: 'editor', label: 'Editor' },
  { id: 'sheet', label: 'Lámina' },
];

interface AppProps {
  store?: SessionStore;
}

export default function App({ store }: AppProps = {}) {
  const [fallbackStore] = useState(() => createSessionStore());
  const activeStore = store ?? fallbackStore;

  return (
    <SessionProvider store={activeStore}>
      <SessionShell />
    </SessionProvider>
  );
}

function SessionShell() {
  const activeView = useSessionStore((state) => state.activeView);
  const setActiveView = useSessionStore((state) => state.setActiveView);
  const slots = useSessionStore((state) => state.slots);
  const hasSessionWork = useSessionStore(
    (state) => Object.keys(state.characters).length > 0,
  );
  const headingRef = useRef<HTMLHeadingElement>(null);
  const previousViewRef = useRef(activeView);
  const selectedCount = getSelectedCount(slots);

  useEffect(() => {
    if (previousViewRef.current !== activeView) {
      previousViewRef.current = activeView;
      headingRef.current?.focus();
    }
  }, [activeView]);

  useEffect(() => {
    if (!hasSessionWork) {
      return;
    }

    function handleBeforeUnload(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = '';
    }

    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [hasSessionWork]);

  return (
    <main className={styles.shell}>
      <div className={styles.appFrame}>
        <header className={styles.header}>
          <div>
            <p className={styles.eyebrow}>Editor de hojas de personajes</p>
            <h1 className={styles.title}>GuessBoard</h1>
            <p className={styles.purpose}>
              Crea tus propias hojas de personajes con fotos, nombres y un
              diseño listo para imprimir en casa. Todo el trabajo se queda en tu
              dispositivo.
            </p>
          </div>

          <div className={styles.summaryCard} aria-label="Resumen de selección">
            <strong className={styles.summaryValue}>
              {selectedCount} / {MAIN_SLOT_COUNT}
            </strong>
            <span className={styles.summaryLabel}>
              personajes seleccionados
            </span>
          </div>
        </header>

        <nav className={styles.nav} aria-label="Vistas de GuessBoard">
          {VIEW_OPTIONS.map((view) => (
            <button
              key={view.id}
              type="button"
              className={styles.navButton}
              aria-current={activeView === view.id ? 'page' : undefined}
              onClick={() => setActiveView(view.id)}
            >
              {view.label}
            </button>
          ))}
        </nav>

        {activeView === 'gallery' ? (
          <GalleryView headingRef={headingRef} />
        ) : null}
        {activeView === 'editor' ? (
          <EditorView headingRef={headingRef} />
        ) : null}
        {activeView === 'sheet' ? <SheetView headingRef={headingRef} /> : null}
      </div>
    </main>
  );
}
