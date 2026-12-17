/** Admin only: moves the demo clock one day on. Shown only when the server has the demo clock switched on. */
import { useEffect, useState } from 'react';
import type { ReactElement } from 'react';
import { boardApi } from '../features/advisor/board-api';
import type { DemoClock } from '../features/advisor/board-api';
import { shortDate } from '../features/advisor/feedback';
import styles from './ui/ui.module.css';

export const NEXT_DAY = 'Sang ngày tiếp theo';

export function DemoClockView({
  clock,
  busy = false,
  message = '',
  onAdvance = () => {},
}: {
  clock: DemoClock;
  busy?: boolean;
  message?: string;
  onAdvance?: () => void;
}): ReactElement | null {
  if (!clock.enabled) return null;
  return (
    <div className={styles.notice} role="group" aria-label="Đồng hồ hệ thống">
      <span>
        Ngày làm việc: <strong>{shortDate(clock.today)}</strong> · ngày học thứ {clock.course_day}
      </span>
      <button type="button" disabled={busy} onClick={onAdvance}>
        {busy ? 'Đang chuyển…' : NEXT_DAY}
      </button>
      {message && <span role="status">{message}</span>}
    </div>
  );
}

export function DemoClockBar(): ReactElement | null {
  const [clock, setClock] = useState<DemoClock | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  useEffect(() => {
    boardApi.demoClock().then(setClock, () => setClock(null));
  }, []);
  async function advance() {
    setBusy(true);
    setMessage('');
    try {
      setClock(await boardApi.advance(1));
      setMessage('Đã sang ngày tiếp theo.');
    } catch {
      setMessage('Không thể chuyển ngày. Vui lòng thử lại.');
    } finally {
      setBusy(false);
    }
  }
  return clock ? <DemoClockView clock={clock} busy={busy} message={message} onAdvance={() => void advance()} /> : null;
}
