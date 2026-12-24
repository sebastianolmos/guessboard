import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type RefObject,
} from 'react';
import styles from '../App.module.css';
import { downloadPdf } from '../browser/downloadPdf';
import { resolveThemeSampleUrl } from '../browser/themeSampleUrls';
import { deriveReadiness } from '../domain/readiness';
import {
  MAIN_SLOT_COUNT,
  getCharacterDisplayName,
  getSelectedCount,
} from '../domain/session';
import { evaluateSheetTitle } from '../domain/sheetDrawing';
import {
  DEFAULT_SHEET_THEME,
  resolveSheetTheme,
  type SheetThemeId,
  type SheetThemeSelection,
} from '../domain/sheetTheme';
import {
  THEME_CHOOSER_SAMPLE_ORDER,
  THEME_CHOOSER_SAMPLES,
} from '../domain/themeChooserSamples';
import type { SheetSide } from '../domain/template';
import { SHEET_PDF_FILENAME, createSheetPdf } from '../pdf/sheetPdf';
import { useSessionStore } from '../session/sessionContext';
import { CalibrationSection } from './CalibrationSection';
import { Icon } from './Icon';
import { ModalDialog } from './ModalDialog';
import { SheetPreview } from './SheetPreview';
import { useThemeBrowserFontStatus } from './useThemeBrowserFontStatus';

interface SheetViewProps {
  headingRef: RefObject<HTMLHeadingElement | null>;
}

const SIDE_OPTIONS: readonly { id: SheetSide; label: string; page: number }[] =
  [
    { id: 'blue', label: 'Azul', page: 1 },
    { id: 'red', label: 'Rojo', page: 2 },
  ];

const SHEET_INSTRUCTIONS =
  'Arrastra una casilla principal sobre otra o selecciona dos casillas para intercambiarlas. En pantalla táctil, mantén pulsada una casilla para arrastrarla. Las posiciones vacías también se pueden intercambiar y el resultado se aplica a ambos lados.';

