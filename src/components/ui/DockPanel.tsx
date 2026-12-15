import { useEffect, useRef } from 'react';
import type { KeyboardEvent, ReactElement, ReactNode } from 'react';
import styles from './DockPanel.module.css';

/**
 * Non-modal side panel: it sits beside the page, which narrows to make room (see the CSS), so the
 * data stays readable. `hidden` keeps its content mounted, and with it any unsaved input.
 */
export function DockPanel({
  label,
  labelledBy,
  hidden = false,
  onClose,
  children,
}: {
  label?: string;
  labelledBy?: string;
  hidden?: boolean;
  onClose: () => void;
  children: ReactNode;
}): ReactElement {
  const box = useRef<HTMLElement>(null);
  useEffect(() => {
    if (hidden) return;
    const opener = document.activeElement as HTMLElement | null;
    const first =
      box.current?.querySelector<HTMLElement>('[data-dialog-initial-focus]') ??
      box.current?.querySelector<HTMLElement>('input:not([disabled]), select:not([disabled]), textarea:not([disabled])');
    (first ?? box.current)?.focus();
    // Only take focus back when closing left it nowhere.
    return () => {
      if (!document.activeElement || document.activeElement === document.body) opener?.focus();
    };
  }, [hidden]);
  // Escape only counts inside the panel: the page beside it stays in use.
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape') onClose();
  };
  return (
    <aside
      ref={box}
      className={styles.dock}
      role="dialog"
      aria-label={label}
      aria-labelledby={labelledBy}
      tabIndex={-1}
      hidden={hidden}
      onKeyDown={onKeyDown}
    >
      {children}
    </aside>
  );
}
