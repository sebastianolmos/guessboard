import {
  useEffect,
  useId,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
} from 'react';
import { createPortal } from 'react-dom';
import styles from '../App.module.css';
import { Icon } from './Icon';

interface CharacterActionsMenuProps {
  characterId: string;
  displayName: string;
  isSelected: boolean;
  canAddToBoard: boolean;
  isReplacementPending: boolean;
  onEdit: () => void;
  onReplaceImage: () => void;
  onRemoveFromBoard: () => void;
  onAddToBoard: () => void;
  onReplaceAtCapacity: (trigger: HTMLButtonElement) => void;
  onDelete: (trigger: HTMLButtonElement) => void;
}

const MENU_WIDTH = 232;
const MENU_ESTIMATED_HEIGHT = 208;

/**
 * Accessible ellipsis actions menu anchored to a card trigger. The popup is
 * rendered in a portal so it is never clipped by the card tile or the
 * scrollable extras collection.
 */
export function CharacterActionsMenu({
  characterId,
  displayName,
  isSelected,
  canAddToBoard,
  isReplacementPending,
  onEdit,
  onReplaceImage,
  onRemoveFromBoard,
  onAddToBoard,
  onReplaceAtCapacity,
  onDelete,
}: CharacterActionsMenuProps) {
  const menuId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const focusOnOpenRef = useRef<'first' | 'last'>('first');
  const [isOpen, setIsOpen] = useState(false);
  const [menuStyle, setMenuStyle] = useState<CSSProperties>({});
  const triggerId = `menu-${characterId}`;

  function getEnabledItems(): HTMLButtonElement[] {
    return Array.from(
      menuRef.current?.querySelectorAll<HTMLButtonElement>(
        '[role="menuitem"]:not(:disabled)',
      ) ?? [],
    );
  }

  function openMenu(focusTarget: 'first' | 'last') {
    const trigger = triggerRef.current;

    if (trigger) {
      const rect = trigger.getBoundingClientRect();
      const left = Math.max(
        8,
        Math.min(rect.right - MENU_WIDTH, window.innerWidth - MENU_WIDTH - 8),
      );
      const top =
        rect.bottom + 4 + MENU_ESTIMATED_HEIGHT > window.innerHeight
          ? Math.max(8, rect.top - MENU_ESTIMATED_HEIGHT - 4)
          : rect.bottom + 4;
      setMenuStyle({ top, left, width: MENU_WIDTH });
    }

    focusOnOpenRef.current = focusTarget;
    setIsOpen(true);
  }

  function closeMenu(returnFocus: boolean) {
    setIsOpen(false);

    if (returnFocus) {
      triggerRef.current?.focus();
    }
  }

  useEffect(() => {
    if (!isOpen) {
      return undefined;
    }

    const items = getEnabledItems();
    const target =
      focusOnOpenRef.current === 'last' ? items[items.length - 1] : items[0];
    target?.focus();

    function handlePointerDown(event: PointerEvent) {
      if (
        event.target instanceof Node &&
        (menuRef.current?.contains(event.target) ||
          triggerRef.current?.contains(event.target))
      ) {
        return;
      }

      setIsOpen(false);
    }

    function handleViewportChange() {
      setIsOpen(false);
    }

    document.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('resize', handleViewportChange);
    window.addEventListener('scroll', handleViewportChange, true);

    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('resize', handleViewportChange);
      window.removeEventListener('scroll', handleViewportChange, true);
    };
  }, [isOpen]);

  function focusMenuItem(direction: 1 | -1) {
    const items = getEnabledItems();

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

      if (!isOpen) {
        openMenu(event.key === 'ArrowDown' ? 'first' : 'last');
      } else {
        focusMenuItem(event.key === 'ArrowDown' ? 1 : -1);
      }
      return;
    }

    if (event.key === 'Escape' && isOpen) {
      event.preventDefault();
      closeMenu(true);
    }
  }

  function handleMenuKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      closeMenu(true);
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
      const items = getEnabledItems();
      const target = event.key === 'Home' ? items[0] : items[items.length - 1];
      target?.focus();
      return;
    }

    if (event.key === 'Tab') {
      setIsOpen(false);
    }
  }

  function runAction(action: () => void) {
    const trigger = triggerRef.current;
    setIsOpen(false);
    trigger?.focus();
    action();
  }

  return (
    <div className={styles.cardMenuWrap}>
      <button
        ref={triggerRef}
        id={triggerId}
        type="button"
        className={styles.cardMenuTrigger}
        aria-label={`Acciones de ${displayName}`}
        aria-haspopup="menu"
        aria-expanded={isOpen}
        aria-controls={menuId}
        onClick={() => {
          if (isOpen) {
            closeMenu(false);
          } else {
            openMenu('first');
          }
        }}
        onKeyDown={handleTriggerKeyDown}
      >
        <Icon name="ellipsis" size={20} />
      </button>
      {isOpen
        ? createPortal(
            <div
              ref={menuRef}
              id={menuId}
              className={`${styles.projectMenu} ${styles.cardMenu}`}
              style={menuStyle}
              role="menu"
              aria-label={`Acciones de ${displayName}`}
              onKeyDown={handleMenuKeyDown}
            >
              <button
                type="button"
                role="menuitem"
                className={styles.projectMenuItem}
                onClick={() => runAction(onEdit)}
              >
                <Icon name="pencil" size={20} />
                <span>Editar personaje</span>
              </button>
              <button
                type="button"
                role="menuitem"
                className={styles.projectMenuItem}
                disabled={isReplacementPending}
                onClick={() => runAction(onReplaceImage)}
              >
                <Icon name="photo" size={20} />
                <span>Cambiar imagen</span>
              </button>
              {isSelected ? (
                <button
                  type="button"
                  role="menuitem"
                  className={styles.projectMenuItem}
                  onClick={() => runAction(onRemoveFromBoard)}
                >
                  <Icon name="arrowLeft" size={20} />
                  <span>Quitar de la lámina</span>
                </button>
              ) : canAddToBoard ? (
                <button
                  type="button"
                  role="menuitem"
                  className={styles.projectMenuItem}
                  onClick={() => runAction(onAddToBoard)}
                >
                  <Icon name="plus" size={20} />
                  <span>Añadir a la lámina</span>
                </button>
              ) : (
                <button
                  type="button"
                  role="menuitem"
                  className={styles.projectMenuItem}
                  onClick={() =>
                    runAction(() => {
                      if (triggerRef.current) {
                        onReplaceAtCapacity(triggerRef.current);
                      }
                    })
                  }
                >
                  <Icon name="retry" size={20} />
                  <span>Cambiar en la lámina</span>
                </button>
              )}
              <button
                type="button"
                role="menuitem"
                className={`${styles.projectMenuItem} ${styles.menuItemDanger}`}
                onClick={() =>
                  runAction(() => {
                    if (triggerRef.current) {
                      onDelete(triggerRef.current);
                    }
                  })
                }
              >
                <Icon name="close" size={20} />
                <span>Eliminar de la biblioteca</span>
              </button>
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
