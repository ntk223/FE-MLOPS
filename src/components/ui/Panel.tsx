import type { ReactElement, ReactNode } from 'react';
import styles from './ui.module.css';

/** A titled block of the page. `flush` lets rows and tables run edge to edge. */
export function Panel({
  title,
  help,
  actions,
  flush = false,
  children,
}: {
  title?: ReactNode;
  help?: ReactNode;
  actions?: ReactNode;
  flush?: boolean;
  children: ReactNode;
}): ReactElement {
  return (
    <section className={flush ? `${styles.panel} ${styles.flush}` : styles.panel}>
      {(title || actions) && (
        <div className={styles.panelHead}>
          <div className={styles.panelTitle}>
            {title && <h2>{title}</h2>}
            {help}
          </div>
          {actions}
        </div>
      )}
      {children}
    </section>
  );
}
