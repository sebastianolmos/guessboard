import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type RefObject,
} from 'react';
import styles from '../App.module.css';
import {
  PASTED_URL_MESSAGE,
  clipboardContainsImage,
  getClipboardReadPermission,
  getPastedImageFiles,
  isClipboardPermissionError,
  isClipboardReadSupported,
  isEditablePasteTarget,
  isPastedUrlOnly,
  readClipboardImageFiles,
  type ClipboardReadPermission,
} from '../browser/clipboard';
import { IMAGE_FORMAT_LABELS } from '../domain/imageFormat';
import { deriveReadiness } from '../domain/readiness';
import {
  MAIN_SLOT_COUNT,
  getCharacterDisplayName,
  getSelectedCount,
  listCharactersNewestFirst,
  listSelectedCharacters,
  type CharacterRecord,
} from '../domain/session';
import { useSessionStore } from '../session/sessionContext';
import { CharacterActionsMenu } from './CharacterActionsMenu';
import { CharacterNameField } from './CharacterNameField';
import { ConfirmRemovalDialog } from './ConfirmRemovalDialog';
import { Icon } from './Icon';
import { ModalDialog } from './ModalDialog';
import { ReplaceCharacterDialog } from './ReplaceCharacterDialog';

const ACCEPTED_IMAGE_TYPES =
  'image/jpeg,image/png,image/webp,image/avif,image/gif,image/bmp,.jpg,.jpeg,.png,.webp,.avif,.gif,.bmp';

interface GalleryViewProps {
  headingRef: RefObject<HTMLHeadingElement | null>;
}

type ClipboardAccessState = ClipboardReadPermission | 'checking';

type GalleryFocusTarget =
  { kind: 'character'; characterId: string } | { kind: 'heading' };

const RECENT_HIGHLIGHT_MS = 1200;

