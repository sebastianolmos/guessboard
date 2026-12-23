import { useState, type RefObject } from 'react';
import styles from '../App.module.css';
import { downloadPdf } from '../browser/downloadPdf';
import { PROVISIONAL_FONT_NOTE } from '../domain/nameFit';
import { deriveReadiness } from '../domain/readiness';
import {
  MAIN_SLOT_COUNT,
  getCharacterDisplayName,
  getSelectedCount,
} from '../domain/session';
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
  const setActiveView = useSessionStore((state) => state.setActiveView);
  const setActiveCharacter = useSessionStore(
    (state) => state.setActiveCharacter,
  );
  const swapSlots = useSessionStore((state) => state.swapSlots);
  const [swapSourceIndex, setSwapSourceIndex] = useState<number | null>(null);
  const [arrangementNotice, setArrangementNotice] = useState(
    'Ninguna posición seleccionada.',
  );
  const [includeCutMarks, setIncludeCutMarks] = useState(false);
  const [exportStatus, setExportStatus] = useState<
    'idle' | 'working' | 'done' | 'error'
  >('idle');
  const selectedCount = getSelectedCount(slots);
  const readiness = deriveReadiness(slots, characters, images);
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
    setActiveCharacter(characterId);
    setActiveView('editor');
  }

  async function handleSheetDownload() {
    if (!readiness.ready || exportStatus === 'working') {
      return;
    }

    setExportStatus('working');

    try {
      const pdfBytes = await createSheetPdf({
        slots,
        characters,
        images,
        includeCutMarks,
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
      />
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
            Ir a la Galería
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

        {!readiness.ready ? (
          <div className={styles.sheetExportBlockers}>
            <p className={styles.sectionText}>
              Para descargar la lámina final completa, primero resuelve lo
              siguiente:
            </p>
            <ul className={styles.readinessList}>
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
                    Elegir personajes en la Galería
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
            disabled={!readiness.ready || exportStatus === 'working'}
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
                : readiness.ready
                  ? 'Todo listo para descargar la lámina final. La página 1 es el lado azul y la página 2 el lado rojo.'
                  : 'La descarga se habilita cuando los 24 personajes están completos.'}
        </p>
      </section>

      <CalibrationSection />
    </section>
  );
}
