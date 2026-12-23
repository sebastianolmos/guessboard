import styles from '../App.module.css';
import { useSessionStore } from '../session/sessionContext';
import { Icon, type IconName } from './Icon';

export function SessionDraftStatus() {
  const sessionHydrated = useSessionStore((state) => state.sessionHydrated);
  const draftStatus = useSessionStore((state) => state.draftStatus);
  const hasWork = useSessionStore(
    (state) =>
      Object.keys(state.images).length > 0 ||
      Object.keys(state.characters).length > 0,
  );

  let label = '';
  let icon: IconName | null = null;
  let visualStatus = draftStatus;

  if (!sessionHydrated) {
    label = 'Recuperando borrador…';
    visualStatus = 'saving';
  } else if (draftStatus === 'saving') {
    label = 'Guardando…';
    icon = 'retry';
  } else if (draftStatus === 'saved' && hasWork) {
    label = 'Borrador guardado';
    icon = 'checkCircle';
  } else if (draftStatus === 'error') {
    label = hasWork ? 'No se pudo guardar' : 'No se pudo leer el borrador';
    icon = 'alert';
  } else if (draftStatus === 'unavailable' && hasWork) {
    label = 'No se puede guardar';
    icon = 'alert';
  }

  if (!label) {
    return null;
  }

  return (
    <p
      className={styles.draftStatusPill}
      data-status={visualStatus}
      aria-live="polite"
      aria-atomic="true"
      title={
        visualStatus === 'saved'
          ? 'Puedes continuar en este navegador. Guarda una copia del proyecto para conservarlo.'
          : undefined
      }
    >
      {icon ? <Icon name={icon} size={16} /> : null}
      <span>{label}</span>
    </p>
  );
}
