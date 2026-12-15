import { useEffect, useState } from 'react';
import type { FormEvent, ReactElement } from 'react';
import type { ApiError } from '../contracts/api';
import type { AuditLogListResult, AuditLog, AuditLogQuery } from '../api/client';
import { apiClient } from '../api';
import { actionLabel, actionTone, entityLabel } from '../features/audit/audit-labels';
import { workApi } from '../features/advisor/work-api';
import { isForbidden } from '../features/advisor/work';
import { LoadError } from '../components/ui/LoadError';
import { Button, ErrorState, PageHeader, Panel, Select, Table, TextField } from '../components/ui';
import styles from '../components/ui/ui.module.css';

const LIST_LIMIT = 50;

export interface AuditFilters {
  userId: string;
  studentKey: string;
  action: string;
  entity: string;
  from: string;
  to: string;
}
export const emptyAuditFilters: AuditFilters = { userId: '', studentKey: '', action: '', entity: '', from: '', to: '' };

export function auditQuery(filters: AuditFilters, offset: number): AuditLogQuery {
  const query: AuditLogQuery = { limit: LIST_LIMIT };
  for (const [name, value] of Object.entries(filters) as [keyof AuditFilters, string][]) {
    if (value.trim()) query[name] = value.trim();
  }
  // The API takes timestamps; the picked days are Vietnam days and "Đến" includes the whole day.
  if (query.from) query.from = `${query.from}T00:00:00+07:00`;
  if (query.to) query.to = `${query.to}T23:59:59.999+07:00`;
  if (offset > 0) query.offset = offset;
  return query;
}

export const toneClass: Record<string, string> = {
  indigo: styles.info,
  success: styles.ok,
  warn: styles.warn,
  danger: styles.danger,
  neutral: '',
};

function ActionBadge({ action }: { action: string }): ReactElement {
  return <span className={`${styles.badge} ${toneClass[actionTone(action)]}`}>{actionLabel(action)}</span>;
}

function toApiError(error: unknown): ApiError {
  if (typeof error === 'object' && error !== null) {
    const record = error as Record<string, unknown>;
    if (typeof record.code === 'string' && typeof record.message === 'string') {
      return {
        code: record.code,
        message: record.message,
        requestId: typeof record.requestId === 'string' ? record.requestId : undefined,
      };
    }
  }
  return {
    code: 'UNKNOWN_ERROR',
    message: 'Không thể tải nhật ký hệ thống. Vui lòng thử lại.',
  };
}

const DATE_TIME = new Intl.DateTimeFormat('vi-VN', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
});

function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (iso === '') return '—';
  return Number.isNaN(date.getTime()) ? iso : DATE_TIME.format(date);
}

/** Raw payload stays folded away. */
function PayloadCell({ log }: { log: AuditLog }): ReactElement {
  if (log.payload === null || Object.keys(log.payload).length === 0) return <span className={styles.muted}>—</span>;
  return (
    <details className={styles.details}>
      <summary className={styles.nowrap}>Xem chi tiết</summary>
      <pre>{JSON.stringify(log.payload, null, 2)}</pre>
    </details>
  );
}

