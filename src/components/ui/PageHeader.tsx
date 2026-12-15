import type { ReactElement, ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Icon } from './Icon';
import styles from './ui.module.css';

/** One title, one short line of facts, and the page's actions. */
export function PageHeader({
  title,
  meta,
  back,
  children,
}: {
  title: string;
  meta?: ReactNode;
  back?: { to: string; label: string };
  children?: ReactNode;
}): ReactElement {
  return (
    <header className={styles.pageHeader}>
      <div className={styles.pageHeading}>
        {back && (
          <Link className={styles.back} to={back.to}>
            <Icon name="back" size={16} />
            {back.label}
          </Link>
        )}
        <h1>{title}</h1>
        {meta ? <p>{meta}</p> : null}
      </div>
      {children && <div className={styles.headerActions}>{children}</div>}
    </header>
  );
}
