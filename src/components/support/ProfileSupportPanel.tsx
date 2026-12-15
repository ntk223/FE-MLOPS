import { useEffect, useRef, useState } from 'react';
import type { PredictionRef } from '../../contracts/api';
import type { ProfileHistory, ProfileHistoryEvent, SupportAction, SupportState, SupportStatus } from '../../contracts/support';
import { apiClient } from '../../api';
import { Button, Select } from '../ui';
import { SUPPORT_ACTIONS, SUPPORT_STATUSES, supportError } from '../../features/advisor/support-labels';
import styles from './ProfileSupportPanel.module.css';

const dateTime = (value: string) =>
  new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));
const sortedActions = (values: SupportAction[]) => [...values].sort();

export function ProfileHistoryFeed({ items }: { items: ProfileHistoryEvent[] }) {
  return (
    <ol className={styles.timeline}>
      {items.map((event) => (
        <li key={event.eventId}>
          <span className={`${styles.dot} ${styles[`dot_${event.kind}`]}`} aria-hidden="true" />
          <div className={styles.eventTop}>
            <h3>{event.title}</h3>
            <time dateTime={event.occurredAt}>{dateTime(event.occurredAt)}</time>
          </div>
          <p className={styles.actor}>{event.actorName}</p>
          {event.status && (
            <p className={styles.transition}>
              {event.previousStatus && event.previousStatus !== event.status ? `${SUPPORT_STATUSES[event.previousStatus]} → ` : ''}
              <strong>{SUPPORT_STATUSES[event.status]}</strong>
            </p>
          )}
          {!!event.actions.length && (
            <div className={styles.actionTags}>
              {event.actions.map((action) => (
                <span key={action}>{SUPPORT_ACTIONS[action]}</span>
              ))}
            </div>
          )}
          {event.note &&
            (event.note.length > 360 ? (
              <details className={styles.longNote}>
                <summary>Xem toàn bộ ghi chú</summary>
                <p className={styles.note}>{event.note}</p>
              </details>
            ) : (
              <p className={styles.note}>{event.note}</p>
            ))}
          {event.briefId !== null && (
            <p className={styles.briefLink}>
              Bản tóm tắt #{event.briefId}
              {event.briefVersion !== null ? ` · lần ${event.briefVersion}` : ''} <a href="#advisor-brief">Xem bản hiện tại</a>
            </p>
          )}
        </li>
      ))}
    </ol>
  );
}