export function GalleryView({ headingRef }: GalleryViewProps) {
  const images = useSessionStore((state) => state.images);
  const characters = useSessionStore((state) => state.characters);
  const slots = useSessionStore((state) => state.slots);
  const theme = useSessionStore((state) => state.theme);
  const importReport = useSessionStore((state) => state.importReport);
  const pendingReplacements = useSessionStore(
    (state) => state.pendingReplacements,
  );
  const characterErrors = useSessionStore((state) => state.characterErrors);
  const selectionNotice = useSessionStore((state) => state.selectionNotice);
  const importFiles = useSessionStore((state) => state.importFiles);
  const setActiveView = useSessionStore((state) => state.setActiveView);
  const setActiveCharacter = useSessionStore(
    (state) => state.setActiveCharacter,
  );
  const selectCharacter = useSessionStore((state) => state.selectCharacter);
  const deselectCharacter = useSessionStore((state) => state.deselectCharacter);
  const deselectAllCharacters = useSessionStore(
    (state) => state.deselectAllCharacters,
  );
  const addAvailableExtras = useSessionStore(
    (state) => state.addAvailableExtras,
  );
  const replaceSelectedWithExtra = useSessionStore(
    (state) => state.replaceSelectedWithExtra,
  );
  const replaceCharacter = useSessionStore((state) => state.replaceCharacter);
  const removeCharacter = useSessionStore((state) => state.removeCharacter);

  const [isDragging, setIsDragging] = useState(false);
  const [clipboardReadSupported] = useState(() => isClipboardReadSupported());
  const [clipboardAccess, setClipboardAccess] = useState<ClipboardAccessState>(
    () => (clipboardReadSupported ? 'checking' : 'unavailable'),
  );
  const [clipboardHasImage, setClipboardHasImage] = useState(false);
  const [isReadingClipboard, setIsReadingClipboard] = useState(false);
  const [clipboardNotice, setClipboardNotice] = useState<string | null>(null);
  const clipboardCheckRef = useRef(0);
  const importInputRef = useRef<HTMLInputElement>(null);
  const [pendingRemovalId, setPendingRemovalId] = useState<string | null>(null);
  const removalTriggerRef = useRef<HTMLElement | null>(null);
  const shouldRestoreRemovalFocusRef = useRef(false);
  const focusTargetRef = useRef<GalleryFocusTarget | null>(null);
  const previousPendingRef = useRef<Set<string>>(new Set());
  const previousCharacterIdsRef = useRef<Set<string> | null>(null);
  const recentTimerRef = useRef<number | null>(null);
  const [recentCharacterId, setRecentCharacterId] = useState<string | null>(
    null,
  );
  const [replaceDialogExtraId, setReplaceDialogExtraId] = useState<
    string | null
  >(null);
  const replaceDialogTriggerRef = useRef<HTMLElement | null>(null);
  const [bulkRemoveDialogOpen, setBulkRemoveDialogOpen] = useState(false);
  const bulkTriggerRef = useRef<HTMLButtonElement | null>(null);
  const bulkCancelRef = useRef<HTMLButtonElement>(null);
  const [announcement, setAnnouncement] = useState<string | null>(null);

  const characterList = listCharactersNewestFirst(characters);
  const selectedEntries = listSelectedCharacters(slots, characters);
  const selectedIds = new Set(
    slots.filter((slot): slot is string => slot !== null),
  );
  const extraCharacters = characterList.filter(
    (character) => !selectedIds.has(character.id),
  );
  const selectedCount = getSelectedCount(slots);
  const remaining = MAIN_SLOT_COUNT - selectedCount;
  const nextEmptyIndex = slots.indexOf(null);
  const readiness = deriveReadiness(slots, characters, images, theme);
  const invalidNameCount = readiness.characters.filter(
    (entry) => !entry.nameReady,
  ).length;
  const hasCharacters = characterList.length > 0;

  const isImporting = importReport.some(
    (item) => item.status === 'queued' || item.status === 'processing',
  );
  const canStartClipboardPaste =
    clipboardReadSupported &&
    clipboardAccess !== 'checking' &&
    clipboardAccess !== 'denied' &&
    (clipboardAccess !== 'granted' || clipboardHasImage);
  const processedCount = importReport.filter(
    (item) => item.status === 'imported' || item.status === 'failed',
  ).length;
  const importedCount = importReport.filter(
    (item) => item.status === 'imported',
  ).length;
  const failedItems = importReport.filter((item) => item.status === 'failed');

  let importStatusText = '';

  if (importReport.length > 0) {
    if (isImporting) {
      importStatusText = `Procesando imágenes: ${processedCount} de ${importReport.length} terminadas.`;
    } else if (importedCount === 0) {
      importStatusText = `No pudimos abrir ${failedItems.length} ${
        failedItems.length === 1 ? 'imagen' : 'imágenes'
      }.`;
    } else if (failedItems.length > 0) {
      const successText =
        importedCount === 1
          ? 'Se añadió 1 imagen.'
          : `Se añadieron ${importedCount} imágenes.`;
      importStatusText = `${successText} No pudimos abrir ${failedItems.length}.`;
    } else if (importedCount === 1) {
      importStatusText = `Añadiste un personaje. Ya tienes ${selectedCount} de ${MAIN_SLOT_COUNT}.`;
    } else {
      importStatusText = `Añadiste ${importedCount} personajes. Ya tienes ${selectedCount} de ${MAIN_SLOT_COUNT}.`;
    }
  }

  const selectedProgress = Math.round((selectedCount / MAIN_SLOT_COUNT) * 100);
  const removalCharacter = pendingRemovalId
    ? characters[pendingRemovalId]
    : undefined;
  const replaceDialogExtra = replaceDialogExtraId
    ? characters[replaceDialogExtraId]
    : undefined;
  const pasteButtonDisabled =
    !clipboardReadSupported ||
    clipboardAccess === 'checking' ||
    clipboardAccess === 'denied' ||
    (clipboardAccess === 'granted' && !clipboardHasImage);

  let clipboardHint: string;

  if (!clipboardReadSupported) {
    clipboardHint =
      'Este navegador no permite leer el portapapeles con un botón. Copia una imagen y pégala con Ctrl+V.';
  } else if (clipboardAccess === 'checking') {
    clipboardHint = 'Comprobando el portapapeles…';
  } else if (isReadingClipboard) {
    clipboardHint = 'Leyendo el portapapeles…';
  } else if (clipboardAccess === 'denied') {
    clipboardHint =
      'El navegador bloqueó la lectura del portapapeles. Permite el acceso en los ajustes del sitio o pega la imagen con Ctrl+V.';
  } else if (clipboardAccess === 'granted' && !clipboardHasImage) {
    clipboardHint =
      'No hay una imagen en el portapapeles. Copia una imagen y vuelve a esta pestaña, o pégala con Ctrl+V.';
  } else if (clipboardAccess === 'granted' && clipboardHasImage) {
    clipboardHint = 'Hay una imagen en el portapapeles lista para pegar.';
  } else {
    clipboardHint = 'También puedes usar Ctrl + V o arrastrar imágenes.';
  }

  useEffect(() => {
    const currentIds = Object.keys(characters);
    const currentSet = new Set(currentIds);
    const previous = previousCharacterIdsRef.current;
    previousCharacterIdsRef.current = currentSet;

    if (!previous) {
      return;
    }

    const added = currentIds.filter((id) => !previous.has(id));
    const removed = [...previous].some((id) => !currentSet.has(id));

    if (added.length === 0 || removed) {
      return;
    }

    const newestId = added[added.length - 1]!;
    // Brief visual acknowledgement only; focus is never moved for it.
    setRecentCharacterId(newestId);

    if (recentTimerRef.current !== null) {
      window.clearTimeout(recentTimerRef.current);
    }

    recentTimerRef.current = window.setTimeout(() => {
      recentTimerRef.current = null;
      setRecentCharacterId(null);
    }, RECENT_HIGHLIGHT_MS);
  }, [characters]);

  useEffect(
    () => () => {
      if (recentTimerRef.current !== null) {
        window.clearTimeout(recentTimerRef.current);
      }
    },
    [],
  );

  useEffect(() => {
    const target = focusTargetRef.current;

    if (!target) {
      return;
    }

    focusTargetRef.current = null;

    if (target.kind === 'character') {
      const element = document.getElementById(`menu-${target.characterId}`);

      if (element instanceof HTMLElement) {
        element.focus();
      } else {
        headingRef.current?.focus();
      }
    } else {
      headingRef.current?.focus();
    }
  }, [characters, slots, headingRef]);

  useEffect(() => {
    if (pendingRemovalId === null && shouldRestoreRemovalFocusRef.current) {
      shouldRestoreRemovalFocusRef.current = false;
      const trigger = removalTriggerRef.current;

      if (trigger?.isConnected) {
        trigger.focus();
      } else {
        headingRef.current?.focus();
      }
    }
  }, [pendingRemovalId, headingRef]);

  useEffect(() => {
    const pendingIds = Object.keys(pendingReplacements);
    const previous = previousPendingRef.current;
    const newlyPending = pendingIds.filter((id) => !previous.has(id));
    previousPendingRef.current = new Set(pendingIds);

    if (newlyPending.length === 0) {
      return;
    }

    const target = document.getElementById(
      `menu-${newlyPending[newlyPending.length - 1]}`,
    );

    if (target instanceof HTMLElement) {
      target.focus();
    }
  }, [pendingReplacements]);

  const refreshClipboardState = useCallback(async () => {
    const checkId = clipboardCheckRef.current + 1;
    clipboardCheckRef.current = checkId;
    const permission = await getClipboardReadPermission();

    if (clipboardCheckRef.current !== checkId) {
      return;
    }

    setClipboardAccess(permission);

    if (permission !== 'granted') {
      setClipboardHasImage(false);
      return;
    }

    try {
      const hasImage = await clipboardContainsImage();

      if (clipboardCheckRef.current !== checkId) {
        return;
      }

      setClipboardHasImage(hasImage);
    } catch {
      if (clipboardCheckRef.current !== checkId) {
        return;
      }

      setClipboardAccess('prompt');
      setClipboardHasImage(false);
    }
  }, []);

  useEffect(() => {
    if (!clipboardReadSupported) {
      return undefined;
    }

    const initialCheckTimer = window.setTimeout(() => {
      void refreshClipboardState();
    }, 0);

    function handleFocus() {
      void refreshClipboardState();
    }

    function handleVisibilityChange() {
      if (document.visibilityState === 'visible') {
        void refreshClipboardState();
      }
    }

    window.addEventListener('focus', handleFocus);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      window.clearTimeout(initialCheckTimer);
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [clipboardReadSupported, refreshClipboardState]);

  useEffect(() => {
    function handlePaste(event: ClipboardEvent) {
      if (isEditablePasteTarget(event.target)) {
        return;
      }

      const files = getPastedImageFiles(event.clipboardData);

      if (files.length === 0) {
        if (isPastedUrlOnly(event.clipboardData)) {
          event.preventDefault();
          setClipboardNotice(PASTED_URL_MESSAGE);
        }
        return;
      }

      event.preventDefault();
      setClipboardNotice(null);
      setAnnouncement(null);
      void importFiles(files);
    }

    window.addEventListener('paste', handlePaste);

    return () => window.removeEventListener('paste', handlePaste);
  }, [importFiles]);

  async function handleClipboardPaste() {
    if (!canStartClipboardPaste || isReadingClipboard) {
      return;
    }

    setIsReadingClipboard(true);
    setClipboardNotice(null);
    setAnnouncement(null);

    try {
      const files = await readClipboardImageFiles();

      if (files.length === 0) {
        setClipboardHasImage(false);
        setClipboardNotice(
          'El portapapeles no contiene una imagen compatible.',
        );
      } else {
        setClipboardHasImage(true);
        void importFiles(files);
      }
    } catch (error) {
      setClipboardNotice(
        isClipboardPermissionError(error)
          ? 'No se pudo leer el portapapeles. Permite el acceso cuando el navegador lo solicite o pega la imagen con Ctrl+V.'
          : 'No se pudo leer el portapapeles. Inténtalo de nuevo o pega la imagen con Ctrl+V.',
      );
    } finally {
      setIsReadingClipboard(false);
      void refreshClipboardState();
    }
  }

  function handleFileInput(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    event.target.value = '';

    if (files.length > 0) {
      setClipboardNotice(null);
      setAnnouncement(null);
      void importFiles(files);
    }
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setIsDragging(false);

    const files = Array.from(event.dataTransfer.files);

    if (files.length > 0) {
      setClipboardNotice(null);
      setAnnouncement(null);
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
      setAnnouncement(null);
      void replaceCharacter(characterId, file);
    }
  }

  function openEditor(characterId: string) {
    setActiveCharacter(characterId);
    setActiveView('editor');
  }

  function triggerReplace(characterId: string) {
    const input = document.getElementById(`replace-input-${characterId}`);

    if (input instanceof HTMLInputElement) {
      input.click();
    }
  }

  function requestRemoval(characterId: string, trigger: HTMLElement) {
    removalTriggerRef.current = trigger;
    shouldRestoreRemovalFocusRef.current = true;
    setPendingRemovalId(characterId);
  }

  function closeRemovalDialog() {
    setPendingRemovalId(null);
  }

  function confirmRemoval() {
    const characterId = pendingRemovalId;

    if (!characterId) {
      setPendingRemovalId(null);
      return;
    }

    const ordered = [
      ...selectedEntries.map((entry) => entry.character),
      ...extraCharacters,
    ];
    const index = ordered.findIndex(
      (character) => character.id === characterId,
    );
    const remainingCharacters = ordered.filter(
      (character) => character.id !== characterId,
    );
    const nextIndex =
      index === -1 ? 0 : Math.min(index, remainingCharacters.length - 1);
    const next = remainingCharacters[nextIndex];
    const removedCharacter = characters[characterId];

    focusTargetRef.current = next
      ? { kind: 'character', characterId: next.id }
      : { kind: 'heading' };
    shouldRestoreRemovalFocusRef.current = false;

    if (removedCharacter) {
      setAnnouncement(
        `«${getCharacterDisplayName(removedCharacter.name)}» se eliminó de la biblioteca.`,
      );
    }

    removeCharacter(characterId);
    setPendingRemovalId(null);
  }

  function removeFromBoard(characterId: string) {
    const character = characters[characterId];

    if (!character) {
      return;
    }

    focusTargetRef.current = { kind: 'character', characterId };
    setAnnouncement(
      `«${getCharacterDisplayName(character.name)}» pasó a Imágenes extra.`,
    );
    deselectCharacter(characterId);
  }

  function addExtraToBoard(characterId: string) {
    const character = characters[characterId];

    if (!character || remaining === 0) {
      return;
    }

    const position = nextEmptyIndex + 1;
    focusTargetRef.current = { kind: 'character', characterId };
    setAnnouncement(
      `«${getCharacterDisplayName(character.name)}» ocupa la posición ${position}.`,
    );
    selectCharacter(characterId);
  }

  function openReplaceDialog(extraId: string, trigger: HTMLElement) {
    replaceDialogTriggerRef.current = trigger;
    setAnnouncement(null);
    setReplaceDialogExtraId(extraId);
  }

  function cancelReplaceDialog() {
    setReplaceDialogExtraId(null);
  }

  function confirmReplace(displacedCharacterId: string) {
    const extraId = replaceDialogExtraId;
    const extra = extraId ? characters[extraId] : undefined;
    const displaced = characters[displacedCharacterId];
    const slotIndex = slots.indexOf(displacedCharacterId);

    if (!extraId || !extra || !displaced || slotIndex === -1) {
      setReplaceDialogExtraId(null);
      return;
    }

    const replaced = replaceSelectedWithExtra(displacedCharacterId, extraId);

    if (replaced) {
      focusTargetRef.current = { kind: 'character', characterId: extraId };
      setAnnouncement(
        `«${getCharacterDisplayName(extra.name)}» ocupa la posición ${
          slotIndex + 1
        } y «${getCharacterDisplayName(displaced.name)}» pasa a Imágenes extra.`,
      );
    } else {
      setAnnouncement('No se pudo cambiar el personaje de la lámina.');
    }

    setReplaceDialogExtraId(null);
  }

  function addAllExtrasToBoard() {
    if (extraCharacters.length === 0 || remaining === 0) {
      return;
    }

    const firstToAdd = extraCharacters[0]!;
    focusTargetRef.current = {
      kind: 'character',
      characterId: firstToAdd.id,
    };
    const added = addAvailableExtras();

    if (added > 0) {
      setAnnouncement(
        added === 1
          ? 'Añadiste 1 imagen extra a la lámina.'
          : `Añadiste ${added} imágenes extra a la lámina.`,
      );
    }
  }

  function requestRemoveAll() {
    if (selectedCount === 0) {
      return;
    }

    setBulkRemoveDialogOpen(true);
  }

  function confirmRemoveAll() {
    const count = selectedCount;
    focusTargetRef.current = { kind: 'heading' };
    deselectAllCharacters();
    setBulkRemoveDialogOpen(false);
    setAnnouncement(
      count === 1
        ? '1 personaje pasó a Imágenes extra.'
        : `${count} personajes pasaron a Imágenes extra.`,
    );
  }

  function renderCharacterMenu(
    character: CharacterRecord,
    isSelected: boolean,
  ) {
    const displayName = getCharacterDisplayName(character.name);
    const pendingReplacement = Boolean(pendingReplacements[character.id]);

    return (
      <CharacterActionsMenu
        characterId={character.id}
        displayName={displayName}
        isSelected={isSelected}
        canAddToBoard={remaining > 0}
        isReplacementPending={pendingReplacement}
        onEdit={() => openEditor(character.id)}
        onReplaceImage={() => triggerReplace(character.id)}
        onRemoveFromBoard={() => removeFromBoard(character.id)}
        onAddToBoard={() => addExtraToBoard(character.id)}
        onReplaceAtCapacity={(trigger) =>
          openReplaceDialog(character.id, trigger)
        }
        onDelete={(trigger) => requestRemoval(character.id, trigger)}
      />
    );
  }

  function renderReplaceInput(character: CharacterRecord, displayName: string) {
    const pendingReplacement = Boolean(pendingReplacements[character.id]);

    return (
      <input
        id={`replace-input-${character.id}`}
        className={styles.visuallyHidden}
        type="file"
        accept={ACCEPTED_IMAGE_TYPES}
        tabIndex={-1}
        disabled={pendingReplacement}
        aria-label={`Cambiar imagen de ${displayName}`}
        onChange={(event) => handleReplace(character.id, event)}
      />
    );
  }

  return (
    <section className={styles.galleryView} aria-labelledby="gallery-heading">
      <div
        className={`${styles.galleryLayout} ${
          isDragging ? styles.galleryLayoutDragging : ''
        }`}
        role="group"
        aria-labelledby="import-heading"
        onDragEnter={(event) => {
          event.preventDefault();
          setIsDragging(true);
        }}
        onDragOver={(event) => {
          event.preventDefault();
          event.dataTransfer.dropEffect = 'copy';
        }}
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node)) {
            setIsDragging(false);
          }
        }}
        onDrop={handleDrop}
      >
        <h3 id="import-heading" className={styles.visuallyHidden}>
          Añadir imágenes
        </h3>

        <aside
          className={`${styles.galleryPanel} ${
            hasCharacters ? styles.galleryPanelActive : ''
          }`}
          aria-label="Panel de personajes"
        >
          <div className={styles.galleryPanelTop}>
            <div className={styles.galleryEmblem} aria-hidden="true">
              <svg viewBox="0 0 72 60" focusable="false">
                <g transform="rotate(12 49 29)">
                  <rect
                    x="31"
                    y="6"
                    width="39"
                    height="46"
                    rx="11"
                    fill="#FFFFFF"
                  />
                  <rect
                    x="34"
                    y="9"
                    width="33"
                    height="40"
                    rx="9"
                    fill="#F64F59"
                  />
                  <ellipse cx="44" cy="29" rx="5.2" ry="6.4" fill="#FFFFFF" />
                  <circle cx="45.5" cy="30" r="3" fill="#14294B" />
                  <ellipse cx="57" cy="29" rx="5.2" ry="6.4" fill="#FFFFFF" />
                  <circle cx="58.5" cy="30" r="3" fill="#14294B" />
                </g>
                <g transform="rotate(-12 26 31)">
                  <rect
                    x="2"
                    y="8"
                    width="39"
                    height="46"
                    rx="11"
                    fill="#FFFFFF"
                  />
                  <rect
                    x="5"
                    y="11"
                    width="33"
                    height="40"
                    rx="9"
                    fill="#60CFFF"
                  />
                  <rect
                    x="5"
                    y="43"
                    width="33"
                    height="8"
                    rx="4"
                    fill="#1B9FE0"
                  />
                  <ellipse cx="16" cy="31" rx="5.2" ry="6.4" fill="#FFFFFF" />
                  <circle cx="17.5" cy="32" r="3" fill="#14294B" />
                  <ellipse cx="29" cy="31" rx="5.2" ry="6.4" fill="#FFFFFF" />
                  <circle cx="30.5" cy="32" r="3" fill="#14294B" />
                </g>
              </svg>
            </div>
            <div className={styles.galleryPanelHeader}>
              <h2
                id="gallery-heading"
                className={styles.galleryTitle}
                tabIndex={-1}
                ref={headingRef}
              >
                {hasCharacters ? 'Tus personajes' : 'Crea tu lámina'}
              </h2>
              <div className={styles.galleryProgressRow}>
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
                <strong className={styles.galleryCount}>
                  {selectedCount} de {MAIN_SLOT_COUNT}
                </strong>
              </div>
              {!hasCharacters ? (
                <p className={styles.galleryIntro}>
                  Elige 24 personajes para jugar.
                </p>
              ) : null}
              {hasCharacters && remaining === 1 ? (
                <p className={styles.galleryNextHint}>¡Solo falta uno!</p>
              ) : null}
              {invalidNameCount > 0 ? (
                <p className={styles.galleryIssue}>
                  {invalidNameCount === 1
                    ? 'Hay 1 nombre por corregir.'
                    : `Hay ${invalidNameCount} nombres por corregir.`}
                </p>
              ) : null}
            </div>
          </div>

          <div className={styles.galleryImport}>
            {!hasCharacters ? (
              <h3 className={styles.galleryImportTitle}>
                Pega tu primera imagen
              </h3>
            ) : null}
            <div className={styles.galleryImportActions}>
              <button
                type="button"
                className={
                  remaining > 0 ? styles.primaryButton : styles.secondaryButton
                }
                disabled={pasteButtonDisabled}
                aria-busy={isReadingClipboard}
                aria-describedby="clipboard-paste-hint"
                onClick={() => {
                  void handleClipboardPaste();
                }}
              >
                <Icon name="clipboard" size={20} />
                {isReadingClipboard ? 'Leyendo portapapeles…' : 'Pegar imagen'}
              </button>
              <label className={styles.secondaryButton}>
                <Icon name="photo" size={20} />
                Elegir imágenes
                <input
                  ref={importInputRef}
                  type="file"
                  className={styles.visuallyHidden}
                  accept={ACCEPTED_IMAGE_TYPES}
                  multiple
                  aria-label="Elegir imágenes"
                  onChange={handleFileInput}
                />
              </label>
            </div>
            <p id="clipboard-paste-hint" className={styles.galleryHint}>
              {clipboardHint}
            </p>
          </div>

          {clipboardNotice ? (
            <p className={styles.galleryAlert} role="alert">
              {clipboardNotice}
            </p>
          ) : null}

          {selectionNotice ? (
            <p className={styles.galleryAlert} role="alert">
              {selectionNotice}
            </p>
          ) : null}

          <div className={styles.galleryImportStatus} aria-live="polite">
            {announcement || importStatusText ? (
              <p className={styles.status} role="status" aria-atomic="true">
                {announcement ?? importStatusText}
              </p>
            ) : null}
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
              <details className={styles.importErrors} open>
                <summary className={styles.importErrorsSummary}>
                  {failedItems.length === 1
                    ? '1 imagen con error'
                    : `${failedItems.length} imágenes con error`}
                </summary>
                <ul className={styles.errorList}>
                  {failedItems.map((item) => (
                    <li key={item.id}>
                      <strong>{item.fileName}</strong>: {item.error}
                    </li>
                  ))}
                </ul>
              </details>
            ) : null}
          </div>

          {extraCharacters.length > 0 ? (
            <section
              className={styles.extrasSection}
              aria-labelledby="extras-heading"
            >
              <h3 id="extras-heading" className={styles.extrasTitle}>
                Imágenes extra ({extraCharacters.length})
              </h3>
              <ul className={styles.extrasList} aria-label="Imágenes extra">
                {extraCharacters.map((character) => {
                  const image = images[character.imageId];

                  if (!image) {
                    return null;
                  }

                  const displayName = getCharacterDisplayName(character.name);
                  const pendingReplacement = pendingReplacements[character.id];
                  const replacementError = characterErrors[character.id];
                  const isRecent = recentCharacterId === character.id;

                  return (
                    <li
                      key={character.id}
                      className={`${styles.extraRow} ${
                        isRecent ? styles.characterCardRecent : ''
                      }`}
                      data-recent={isRecent ? 'true' : undefined}
                    >
                      <button
                        type="button"
                        className={styles.extraThumbButton}
                        aria-label={`Abrir ${displayName} en Editar`}
                        onClick={() => openEditor(character.id)}
                      >
                        <img
                          className={styles.extraThumbnail}
                          src={image.thumbnailUrl}
                          alt={`Miniatura de ${displayName}`}
                        />
                      </button>
                      <div className={styles.extraInfo}>
                        <CharacterNameField
                          character={character}
                          headingId={`character-${character.id}-name`}
                        />
                        {pendingReplacement ? (
                          <p className={styles.inlineStatus} role="status">
                            Cambiando imagen…
                          </p>
                        ) : null}
                        {replacementError ? (
                          <p className={styles.cardError} role="alert">
                            {replacementError}
                          </p>
                        ) : null}
                        {remaining > 0 ? (
                          <button
                            type="button"
                            className={styles.extraActionButton}
                            aria-label={`Añadir a ${displayName} a la lámina`}
                            onClick={() => addExtraToBoard(character.id)}
                          >
                            Añadir
                          </button>
                        ) : (
                          <button
                            type="button"
                            className={styles.extraActionButton}
                            aria-label={`Cambiar a ${displayName} en la lámina`}
                            onClick={(event) =>
                              openReplaceDialog(
                                character.id,
                                event.currentTarget,
                              )
                            }
                          >
                            Cambiar
                          </button>
                        )}
                      </div>
                      {renderCharacterMenu(character, false)}
                      {isRecent ? (
                        <span className={styles.recentBadge} aria-hidden="true">
                          <Icon name="check" size={16} />
                        </span>
                      ) : null}
                      {renderReplaceInput(character, displayName)}
                    </li>
                  );
                })}
              </ul>
            </section>
          ) : null}

          {!hasCharacters ? null : (
            <div className={styles.galleryBulkActions}>
              {extraCharacters.length > 1 && remaining > 0 ? (
                <button
                  type="button"
                  className={styles.textButton}
                  onClick={addAllExtrasToBoard}
                >
                  Añadir todos los extras
                </button>
              ) : null}
              {selectedCount > 1 ? (
                <button
                  ref={bulkTriggerRef}
                  type="button"
                  className={styles.textButton}
                  onClick={requestRemoveAll}
                >
                  Quitar todos de la lámina
                </button>
              ) : null}
            </div>
          )}

          <div className={styles.galleryFooter}>
            {hasCharacters ? (
              <button
                type="button"
                className={
                  readiness.ready
                    ? styles.primaryButton
                    : styles.secondaryButton
                }
                data-emphasis={readiness.ready ? 'primary' : 'secondary'}
                onClick={() => setActiveView('sheet')}
              >
                <span>Ver mi lámina</span>
                <Icon name="arrowRight" size={20} />
              </button>
            ) : null}
          </div>
        </aside>

        <div className={styles.galleryGridWrap}>
          <ol className={styles.slotGrid} aria-label="Personajes de la lámina">
            {slots.map((characterId, index) => {
              const position = index + 1;
              const character = characterId
                ? characters[characterId]
                : undefined;

              if (!character) {
                const isNextTarget = index === nextEmptyIndex;

                return (
                  <li
                    key={`empty-${index}`}
                    className={styles.slotCell}
                    data-slot-position={position}
                  >
                    {isNextTarget ? (
                      <button
                        type="button"
                        className={styles.nextSlot}
                        aria-label={`Añadir imagen en la posición ${position}`}
                        onClick={() => importInputRef.current?.click()}
                      >
                        <span className={styles.nextSlotPlus}>
                          <Icon name="plus" size={20} />
                        </span>
                        <span className={styles.slotNumber}>{position}</span>
                      </button>
                    ) : (
                      <div className={styles.emptySlot}>
                        <span className={styles.slotNumber} aria-hidden="true">
                          {position}
                        </span>
                        <span className={styles.visuallyHidden}>
                          Posición {position} libre
                        </span>
                      </div>
                    )}
                  </li>
                );
              }

              const image = images[character.imageId];

              if (!image) {
                return null;
              }

              const displayName = getCharacterDisplayName(character.name);
              const pendingReplacement = pendingReplacements[character.id];
              const replacementError = characterErrors[character.id];
              const isRecent = recentCharacterId === character.id;
              const headingId = `character-${character.id}-name`;

              return (
                <li
                  key={character.id}
                  className={styles.slotCell}
                  data-slot-position={position}
                >
                  <article
                    className={`${styles.characterCard} ${
                      isRecent ? styles.characterCardRecent : ''
                    }`}
                    aria-labelledby={headingId}
                    data-recent={isRecent ? 'true' : undefined}
                  >
                    <div className={styles.cardThumbWrap}>
                      <button
                        type="button"
                        className={styles.cardPortraitButton}
                        aria-label={`Abrir ${displayName} en Editar`}
                        onClick={() => openEditor(character.id)}
                      >
                        <img
                          className={styles.cardThumbnail}
                          src={image.thumbnailUrl}
                          alt={`Miniatura de ${displayName}`}
                        />
                      </button>
                      {renderCharacterMenu(character, true)}
                      {isRecent ? (
                        <span className={styles.recentBadge} aria-hidden="true">
                          <Icon name="check" size={16} />
                        </span>
                      ) : null}
                    </div>
                    <div className={styles.cardBody}>
                      <CharacterNameField
                        character={character}
                        headingId={headingId}
                      />
                      <details className={styles.cardDetails}>
                        <summary className={styles.cardDetailsSummary}>
                          Detalles
                        </summary>
                        <p className={styles.cardMeta}>
                          {image.width} × {image.height} px ·{' '}
                          {IMAGE_FORMAT_LABELS[image.format]}
                        </p>
                      </details>
                      {pendingReplacement ? (
                        <p className={styles.inlineStatus} role="status">
                          Cambiando imagen…
                        </p>
                      ) : null}
                      {replacementError ? (
                        <p className={styles.cardError} role="alert">
                          {replacementError}
                        </p>
                      ) : null}
                    </div>
                    {renderReplaceInput(character, displayName)}
                  </article>
                </li>
              );
            })}
          </ol>
        </div>
      </div>

      {removalCharacter ? (
        <ConfirmRemovalDialog
          characterName={getCharacterDisplayName(removalCharacter.name)}
          inBoard={selectedIds.has(removalCharacter.id)}
          onCancel={closeRemovalDialog}
          onConfirm={confirmRemoval}
        />
      ) : null}

      {replaceDialogExtra ? (
        <ReplaceCharacterDialog
          extraCharacter={replaceDialogExtra}
          selectedEntries={selectedEntries}
          images={images}
          returnFocusRef={replaceDialogTriggerRef}
          onCancel={cancelReplaceDialog}
          onReplace={confirmReplace}
        />
      ) : null}

      {bulkRemoveDialogOpen ? (
        <ModalDialog
          title="¿Quitar todos de la lámina?"
          role="alertdialog"
          onClose={() => setBulkRemoveDialogOpen(false)}
          initialFocusRef={bulkCancelRef}
          returnFocusRef={bulkTriggerRef}
        >
          <p className={styles.dialogText}>
            Se moverán {selectedCount}{' '}
            {selectedCount === 1 ? 'personaje' : 'personajes'} a Imágenes extra
            y conservarán su nombre y encuadre. Las posiciones quedarán libres.
          </p>
          <div className={styles.dialogActions}>
            <button
              ref={bulkCancelRef}
              type="button"
              className={styles.secondaryButton}
              onClick={() => setBulkRemoveDialogOpen(false)}
            >
              Cancelar
            </button>
            <button
              type="button"
              className={styles.secondaryButton}
              onClick={confirmRemoveAll}
            >
              Quitar todos
            </button>
          </div>
        </ModalDialog>
      ) : null}
    </section>
  );
}
