import { useState, type RefObject } from 'react';
import styles from '../App.module.css';
import { PROVISIONAL_FONT_NOTE } from '../domain/nameFit';
import { deriveReadiness } from '../domain/readiness';
import {
  MAIN_SLOT_COUNT,
  getCharacterDisplayName,
  getSelectedCount,
} from '../domain/session';
import type { SheetSide } from '../domain/template';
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
  const selectedCount = getSelectedCount(slots);
  const readiness = deriveReadiness(slots, characters, images);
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
          y orden se reflejan en ambos lados. La descarga de la lámina final
          llegará en el próximo incremento.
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

      <CalibrationSection />
    </section>
  );
}
