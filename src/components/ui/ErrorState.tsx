import type { ReactElement, ReactNode } from 'react';
import styles from './ui.module.css';

export interface ErrorStateProps {
  code: string;
  message: string;
  requestId?: string;
  action?: ReactNode;
}

export function ErrorState({ code, message, requestId, action }: ErrorStateProps): ReactElement {
  return (
    <div className={`${styles.notice} ${styles.danger}`} role="alert">
      <p>{message}</p>
      {action}
      <details>
        <summary>Chi tiết lỗi</summary>
        <p className={styles.meta}>
          Mã lỗi: {code}
          {requestId ? ` · Mã yêu cầu: ${requestId}` : ''}
        </p>
      </details>
    </div>
  );
}