export function ProfileSupportPanel({ profile, refreshToken }: { profile: PredictionRef; refreshToken: string }) {
  const [view, setView] = useState<'support' | 'history'>('support');
  const [current, setCurrent] = useState<SupportState | null>(null);
  const [status, setStatus] = useState<SupportStatus>('not_contacted');
  const [actions, setActions] = useState<SupportAction[]>([]);
  const [note, setNote] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [history, setHistory] = useState<ProfileHistory | null>(null);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState(false);
  const alive = useRef(true);
  const stateSequence = useRef(0);
  const historySequence = useRef(0);
  const pending = useRef<{ signature: string; requestId: string } | null>(null);

  async function loadCurrent() {
    const sequence = ++stateSequence.current;
    setLoading(true);
    setLoadError(false);
    setSaveError(null);
    try {
      const value = await apiClient.getSupport(profile);
      if (!alive.current || sequence !== stateSequence.current) return;
      setCurrent(value);
      setStatus(value.status);
      setActions(value.actions);
      pending.current = null;
    } catch {
      if (alive.current && sequence === stateSequence.current) setLoadError(true);
    } finally {
      if (alive.current && sequence === stateSequence.current) setLoading(false);
    }
  }
  async function loadHistory(append = false) {
    const sequence = ++historySequence.current;
    setHistoryLoading(true);
    setHistoryError(false);
    try {
      const page = await apiClient.getProfileHistory(
        profile,
        append && history ? { limit: 20, offset: history.offset + history.items.length, snapshotAt: history.snapshotAt } : { limit: 20 },
      );
      if (!alive.current || sequence !== historySequence.current) return;
      setHistory((previous) =>
        append && previous
          ? {
              ...page,
              offset: 0,
              items: [...previous.items, ...page.items.filter((event) => !previous.items.some((old) => old.eventId === event.eventId))],
            }
          : page,
      );
    } catch {
      if (alive.current && sequence === historySequence.current) setHistoryError(true);
    } finally {
      if (alive.current && sequence === historySequence.current) setHistoryLoading(false);
    }
  }
  useEffect(() => {
    alive.current = true;
    void loadCurrent();
    return () => {
      alive.current = false;
      /* eslint-disable react-hooks/exhaustive-deps -- counters (not DOM refs) are bumped on purpose to drop late responses */
      stateSequence.current++;
      historySequence.current++;
      /* eslint-enable react-hooks/exhaustive-deps */
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- load once on mount; the parent re-keys the panel per student
  }, []);
  useEffect(() => {
    void loadHistory();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reload only when the parent refresh token changes
  }, [refreshToken]);

  const changed =
    current !== null &&
    (note.trim() !== '' ||
      status !== current.status ||
      JSON.stringify(sortedActions(actions)) !== JSON.stringify(sortedActions(current.actions)));
  async function save() {
    if (!current || saving || !changed) return;
    const payload = { status, actions: sortedActions(actions), note: note.trim(), expectedVersion: current.version };
    const signature = JSON.stringify(payload);
    if (!pending.current || pending.current.signature !== signature) pending.current = { signature, requestId: crypto.randomUUID() };
    setSaving(true);
    setSaveError(null);
    setMessage(null);
    try {
      const saved = await apiClient.saveSupport(profile, { ...payload, requestId: pending.current.requestId });
      if (!alive.current) return;
      setCurrent(saved);
      setStatus(saved.status);
      setActions(saved.actions);
      setNote('');
      pending.current = null;
      setMessage('Đã lưu ghi nhận hỗ trợ. Bạn có thể xem lại trong lịch sử hồ sơ.');
      void loadHistory();
    } catch (cause) {
      if (alive.current) setSaveError(supportError(cause));
    } finally {
      if (alive.current) setSaving(false);
    }
  }
  return (
    <section id="support-tracking" className={styles.panel} aria-label="Sổ hỗ trợ và lịch sử hồ sơ">
      <header className={styles.header}>
        <div>
          <h2>Sổ theo dõi hỗ trợ</h2>
          <p>Ghi lại trao đổi, hướng hỗ trợ và tiến trình đồng hành cùng sinh viên.</p>
        </div>
        {current && <span className={`${styles.status} ${styles[`status_${current.status}`]}`}>{SUPPORT_STATUSES[current.status]}</span>}
      </header>
      <div className={styles.tabs} role="group" aria-label="Nội dung hồ sơ hỗ trợ">
        <button type="button" aria-pressed={view === 'support'} onClick={() => setView('support')}>
          Ghi nhận hỗ trợ
        </button>
        <button type="button" aria-pressed={view === 'history'} onClick={() => setView('history')}>
          Lịch sử hồ sơ
        </button>
      </div>
      {view === 'support' ? (
        <div className={styles.body}>
          <div className={styles.progress} aria-label="Các trạng thái hỗ trợ">
            {(Object.entries(SUPPORT_STATUSES) as Array<[SupportStatus, string]>).map(([key, label], i) => (
              <div key={key} className={current?.status === key ? styles.activeStep : ''}>
                <span>{i + 1}</span>
                {label}
              </div>
            ))}
          </div>
          {loading && (
            <p role="status" className={styles.subtle}>
              Đang tải sổ hỗ trợ…
            </p>
          )}
          {loadError && (
            <div role="alert" className={styles.alert}>
              <p>Chưa tải được sổ hỗ trợ. Ghi chú bạn đang viết vẫn được giữ lại.</p>
              <Button variant="secondary" onClick={() => void loadCurrent()}>
                Tải lại sổ hỗ trợ
              </Button>
            </div>
          )}
          {current && (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                void save();
              }}
            >
              <Select
                id="support-status"
                label="Trạng thái hỗ trợ"
                value={status}
                disabled={saving || loading || loadError}
                options={Object.entries(SUPPORT_STATUSES).map(([value, label]) => ({ value, label }))}
                onChange={(event) => {
                  setStatus(event.target.value as SupportStatus);
                  setMessage(null);
                }}
              />
              <fieldset className={styles.actionChoices} disabled={saving || loading || loadError}>
                <legend>Hành động đã chọn</legend>
                <div>
                  {(Object.entries(SUPPORT_ACTIONS) as Array<[SupportAction, string]>).map(([key, label]) => (
                    <label key={key}>
                      <input
                        type="checkbox"
                        checked={actions.includes(key)}
                        onChange={(event) => {
                          setActions((values) => (event.target.checked ? [...values, key] : values.filter((value) => value !== key)));
                          setMessage(null);
                        }}
                      />
                      {label}
                    </label>
                  ))}
                </div>
              </fieldset>
              <label htmlFor="support-note" className={styles.noteLabel}>
                Ghi chú trao đổi
              </label>
              <textarea
                id="support-note"
                rows={4}
                className={styles.textarea}
                maxLength={4000}
                value={note}
                disabled={saving}
                aria-describedby="support-note-hint"
                placeholder="Ví dụ: Đã trao đổi về tiến độ bài tập, thống nhất cách hỗ trợ và nội dung cần theo dõi tiếp…"
                onChange={(event) => {
                  setNote(event.target.value);
                  setMessage(null);
                }}
              />
              <p id="support-note-hint" className={styles.hint}>
                Chỉ ghi thông tin cần thiết cho việc hỗ trợ học tập · {note.length.toLocaleString('vi-VN')}/4.000 ký tự.
              </p>
              {saveError && (
                <div className={styles.alert} role="alert">
                  <p>{saveError}</p>
                  <Button variant="secondary" disabled={saving || loading} onClick={() => void loadCurrent()}>
                    Tải trạng thái mới
                  </Button>
                </div>
              )}
              {message && (
                <p className={styles.success} role="status">
                  {message}
                </p>
              )}
              <div className={styles.formFooter}>
                <Button type="submit" disabled={!changed || saving || loading || loadError} loading={saving}>
                  {saving ? 'Đang lưu…' : 'Lưu ghi nhận'}
                </Button>
                <span>
                  {current.updatedAt
                    ? `Cập nhật bởi ${current.updatedBy ?? 'cố vấn'} · ${dateTime(current.updatedAt)}`
                    : 'Chưa có ghi nhận hỗ trợ'}
                </span>
              </div>
            </form>
          )}
        </div>
      ) : (
        <div className={styles.body}>
          <div className={styles.historyHeader}>
            <div>
              <h3>Lịch sử hồ sơ</h3>
              <p>Dữ liệu học tập, ghi nhận hỗ trợ, bản tóm tắt và quyết định của cố vấn.</p>
            </div>
            <Button variant="secondary" disabled={historyLoading} onClick={() => void loadHistory()}>
              Làm mới lịch sử
            </Button>
          </div>
          {historyError && (
            <p className={styles.alert} role="alert">
              Chưa tải được lịch sử. Bạn có thể bấm làm mới để thử lại.
            </p>
          )}
          {history && <ProfileHistoryFeed items={history.items} />}
          {historyLoading && (
            <p className={styles.subtle} role="status">
              Đang tải lịch sử…
            </p>
          )}
          {!historyLoading && history && !history.items.length && (
            <p className={styles.subtle}>Chưa có sự kiện nào được ghi nhận cho hồ sơ này.</p>
          )}
          {history?.hasMore && (
            <Button variant="secondary" disabled={historyLoading} onClick={() => void loadHistory(true)}>
              Xem thêm lịch sử
            </Button>
          )}
        </div>
      )}
    </section>
  );
}
