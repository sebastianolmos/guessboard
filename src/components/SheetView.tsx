import { useRef, useState, type RefObject } from 'react';
import styles from '../App.module.css';
import { downloadPdf } from '../browser/downloadPdf';
import { PROVISIONAL_FONT_NOTE } from '../domain/nameFit';
import { deriveReadiness } from '../domain/readiness';
import {
  MAIN_SLOT_COUNT,
  getCharacterDisplayName,
  getSelectedCount,
} from '../domain/session';
import { evaluateSheetTitle } from '../domain/sheetDrawing';
import type { SheetSide } from '../domain/template';
import { SHEET_PDF_FILENAME, createSheetPdf } from '../pdf/sheetPdf';
import { useSessionStore } from '../session/sessionContext';
import { CalibrationSection } from './CalibrationSection';
import { SheetPreview } from './SheetPreview';

interface SheetViewProps {
  headingRef: RefObject<HTMLHeadingElement | null>;
}

const SIDE_OPTIONS: readonly { id: SheetSide; label: string; page: number }[] =
  [
    { id: 'blue', label: 'Lado azul', page: 1 },
    { id: 'red', label: 'Lado rojo', page: 2 },
  ];

export function SheetView({ headingRef }: SheetViewProps) {
  const images = useSessionStore((state) => state.images);
  const characters = useSessionStore((state) => state.characters);
  const slots = useSessionStore((state) => state.slots);
  const visibleSide = useSessionStore((state) => state.visibleSide);
  const setVisibleSide = useSessionStore((state) => state.setVisibleSide);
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
  const setActiveCharacter = useSessionStore(
    (state) => state.setActiveCharacter,
  );
  const openCharacterInEditor = useSessionStore(
    (state) => state.openCharacterInEditor,
  );
  const swapSlots = useSessionStore((state) => state.swapSlots);
  const [swapSourceIndex, setSwapSourceIndex] = useState<number | null>(null);
  const [arrangementNotice, setArrangementNotice] = useState(
    'Ninguna posición seleccionada.',
  );
  const titleInputRef = useRef<HTMLInputElement>(null);
  const [exportStatus, setExportStatus] = useState<
    'idle' | 'working' | 'done' | 'error'
  >('idle');
  const selectedCount = getSelectedCount(slots);
  const readiness = deriveReadiness(slots, characters, images);
  const titleFit = evaluateSheetTitle(sheetTitle);
  const titleExportReady = !includeTitleBar || titleFit.fits;
  const exportReady = readiness.ready && titleExportReady;
  const blockedEntries = readiness.characters.filter((entry) => !entry.ready);
  const emptyCount = MAIN_SLOT_COUNT - selectedCount;
  const nameBlockerCount = readiness.selectedCount - readiness.nameReadyCount;
  const statusMessages: string[] = [];
  const selectedCharacterId =
    swapSourceIndex !== null ? (slots[swapSourceIndex] ?? null) : null;
  const selectedCharacter = selectedCharacterId
    ? characters[selectedCharacterId]
    : undefined;
  const selectedDisplayName = selectedCharacter
    ? getCharacterDisplayName(selectedCharacter.name)
    : null;

  function describePosition(index: number): string {
    const characterId = slots[index];
    const character = characterId ? characters[characterId] : undefined;

    return character
      ? `posición ${index + 1} (${getCharacterDisplayName(character.name)})`
      : `posición ${index + 1} vacía`;
  }

  function cancelSelection(
    message = 'Selección cancelada. Las posiciones no han cambiado.',
  ) {
    setSwapSourceIndex(null);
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
      setSwapSourceIndex(null);
      setArrangementNotice(
        'Ambas posiciones están vacías; no hay cambios que aplicar.',
      );
      return;
    }

    const fromDescription = describePosition(fromIndex);
    const toDescription = describePosition(toIndex);
    swapSlots(fromIndex, toIndex);
    setExportStatus('idle');
    setSwapSourceIndex(null);
    setArrangementNotice(
      `Intercambiadas la ${fromDescription} y la ${toDescription}.`,
    );
  }

  function handleSelectPosition(index: number) {
    if (swapSourceIndex === null) {
      setSwapSourceIndex(index);
      const characterId = slots[index];
      const character = characterId ? characters[characterId] : undefined;
      setArrangementNotice(
        character
          ? `Posición ${index + 1} (${getCharacterDisplayName(character.name)}) seleccionada. Elige otra casilla.`
          : `Posición ${index + 1} vacía seleccionada. Elige otra casilla.`,
      );
      return;
    }

    if (swapSourceIndex === index) {
      cancelSelection();
      return;
    }

    handleSwapPositions(swapSourceIndex, index);
  }

  function handleDragStart() {
    setSwapSourceIndex(null);
    setArrangementNotice(
      'Arrastra la casilla sobre otra posición principal para intercambiarlas.',
    );
  }

  function handleDragCancel() {
    setSwapSourceIndex(null);
    setArrangementNotice(
      'Movimiento cancelado. Las posiciones no han cambiado.',
    );
  }

  function openEditorForCharacter(characterId: string) {
    openCharacterInEditor(characterId, 'name');
  }

  function handleToggleSide() {
    setVisibleSide(visibleSide === 'blue' ? 'red' : 'blue');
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
      });
      downloadPdf(pdfBytes, SHEET_PDF_FILENAME);
      setExportStatus('done');
    } catch {
      setExportStatus('error');
    }
  }

  if (emptyCount > 0) {
    statusMessages.push(
      emptyCount === 1
        ? 'Falta 1 personaje por seleccionar; su casilla aparece vacía en la lámina.'
        : `Faltan ${emptyCount} personajes por seleccionar; sus casillas aparecen vacías en la lámina.`,
    );
  }

  if (nameBlockerCount > 0) {
    statusMessages.push(
      nameBlockerCount === 1
        ? 'Hay 1 personaje con etiquetas que no se pueden imprimir; revisa su nombre en el Editor.'
        : `Hay ${nameBlockerCount} personajes con etiquetas que no se pueden imprimir; revisa sus nombres en el Editor.`,
    );
  }

  if (readiness.ready) {
    statusMessages.push(
      'Los 24 personajes están listos para la lámina en ambos lados.',
    );
  }

  return (
    <section className={styles.panel} aria-labelledby="sheet-heading">
      <div>
        <h2
          id="sheet-heading"
          className={styles.panelTitle}
          tabIndex={-1}
          ref={headingRef}
        >
          Lámina
        </h2>
        <p className={styles.panelText}>
          Revisa la lámina completa con el encuadre aplicado, los nombres y las
          casillas vacías. Puedes cambiar entre el lado azul y el rojo y
          reordenar las posiciones principales; los cambios de nombres, encuadre
          y orden se reflejan en ambos lados y en la descarga final.
        </p>
      </div>

      <div className={styles.sheetControls}>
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
                {option.label}
              </button>
            );
          })}
        </div>
        <p className={styles.sheetCaption}>
          Página{' '}
          {SIDE_OPTIONS.find((option) => option.id === visibleSide)?.page} de 2
        </p>
      </div>

      <div className={styles.sheetRearrangeCard}>
        <div>
          <h3 className={styles.sectionTitle}>Reordenar posiciones</h3>
          <p id="sheet-rearrange-help" className={styles.sectionText}>
            Arrastra una casilla principal sobre otra o selecciona dos casillas
            para intercambiarlas. En pantalla táctil, mantén pulsada una casilla
            para arrastrarla. Las posiciones vacías también se pueden
            intercambiar y el resultado se aplica a ambos lados.
          </p>
        </div>
        <div className={styles.sheetSelection}>
          <p
            className={styles.inlineStatus}
            aria-live="polite"
            aria-atomic="true"
          >
            {arrangementNotice}
          </p>
          <div className={styles.sheetSelectionActions}>
            <button
              type="button"
              className={styles.secondaryButton}
              disabled={!selectedCharacter}
              aria-label={
                selectedCharacter && selectedDisplayName
                  ? `Abrir encuadre de ${selectedDisplayName}`
                  : 'Abrir encuadre'
              }
              onClick={() => {
                if (!selectedCharacter) {
                  return;
                }

                setActiveCharacter(selectedCharacter.id);
                setActiveView('editor');
              }}
            >
              Abrir encuadre
            </button>
            <button
              type="button"
              className={styles.secondaryButton}
              disabled={swapSourceIndex === null}
              onClick={() => cancelSelection()}
            >
              Cancelar selección
            </button>
          </div>
        </div>
      </div>

      <SheetPreview
        side={visibleSide}
        slots={slots}
        characters={characters}
        images={images}
        selectedPosition={swapSourceIndex}
        onSelectPosition={handleSelectPosition}
        onSwapPositions={handleSwapPositions}
        onCancelSelection={() => cancelSelection()}
        onDragStart={handleDragStart}
        onDragCancel={handleDragCancel}
        onToggleSide={handleToggleSide}
        includeTitleBar={includeTitleBar}
        colorGridLines={colorGridLines}
        title={sheetTitle}
      />
      <details className={styles.sheetOptions}>
        <summary className={styles.sheetOptionsSummary}>
          Opciones de la lámina
        </summary>
        <div className={styles.sheetOptionsBody}>
          <label
            className={styles.checkboxLabel}
            htmlFor="sheet-title-bar-option"
          >
            <input
              id="sheet-title-bar-option"
              type="checkbox"
              checked={includeTitleBar}
              onChange={(event) => {
                setIncludeTitleBar(event.target.checked);
                setExportStatus('idle');
              }}
              disabled={exportStatus === 'working'}
            />
            Mostrar barra de título
          </label>
          <p className={styles.fieldHint}>
            Barra vertical en la esquina superior izquierda, con el color del
            lado y el título de la lámina.
          </p>
          <label
            className={styles.checkboxLabel}
            htmlFor="sheet-color-grid-option"
          >
            <input
              id="sheet-color-grid-option"
              type="checkbox"
              checked={colorGridLines}
              onChange={(event) => {
                setColorGridLines(event.target.checked);
                setExportStatus('idle');
              }}
              disabled={exportStatus === 'working'}
            />
            Colorear líneas de la cuadrícula
          </label>
          <p className={styles.fieldHint}>
            Azul en el lado azul y rojo en el lado rojo. Si se desactiva, las
            líneas son negras como antes.
          </p>
        </div>
      </details>
      <p className={styles.fieldHint}>{PROVISIONAL_FONT_NOTE}</p>

      <div className={styles.progressCard} aria-label="Estado de la lámina">
        <p className={styles.progressValue}>
          {selectedCount} de {MAIN_SLOT_COUNT} personajes seleccionados
        </p>
        <p className={styles.sectionText}>
          La vista previa permite trabajo incompleto: las casillas sin personaje
          se muestran como marcadores vacíos y las etiquetas con problemas se
          marcan con un aviso en lugar de truncar el nombre.
        </p>
        <ul className={styles.readinessList}>
          {statusMessages.map((message) => (
            <li key={message}>{message}</li>
          ))}
        </ul>
        <div className={styles.bulkActions}>
          <button
            type="button"
            className={styles.secondaryButton}
            onClick={() => setActiveView('editor')}
          >
            Ir al Editor
          </button>
          <button
            type="button"
            className={styles.secondaryButton}
            onClick={() => setActiveView('gallery')}
          >
            Ir a Personajes
          </button>
        </div>
      </div>

      <section
        className={styles.sheetExportCard}
        aria-labelledby="sheet-export-heading"
      >
        <div>
          <h3 id="sheet-export-heading" className={styles.sectionTitle}>
            Exportar lámina final
          </h3>
          <p className={styles.sectionText}>
            Genera un PDF de dos páginas A4 horizontales con el lado azul
            primero y el lado rojo después, usando el encuadre, los nombres y el
            orden actuales. Imprime las dos páginas al 100 % (tamaño real), sin
            ajustar a la página.
          </p>
        </div>

        {!exportReady ? (
          <div className={styles.sheetExportBlockers}>
            <p className={styles.sectionText}>
              Para descargar la lámina final completa, primero resuelve lo
              siguiente:
            </p>
            <ul className={styles.readinessList}>
              {includeTitleBar && !titleFit.fits ? (
                <li>
                  <span>{titleFit.blocker}</span>{' '}
                  <button
                    type="button"
                    className={styles.secondaryButton}
                    onClick={() => titleInputRef.current?.focus()}
                  >
                    Corregir título
                  </button>
                </li>
              ) : null}
              {emptyCount > 0 ? (
                <li>
                  <span>
                    {emptyCount === 1
                      ? 'Aún falta 1 personaje por seleccionar.'
                      : `Aún faltan ${emptyCount} personajes por seleccionar.`}
                  </span>{' '}
                  <button
                    type="button"
                    className={styles.secondaryButton}
                    onClick={() => setActiveView('gallery')}
                  >
                    Añadir personajes
                  </button>
                </li>
              ) : null}
              {blockedEntries.map((entry) => {
                const blockedCharacter = characters[entry.characterId];
                const displayName = blockedCharacter
                  ? getCharacterDisplayName(blockedCharacter.name)
                  : 'Sin nombre';

                return (
                  <li key={entry.characterId}>
                    <span>
                      Posición {entry.position ?? '?'} ({displayName}):{' '}
                      {entry.blockers.join(' ')}
                    </span>{' '}
                    <button
                      type="button"
                      className={styles.secondaryButton}
                      aria-label={`Corregir a ${displayName} en el Editor`}
                      onClick={() => openEditorForCharacter(entry.characterId)}
                    >
                      Corregir en el Editor
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ) : null}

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

        <div className={styles.sheetExportOptions}>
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
          <button
            type="button"
            className={styles.primaryButton}
            onClick={() => void handleSheetDownload()}
            disabled={!exportReady || exportStatus === 'working'}
            aria-describedby="sheet-export-status"
          >
            {exportStatus === 'working'
              ? 'Generando lámina…'
              : 'Descargar lámina PDF'}
          </button>
        </div>
        <p
          id="sheet-export-status"
          className={styles.status}
          role="status"
          aria-live="polite"
        >
          {exportStatus === 'working'
            ? 'Generando la lámina PDF con las dos páginas…'
            : exportStatus === 'done'
              ? 'PDF descargado. Imprime las dos páginas en A4 horizontal a tamaño real (100 %), sin ajustar a la página.'
              : exportStatus === 'error'
                ? 'No se pudo generar el PDF. Tus cambios siguen intactos; inténtalo de nuevo.'
                : exportReady
                  ? 'Todo listo para descargar la lámina final. La página 1 es el lado azul y la página 2 el lado rojo.'
                  : !readiness.ready
                    ? 'La descarga se habilita cuando los 24 personajes están completos.'
                    : 'La descarga se habilita cuando el título de la lámina es imprimible y cabe en la barra.'}
        </p>
      </section>

      <CalibrationSection />
    </section>
  );
}