export function SheetView({ headingRef }: SheetViewProps) {
  const images = useSessionStore((state) => state.images);
  const characters = useSessionStore((state) => state.characters);
  const slots = useSessionStore((state) => state.slots);
  const visibleSide = useSessionStore((state) => state.visibleSide);
  const setVisibleSide = useSessionStore((state) => state.setVisibleSide);
  const theme = useSessionStore((state) => state.theme);
  const setSheetTheme = useSessionStore((state) => state.setSheetTheme);
  const includeCutMarks = useSessionStore((state) => state.includeCutMarks);
  const includeTitleBar = useSessionStore((state) => state.includeTitleBar);
  const colorGridLines = useSessionStore((state) => state.colorGridLines);
  const sheetTitle = useSessionStore((state) => state.sheetTitle);
  const setIncludeCutMarks = useSessionStore(
    (state) => state.setIncludeCutMarks,
  );
  const setIncludeTitleBar = useSessionStore(
    (state) => state.setIncludeTitleBar,
  );
  const setColorGridLines = useSessionStore((state) => state.setColorGridLines);
  const setSheetTitle = useSessionStore((state) => state.setSheetTitle);
  const setActiveView = useSessionStore((state) => state.setActiveView);
  const sheetSelectionPosition = useSessionStore(
    (state) => state.sheetSelectionPosition,
  );
  const setSheetSelectionPosition = useSessionStore(
    (state) => state.setSheetSelectionPosition,
  );
  const openCharacterInEditor = useSessionStore(
    (state) => state.openCharacterInEditor,
  );
  const swapSlots = useSessionStore((state) => state.swapSlots);
  const expandButtonRef = useRef<HTMLButtonElement>(null);
  const themeTriggerRef = useRef<HTMLButtonElement>(null);
  const themeRadioRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const focusThemeTriggerRef = useRef(false);
  const [isEnlarged, setIsEnlarged] = useState(false);
  const [isThemePickerOpen, setIsThemePickerOpen] = useState(false);
  const [tentativeThemeId, setTentativeThemeId] = useState<SheetThemeId>(
    theme.id,
  );
  const [themeAnnouncement, setThemeAnnouncement] = useState<string | null>(
    null,
  );
  const [themeFontRetryToken, setThemeFontRetryToken] = useState(0);
  const titleInputRef = useRef<HTMLInputElement>(null);
  const selectedPosition =
    sheetSelectionPosition !== null &&
    sheetSelectionPosition >= 0 &&
    sheetSelectionPosition < slots.length
      ? sheetSelectionPosition
      : null;
  const [arrangementNotice, setArrangementNotice] = useState(() =>
    selectedPosition !== null
      ? describeSelectionNotice(selectedPosition)
      : 'Selecciona dos personajes para intercambiarlos.',
  );
  const [exportStatus, setExportStatus] = useState<
    'idle' | 'working' | 'done' | 'error'
  >('idle');
  const selectedCount = getSelectedCount(slots);
  const readiness = deriveReadiness(slots, characters, images, theme);
  const resolvedTheme = resolveSheetTheme(theme);
  const tentativeSelection: SheetThemeSelection = {
    id: tentativeThemeId,
    revision: theme.revision,
  };
  const displaySelection = isThemePickerOpen ? tentativeSelection : theme;
  const displayFontStatus = useThemeBrowserFontStatus(
    displaySelection,
    themeFontRetryToken,
  );
  const previewSelection =
    isThemePickerOpen && displayFontStatus === 'error'
      ? theme
      : displaySelection;
  const tentativeReadiness = deriveReadiness(
    slots,
    characters,
    images,
    tentativeSelection,
  );
  const tentativeTitleFit = evaluateSheetTitle(
    sheetTitle,
    undefined,
    resolveSheetTheme(tentativeSelection).titleFont,
  );
  const tentativeNameBlockerCount = tentativeReadiness.characters.filter(
    (entry) => !entry.nameReady,
  ).length;
  const tentativeTitleBlocked = includeTitleBar && !tentativeTitleFit.fits;
  const titleFit = evaluateSheetTitle(
    sheetTitle,
    undefined,
    resolvedTheme.titleFont,
  );
  const titleExportReady = !includeTitleBar || titleFit.fits;
  const fontsReady = displayFontStatus === 'ready';
  const exportReady = readiness.ready && titleExportReady && fontsReady;
  const nameBlockedEntries = readiness.characters.filter(
    (entry) => !entry.nameReady,
  );
  const imageBlockedEntries = readiness.characters.filter(
    (entry) => !entry.imageReady,
  );
  const emptyCount = MAIN_SLOT_COUNT - selectedCount;
  const nameBlockerCount = nameBlockedEntries.length;
  const imageBlockerCount = imageBlockedEntries.length;
  const firstPendingNameEntry = nameBlockedEntries[0] ?? null;
  const selectedCharacterId =
    selectedPosition !== null ? (slots[selectedPosition] ?? null) : null;
  const selectedCharacter = selectedCharacterId
    ? characters[selectedCharacterId]
    : undefined;
  const selectedDisplayName = selectedCharacter
    ? getCharacterDisplayName(selectedCharacter.name)
    : null;
  const currentPage =
    SIDE_OPTIONS.find((option) => option.id === visibleSide)?.page ?? 1;

  useEffect(() => {
    if (isThemePickerOpen) {
      themeRadioRefs.current[theme.id]?.focus();
    }
  }, [isThemePickerOpen, theme.id]);

  useEffect(() => {
    if (!isThemePickerOpen && focusThemeTriggerRef.current) {
      focusThemeTriggerRef.current = false;
      themeTriggerRef.current?.focus();
    }
  }, [isThemePickerOpen]);

  function openThemePicker() {
    if (exportStatus === 'working') {
      return;
    }

    setTentativeThemeId(theme.id);
    setThemeAnnouncement(null);
    setIsThemePickerOpen(true);
  }

  function cancelThemePicker() {
    focusThemeTriggerRef.current = true;
    setTentativeThemeId(theme.id);
    setIsThemePickerOpen(false);
  }

  function applyTentativeTheme() {
    if (displayFontStatus !== 'ready') {
      return;
    }

    setSheetTheme(tentativeSelection);
    setExportStatus('idle');
    focusThemeTriggerRef.current = true;
    setIsThemePickerOpen(false);
    setThemeAnnouncement('Tema aplicado a las dos láminas');
  }

  function selectSinTema() {
    setTentativeThemeId('none');
  }

  function handleThemeFontRetry() {
    setThemeFontRetryToken((token) => token + 1);
  }

  function handleUseSinTemaFromError() {
    setSheetTheme(DEFAULT_SHEET_THEME);
    setExportStatus('idle');
  }

  function handleThemeRadioKeyDown(
    event: KeyboardEvent<HTMLInputElement>,
    currentId: SheetThemeId,
  ) {
    const order = THEME_CHOOSER_SAMPLE_ORDER;
    const currentIndex = order.indexOf(currentId);
    let nextIndex: number | null = null;

    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      nextIndex = (currentIndex + 1) % order.length;
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      nextIndex = (currentIndex - 1 + order.length) % order.length;
    } else if (event.key === 'Home') {
      nextIndex = 0;
    } else if (event.key === 'End') {
      nextIndex = order.length - 1;
    }

    if (nextIndex === null) {
      return;
    }

    event.preventDefault();
    const nextId = order[nextIndex];

    if (!nextId) {
      return;
    }

    setTentativeThemeId(nextId);
    themeRadioRefs.current[nextId]?.focus();
  }

  function describePosition(index: number): string {
    const characterId = slots[index];
    const character = characterId ? characters[characterId] : undefined;

    return character
      ? `posición ${index + 1} (${getCharacterDisplayName(character.name)})`
      : `posición ${index + 1} vacía`;
  }

  function describeSelectionNotice(index: number): string {
    const characterId = slots[index];
    const character = characterId ? characters[characterId] : undefined;

    return character
      ? `Posición ${index + 1} (${getCharacterDisplayName(character.name)}) seleccionada. Elige otra casilla.`
      : `Posición ${index + 1} vacía seleccionada. Elige otra casilla.`;
  }

  function cancelSelection(
    message = 'Selección cancelada. Las posiciones no han cambiado.',
  ) {
    setSheetSelectionPosition(null);
    setArrangementNotice(message);
  }

  function handleSwapPositions(fromIndex: number, toIndex: number) {
    if (
      fromIndex === toIndex ||
      fromIndex < 0 ||
      toIndex < 0 ||
      fromIndex >= slots.length ||
      toIndex >= slots.length
    ) {
      cancelSelection();
      return;
    }

    const fromCharacterId = slots[fromIndex] ?? null;
    const toCharacterId = slots[toIndex] ?? null;

    if (fromCharacterId === toCharacterId) {
      setSheetSelectionPosition(null);
      setArrangementNotice(
        'Ambas posiciones están vacías; no hay cambios que aplicar.',
      );
      return;
    }

    const fromDescription = describePosition(fromIndex);
    const toDescription = describePosition(toIndex);
    swapSlots(fromIndex, toIndex);
    setExportStatus('idle');
    setSheetSelectionPosition(null);
    setArrangementNotice(
      `Intercambiadas la ${fromDescription} y la ${toDescription}.`,
    );
  }

  function handleSelectPosition(index: number) {
    if (selectedPosition === null) {
      setSheetSelectionPosition(index);
      setArrangementNotice(describeSelectionNotice(index));
      return;
    }

    if (selectedPosition === index) {
      cancelSelection();
      return;
    }

    handleSwapPositions(selectedPosition, index);
  }

  function handleDragStart() {
    setSheetSelectionPosition(null);
    setArrangementNotice(
      'Arrastra la casilla sobre otra posición principal para intercambiarlas.',
    );
  }

  function handleDragCancel() {
    setSheetSelectionPosition(null);
    setArrangementNotice(
      'Movimiento cancelado. Las posiciones no han cambiado.',
    );
  }

  function handleEditSelectedCharacter() {
    if (!selectedCharacter) {
      return;
    }

    openCharacterInEditor(selectedCharacter.id);
  }

  function handleCorrectNames() {
    if (!firstPendingNameEntry) {
      return;
    }

    openCharacterInEditor(firstPendingNameEntry.characterId, 'name');
  }

  async function handleSheetDownload() {
    if (!exportReady || exportStatus === 'working') {
      return;
    }

    setExportStatus('working');

    try {
      const pdfBytes = await createSheetPdf({
        slots,
        characters,
        images,
        includeCutMarks,
        includeTitleBar,
        colorGridLines,
        title: sheetTitle,
        theme,
      });
      downloadPdf(pdfBytes, SHEET_PDF_FILENAME);
      setExportStatus('done');
    } catch {
      setExportStatus('error');
    }
  }

  const exportButtonLabel =
    exportStatus === 'working'
      ? 'Preparando tu PDF…'
      : exportStatus === 'error'
        ? 'Reintentar'
        : exportStatus === 'done'
          ? 'Descargar de nuevo'
          : 'Descargar PDF';
  const exportStatusText =
    exportStatus === 'working'
      ? 'Preparando tu PDF con las dos páginas…'
      : exportStatus === 'done'
        ? '¡Tu PDF está listo!'
        : exportStatus === 'error'
          ? 'No se pudo generar el PDF. Tus cambios siguen intactos.'
          : !fontsReady
            ? displayFontStatus === 'error'
              ? 'No se pudieron cargar las fuentes del tema. Reintenta o elige Sin tema.'
              : 'Cargando las fuentes del tema para preparar la descarga…'
            : exportReady
              ? 'Todo listo para descargar la lámina final. La página 1 es el lado azul y la página 2 el lado rojo.'
              : !readiness.ready
                ? 'La descarga se habilita cuando los 24 personajes están completos.'
                : 'La descarga se habilita cuando el título de la lámina es imprimible y cabe en la barra.';

  const preview = (
    <SheetPreview
      side={visibleSide}
      slots={slots}
      characters={characters}
      images={images}
      selectedPosition={selectedPosition}
      onSelectPosition={handleSelectPosition}
      onSwapPositions={handleSwapPositions}
      onCancelSelection={() => cancelSelection()}
      onDragStart={handleDragStart}
      onDragCancel={handleDragCancel}
      includeTitleBar={includeTitleBar}
      colorGridLines={colorGridLines}
      title={sheetTitle}
      theme={previewSelection}
    />
  );

  return (
    <section className={styles.sheetView} aria-labelledby="sheet-heading">
      <h2
        id="sheet-heading"
        className={styles.panelTitle}
        tabIndex={-1}
        ref={headingRef}
      >
        Lámina
      </h2>

      <div className={styles.sheetLayout}>
        <div className={styles.sheetPreviewPanel}>
          <div className={styles.sheetToolbar}>
            <p className={styles.sheetCaption}>Página {currentPage} de 2</p>
            <div className={styles.sheetToolbarControls}>
              <div
                className={styles.sheetSideSwitch}
                role="group"
                aria-label="Lado de la lámina"
              >
                {SIDE_OPTIONS.map((option) => {
                  const isActive = visibleSide === option.id;

                  return (
                    <button
                      key={option.id}
                      type="button"
                      className={`${styles.sheetSideButton} ${
                        isActive ? styles.sheetSideButtonActive : ''
                      }`}
                      aria-pressed={isActive}
                      onClick={() => setVisibleSide(option.id)}
                    >
                      {isActive ? <Icon name="check" size={16} /> : null}
                      {option.label}
                    </button>
                  );
                })}
              </div>
              <button
                ref={expandButtonRef}
                type="button"
                className={`${styles.secondaryButton} ${styles.sheetExpandButton}`}
                aria-haspopup="dialog"
                aria-expanded={isEnlarged}
                onClick={() => setIsEnlarged(true)}
              >
                <Icon name="plus" size={20} />
                Ampliar
              </button>
            </div>
          </div>

          {isEnlarged ? (
            <ModalDialog
              title="Lámina ampliada"
              wide
              onClose={() => setIsEnlarged(false)}
              returnFocusRef={expandButtonRef}
            >
              <div className={styles.sheetEnlargedFrame}>{preview}</div>
              <div className={styles.dialogActions}>
                <button
                  type="button"
                  className={styles.secondaryButton}
                  onClick={() => setIsEnlarged(false)}
                >
                  Cerrar
                </button>
              </div>
            </ModalDialog>
          ) : (
            preview
          )}

          <div className={styles.sheetContextBar}>
            <p id="sheet-rearrange-help" className={styles.visuallyHidden}>
              {SHEET_INSTRUCTIONS}
            </p>
            <p
              className={styles.sheetArrangementStatus}
              aria-live="polite"
              aria-atomic="true"
            >
              {arrangementNotice}
            </p>
            {selectedPosition !== null ? (
              <div className={styles.sheetContextActions}>
                <span className={styles.sheetSelectedName}>
                  {selectedCharacter && selectedDisplayName
                    ? `${selectedDisplayName} · posición ${selectedPosition + 1}`
                    : `Posición ${selectedPosition + 1} vacía`}
                </span>
                <button
                  type="button"
                  className={styles.secondaryButton}
                  disabled={!selectedCharacter}
                  onClick={handleEditSelectedCharacter}
                >
                  Editar personaje
                </button>
                <button
                  type="button"
                  className={styles.secondaryButton}
                  onClick={() => cancelSelection()}
                >
                  Cancelar
                </button>
              </div>
            ) : null}
          </div>
        </div>

        {isThemePickerOpen ? (
          <aside
            className={`${styles.sheetInspector} ${styles.themePickerPanel}`}
            aria-label="Elige un tema"
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                event.preventDefault();
                event.stopPropagation();
                cancelThemePicker();
              }
            }}
          >
            <div className={styles.themePickerHeader}>
              <h3 id="theme-picker-heading" className={styles.inspectorHeading}>
                Elige un tema
              </h3>
              <button
                type="button"
                className={styles.themePickerClose}
                aria-label="Cerrar selector de temas"
                onClick={cancelThemePicker}
              >
                <Icon name="close" size={20} />
              </button>
            </div>
            <p
              id="theme-picker-description"
              className={styles.themePickerDescription}
            >
              El tema se aplica a las dos láminas.
            </p>
            <div
              className={styles.themeChoices}
              role="radiogroup"
              aria-labelledby="theme-picker-heading"
              aria-describedby="theme-picker-description"
            >
              {THEME_CHOOSER_SAMPLE_ORDER.map((id) => {
                const sample = THEME_CHOOSER_SAMPLES[id];
                const isChecked = tentativeThemeId === id;

                return (
                  <label
                    key={id}
                    className={`${styles.themeChoiceCard} ${
                      isChecked ? styles.themeChoiceCardSelected : ''
                    }`}
                    data-theme-choice={id}
                  >
                    <input
                      ref={(node) => {
                        themeRadioRefs.current[id] = node;
                      }}
                      type="radio"
                      name="sheet-theme"
                      value={id}
                      className={styles.themeChoiceInput}
                      checked={isChecked}
                      aria-label={sample.name}
                      aria-describedby={
                        sample.note ? `theme-note-${id}` : undefined
                      }
                      onChange={() => setTentativeThemeId(id)}
                      onKeyDown={(event) => handleThemeRadioKeyDown(event, id)}
                    />
                    <span className={styles.themeChoiceSampleWrap}>
                      <img
                        className={styles.themeChoiceSample}
                        src={resolveThemeSampleUrl(id)}
                        alt=""
                        draggable={false}
                      />
                      {isChecked ? (
                        <span
                          className={styles.themeChoiceCheck}
                          aria-hidden="true"
                        >
                          <Icon name="check" size={16} />
                        </span>
                      ) : null}
                    </span>
                    <span className={styles.themeChoiceName}>
                      {sample.name}
                    </span>
                    {sample.note ? (
                      <span
                        id={`theme-note-${id}`}
                        className={styles.themeChoiceNote}
                      >
                        {sample.note}
                      </span>
                    ) : null}
                  </label>
                );
              })}
            </div>

            {displayFontStatus === 'loading' ? (
              <p className={styles.themeFontLoading} role="status">
                Cargando fuentes del tema…
              </p>
            ) : null}
            {displayFontStatus === 'error' ? (
              <div className={styles.themeFontError} role="alert">
                <p>
                  No se pudieron cargar las fuentes del tema. Reintenta o elige
                  Sin tema.
                </p>
                <div className={styles.themeFontErrorActions}>
                  <button
                    type="button"
                    className={styles.secondaryButton}
                    onClick={handleThemeFontRetry}
                  >
                    Reintentar
                  </button>
                  <button
                    type="button"
                    className={styles.secondaryButton}
                    onClick={selectSinTema}
                  >
                    Sin tema
                  </button>
                </div>
              </div>
            ) : null}
            {displayFontStatus === 'ready' && tentativeNameBlockerCount > 0 ? (
              <p className={styles.themeWarning} role="status">
                {tentativeNameBlockerCount === 1
                  ? 'Con este tema hay 1 personaje con etiquetas que no se pueden imprimir. Podrás corregir su nombre al usarlo.'
                  : `Con este tema hay ${tentativeNameBlockerCount} personajes con etiquetas que no se pueden imprimir. Podrás corregir sus nombres al usarlo.`}
              </p>
            ) : null}
            {displayFontStatus === 'ready' && tentativeTitleBlocked ? (
              <p className={styles.themeWarning} role="status">
                {tentativeTitleFit.blocker}.
              </p>
            ) : null}

            <div className={styles.themePickerActions}>
              <button
                type="button"
                className={styles.secondaryButton}
                onClick={cancelThemePicker}
              >
                Cancelar
              </button>
              <button
                type="button"
                className={styles.primaryButton}
                onClick={applyTentativeTheme}
                disabled={displayFontStatus !== 'ready'}
              >
                <Icon name="check" size={20} />
                Usar tema
              </button>
            </div>
          </aside>
        ) : (
          <aside
            className={styles.sheetInspector}
            aria-label="Ajustes de la lámina"
          >
            <section
              className={styles.inspectorSection}
              aria-labelledby="sheet-theme-heading"
            >
              <h3 id="sheet-theme-heading" className={styles.inspectorHeading}>
                Tema
              </h3>
              <div className={styles.themeCurrentCard}>
                <img
                  className={styles.themeCurrentSample}
                  src={resolveThemeSampleUrl(theme.id)}
                  alt=""
                />
                <span className={styles.themeCurrentName}>
                  {resolvedTheme.name}
                </span>
                <button
                  ref={themeTriggerRef}
                  type="button"
                  className={styles.themeChangeButton}
                  onClick={openThemePicker}
                  disabled={exportStatus === 'working'}
                  aria-expanded={false}
                >
                  Cambiar tema
                  <Icon name="arrowRight" size={16} />
                </button>
              </div>
            </section>

            <section className={styles.inspectorSection}>
              <div className={styles.sheetTitleField}>
                <label htmlFor="sheet-title" className={styles.fieldLabel}>
                  Título de la lámina
                </label>
                <input
                  ref={titleInputRef}
                  id="sheet-title"
                  type="text"
                  className={styles.textInput}
                  value={sheetTitle}
                  onChange={(event) => {
                    setSheetTitle(event.target.value);
                    setExportStatus('idle');
                  }}
                  aria-invalid={includeTitleBar && !titleFit.fits}
                  aria-describedby="sheet-title-hint"
                  disabled={exportStatus === 'working'}
                />
                <p id="sheet-title-hint" className={styles.fieldHint}>
                  Se muestra en la barra de título de ambos lados cuando la
                  opción está activada.
                </p>
                {includeTitleBar && !titleFit.fits ? (
                  <p className={styles.sheetTitleError} role="alert">
                    {titleFit.blocker}
                  </p>
                ) : null}
              </div>
            </section>

            <section
              className={styles.inspectorSection}
              aria-labelledby="sheet-options-heading"
            >
              <h3
                id="sheet-options-heading"
                className={styles.inspectorHeading}
              >
                Opciones
              </h3>
              <label
                className={styles.sheetSwitchRow}
                htmlFor="sheet-title-bar"
              >
                <span>Mostrar barra de título</span>
                <input
                  id="sheet-title-bar"
                  type="checkbox"
                  className={styles.sheetSwitch}
                  checked={includeTitleBar}
                  onChange={(event) => {
                    setIncludeTitleBar(event.target.checked);
                    setExportStatus('idle');
                  }}
                  disabled={exportStatus === 'working'}
                />
              </label>
              <label
                className={styles.sheetSwitchRow}
                htmlFor="sheet-color-grid"
              >
                <span>Colorear líneas de la cuadrícula</span>
                <input
                  id="sheet-color-grid"
                  type="checkbox"
                  className={styles.sheetSwitch}
                  checked={colorGridLines}
                  onChange={(event) => {
                    setColorGridLines(event.target.checked);
                    setExportStatus('idle');
                  }}
                  disabled={exportStatus === 'working'}
                />
              </label>
            </section>

            <section
              className={styles.sheetReadiness}
              aria-label="Estado de la lámina"
            >
              <p className={styles.progressValue}>
                {selectedCount} de {MAIN_SLOT_COUNT} personajes seleccionados
              </p>
              {displayFontStatus === 'loading' ? (
                <p className={styles.themeFontLoading} role="status">
                  Cargando fuentes del tema…
                </p>
              ) : null}
              {displayFontStatus === 'error' ? (
                <div className={styles.sheetIssueRow} role="alert">
                  <p className={styles.sheetIssueText}>
                    <Icon name="alert" size={16} />
                    <span>
                      No se pudieron cargar las fuentes del tema. Reintenta o
                      elige Sin tema.
                    </span>
                  </p>
                  <div className={styles.themeFontErrorActions}>
                    <button
                      type="button"
                      className={styles.secondaryButton}
                      onClick={handleThemeFontRetry}
                    >
                      Reintentar
                    </button>
                    <button
                      type="button"
                      className={styles.secondaryButton}
                      onClick={handleUseSinTemaFromError}
                    >
                      Sin tema
                    </button>
                  </div>
                </div>
              ) : null}
              {emptyCount > 0 ? (
                <div className={styles.sheetIssueRow}>
                  <p className={styles.sheetIssueText}>
                    <Icon name="alert" size={16} />
                    <span>
                      {emptyCount === 1
                        ? 'Falta 1 personaje por seleccionar; su casilla aparece vacía en la lámina.'
                        : `Faltan ${emptyCount} personajes por seleccionar; sus casillas aparecen vacías en la lámina.`}
                    </span>
                  </p>
                  <button
                    type="button"
                    className={styles.secondaryButton}
                    onClick={() => setActiveView('gallery')}
                  >
                    Añadir personajes
                  </button>
                </div>
              ) : null}
              {nameBlockerCount > 0 ? (
                <div className={styles.sheetIssueRow}>
                  <p className={styles.sheetIssueText}>
                    <Icon name="alert" size={16} />
                    <span>
                      {nameBlockerCount === 1
                        ? 'Hay 1 personaje con etiquetas que no se pueden imprimir; revisa su nombre en el Editor.'
                        : `Hay ${nameBlockerCount} personajes con etiquetas que no se pueden imprimir; revisa sus nombres en el Editor.`}
                    </span>
                  </p>
                  <button
                    type="button"
                    className={styles.secondaryButton}
                    onClick={handleCorrectNames}
                  >
                    Corregir nombres
                  </button>
                </div>
              ) : null}
              {imageBlockerCount > 0 ? (
                <div className={styles.sheetIssueRow}>
                  <p className={styles.sheetIssueText}>
                    <Icon name="alert" size={16} />
                    <span>
                      {imageBlockerCount === 1
                        ? 'Hay 1 personaje sin imagen disponible; cámbialo desde Personajes.'
                        : `Hay ${imageBlockerCount} personajes sin imagen disponible; cámbialos desde Personajes.`}
                    </span>
                  </p>
                </div>
              ) : null}
              {includeTitleBar && !titleFit.fits ? (
                <div className={styles.sheetIssueRow}>
                  <p className={styles.sheetIssueText}>
                    <Icon name="alert" size={16} />
                    <span>{titleFit.blocker}.</span>
                  </p>
                  <button
                    type="button"
                    className={styles.secondaryButton}
                    onClick={() => titleInputRef.current?.focus()}
                  >
                    Corregir título
                  </button>
                </div>
              ) : null}
              {readiness.ready && titleExportReady && fontsReady ? (
                <p className={styles.sheetReadyMessage}>
                  <Icon name="checkCircle" size={20} />
                  <span>¡Tu lámina está lista!</span>
                </p>
              ) : null}
            </section>

            <section
              className={styles.sheetExportCard}
              aria-labelledby="sheet-export-heading"
            >
              <h3 id="sheet-export-heading" className={styles.visuallyHidden}>
                Exportar lámina
              </h3>
              <button
                type="button"
                className={styles.primaryButton}
                onClick={() => void handleSheetDownload()}
                disabled={!exportReady || exportStatus === 'working'}
                aria-describedby="sheet-export-status"
              >
                <Icon name="download" size={20} />
                {exportButtonLabel}
              </button>
              <p className={styles.sheetExportNote}>
                El PDF incluye las dos láminas.
              </p>
              <p
                id="sheet-export-status"
                className={styles.status}
                role="status"
                aria-live="polite"
              >
                {exportStatusText}
              </p>
            </section>

            <details className={styles.sheetPrintHelp}>
              <summary className={styles.sheetPrintSummary}>
                <Icon name="printer" size={20} />
                <span>Cómo imprimir</span>
              </summary>
              <div className={styles.sheetPrintBody}>
                <p className={styles.sectionText}>
                  Imprime las dos páginas en A4 horizontal al 100 % (tamaño
                  real), sin ajustar a la página. La página 1 es el lado azul y
                  la página 2 el lado rojo.
                </p>
                <label
                  className={styles.checkboxLabel}
                  htmlFor="sheet-cut-marks"
                >
                  <input
                    id="sheet-cut-marks"
                    type="checkbox"
                    checked={includeCutMarks}
                    onChange={(event) => {
                      setIncludeCutMarks(event.target.checked);
                      setExportStatus('idle');
                    }}
                    disabled={exportStatus === 'working'}
                  />
                  Incluir marcas de corte
                </label>
                <CalibrationSection />
              </div>
            </details>
          </aside>
        )}
      </div>
      <p
        className={styles.visuallyHidden}
        role="status"
        aria-live="polite"
        aria-atomic="true"
      >
        {themeAnnouncement ?? ''}
      </p>
    </section>
  );
}
