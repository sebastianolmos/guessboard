import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
} from 'react';
import styles from '../App.module.css';
import { evaluateNameFit, getInlineNameIssue } from '../domain/nameFit';
import {
  getCharacterDisplayName,
  type CharacterRecord,
} from '../domain/session';
import { getSheetThemeNameFont } from '../domain/sheetTheme';
import { useSessionStore } from '../session/sessionContext';
import { Icon } from './Icon';

interface CharacterNameFieldProps {
  character: CharacterRecord;
  headingId: string;
}

/**
 * Inline card name editing: clicking the name or pencil edits locally;
 * Enter or blur commits, Escape restores the previous stored name. Invalid
 * committed names stay editable and visible as an issue beside the field.
 */
export function CharacterNameField({
  character,
  headingId,
}: CharacterNameFieldProps) {
  const setCharacterName = useSessionStore((state) => state.setCharacterName);
  const theme = useSessionStore((state) => state.theme);
  const [isEditing, setIsEditing] = useState(false);
  const [draft, setDraft] = useState(character.name);
  const inputRef = useRef<HTMLInputElement>(null);
  const editingRef = useRef(false);
  const returnFocusRef = useRef(false);
  const displayName = getCharacterDisplayName(character.name);
  const fit = evaluateNameFit(
    isEditing ? draft : character.name,
    undefined,
    getSheetThemeNameFont(theme),
  );
  const issue = getInlineNameIssue(fit);
  const editTriggerId = `name-edit-${character.id}`;
  const editHintId = `name-edit-hint-${character.id}`;
  const actionHintId = `name-action-hint-${character.id}`;
  const errorId = `name-error-${character.id}`;

  useEffect(() => {
    if (isEditing) {
      editingRef.current = true;
      inputRef.current?.focus();
      inputRef.current?.select();
      return;
    }

    editingRef.current = false;

    if (returnFocusRef.current) {
      returnFocusRef.current = false;
      document.getElementById(editTriggerId)?.focus();
    }
  }, [editTriggerId, isEditing]);

  function startEditing() {
    setDraft(character.name);
    returnFocusRef.current = false;
    setIsEditing(true);
  }

  function commit(returnFocus: boolean) {
    if (!editingRef.current) {
      return;
    }

    editingRef.current = false;
    setCharacterName(character.id, draft);
    setIsEditing(false);

    if (returnFocus) {
      returnFocusRef.current = true;
    }
  }

  function cancel() {
    if (!editingRef.current) {
      return;
    }

    editingRef.current = false;
    setDraft(character.name);
    returnFocusRef.current = true;
    setIsEditing(false);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Enter') {
      event.preventDefault();
      commit(true);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      cancel();
    }
  }

  function handleSaveClick(event: MouseEvent<HTMLButtonElement>) {
    event.preventDefault();
    commit(true);
  }

  if (isEditing) {
    return (
      <div className={styles.nameFieldInline}>
        <h4 id={headingId} className={styles.visuallyHidden}>
          {displayName}
        </h4>
        <div className={styles.inlineNameEditor}>
          <input
            ref={inputRef}
            id={editTriggerId}
            type="text"
            className={styles.inlineNameInput}
            value={draft}
            aria-label={`Nombre de ${displayName}`}
            aria-invalid={!fit.ready}
            aria-describedby={issue ? `${errorId} ${editHintId}` : editHintId}
            autoComplete="off"
            spellCheck={false}
            onChange={(event) => setDraft(event.currentTarget.value)}
            onKeyDown={handleKeyDown}
            onBlur={() => commit(false)}
          />
          <button
            type="button"
            className={styles.inlineNameSave}
            aria-label="Guardar nombre"
            onMouseDown={(event) => event.preventDefault()}
            onClick={handleSaveClick}
          >
            <Icon name="check" size={16} />
          </button>
        </div>
        <span id={editHintId} className={styles.visuallyHidden}>
          Pulsa Enter para guardar o Escape para cancelar.
        </span>
        {issue ? (
          <p id={errorId} className={styles.inlineNameError}>
            {issue}
          </p>
        ) : null}
      </div>
    );
  }

  return (
    <div className={styles.nameFieldInline}>
      <h4 id={headingId} className={styles.cardNameHeading}>
        <button
          type="button"
          id={editTriggerId}
          className={styles.nameEditTrigger}
          aria-describedby={actionHintId}
          onClick={startEditing}
        >
          <span className={styles.cardNameText}>{displayName}</span>
          <Icon name="pencil" size={16} />
        </button>
      </h4>
      <span id={actionHintId} className={styles.visuallyHidden}>
        Editar nombre
      </span>
      {issue ? (
        <p id={errorId} className={styles.inlineNameError}>
          {issue}
        </p>
      ) : null}
    </div>
  );
}
