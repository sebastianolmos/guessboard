import { useRef, type RefObject } from 'react';
import styles from '../App.module.css';
import {
  getCharacterDisplayName,
  type CharacterRecord,
  type ImageRecord,
  type SelectedCharacterEntry,
} from '../domain/session';
import { ModalDialog } from './ModalDialog';

interface ReplaceCharacterDialogProps {
  extraCharacter: CharacterRecord;
  selectedEntries: readonly SelectedCharacterEntry<CharacterRecord>[];
  images: Record<string, ImageRecord>;
  returnFocusRef: RefObject<HTMLElement | null>;
  onCancel: () => void;
  onReplace: (displacedCharacterId: string) => void;
}

export function ReplaceCharacterDialog({
  extraCharacter,
  selectedEntries,
  images,
  returnFocusRef,
  onCancel,
  onReplace,
}: ReplaceCharacterDialogProps) {
  const cancelRef = useRef<HTMLButtonElement>(null);
  const extraName = getCharacterDisplayName(extraCharacter.name);

  return (
    <ModalDialog
      title="Tu lámina ya tiene 24 personajes. ¿Cuál quieres cambiar?"
      onClose={onCancel}
      initialFocusRef={cancelRef}
      returnFocusRef={returnFocusRef}
    >
      <p className={styles.dialogText}>
        Elige qué personaje sale para dejar sitio a «{extraName}». El personaje
        que salga pasará a Imágenes extra con su nombre y encuadre.
      </p>
      <ul className={styles.replaceList} aria-label="Personajes de la lámina">
        {selectedEntries.map(({ character, position }) => {
          const image = images[character.imageId];
          const displayName = getCharacterDisplayName(character.name);

          return (
            <li key={character.id}>
              <button
                type="button"
                className={styles.replaceOption}
                aria-label={`Sustituir a ${displayName} en la posición ${position}`}
                onClick={() => onReplace(character.id)}
              >
                {image ? (
                  <img
                    className={styles.replaceThumb}
                    src={image.thumbnailUrl}
                    alt=""
                  />
                ) : null}
                <span className={styles.replacePosition}>
                  Posición {position}
                </span>
                <span className={styles.replaceName}>{displayName}</span>
              </button>
            </li>
          );
        })}
      </ul>
      <div className={styles.dialogActions}>
        <button
          ref={cancelRef}
          type="button"
          className={styles.secondaryButton}
          onClick={onCancel}
        >
          Cancelar
        </button>
      </div>
    </ModalDialog>
  );
}
