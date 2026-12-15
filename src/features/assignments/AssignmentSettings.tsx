import { useEffect, useState } from 'react';
import type { ReactElement } from 'react';
import { workApi } from '../advisor/work-api';
import type { AssignmentSettings } from '../advisor/work-api';
import { actionError } from '../advisor/feedback';
import { LoadError } from '../../components/ui/LoadError';
import { Panel } from '../../components/ui/Panel';
import styles from '../../components/ui/ui.module.css';
import { count } from './assignments';

/** PUT /admin/assignment-settings accepts 1 to 1000; null means the input is not valid. */
export function parseCap(value: string): number | null {
  const cap = Number(value);
  return /^\d+$/.test(value.trim()) && cap >= 1 && cap <= 1000 ? cap : null;
}

export function SettingsView({
  settings,
  value,
  busy,
  message,
  onValue,
  onSave,
}: {
  settings: AssignmentSettings;
  value: string;
  busy: boolean;
  message: { ok: boolean; text: string } | null;
  onValue: (value: string) => void;
  onSave: () => void;
}): ReactElement {
  const cap = parseCap(value);
  return (
    <>
      {settings.unassigned_count > 0 && (
        <p role="alert" className={`${styles.notice} ${styles.warn}`}>
          {count(settings.unassigned_count)} sinh viên chưa có cố vấn.
        </p>
      )}
      <Panel>
        <form
          className={styles.filters}
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            if (cap !== null) onSave();
          }}
        >
          <label>
            Số sinh viên tối đa mỗi cố vấn
            <input
              type="number"
              inputMode="numeric"
              min={1}
              max={1000}
              value={value}
              aria-invalid={cap === null}
              onChange={(e) => onValue(e.target.value)}
            />
          </label>
          <button type="submit" disabled={busy || cap === null || cap === settings.max_students_per_advisor}>
            Lưu
          </button>
        </form>
        {cap === null && <p className={styles.fieldError}>Nhập số từ 1 đến 1000.</p>}
        {message && (
          <p role="status" className={`${styles.notice} ${message.ok ? styles.ok : styles.danger}`}>
            {message.text}
          </p>
        )}
      </Panel>
    </>
  );
}

/** `reload` changes after an assignment, so the unassigned count stays current. */
export function AssignmentSettingsSection({ reload }: { reload: number }): ReactElement {
  const [settings, setSettings] = useState<AssignmentSettings | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [version, setVersion] = useState(0);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => {
    let active = true;
    setError(null);
    workApi
      .assignmentSettings()
      .then((s) => {
        if (active) {
          setSettings(s);
          setValue(String(s.max_students_per_advisor));
        }
      })
      .catch((cause: unknown) => {
        if (active) setError(cause);
      });
    return () => {
      active = false;
    };
  }, [reload, version]);

  async function save() {
    const cap = parseCap(value);
    if (cap === null) return;
    setBusy(true);
    setMessage(null);
    try {
      await workApi.saveAssignmentSettings(cap);
      setMessage({ ok: true, text: 'Đã lưu.' });
      setVersion((v) => v + 1);
    } catch (cause) {
      setMessage({ ok: false, text: actionError(cause, 'Không lưu được.').message });
    } finally {
      setBusy(false);
    }
  }

  if (error) return <LoadError error={error} message="Không thể tải giới hạn phân công." onRetry={() => setVersion((v) => v + 1)} />;
  if (!settings)
    return (
      <p role="status" className={styles.muted}>
        Đang tải giới hạn phân công…
      </p>
    );
  return (
    <SettingsView
      settings={settings}
      value={value}
      busy={busy}
      message={message}
      onValue={(v) => {
        setValue(v);
        setMessage(null);
      }}
      onSave={() => void save()}
    />
  );
}