function LogRow({ log }: { log: AuditLog }): ReactElement {
  const isSystem = log.actorName === null && log.actorEmail === null;
  return (
    <tr>
      <td>{formatDateTime(log.at)}</td>
      <td>
        {isSystem ? (
          <span className={styles.muted}>Hệ thống</span>
        ) : (
          <>
            {log.actorName}
            <br />
            <span className={styles.meta}>{log.actorEmail}</span>
          </>
        )}
      </td>
      <td>
        <ActionBadge action={log.action} />
      </td>
      <td>
        {entityLabel(log.entity)}
        {log.entityId !== null ? <span className={styles.meta}> #{log.entityId}</span> : null}
      </td>
      <td>{log.action === 'authorization_denied' ? 'Từ chối' : 'Cho phép'}</td>
      <td>
        <PayloadCell log={log} />
      </td>
    </tr>
  );
}

export interface AuditViewProps {
  result: AuditLogListResult | null;
  error: unknown;
  offset: number;
  onPage: (offset: number) => void;
  onRetry: () => void;
}

export function AuditView({ result, error, offset, onPage, onRetry }: AuditViewProps): ReactElement {
  if (error) {
    const failure = toApiError(error);
    if (isForbidden(error)) return <LoadError error={error} message="" onRetry={onRetry} />;
    return (
      <div className={styles.body}>
        <ErrorState
          code={failure.code}
          message={
            failure.code === 'HTTP_503' ? 'Nhật ký hệ thống chưa sẵn sàng — máy chủ chưa cấu hình cơ sở dữ liệu.' : 'Không thể tải nhật ký.'
          }
          requestId={failure.requestId}
          action={
            <Button variant="secondary" onClick={onRetry}>
              Thử lại
            </Button>
          }
        />
      </div>
    );
  }
  if (!result)
    return (
      <div className={styles.body}>
        <p className={styles.loading} role="status">
          Đang tải nhật ký…
        </p>
      </div>
    );
  const { logs, total } = result;
  return (
    <>
      {logs.length === 0 ? (
        <p className={`${styles.muted} ${styles.body}`}>Không có bản ghi khớp bộ lọc.</p>
      ) : (
        <Table caption="Danh sách nhật ký hệ thống">
          <thead>
            <tr>
              <th scope="col">Thời điểm</th>
              <th scope="col">Người</th>
              <th scope="col">Hành động</th>
              <th scope="col">Đối tượng</th>
              <th scope="col">Kết quả</th>
              <th scope="col">Chi tiết</th>
            </tr>
          </thead>
          <tbody>
            {logs.map((log) => (
              <LogRow key={log.logId} log={log} />
            ))}
          </tbody>
        </Table>
      )}
      <nav aria-label="Phân trang nhật ký" className={styles.pager}>
        <Button variant="secondary" disabled={offset === 0} onClick={() => onPage(Math.max(0, offset - LIST_LIMIT))}>
          Trang trước
        </Button>
        <span className={styles.muted}>
          {logs.length ? `${offset + 1}–${offset + logs.length}` : '0'} trong {total}
        </span>
        <Button
          variant="secondary"
          disabled={offset + logs.length >= total || logs.length === 0}
          onClick={() => onPage(offset + LIST_LIMIT)}
        >
          Trang sau
        </Button>
      </nav>
    </>
  );
}

export function AuditPage(): ReactElement {
  const [result, setResult] = useState<AuditLogListResult | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [draft, setDraft] = useState<AuditFilters>(emptyAuditFilters);
  /** Applied filters and page; replaced by "Lọc", the pager and "Làm mới". */
  const [applied, setApplied] = useState({ filters: emptyAuditFilters, offset: 0, token: 0 });
  /** "Người" options: advisors plus every actor seen in the logs. */
  const [people, setPeople] = useState<Record<string, string>>({});
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);

  useEffect(() => {
    workApi
      .advisors()
      .then((list) => setPeople((known) => ({ ...known, ...Object.fromEntries(list.items.map((a) => [String(a.user_id), a.full_name])) })))
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    let cancelled = false;
    setResult(null);
    setError(null);
    apiClient
      .listAuditLogs(auditQuery(applied.filters, applied.offset))
      .then((next) => {
        if (cancelled) return;
        setResult(next);
        setUpdatedAt(new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }));
        setPeople((known) => ({
          ...known,
          ...Object.fromEntries(
            next.logs
              .filter((log) => log.userId !== null)
              .map((log) => [String(log.userId), log.actorName ?? log.actorEmail ?? String(log.userId)]),
          ),
        }));
      })
      .catch((cause: unknown) => {
        if (!cancelled) setError(cause);
      });
    return () => {
      cancelled = true;
    };
  }, [applied]);

  const set = (name: keyof AuditFilters, value: string) => setDraft((current) => ({ ...current, [name]: value }));
  const refresh = () => setApplied((current) => ({ ...current, token: current.token + 1 }));
  const submit = (event: FormEvent) => {
    event.preventDefault();
    setApplied((current) => ({ filters: draft, offset: 0, token: current.token + 1 }));
  };
  const loading = result === null && error === null;

  return (
    <div className={styles.page}>
      <PageHeader title="Nhật ký kiểm toán" meta={updatedAt !== null ? `Cập nhật lúc ${updatedAt}` : 'Chỉ đọc'}>
        <Button variant="secondary" loading={loading} onClick={refresh}>
          Làm mới
        </Button>
      </PageHeader>

      <form className={styles.filters} aria-label="Bộ lọc nhật ký" onSubmit={submit}>
        <Select
          id="audit-user-filter"
          label="Người"
          value={draft.userId}
          onChange={(event) => set('userId', event.target.value)}
          options={[{ value: '', label: 'Tất cả' }, ...Object.entries(people).map(([value, label]) => ({ value, label }))]}
        />
        <TextField
          id="audit-student-filter"
          label="Mã sinh viên"
          value={draft.studentKey}
          onChange={(event) => set('studentKey', event.target.value)}
        />
        <Select
          id="audit-action-filter"
          label="Hành động"
          value={draft.action}
          onChange={(event) => set('action', event.target.value)}
          options={[
            { value: '', label: 'Tất cả' },
            ...(result?.actions ?? (draft.action ? [draft.action] : [])).map((action) => ({ value: action, label: actionLabel(action) })),
          ]}
        />
        <Select
          id="audit-entity-filter"
          label="Đối tượng"
          value={draft.entity}
          onChange={(event) => set('entity', event.target.value)}
          options={[
            { value: '', label: 'Tất cả' },
            ...(result?.entities ?? (draft.entity ? [draft.entity] : [])).map((entity) => ({ value: entity, label: entityLabel(entity) })),
          ]}
        />
        <TextField id="audit-from-filter" label="Từ" type="date" value={draft.from} onChange={(event) => set('from', event.target.value)} />
        <TextField id="audit-to-filter" label="Đến" type="date" value={draft.to} onChange={(event) => set('to', event.target.value)} />
        <Button variant="primary" type="submit">
          Lọc
        </Button>
      </form>

      <Panel flush>
        <AuditView
          result={result}
          error={error}
          offset={applied.offset}
          onPage={(offset) => setApplied((current) => ({ ...current, offset }))}
          onRetry={refresh}
        />
      </Panel>
    </div>
  );
}
