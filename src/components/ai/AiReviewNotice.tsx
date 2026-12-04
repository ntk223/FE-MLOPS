import type { ReactElement } from 'react';
import type { ReviewNotice } from '../../features/ai/ai-failure';
import styles from './ai.module.css';

export function AiReviewNotice({
  notice,
  role = 'note',
}: {
  notice: ReviewNotice;
  /** 'alert' announces a result that just arrived; 'note' for history. */
  role?: 'alert' | 'note';
}): ReactElement {
  return (
    <div className={styles.notice} role={role}>
      <strong>
        <span aria-hidden="true">⚠️ </span>
        {notice.title}
      </strong>
      {notice.details.map((detail) => (
        <span key={detail}>{detail}</span>
      ))}
    </div>
  );
}
