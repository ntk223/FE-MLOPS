import { useState } from 'react';
import type { ReactElement } from 'react';
import { workApi } from '../features/advisor/work-api';
import type { Ref } from '../features/advisor/work-api';
import { dateAfter, todayVietnam } from '../features/advisor/work';
import { actionError, DEFER_REASONS, disagreeInput, DISAGREE_REASONS, shortDate, submitManualFlag } from '../features/advisor/feedback';
import type { ActionError, HistoryLine } from '../features/advisor/feedback';
import { Dialog } from './ui/Dialog';
import { LoadError } from './ui/LoadError';
import dialog from './ui/Dialog.module.css';
import styles from './ui/ui.module.css';

function ErrorNote({ error }: { error: ActionError | null }): ReactElement | null {
  if (!error) return null;
  return (
    <div role="alert" className={`${styles.notice} ${styles.danger}`}>
      <p>{error.message}</p>
      {error.forbidden && <a href="/">Về trang chủ</a>}
    </div>
  );
}

function Chips({
  options,
  value,
  disabled,
  onChange,
}: {
  options: Record<string, string>;
  value: string;
  disabled: boolean;
  onChange: (value: string) => void;
}): ReactElement {
  return (
    <fieldset disabled={disabled}>
      <legend>Lý do *</legend>
      <div className={styles.chips}>
        {Object.entries(options).map(([option, label]) => (
          <label className={styles.chip} key={option}>
            <input type="radio" name="reason" value={option} checked={value === option} onChange={() => onChange(option)} />
            {label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function Actions({
  busy,
  disabled,
  label,
  onClose,
  onSubmit,
}: {
  busy: boolean;
  disabled: boolean;
  label: string;
  onClose: () => void;
  onSubmit: () => void;
}): ReactElement {
  return (
    <div className={dialog.actions}>
      <button type="button" disabled={busy} onClick={onClose}>
        Hủy
      </button>
      <button type="button" className={styles.buttonPrimary} disabled={busy || disabled} onClick={onSubmit}>
        {busy ? 'Đang gửi…' : label}
      </button>
    </div>
  );
}

interface DialogProps {
  reason: string;
  busy: boolean;
  error: ActionError | null;
  onReason: (value: string) => void;
  onClose: () => void;
  onSubmit: () => void;
}

export function DisagreeDialog({
  reason,
  note,
  busy,
  error,
  onReason,
  onNote,
  onClose,
  onSubmit,
}: DialogProps & { note: string; onNote: (value: string) => void }): ReactElement {
  return (
    <Dialog title="Bạn không đồng ý với cảnh báo vì:" busy={busy} onClose={onClose}>
      <Chips options={DISAGREE_REASONS} value={reason} disabled={busy} onChange={onReason} />
      {reason === 'other' && (
        <label className={styles.field}>
          Ghi lý do (bắt buộc, tối đa 2000)
          <textarea required maxLength={2000} disabled={busy} value={note} onChange={(e) => onNote(e.target.value)} />
        </label>
      )}
      <ErrorNote error={error} />
      <Actions
        busy={busy}
        disabled={!disagreeInput(reason, note) || !!error?.forbidden}
        label="Gửi"
        onClose={onClose}
        onSubmit={onSubmit}
      />
    </Dialog>
  );
}

export function DeferDialog({ reason, busy, error, onReason, onClose, onSubmit }: DialogProps): ReactElement {
  return (
    <Dialog title="Chưa xử lý sinh viên này vì:" busy={busy} onClose={onClose}>
      <Chips options={DEFER_REASONS} value={reason} disabled={busy} onChange={onReason} />
      <p className={styles.meta}>Chọn "Đang quá tải": sinh viên vẫn ở trong danh sách.</p>
      <ErrorNote error={error} />
      <Actions busy={busy} disabled={!reason || !!error?.forbidden} label="Ghi nhận" onClose={onClose} onSubmit={onSubmit} />
    </Dialog>
  );
}

export function ManualFlagDialog({
  student,
  date,
  busy,
  half,
  error,
  onDate,
  onClose,
  onSubmit,
}: {
  student: Ref;
  date: string;
  busy: boolean;
  half: boolean;
  error: ActionError | null;
  onDate: (value: string) => void;
  onClose: () => void;
  onSubmit: () => void;
}): ReactElement {
  return (
    <Dialog title="Thêm vào theo dõi" busy={busy} onClose={onClose}>
      <p>
        <strong>{student.student_key}</strong> · {student.code_module} · {student.code_presentation}
      </p>
      <p>Mô hình chưa đưa sinh viên này vào danh sách. Bạn muốn theo dõi?</p>
      <label className={styles.field}>
        Hẹn theo dõi
        <input type="date" required min={todayVietnam()} disabled={busy} value={date} onChange={(e) => onDate(e.target.value)} />
      </label>
      {half && (
        <p role="alert" className={`${styles.notice} ${styles.warn}`}>
          Đã ghi nhận; chưa tạo được lịch hẹn.
        </p>
      )}
      <ErrorNote error={error} />
      <Actions
        busy={busy}
        disabled={!date || date < todayVietnam() || !!error?.forbidden}
        label={half ? 'Tạo lại lịch hẹn' : 'Thêm'}
        onClose={onClose}
        onSubmit={onSubmit}
      />
    </Dialog>
  );
}

export type ActionKind = 'assess' | 'defer' | 'manual';

/** Buttons plus their dialogs. `onDone` receives the confirmation text so it survives a list reload. */
export function StudentActions({
  student,
  actions,
  onDone,
}: {
  student: Ref;
  actions: ActionKind[];
  onDone?: (message: string) => void;
}): ReactElement {
  const [dialog, setDialog] = useState<'disagree' | 'defer' | 'manual' | null>(null);
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const [date, setDate] = useState(() => dateAfter(7));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ActionError | null>(null);
  const [message, setMessage] = useState('');
  // Kept after closing: reopening must only recreate the appointment, not flag twice.
  const [half, setHalf] = useState(false);

  function open(next: 'disagree' | 'defer' | 'manual') {
    setReason('');
    setNote('');
    setError(null);
    setMessage('');
    setDialog(next);
  }
  function close() {
    setDialog(null);
    setError(null);
  }
  function finish(text: string) {
    setDialog(null);
    setError(null);
    setHalf(false);
    if (onDone) onDone(text);
    else setMessage(text);
  }

  async function send(call: () => Promise<unknown>, success: string, fallback: string) {
    setBusy(true);
    setError(null);
    setMessage('');
    try {
      await call();
      finish(success);
    } catch (cause) {
      setError(actionError(cause, fallback));
    } finally {
      setBusy(false);
    }
  }
  async function manual() {
    setBusy(true);
    setError(null);
    const result = await submitManualFlag(student, date, half);
    if (result.state === 'done') finish(`Đã thêm vào theo dõi, hẹn ${shortDate(date)}.`);
    else if (result.state === 'half') setHalf(true);
    else setError(actionError(result.error, 'Không thể thêm vào theo dõi. Vui lòng thử lại.'));
    setBusy(false);
  }

  const quiet = actions.length === 1 && actions[0] === 'defer' ? `${styles.quiet} ${styles.small}` : styles.small;
  return (
    <div className={styles.inline}>
      {actions.includes('assess') && (
        <>
          <button
            type="button"
            className={styles.small}
            disabled={busy}
            onClick={() =>
              void send(() => workApi.assess(student, { verdict: 'agree' }), 'Đã ghi nhận đánh giá.', 'Không thể gửi. Vui lòng thử lại.')
            }
          >
            Đồng ý
          </button>{' '}
          <button type="button" className={styles.small} disabled={busy} onClick={() => open('disagree')}>
            Không đồng ý
          </button>{' '}
        </>
      )}
      {actions.includes('defer') && (
        <button type="button" className={quiet} disabled={busy} onClick={() => open('defer')}>
          Chưa xử lý
        </button>
      )}
      {actions.includes('manual') && (
        <button type="button" className={styles.small} disabled={busy} onClick={() => open('manual')}>
          Thêm vào theo dõi
        </button>
      )}
      {message && <p role="status">{message}</p>}
      {!dialog && <ErrorNote error={error} />}
      {dialog === 'disagree' && (
        <DisagreeDialog
          reason={reason}
          note={note}
          busy={busy}
          error={error}
          onReason={setReason}
          onNote={setNote}
          onClose={close}
          onSubmit={() => {
            const body = disagreeInput(reason, note);
            if (body) void send(() => workApi.assess(student, body), 'Đã ghi nhận đánh giá.', 'Không thể gửi. Lựa chọn vẫn được giữ.');
          }}
        />
      )}
      {dialog === 'defer' && (
        <DeferDialog
          reason={reason}
          busy={busy}
          error={error}
          onReason={setReason}
          onClose={close}
          onSubmit={() =>
            void send(() => workApi.defer(student, reason), 'Đã ghi chưa xử lý.', 'Không thể ghi nhận. Lựa chọn vẫn được giữ.')
          }
        />
      )}
      {dialog === 'manual' && (
        <ManualFlagDialog
          student={student}
          date={date}
          busy={busy}
          half={half}
          error={error}
          onDate={setDate}
          onClose={close}
          onSubmit={() => void manual()}
        />
      )}
    </div>
  );
}

/** SCR-02: every assessment and deferral, newest first (records are append-only). */
export function FeedbackHistory({
  lines,
  error,
  onRetry,
}: {
  lines: HistoryLine[] | null;
  error: unknown;
  onRetry: () => void;
}): ReactElement {
  if (error) return <LoadError error={error} message="Không thể tải đánh giá đã ghi." onRetry={onRetry} />;
  if (!lines)
    return (
      <p className={styles.loading} role="status">
        Đang tải đánh giá…
      </p>
    );
  if (!lines.length) return <p className={styles.muted}>Chưa có đánh giá hay lần hoãn nào.</p>;
  return (
    <ul className={styles.plainList}>
      {lines.map((line) => (
        <li key={line.key}>
          {shortDate(line.at)} · {line.text} · {line.by}
        </li>
      ))}
    </ul>
  );
}
