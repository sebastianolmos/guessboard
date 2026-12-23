import { useId, useRef, useState, type ChangeEvent } from 'react';
import styles from '../App.module.css';
import { downloadBlob } from '../browser/downloadFile';
import {
  getProjectArchiveErrorMessage,
  getProjectArchiveFilename,
  type ProjectArchiveErrorCode,
} from '../domain/projectManifest';
import { useSessionStore } from '../session/sessionContext';

export function ProjectArchivePanel() {
  const nameInputId = useId();
  const hasWork = useSessionStore(
    (state) =>
      Object.keys(state.images).length > 0 ||
      Object.keys(state.characters).length > 0,
  );
  const exportProject = useSessionStore((state) => state.exportProject);
  const openProject = useSessionStore((state) => state.openProject);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [projectName, setProjectName] = useState('guessboard');
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isOpening, setIsOpening] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<ProjectArchiveErrorCode | null>(
    null,
  );
  const isBusy = isSaving || isOpening;
  const outputFilename = getProjectArchiveFilename(projectName);
  const errorMessage = errorCode
    ? getProjectArchiveErrorMessage(errorCode)
    : null;

  async function handleSave() {
    if (!hasWork || isBusy) {
      return;
    }

    setIsSaving(true);
    setNotice(null);
    setErrorCode(null);

    try {
      const result = await exportProject(projectName);

      if (result.ok) {
        try {
          downloadBlob(result.blob, result.fileName);
          setProjectName(result.projectName);
          setNotice(`Proyecto guardado como «${result.fileName}».`);
        } catch {
          setErrorCode('write-failed');
        }
      } else if (result.error !== 'cancelled') {
        setErrorCode(result.error);
      }
    } finally {
      setIsSaving(false);
    }
  }

  async function openSelectedFile(file: File) {
    setIsOpening(true);
    setNotice(null);
    setErrorCode(null);

    try {
      const result = await openProject(file);
      setPendingFile(null);

      if (result.ok) {
        setProjectName(result.projectName);
        setNotice(`Proyecto «${result.projectName}» abierto.`);
      } else if (result.error !== 'cancelled') {
        setErrorCode(result.error);
      }
    } finally {
      setIsOpening(false);
    }
  }

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';

    if (!file || isBusy) {
      return;
    }

    if (hasWork) {
      setPendingFile(file);
      setNotice(null);
      setErrorCode(null);
      return;
    }

    void openSelectedFile(file);
  }

  function handleCancelPending() {
    setPendingFile(null);
    setNotice(
      'Apertura de proyecto cancelada. La sesión actual no ha cambiado.',
    );
    setErrorCode(null);
  }

  return (
    <section
      className={styles.projectPanel}
      aria-labelledby="project-panel-title"
    >
      <div>
        <h2 id="project-panel-title" className={styles.sectionTitle}>
          Proyecto local
        </h2>
        <p className={styles.sectionText}>
          Guarda el trabajo como archivo <code>.guessboard</code> y vuelve a
          abrirlo cuando quieras en este o en otro dispositivo. El archivo se
          queda en tu equipo e incluye todas las imágenes, también las no
          seleccionadas.
        </p>
      </div>

      <div className={styles.projectFields}>
        <div className={styles.projectField}>
          <label className={styles.fieldLabel} htmlFor={nameInputId}>
            Nombre del proyecto
          </label>
          <input
            id={nameInputId}
            className={styles.textInput}
            type="text"
            value={projectName}
            onChange={(event) => setProjectName(event.target.value)}
            disabled={isBusy}
          />
          <p className={styles.fieldHint}>
            Se guardará como <strong>{outputFilename}</strong>.
          </p>
        </div>

        <button
          type="button"
          className={styles.primaryButton}
          onClick={() => void handleSave()}
          disabled={!hasWork || isBusy}
        >
          {isSaving ? 'Guardando…' : 'Guardar proyecto'}
        </button>

        <button
          type="button"
          className={styles.secondaryButton}
          onClick={() => fileInputRef.current?.click()}
          disabled={isBusy}
        >
          {isOpening ? 'Abriendo…' : 'Abrir proyecto'}
        </button>

        <input
          ref={fileInputRef}
          className={styles.visuallyHidden}
          type="file"
          accept=".guessboard,application/zip"
          aria-label="Elegir archivo de proyecto"
          onChange={handleFileChange}
          disabled={isBusy}
        />
      </div>

      {pendingFile ? (
        <div
          className={styles.projectConfirm}
          role="group"
          aria-label="Confirmar apertura de proyecto"
        >
          <p className={styles.sectionText}>
            Se reemplazará la sesión actual por «{pendingFile.name}». Si el
            archivo no es válido, tu trabajo actual se conservará.
          </p>
          <div className={styles.projectActions}>
            <button
              type="button"
              className={styles.secondaryButton}
              onClick={handleCancelPending}
              disabled={isOpening}
            >
              Cancelar
            </button>
            <button
              type="button"
              className={styles.primaryButton}
              onClick={() => void openSelectedFile(pendingFile)}
              disabled={isOpening}
            >
              {isOpening ? 'Abriendo…' : 'Abrir y reemplazar'}
            </button>
          </div>
        </div>
      ) : null}

      {errorMessage ? (
        <p className={styles.sessionDraftError} role="alert">
          {errorMessage}
        </p>
      ) : null}

      {notice ? (
        <p
          className={styles.projectNotice}
          aria-live="polite"
          aria-atomic="true"
        >
          {notice}
        </p>
      ) : null}
    </section>
  );
}
