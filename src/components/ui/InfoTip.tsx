import { useEffect, useRef } from 'react';
import type { ReactElement, ReactNode } from 'react';
import { Icon } from './Icon';
import styles from './ui.module.css';

/** Help text behind an info button; closes on Escape or on a click elsewhere. */
export function InfoTip({
  label = 'Giải thích',
  end = false,
  children,
}: {
  label?: string;
  end?: boolean;
  children: ReactNode;
}): ReactElement {
  const box = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const close = (event: Event) => {
      const node = box.current;
      if (!node?.open) return;
      if (event instanceof KeyboardEvent ? event.key === 'Escape' : !node.contains(event.target as Node)) node.open = false;
    };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', close);
    };
  }, []);
  return (
    <details ref={box} className={end ? `${styles.tip} ${styles.tipEnd}` : styles.tip}>
      <summary aria-label={label} title={label}>
        <Icon name="info" />
      </summary>
      <div className={styles.tipBody}>{children}</div>
    </details>
  );
}
