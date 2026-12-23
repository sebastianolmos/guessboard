import { useRef, useState, type RefObject } from 'react';
import styles from '../App.module.css';
import { downloadPdf } from '../browser/downloadPdf';
import { deriveReadiness } from '../domain/readiness';
import {
  MAIN_SLOT_COUNT,
  getCharacterDisplayName,
  getSelectedCount,
} from '../domain/session';
import { evaluateSheetTitle } from '../domain/sheetDrawing';
import { resolveSheetTheme } from '../domain/sheetTheme';
import type { SheetSide } from '../domain/template';
import { SHEET_PDF_FILENAME, createSheetPdf } from '../pdf/sheetPdf';
import { useSessionStore } from '../session/sessionContext';
import { CalibrationSection } from './CalibrationSection';
import { Icon } from './Icon';
import { ModalDialog } from './ModalDialog';
import { SheetPreview } from './SheetPreview';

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
  const [isEnlarged, setIsEnlarged] = useState(false);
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
  const titleFit = evaluateSheetTitle(
    sheetTitle,
    undefined,
    resolvedTheme.titleFont,
  );
  const titleExportReady = !includeTitleBar || titleFit.fits;
  const exportReady = readiness.ready && titleExportReady;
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
      theme={theme}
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

        <aside
          className={styles.sheetInspector}
          aria-label="Ajustes de la lámina"
        >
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
                Se muestra en la barra de título de ambos lados cuando la opción
                está activada.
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
            <h3 id="sheet-options-heading" className={styles.inspectorHeading}>
              Opciones
            </h3>
            <label className={styles.sheetSwitchRow} htmlFor="sheet-title-bar">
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
            <label className={styles.sheetSwitchRow} htmlFor="sheet-color-grid">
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
            {readiness.ready && titleExportReady ? (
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
                Imprime las dos páginas en A4 horizontal al 100 % (tamaño real),
                sin ajustar a la página. La página 1 es el lado azul y la página
                2 el lado rojo.
              </p>
              <label className={styles.checkboxLabel} htmlFor="sheet-cut-marks">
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
      </div>
    </section>
  );
}
