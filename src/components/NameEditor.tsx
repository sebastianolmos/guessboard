import { useEffect, useId, useRef } from 'react';
import styles from '../App.module.css';
import { getInlineNameIssue, type NameFit } from '../domain/nameFit';
import type { CharacterRecord } from '../domain/session';
import { useSessionStore } from '../session/sessionContext';
import { Icon } from './Icon';

interface NameEditorProps {
  character: CharacterRecord;
  nameFit: NameFit;
}

export function NameEditor({ character, nameFit }: NameEditorProps) {
  const setCharacterName = useSessionStore((state) => state.setCharacterName);
  const editorFocusRequest = useSessionStore(
    (state) => state.editorFocusRequest,
  );
  const clearEditorFocusRequest = useSessionStore(
    (state) => state.clearEditorFocusRequest,
  );
  const inputId = useId();
  const helpId = useId();
  const errorId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const issue = getInlineNameIssue(nameFit);
  const describedBy = issue ? `${errorId} ${helpId}` : helpId;

  useEffect(() => {
    if (
      editorFocusRequest?.characterId !== character.id ||
      editorFocusRequest.field !== 'name'
    ) {
      return;
    }

    inputRef.current?.focus();
    clearEditorFocusRequest();
  }, [character.id, clearEditorFocusRequest, editorFocusRequest]);

  return (
    <div className={styles.nameEditor}>
      <div className={styles.nameField}>
        <label htmlFor={inputId} className={styles.fieldLabel}>
          Nombre
        </label>
        <div className={styles.nameInputWrap}>
          <input
            ref={inputRef}
            id={inputId}
            type="text"
            className={styles.textInput}
            value={character.name}
            autoComplete="off"
            spellCheck={false}
            aria-label="Nombre completo"
            aria-invalid={!nameFit.ready}
            aria-describedby={describedBy}
            onChange={(event) =>
              setCharacterName(character.id, event.currentTarget.value)
            }
          />
          <span className={styles.nameInputIcon} aria-hidden="true">
            <Icon name="pencil" size={16} />
          </span>
        </div>
        <p id={helpId} className={styles.visuallyHidden}>
          Se usa en Tablero y Tarjeta secreta.
        </p>
        {issue ? (
          <p id={errorId} className={styles.fieldError} role="alert">
            {issue}
          </p>
        ) : null}
      </div>
    </div>
  );
}
