import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type RefObject,
} from 'react';
import styles from '../App.module.css';
import {
  getPastedImageFiles,
  isEditablePasteTarget,
} from '../browser/clipboard';
import { IMAGE_FORMAT_LABELS } from '../domain/imageFormat';
import { MAIN_SLOT_COUNT, getSelectedCount } from '../domain/session';
import { useSessionStore } from '../session/sessionContext';
import { ConfirmRemovalDialog } from './ConfirmRemovalDialog';

const ACCEPTED_IMAGE_TYPES =
  'image/jpeg,image/png,image/webp,image/avif,image/gif,image/bmp,.jpg,.jpeg,.png,.webp,.avif,.gif,.bmp';

interface GalleryViewProps {
  headingRef: RefObject<HTMLHeadingElement | null>;
}

export function GalleryView({ headingRef }: GalleryViewProps) {
  const images = useSessionStore((state) => state.images);
  const characters = useSessionStore((state) => state.characters);
  const slots = useSessionStore((state) => state.slots);
  const importReport = useSessionStore((state) => state.importReport);
  const pendingReplacements = useSessionStore(
    (state) => state.pendingReplacements,
  );
  const characterErrors = useSessionStore((state) => state.characterErrors);
  const selectionNotice = useSessionStore((state) => state.selectionNotice);
  const importFiles = useSessionStore((state) => state.importFiles);
  const selectCharacter = useSessionStore((state) => state.selectCharacter);
  const deselectCharacter = useSessionStore((state) => state.deselectCharacter);
  const replaceCharacter = useSessionStore((state) => state.replaceCharacter);
  const removeCharacter = useSessionStore((state) => state.removeCharacter);

  const [isDragging, setIsDragging] = useState(false);
  const [pendingRemovalId, setPendingRemovalId] = useState<string | null>(null);
  const removalTriggerRef = useRef<HTMLButtonElement | null>(null);
  const shouldRestoreFocusRef = useRef(false);
  const libraryHeadingRef = useRef<HTMLHeadingElement>(null);
  const focusTargetRef = useRef<
    { kind: 'card'; characterId: string } | { kind: 'library' } | null
  >(null);
  const replaceFocusRef = useRef<string | null>(null);

  const characterList = Object.values(characters);
  const selectedCount = getSelectedCount(slots);
  const remaining = MAIN_SLOT_COUNT - selectedCount;
  const slotPositionByCharacter = new Map<string, number>();

  slots.forEach((characterId, index) => {
    if (characterId) {
      slotPositionByCharacter.set(characterId, index + 1);
    }
  });

  const isImporting = importReport.some(
    (item) => item.status === 'queued' || item.status === 'processing',
  );
  const processedCount = importReport.filter(
    (item) => item.status === 'imported' || item.status === 'failed',
  ).length;
  const importedCount = importReport.filter(
    (item) => item.status === 'imported',
  ).length;
  const failedItems = importReport.filter((item) => item.status === 'failed');

  const importStatusText =
    importReport.length === 0
      ? ''
      : isImporting
        ? `Procesando imágenes: ${processedCount} de ${importReport.length} terminadas.`
        : `Importación terminada: ${importedCount} ${
            importedCount === 1 ? 'añadida' : 'añadidas'
          }${
            failedItems.length > 0 ? `, ${failedItems.length} con error` : ''
          }.`;

  const selectedProgress = Math.round((selectedCount / MAIN_SLOT_COUNT) * 100);
  const removalCharacter = pendingRemovalId
    ? characters[pendingRemovalId]
    : undefined;

  useEffect(() => {
    if (pendingRemovalId === null && shouldRestoreFocusRef.current) {
      shouldRestoreFocusRef.current = false;
      const trigger = removalTriggerRef.current;

      if (trigger?.isConnected) {
        trigger.focus();
      } else {
        headingRef.current?.focus();
      }
    }
  }, [pendingRemovalId, headingRef]);

  useEffect(() => {
    const target = focusTargetRef.current;

    if (!target) {
      return;
    }

    focusTargetRef.current = null;

    if (target.kind === 'card') {
      document.getElementById(`remove-${target.characterId}`)?.focus();
    } else {
      libraryHeadingRef.current?.focus();
    }
  }, [characters]);

  useEffect(() => {
    const characterId = replaceFocusRef.current;

    if (!characterId || !pendingReplacements[characterId]) {
      return;
    }

    replaceFocusRef.current = null;

    const target = document.getElementById(`select-${characterId}`);

    if (target?.isConnected) {
      target.focus();
    } else {
      headingRef.current?.focus();
    }
  }, [pendingReplacements, headingRef]);

  useEffect(() => {
    function handlePaste(event: ClipboardEvent) {
      if (isImporting || isEditablePasteTarget(event.target)) {
        return;
      }

      const files = getPastedImageFiles(event.clipboardData);

      if (files.length === 0) {
        return;
      }

      event.preventDefault();
      void importFiles(files);
    }

    window.addEventListener('paste', handlePaste);

    return () => window.removeEventListener('paste', handlePaste);
  }, [isImporting, importFiles]);

  function handleFileInput(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    event.target.value = '';

    if (files.length > 0) {
      void importFiles(files);
    }
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setIsDragging(false);

    if (isImporting) {
      return;
    }

    const files = Array.from(event.dataTransfer.files);

    if (files.length > 0) {
      void importFiles(files);
    }
  }

  function handleReplace(
    characterId: string,
    event: ChangeEvent<HTMLInputElement>,
  ) {
    const file = event.target.files?.[0];
    event.target.value = '';

    if (file) {
      replaceFocusRef.current = characterId;
      void replaceCharacter(characterId, file);
    }
  }

  function requestRemoval(characterId: string, trigger: HTMLButtonElement) {
    removalTriggerRef.current = trigger;
    shouldRestoreFocusRef.current = true;
    setPendingRemovalId(characterId);
  }

  function removeUnselected(characterId: string) {
    const index = characterList.findIndex(
      (character) => character.id === characterId,
    );
    const remaining = characterList.filter(
      (character) => character.id !== characterId,
    );
    const next = remaining[Math.min(index, remaining.length - 1)];

    focusTargetRef.current = next
      ? { kind: 'card', characterId: next.id }
      : { kind: 'library' };

    removeCharacter(characterId);
  }

  function closeRemovalDialog() {
    setPendingRemovalId(null);
  }

  function confirmRemoval() {
    if (pendingRemovalId) {
      removeCharacter(pendingRemovalId);
    }

    setPendingRemovalId(null);
  }

  return (
    <section className={styles.panel} aria-labelledby="gallery-heading">
      <div className={styles.panelHeader}>
        <div>
          <h2
            id="gallery-heading"
            className={styles.panelTitle}
            tabIndex={-1}
            ref={headingRef}
          >
            Galería
          </h2>
          <p className={styles.panelText}>
            Añade imágenes JPEG, PNG, WebP, AVIF, GIF o BMP, elige hasta 24
            personajes y gestiona tu biblioteca. Todo se procesa en este
            dispositivo y tu sesión solo vive en esta pestaña: si la recargas o
            cierras, se pierde el trabajo.
          </p>
        </div>
      </div>

      <div className={styles.progressCard}>
        <div className={styles.progressHeader}>
          <span className={styles.progressLabel}>Progreso de selección</span>
          <strong className={styles.progressValue}>
            {selectedCount} de {MAIN_SLOT_COUNT}
          </strong>
        </div>
        <div
          className={styles.progressTrack}
          role="progressbar"
          aria-label="Personajes seleccionados"
          aria-valuemin={0}
          aria-valuemax={MAIN_SLOT_COUNT}
          aria-valuenow={selectedCount}
          aria-valuetext={`${selectedCount} de ${MAIN_SLOT_COUNT} personajes seleccionados`}
        >
          <span
            className={styles.progressFill}
            style={{ width: `${selectedProgress}%` }}
          />
        </div>
        <p className={styles.progressHint}>
          {remaining === 0
            ? 'Has alcanzado el límite de 24 personajes seleccionados. Deselecciona uno para cambiar la selección.'
            : `Puedes seleccionar ${remaining} ${
                remaining === 1 ? 'personaje más' : 'personajes más'
              }.`}
        </p>
        {selectionNotice ? (
          <p className={styles.alert} role="alert">
            {selectionNotice}
          </p>
        ) : null}
      </div>

      <div
        className={`${styles.dropzone} ${
          isDragging ? styles.dropzoneActive : ''
        }`}
        role="group"
        aria-labelledby="import-heading"
        aria-disabled={isImporting}
        onDragEnter={(event) => {
          event.preventDefault();

          if (!isImporting) {
            setIsDragging(true);
          }
        }}
        onDragOver={(event) => {
          event.preventDefault();
          event.dataTransfer.dropEffect = isImporting ? 'none' : 'copy';
        }}
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node)) {
            setIsDragging(false);
          }
        }}
        onDrop={handleDrop}
      >
        <div>
          <h3 id="import-heading" className={styles.sectionTitle}>
            Añadir imágenes
          </h3>
          <p className={styles.sectionText}>
            Selecciona una o varias imágenes JPEG, PNG, WebP, AVIF, GIF o BMP,
            arrástralas a esta zona o pégalas con Ctrl+V. Las imágenes que
            superen las 24 seleccionadas se quedarán en tu biblioteca sin
            seleccionar.
          </p>
        </div>
        <label
          className={`${styles.primaryButton} ${
            isImporting ? styles.buttonDisabled : ''
          }`}
          aria-disabled={isImporting}
        >
          {isImporting ? 'Procesando imágenes…' : 'Elegir imágenes'}
          <input
            type="file"
            className={styles.visuallyHidden}
            accept={ACCEPTED_IMAGE_TYPES}
            multiple
            disabled={isImporting}
            onChange={handleFileInput}
          />
        </label>
        <p className={styles.dropHint}>
          También puedes soltar aquí tus archivos o pegar una imagen copiada.
        </p>
      </div>

      <div className={styles.importStatus} aria-live="polite">
        <p className={styles.status} role="status" aria-atomic="true">
          {importStatusText}
        </p>
        {isImporting ? (
          <progress
            className={styles.importProgress}
            max={importReport.length}
            value={processedCount}
            aria-label="Progreso de importación"
          >
            {processedCount} de {importReport.length}
          </progress>
        ) : null}
        {failedItems.length > 0 ? (
          <div className={styles.errorBox}>
            <p className={styles.errorTitle}>
              Algunas imágenes no se pudieron añadir:
            </p>
            <ul className={styles.errorList}>
              {failedItems.map((item) => (
                <li key={item.id}>
                  <strong>{item.fileName}</strong>: {item.error}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>

      <div className={styles.libraryHeader}>
        <h3
          className={styles.sectionTitle}
          tabIndex={-1}
          ref={libraryHeadingRef}
        >
          Biblioteca
        </h3>
        <p className={styles.libraryCount}>
          {characterList.length}{' '}
          {characterList.length === 1
            ? 'imagen importada'
            : 'imágenes importadas'}
        </p>
      </div>

      {characterList.length === 0 ? (
        <div className={styles.emptyState}>
          <p className={styles.emptyTitle}>Tu galería está vacía</p>
          <p className={styles.sectionText}>
            Cuando añadas imágenes aparecerán aquí con su miniatura. Podrás
            seleccionarlas, reemplazarlas o eliminarlas.
          </p>
        </div>
      ) : (
        <ul className={styles.libraryGrid} aria-label="Biblioteca de imágenes">
          {characterList.map((character) => {
            const image = images[character.imageId];
            const slotPosition = slotPositionByCharacter.get(character.id);
            const pendingReplacement = pendingReplacements[character.id];
            const replacementError = characterErrors[character.id];

            if (!image) {
              return null;
            }

            return (
              <li key={character.id} className={styles.card}>
                <article aria-labelledby={`character-${character.id}-name`}>
                  <div className={styles.thumbnailFrame}>
                    <img
                      className={styles.thumbnail}
                      src={image.thumbnailUrl}
                      alt={`Miniatura de ${character.name}`}
                    />
                  </div>
                  <div className={styles.cardBody}>
                    <h4
                      id={`character-${character.id}-name`}
                      className={styles.cardTitle}
                    >
                      {character.name}
                    </h4>
                    <p className={styles.cardMeta}>
                      {image.width} × {image.height} px ·{' '}
                      {IMAGE_FORMAT_LABELS[image.format]}
                    </p>
                    <p
                      className={
                        slotPosition
                          ? styles.selectedBadge
                          : styles.unselectedBadge
                      }
                    >
                      {slotPosition
                        ? `Seleccionado · posición ${slotPosition}`
                        : 'Sin seleccionar'}
                    </p>

                    {pendingReplacement ? (
                      <p className={styles.inlineStatus} role="status">
                        Reemplazando imagen…
                      </p>
                    ) : null}
                    {replacementError ? (
                      <p className={styles.alert} role="alert">
                        {replacementError}
                      </p>
                    ) : null}

                    <div className={styles.cardActions}>
                      <button
                        type="button"
                        id={`select-${character.id}`}
                        className={styles.primaryButton}
                        onClick={() =>
                          slotPosition
                            ? deselectCharacter(character.id)
                            : selectCharacter(character.id)
                        }
                        aria-label={`${
                          slotPosition ? 'Deseleccionar' : 'Seleccionar'
                        } a ${character.name}`}
                      >
                        {slotPosition ? 'Deseleccionar' : 'Seleccionar'}
                      </button>

                      <label
                        className={`${styles.secondaryButton} ${
                          pendingReplacement ? styles.buttonDisabled : ''
                        }`}
                        aria-disabled={Boolean(pendingReplacement)}
                      >
                        {pendingReplacement ? 'Reemplazando…' : 'Reemplazar'}
                        <input
                          type="file"
                          className={styles.visuallyHidden}
                          accept={ACCEPTED_IMAGE_TYPES}
                          disabled={Boolean(pendingReplacement)}
                          aria-label={`Reemplazar imagen de ${character.name}`}
                          onChange={(event) =>
                            handleReplace(character.id, event)
                          }
                        />
                      </label>

                      <button
                        type="button"
                        id={`remove-${character.id}`}
                        className={styles.dangerButton}
                        onClick={(event) => {
                          if (slotPosition) {
                            requestRemoval(character.id, event.currentTarget);
                          } else {
                            removeUnselected(character.id);
                          }
                        }}
                        aria-label={`Eliminar a ${character.name}`}
                      >
                        Eliminar
                      </button>
                    </div>
                  </div>
                </article>
              </li>
            );
          })}
        </ul>
      )}

      {removalCharacter ? (
        <ConfirmRemovalDialog
          characterName={removalCharacter.name}
          onCancel={closeRemovalDialog}
          onConfirm={confirmRemoval}
        />
      ) : null}
    </section>
  );
}
