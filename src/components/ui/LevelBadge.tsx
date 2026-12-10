import type { ReactElement } from 'react';
import styles from './ui.module.css';

const tones: Record<string, string> = { Cao: 'danger', 'Trung bình': 'warn', 'Thấp': 'ok' };

/** The advisor-facing level, as words; colour only repeats it. */
export function LevelBadge({ level }: { level: string }): ReactElement {
  return <span className={`${styles.badge} ${styles[tones[level]] ?? ''}`}>{level}</span>;
}
