import { useEffect, useRef } from 'react';
import type { ReactElement, ReactNode } from 'react';
import styles from './ui.module.css';

/**
 * The one table of the product. On a phone each row becomes a block, so the column
 * titles are copied onto the cells after render (the server markup stays plain).
 */
export function Table({ caption, children }: { caption?: string; children: ReactNode }): ReactElement {
  const table = useRef<HTMLTableElement>(null);
  useEffect(() => {
    const node = table.current;
    if (!node) return;
    const titles = Array.from(node.querySelectorAll('thead th'), (th) => th.textContent?.trim() ?? '');
    for (const row of Array.from(node.querySelectorAll('tbody tr'))) {
      let column = 0;
      for (const cell of Array.from(row.children) as HTMLTableCellElement[]) {
        if (titles[column] && cell.colSpan === 1) cell.dataset.label = titles[column];
        column += cell.colSpan;
      }
    }
  });
  return (
    <div className={styles.tableWrap}>
      <table ref={table} className={`${styles.table} ${styles.stacked}`}>
        {caption && <caption className="srOnly">{caption}</caption>}
        {children}
      </table>
    </div>
  );
}
