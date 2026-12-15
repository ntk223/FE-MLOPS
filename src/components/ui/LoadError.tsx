import type { ReactElement } from 'react';
import { isForbidden } from '../../features/advisor/work';
import styles from './ui.module.css';

/** Load failure: a 403 says there is no access and offers no retry. */
export function LoadError({
  error,
  message,
  forbidden = 'Bạn không có quyền xem nội dung này.',
  onRetry,
}: {
  error: unknown;
  message: string;
  forbidden?: string;
  onRetry: () => void;
}): ReactElement {
  const box = `${styles.notice} ${styles.danger}`;
  if (isForbidden(error))
    return (
      <div role="alert" className={box}>
        <p>{forbidden}</p>
        <a href="/">Về trang chủ</a>
      </div>
    );
  return (
    <div role="alert" className={box}>
      <p>{message}</p>
      <button type="button" className={styles.small} onClick={onRetry}>
        Thử lại
      </button>
    </div>
  );
}
