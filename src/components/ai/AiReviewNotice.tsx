import type { ReactElement } from 'react';
import type { ReviewNotice } from '../../features/ai/ai-failure';
import { Icon } from '../ui/Icon';
import styles from '../ui/ui.module.css';

export function AiReviewNotice({
  notice,
  role = 'note',
}: {
  notice: ReviewNotice;
  /** 'alert' announces a result that just arrived; 'note' for history. */
  role?: 'alert' | 'note';
}): ReactElement {
  return (
    <div className={`${styles.notice} ${styles.warn}`} role={role}>
      <strong className={styles.inline}>
        <Icon name="warning" size={16} />
        {notice.title}
      </strong>
      {notice.details.map((detail) => (
        <span key={detail}>{detail}</span>
      ))}
    </div>
  );
}
