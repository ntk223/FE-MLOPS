import { useEffect, useId, useRef } from 'react';
import type { KeyboardEvent, ReactElement, ReactNode } from 'react';
import { Icon } from './Icon';
import styles from './Dialog.module.css';
import ui from './ui.module.css';

/** Index of the control that Tab / Shift+Tab moves to, wrapping inside the dialog. */
export function nextFocusIndex(current: number, total: number, backwards: boolean): number {
  if (total === 0) return -1;
  if (current < 0) return backwards ? total - 1 : 0;
  return (current + (backwards ? -1 : 1) + total) % total;
}

const FOCUSABLE = 'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href]';

/** Modal dialog: Escape, the close button and the backdrop close it; focus stays inside and returns to the opener. */
export function Dialog({
  title,
  busy = false,
  onClose,
  children,
}: {
  title: string;
  busy?: boolean;
  onClose: () => void;
  children: ReactNode;
}): ReactElement {
  const titleId = useId();
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const first =
      box.current?.querySelector<HTMLElement>('input:not([disabled]), select:not([disabled]), textarea:not([disabled])') ??
      box.current?.querySelector<HTMLElement>(FOCUSABLE);
    first?.focus();
    return () => opener?.focus();
  }, []);
  // Disabling the pressed button drops focus to the page, where Escape and Tab would no longer be caught.
  useEffect(() => {
    if (box.current && !box.current.contains(document.activeElement)) box.current.focus();
  }, [busy]);
  function onKeyDown(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      if (!busy) onClose();
      return;
    }
    if (event.key !== 'Tab' || !box.current) return;
    const controls = Array.from(box.current.querySelectorAll<HTMLElement>(FOCUSABLE));
    const next = nextFocusIndex(controls.indexOf(document.activeElement as HTMLElement), controls.length, event.shiftKey);
    if (next < 0) return;
    event.preventDefault();
    controls[next].focus();
  }
  return (
    <div
      className={styles.overlay}
      onKeyDown={onKeyDown}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <div ref={box} tabIndex={-1} className={styles.dialog} role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <header className={styles.header}>
          <h2 id={titleId}>{title}</h2>
          <button type="button" className={ui.iconButton} aria-label="Đóng" disabled={busy} onClick={onClose}>
            <Icon name="close" />
          </button>
        </header>
        {children}
      </div>
    </div>
  );
}
