import {
  forwardRef,
  useEffect,
  useId,
  useImperativeHandle,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent,
} from 'react';
import styles from '../App.module.css';
import { downloadBlob } from '../browser/downloadFile';
import {
  DEFAULT_PROJECT_NAME,
  getProjectArchiveErrorMessage,
  getProjectArchiveFilename,
  type ProjectArchiveErrorCode,
} from '../domain/projectManifest';
import { useSessionStore } from '../session/sessionContext';
import { ConfirmNewSessionDialog } from './ConfirmNewSessionDialog';
import { Icon } from './Icon';
import { ModalDialog } from './ModalDialog';

export interface ProjectArchiveHandle {
  openSaveDialog: () => void;
}

type ProjectDialog =
  | { kind: 'save'; errorCode: ProjectArchiveErrorCode | null }
  | { kind: 'help' }
  | {
      kind: 'confirm-open';
      file: File;
      errorCode: ProjectArchiveErrorCode | null;
    }
  | { kind: 'confirm-new-session' };

interface ProjectNotice {
  kind: 'status' | 'error';
  text: string;
}

interface ProjectArchivePanelProps {
  children?: never;
}

export const ProjectArchivePanel = forwardRef<
  ProjectArchiveHandle,
  ProjectArchivePanelProps
>(function ProjectArchivePanel(_props, ref) {
  const nameInputId = useId();
  const menuId = useId();
  const noWorkHintId = useId();
  const hasWork = useSessionStore(
    (state) =>
      Object.keys(state.images).length > 0 ||
      Object.keys(state.characters).length > 0,
  );
  const exportProject = useSessionStore((state) => state.exportProject);
  const openProject = useSessionStore((state) => state.openProject);
  const discardDraft = useSessionStore((state) => state.discardDraft);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const menuWrapRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const focusFirstMenuItemRef = useRef(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [dialog, setDialog] = useState<ProjectDialog | null>(null);
  const [projectName, setProjectName] = useState(DEFAULT_PROJECT_NAME);
  const [nameInput, setNameInput] = useState(DEFAULT_PROJECT_NAME);
  const [isSaving, setIsSaving] = useState(false);
  const [isOpening, setIsOpening] = useState(false);
  const [notice, setNotice] = useState<ProjectNotice | null>(null);
  const [focusHeadingRequest, setFocusHeadingRequest] = useState(0);
  const isBusy = isSaving || isOpening;
  const outputFilename = getProjectArchiveFilename(nameInput);

  useEffect(() => {
    if (focusHeadingRequest === 0) {
      return;
    }

    const heading = document.querySelector<HTMLElement>(
      '#gallery-heading, #editor-heading, #sheet-heading',
    );
    heading?.focus();
  }, [focusHeadingRequest]);

  useEffect(() => {
    if (!menuOpen) {
      return undefined;
    }

    if (focusFirstMenuItemRef.current) {
      focusFirstMenuItemRef.current = false;
      const firstItem = menuRef.current?.querySelector<HTMLButtonElement>(
        '[role="menuitem"]:not(:disabled)',
      );
      firstItem?.focus();
    }

    function handlePointerDown(event: PointerEvent) {
      if (
        event.target instanceof Node &&
        !menuWrapRef.current?.contains(event.target)
      ) {
        setMenuOpen(false);
      }
    }

    document.addEventListener('pointerdown', handlePointerDown);

    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
    };
  }, [menuOpen]);

  function openSaveDialog() {
    if (!hasWork || isBusy) {
      return;
    }

    setMenuOpen(false);
    setNotice(null);
    setNameInput(projectName);
    setDialog({ kind: 'save', errorCode: null });
  }

  useImperativeHandle(ref, () => ({ openSaveDialog }));

  function requestNewSession() {
    if (isBusy) {
      return;
    }

    setMenuOpen(false);
    setNotice(null);

    if (!hasWork) {
      void discardDraft();
      setFocusHeadingRequest((request) => request + 1);
      return;
    }

    setDialog({ kind: 'confirm-new-session' });
  }

  function requestOpenProject() {
    if (isBusy) {
      return;
    }

    setMenuOpen(false);
    setNotice(null);
    triggerRef.current?.focus();
    fileInputRef.current?.click();
  }

  function openHelpDialog() {
    setMenuOpen(false);
    setNotice(null);
    setDialog({ kind: 'help' });
  }

  async function handleSave() {
    if (!hasWork || isBusy) {
      return;
    }

    setIsSaving(true);
    setNotice(null);
    setDialog((current) =>
      current?.kind === 'save' ? { ...current, errorCode: null } : current,
    );

    try {
      const result = await exportProject(nameInput);

      if (result.ok) {
        try {
          downloadBlob(result.blob, result.fileName);
          setProjectName(result.projectName);
          setDialog(null);
          setNotice({
            kind: 'status',
            text: `Proyecto guardado como «${result.fileName}».`,
          });
        } catch {
          setDialog((current) =>
            current?.kind === 'save'
              ? { ...current, errorCode: 'write-failed' }
              : current,
          );
        }
      } else if (result.error !== 'cancelled') {
        setDialog((current) =>
          current?.kind === 'save'
            ? { ...current, errorCode: result.error }
            : current,
        );
      }
    } finally {
      setIsSaving(false);
    }
  }

  async function openSelectedFile(file: File, fromDialog: boolean) {
    setIsOpening(true);
    setNotice(null);

    if (fromDialog) {
      setDialog((current) =>
        current?.kind === 'confirm-open'
          ? { ...current, errorCode: null }
          : current,
      );
    }

    try {
      const result = await openProject(file);

      if (result.ok) {
        setProjectName(result.projectName);
        setDialog(null);
        setNotice({
          kind: 'status',
          text: `Proyecto «${result.projectName}» abierto.`,
        });
        setFocusHeadingRequest((request) => request + 1);
      } else if (result.error !== 'cancelled') {
        if (fromDialog) {
          setDialog((current) =>
            current?.kind === 'confirm-open'
              ? { ...current, errorCode: result.error }
              : current,
          );
        } else {
          setNotice({
            kind: 'error',
            text: getProjectArchiveErrorMessage(result.error),
          });
        }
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

    setNotice(null);

    if (hasWork) {
      setDialog({ kind: 'confirm-open', file, errorCode: null });
      return;
    }

    void openSelectedFile(file, false);
  }

  function handleCancelOpenConfirm() {
    if (isBusy) {
      return;
    }

    setDialog(null);
    setNotice({
      kind: 'status',
      text: 'Apertura de proyecto cancelada. La sesión actual no ha cambiado.',
    });
  }

  function getEnabledMenuItems(): HTMLButtonElement[] {
    return Array.from(
      menuRef.current?.querySelectorAll<HTMLButtonElement>(
        '[role="menuitem"]:not(:disabled)',
      ) ?? [],
    );
  }

  function focusMenuItem(direction: 1 | -1) {
    const items = getEnabledMenuItems();

    if (items.length === 0) {
      return;
    }

    const currentIndex = items.indexOf(
      document.activeElement as HTMLButtonElement,
    );
    const nextIndex =
      currentIndex === -1
        ? direction === 1
          ? 0
          : items.length - 1
        : (currentIndex + direction + items.length) % items.length;
    items[nextIndex]?.focus();
  }

  function handleTriggerKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();

      if (!menuOpen) {
        focusFirstMenuItemRef.current = true;
        setMenuOpen(true);
      } else {
        focusMenuItem(event.key === 'ArrowDown' ? 1 : -1);
      }
      return;
    }

    if (event.key === 'Escape' && menuOpen) {
      event.preventDefault();
      setMenuOpen(false);
    }
  }

  function handleMenuKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      setMenuOpen(false);
      triggerRef.current?.focus();
      return;
    }

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      focusMenuItem(1);
      return;
    }

    if (event.key === 'ArrowUp') {
      event.preventDefault();
      focusMenuItem(-1);
      return;
    }

    if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault();
      const items = getEnabledMenuItems();
      const target = event.key === 'Home' ? items[0] : items[items.length - 1];
      target?.focus();
      return;
    }

    if (event.key === 'Tab') {
      setMenuOpen(false);
    }
  }

  return (
    <div className={styles.projectMenuWrap} ref={menuWrapRef}>
      <button
        ref={triggerRef}
        type="button"
        className={styles.projectTrigger}
        aria-haspopup="menu"
        aria-expanded={menuOpen}
        aria-controls={menuId}
        onClick={() => {
          if (menuOpen) {
            setMenuOpen(false);
          } else {
            focusFirstMenuItemRef.current = true;
            setMenuOpen(true);
          }
        }}
        onKeyDown={handleTriggerKeyDown}
      >
        <Icon name="folder" size={20} />
        <span>Proyecto</span>
        <Icon
          name="chevronDown"
          size={16}
          className={menuOpen ? styles.projectTriggerChevronOpen : undefined}
        />
      </button>

      {menuOpen ? (
        <div
          ref={menuRef}
          id={menuId}
          className={styles.projectMenu}
          role="menu"
          aria-label="Proyecto"
          onKeyDown={handleMenuKeyDown}
        >
          <button
            type="button"
            role="menuitem"
            className={styles.projectMenuItem}
            onClick={requestNewSession}
          >
            <Icon name="plus" size={20} />
            <span>Nueva lámina</span>
          </button>
          <button
            type="button"
            role="menuitem"
            className={styles.projectMenuItem}
            onClick={requestOpenProject}
            disabled={isBusy}
          >
            <Icon name="folder" size={20} />
            <span>Abrir proyecto</span>
          </button>
          <button
            type="button"
            role="menuitem"
            className={styles.projectMenuItem}
            onClick={openSaveDialog}
            disabled={!hasWork || isBusy}
            aria-describedby={!hasWork ? noWorkHintId : undefined}
          >
            <Icon name="download" size={20} />
            <span>Guardar proyecto</span>
          </button>
          {!hasWork ? (
            <p id={noWorkHintId} className={styles.projectMenuHint}>
              Añade alguna imagen para guardar un proyecto.
            </p>
          ) : null}
          <button
            type="button"
            role="menuitem"
            className={styles.projectMenuItem}
            onClick={openHelpDialog}
          >
            <Icon name="help" size={20} />
            <span>Ayuda</span>
          </button>
          <p className={styles.projectMenuNote}>
            Puedes continuar en este navegador. Guarda una copia del proyecto
            para conservarlo.
          </p>
        </div>
      ) : null}

      <input
        ref={fileInputRef}
        className={styles.visuallyHidden}
        type="file"
        accept=".guessboard,application/zip"
        aria-label="Elegir archivo de proyecto"
        tabIndex={-1}
        onChange={handleFileChange}
        disabled={isBusy}
      />

      {dialog?.kind === 'save' ? (
        <ModalDialog
          title="Guardar proyecto"
          onClose={() => {
            if (!isSaving) {
              setDialog(null);
            }
          }}
          initialFocusRef={nameInputRef}
          returnFocusRef={triggerRef}
          dismissible={!isSaving}
        >
          <form
            className={styles.dialogForm}
            onSubmit={(event) => {
              event.preventDefault();
              void handleSave();
            }}
          >
            <p className={styles.dialogText}>
              El archivo incluye todas las imágenes, también las no
              seleccionadas, y se queda en tu equipo.
            </p>
            <div className={styles.dialogField}>
              <label className={styles.fieldLabel} htmlFor={nameInputId}>
                Nombre del proyecto
              </label>
              <input
                ref={nameInputRef}
                id={nameInputId}
                className={styles.textInput}
                type="text"
                value={nameInput}
                onChange={(event) => setNameInput(event.target.value)}
                disabled={isSaving}
              />
              <p className={styles.fieldHint}>
                Se guardará como <strong>{outputFilename}</strong>.
              </p>
            </div>
            {dialog.errorCode ? (
              <p className={styles.dialogError} role="alert">
                {getProjectArchiveErrorMessage(dialog.errorCode)}
              </p>
            ) : null}
            <div className={styles.dialogActions}>
              <button
                type="button"
                className={styles.secondaryButton}
                onClick={() => setDialog(null)}
                disabled={isSaving}
              >
                Cancelar
              </button>
              <button
                type="submit"
                className={styles.primaryButton}
                disabled={!hasWork || isSaving}
              >
                {isSaving ? 'Guardando…' : 'Guardar proyecto'}
              </button>
            </div>
          </form>
        </ModalDialog>
      ) : null}

      {dialog?.kind === 'confirm-open' ? (
        <ModalDialog
          title="Confirmar apertura de proyecto"
          role="alertdialog"
          onClose={handleCancelOpenConfirm}
          returnFocusRef={triggerRef}
          dismissible={!isOpening}
        >
          <p className={styles.dialogText}>
            Se reemplazará la sesión actual por «{dialog.file.name}». Si el
            archivo no es válido, tu trabajo actual se conservará.
          </p>
          {dialog.errorCode ? (
            <p className={styles.dialogError} role="alert">
              {getProjectArchiveErrorMessage(dialog.errorCode)}
            </p>
          ) : null}
          <div className={styles.dialogActions}>
            <button
              type="button"
              className={styles.secondaryButton}
              onClick={handleCancelOpenConfirm}
              disabled={isOpening}
            >
              Cancelar
            </button>
            <button
              type="button"
              className={styles.primaryButton}
              onClick={() => void openSelectedFile(dialog.file, true)}
              disabled={isOpening}
            >
              {isOpening ? 'Abriendo…' : 'Abrir y reemplazar'}
            </button>
          </div>
        </ModalDialog>
      ) : null}

      {dialog?.kind === 'confirm-new-session' ? (
        <ConfirmNewSessionDialog
          returnFocusRef={triggerRef}
          onClose={(discarded) => {
            setDialog(null);

            if (discarded) {
              setFocusHeadingRequest((request) => request + 1);
            }
          }}
        />
      ) : null}

      {dialog?.kind === 'help' ? (
        <ModalDialog
          title="Ayuda"
          onClose={() => setDialog(null)}
          returnFocusRef={triggerRef}
        >
          <div className={styles.helpBody}>
            <section className={styles.helpSection}>
              <h3 className={styles.helpHeading}>Añadir personajes</h3>
              <p className={styles.dialogText}>
                Pega una imagen con Ctrl + V, arrástrala o elige archivos JPEG,
                PNG, WebP, AVIF, GIF o BMP. Cada imagen nueva ocupa la primera
                posición libre hasta 24; las que sobren quedan como imágenes
                extra.
              </p>
            </section>
            <section className={styles.helpSection}>
              <h3 className={styles.helpHeading}>Editar y ordenar</h3>
              <p className={styles.dialogText}>
                Cambia nombres y encuadres en Editar y revisa ambas caras de la
                lámina en Lámina. Los nombres que no caben muestran un aviso
                junto al campo.
              </p>
            </section>
            <section className={styles.helpSection}>
              <h3 className={styles.helpHeading}>Guardar y recuperar</h3>
              <p className={styles.dialogText}>
                El borrador temporal vive en este navegador. Guarda un proyecto
                para descargar un archivo .guessboard con todas las imágenes,
                también las no seleccionadas, y abrirlo cuando quieras. Los
                proyectos Sin tema mantienen el formato versión 1 compatible;
                los proyectos con tema se guardan como versión 2 y las versiones
                anteriores de GuessBoard no pueden abrirlos.
              </p>
            </section>
            <section className={styles.helpSection}>
              <h3 className={styles.helpHeading}>Imprimir</h3>
              <p className={styles.dialogText}>
                Descarga la lámina final e imprime las dos páginas A4
                horizontales al 100 %, sin ajustar a la página. Comprueba la
                escala con la página de calibración.
              </p>
            </section>
          </div>
          <div className={styles.dialogActions}>
            <button
              type="button"
              className={styles.primaryButton}
              onClick={() => setDialog(null)}
            >
              Cerrar
            </button>
          </div>
        </ModalDialog>
      ) : null}

      {notice ? (
        <div className={styles.toastRegion}>
          <div
            className={`${styles.toast} ${
              notice.kind === 'error' ? styles.toastError : styles.toastSuccess
            }`}
            role={notice.kind === 'error' ? 'alert' : 'status'}
            aria-live={notice.kind === 'error' ? undefined : 'polite'}
            aria-atomic="true"
          >
            <Icon
              name={notice.kind === 'error' ? 'alert' : 'checkCircle'}
              size={20}
            />
            <span>{notice.text}</span>
            <button
              type="button"
              className={styles.toastDismiss}
              aria-label="Cerrar aviso"
              onClick={() => setNotice(null)}
            >
              <Icon name="close" size={16} />
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
});
