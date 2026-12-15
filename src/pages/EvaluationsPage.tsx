import { useEffect, useRef, useState } from 'react';
import type { ReactElement } from 'react';
import type { ApiError } from '../contracts/api';
import type {
  EvaluationCheck,
  EvaluationCheckStatus,
  EvaluationDetail,
  EvaluationRunStatusInfo,
  EvaluationRunSummary,
  EvaluationScorecard,
} from '../api/client';
import { parseJudgeRows } from '../api/client';
import { apiClient } from '../api';
import { Button, EmptyState, ErrorState, Icon, InfoTip, PageHeader, Panel, Table } from '../components/ui';
import styles from '../components/ui/ui.module.css';

const LIST_LIMIT = 20;
/** Chu kỳ poll GET /evaluations/run-status khi đang chạy (FROZEN CONTRACT). */
const POLL_INTERVAL_MS = 2_500;
/** Banner thành công tự ẩn sau 10 giây. */
const SUCCESS_BANNER_MS = 10_000;

/** Bộ lọc subject (gate) — tabs trong view chi tiết. */
type SubjectFilter = 'all' | 'data' | 'ml' | 'llm';

const SUBJECT_FILTERS: Array<{ value: SubjectFilter; label: string }> = [
  { value: 'all', label: 'Tất cả' },
  { value: 'data', label: 'Data' },
  { value: 'ml', label: 'ML' },
  { value: 'llm', label: 'LLM' },
];

const SUBJECT_META: Record<string, { title: string; hint: string }> = {
  data: { title: 'Data', hint: 'Dữ liệu đầu vào' },
  ml: { title: 'ML', hint: 'Mô hình dự đoán' },
  llm: { title: 'LLM', hint: 'Bản tóm tắt tư vấn' },
  simulated: { title: 'Phát lại', hint: 'Kết quả từ OULAD' },
};

export function subjectMeta(subject: string): { title: string; hint: string } {
  return SUBJECT_META[subject] ?? { title: subject, hint: 'Gate khác' };
}

const STATUS_LABEL: Record<EvaluationCheckStatus, string> = {
  pass: 'Đạt',
  warn: 'Cảnh báo',
  fail: 'Không đạt',
  skipped: 'Bỏ qua',
};

const STATUS_CLASS: Record<EvaluationCheckStatus, string> = {
  pass: styles.ok,
  warn: styles.warn,
  fail: styles.danger,
  skipped: '',
};

function EvalStatusBadge({ status }: { status: EvaluationCheckStatus }): ReactElement {
  return <span className={`${styles.badge} ${STATUS_CLASS[status]}`}>{STATUS_LABEL[status]}</span>;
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
    message: 'Không thể tải kết quả đánh giá. Vui lòng thử lại.',
  };
}

const DATE_FORMATTER = new Intl.DateTimeFormat('vi-VN', {
  dateStyle: 'medium',
  timeStyle: 'short',
});

const TIME_FORMATTER = new Intl.DateTimeFormat('vi-VN', {
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
});

/** ISO-8601 → "06/11/2026, 09:30" (vi-VN); timestamp hỏng → chuỗi gốc. */
function formatDateTime(iso: string): string {
  if (iso === '') {
    return '—';
  }
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return iso;
  }
  return DATE_FORMATTER.format(date);
}

/** ISO-8601 → "HH:mm:ss"; timestamp hỏng → "—". */
function formatTime(iso: string | null): string {
  if (iso === null || iso === '') {
    return '—';
  }
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return iso;
  }
  return TIME_FORMATTER.format(date);
}

/** Thời điểm hiện tại dạng "HH:mm:ss" — dùng cho dòng "Cập nhật lúc". */
function nowTimeString(): string {
  return TIME_FORMATTER.format(new Date());
}

function scoreTone(overall: number | null): string {
  if (overall === null) return '';
  if (overall >= 4) return styles.ok;
  return overall >= 3 ? styles.warn : styles.danger;
}

/** Per-brief judge scores of the 'judge_quality' check. */
function JudgeTable({ check }: { check: EvaluationCheck }): ReactElement | null {
  const rows = parseJudgeRows(check.observedRaw?.['per_brief']);
  if (rows.length === 0) return null;
  const judgeModelRaw = check.observedRaw?.['judge_model'];
  const judgeModel = typeof judgeModelRaw === 'string' && judgeModelRaw !== '' ? judgeModelRaw : null;
  const scored = rows.filter((row) => row.overall !== null);
  const average = scored.length > 0 ? scored.reduce((sum, row) => sum + (row.overall ?? 0), 0) / scored.length : null;

  return (
    <details className={styles.details}>
      <summary>
        Điểm TB {average !== null ? average.toFixed(2) : '—'} · {scored.length} brief{judgeModel !== null ? ` · ${judgeModel}` : ''}
      </summary>
      <Table caption="Bảng điểm judgeQuality của từng brief">
        <thead>
          <tr>
            {['Brief', 'Grounded', 'Useful', 'No-fabrication', 'Clarity', 'Overall', 'Ghi chú'].map((head) => (
              <th key={head} scope="col">
                {head}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={`${row.brief}-${index}`}>
              <td>{row.brief}</td>
              <td>{row.grounded ?? '—'}</td>
              <td>{row.useful ?? '—'}</td>
              <td>{row.noFabrication ?? '—'}</td>
              <td>{row.clarity ?? '—'}</td>
              <td>
                <span className={`${styles.badge} ${scoreTone(row.overall)}`}>{row.overall ?? '—'}</span>
              </td>
              <td>{row.notes !== '' ? row.notes : '—'}</td>
            </tr>
          ))}
        </tbody>
      </Table>
    </details>
  );
}

/** "10 đạt · 1 cảnh báo · 2 không đạt", zero groups left out. */
function countsText(counts: EvaluationScorecard['summary'] | EvaluationRunSummary['combinedSummary']): string {
  const text = (['pass', 'warn', 'fail', 'skipped'] as const)
    .filter((key) => counts[key] > 0)
    .map((key) => `${counts[key]} ${STATUS_LABEL[key].toLowerCase()}`)
    .join(' · ');
  return text || 'Không có check nào';
}

/** Long observed values stay folded. */
function ObservedCell({ observed }: { observed: string }): ReactElement {
  if (observed === '—') return <span className={styles.muted}>—</span>;
  if (observed.length <= 48) return <>{observed}</>;
  return (
    <details className={styles.details}>
      <summary>{observed.slice(0, 48)}…</summary>
      <pre>{observed}</pre>
    </details>
  );
}

function CheckRow({ check }: { check: EvaluationCheck }): ReactElement {
  const isJudgeQuality =
    check.id === 'judge_quality' && check.observedRaw !== undefined && parseJudgeRows(check.observedRaw['per_brief']).length > 0;
  return (
    <tr>
      <td>
        <EvalStatusBadge status={check.status} />
      </td>
      <td title={check.id}>{check.name}</td>
      <td>{isJudgeQuality ? <JudgeTable check={check} /> : <ObservedCell observed={check.observed} />}</td>
      <td>{check.threshold !== null ? check.threshold : '—'}</td>
      <td>{check.details !== '' ? <ObservedCell observed={check.details} /> : <span className={styles.muted}>—</span>}</td>
    </tr>
  );
}

function SubjectSection({ scorecard }: { scorecard: EvaluationScorecard }): ReactElement {
  const meta = subjectMeta(scorecard.subject);
  const inputs = scorecard.inputs !== '—' && scorecard.inputs !== '' ? scorecard.inputs : null;
  return (
    <Panel
      flush
      title={`${meta.title} · ${meta.hint}`}
      help={inputs ? <InfoTip>Đầu vào: {inputs}</InfoTip> : undefined}
      actions={<span className={styles.muted}>{countsText(scorecard.summary)}</span>}
    >
      {scorecard.checks.length === 0 ? (
        <EmptyState title="Gate này không có check nào." />
      ) : (
        <Table caption={`Danh sách check của gate ${meta.title}`}>
          <thead>
            <tr>
              {['Trạng thái', 'Kiểm tra', 'Quan sát được', 'Ngưỡng', 'Chi tiết'].map((head) => (
                <th key={head} scope="col">
                  {head}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {scorecard.checks.map((check) => (
              <CheckRow key={check.id} check={check} />
            ))}
          </tbody>
        </Table>
      )}
    </Panel>
  );
}

export function triggerErrorMessage(code: string): string {
  if (code === 'HTTP_409') return 'Một lần đánh giá đang chạy — vui lòng đợi run hiện tại hoàn tất.';
  if (code === 'HTTP_503') return 'Máy chủ chưa được cấu hình để chạy đánh giá.';
  return 'Không thể chạy đánh giá. Vui lòng thử lại.';
}

/** The server's run error is an internal English string; the banner shows its own text. */
export function fromRunStatus(next: EvaluationRunStatusInfo): EvaluationRunStatusInfo {
  return { ...next, error: null };
}

export function EvaluationsPage(): ReactElement {
  const [runs, setRuns] = useState<EvaluationRunSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [listLoading, setListLoading] = useState(true);
  const [listError, setListError] = useState<ApiError | null>(null);

  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);
  const [detail, setDetail] = useState<EvaluationDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<ApiError | null>(null);

  const [subjectFilter, setSubjectFilter] = useState<SubjectFilter>('all');
  const [reloadToken, setReloadToken] = useState(0);

  /* ---- Chạy đánh giá thủ công (FROZEN CONTRACT §1–§2) ---- */
  const [runStatus, setRunStatus] = useState<EvaluationRunStatusInfo | null>(null);
  const [triggering, setTriggering] = useState(false);
  /** Success banner, hidden after 10s. */
  const [successNote, setSuccessNote] = useState<string | null>(null);
  /** "Cập nhật lúc HH:mm:ss" — set sau mỗi lần fetch danh sách thành công. */
  const [listUpdatedAt, setListUpdatedAt] = useState<string | null>(null);
  const [detailUpdatedAt, setDetailUpdatedAt] = useState<string | null>(null);

  // Ref giữ trạng thái run gần nhất để phát hiện chuyển tiếp running → done.
  const runStatusRef = useRef<EvaluationRunStatusInfo | null>(null);

  function applyRunStatus(next: EvaluationRunStatusInfo): void {
    const previous = runStatusRef.current;
    runStatusRef.current = next;
    setRunStatus(next);
    if (next.status === 'done' && previous?.status === 'running') {
      // Run vừa hoàn tất → refetch danh sách + banner xanh.
      setReloadToken((token) => token + 1);
      const counts = next.summary;
      const runId = next.runId ?? '(không rõ)';
      setSuccessNote(counts !== null ? `Hoàn tất ${runId}: ${countsText(counts)}` : `Hoàn tất ${runId}`);
    }
  }

  // Lần đầu vào trang (và sau mỗi lần refetch token): đọc trạng thái run
  // gần nhất — nếu đang running thì tự resume polling.
  useEffect(() => {
    let cancelled = false;
    apiClient
      .getEvaluationRunStatus()
      .then((next) => {
        if (!cancelled) {
          applyRunStatus(fromRunStatus(next));
        }
      })
      .catch(() => {
        // Không có endpoint / backend lỗi → bỏ qua, trang vẫn dùng được.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Poll mỗi 2.5s trong khi status = 'running'.
  useEffect(() => {
    if (runStatus?.status !== 'running') {
      return;
    }
    const interval = setInterval(() => {
      apiClient
        .getEvaluationRunStatus()
        .then((next) => {
          applyRunStatus(fromRunStatus(next));
        })
        .catch(() => {
          // Lỗi poll tạm thời — đợi chu kỳ tiếp theo.
        });
    }, POLL_INTERVAL_MS);
    return () => clearInterval(interval);
  }, [runStatus?.status]);

  // Banner thành công tự ẩn sau 10 giây.
  useEffect(() => {
    if (successNote === null) {
      return;
    }
    const timer = setTimeout(() => setSuccessNote(null), SUCCESS_BANNER_MS);
    return () => clearTimeout(timer);
  }, [successNote]);

  async function handleTriggerRun(): Promise<void> {
    setTriggering(true);
    setSuccessNote(null);
    try {
      const result = await apiClient.triggerEvaluationRun();
      applyRunStatus({
        status: 'running',
        runId: result.runId,
        startedAt: new Date().toISOString(),
        finishedAt: null,
        summary: null,
        error: null,
      });
    } catch (cause) {
      const message = triggerErrorMessage(toApiError(cause).code);
      applyRunStatus({
        status: 'error',
        runId: null,
        startedAt: null,
        finishedAt: null,
        summary: null,
        error: message,
      });
    } finally {
      setTriggering(false);
    }
  }

  /** Download every report of the open run as JSON. */
  function downloadReport(): void {
    if (detail === null) {
      return;
    }
    const payload = {
      run_id: detail.runId,
      created_at: detail.createdAt,
      reports: detail.reports,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `${detail.runId !== '' ? detail.runId : 'evaluation'}.json`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  }

  // Danh sách các run — refetch khi bấm "Làm mới" (reloadToken).
  useEffect(() => {
    let cancelled = false;
    setListLoading(true);
    setListError(null);

    apiClient
      .listEvaluations(LIST_LIMIT)
      .then((result) => {
        if (cancelled) {
          return;
        }
        setRuns(result.runs);
        setTotal(result.total);
        setListUpdatedAt(nowTimeString());
        setListLoading(false);
      })
      .catch((cause: unknown) => {
        if (cancelled) {
          return;
        }
        setListError(toApiError(cause));
        setListLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [reloadToken]);

  // Chi tiết 1 run — fetch mỗi khi chọn run (hoặc bấm "Làm mới").
  useEffect(() => {
    if (selectedRunId === null) {
      setDetail(null);
      setDetailError(null);
      return;
    }
    let cancelled = false;
    setDetailLoading(true);
    setDetailError(null);

    apiClient
      .getEvaluation(selectedRunId)
      .then((next) => {
        if (cancelled) {
          return;
        }
        setDetail(next);
        setDetailUpdatedAt(nowTimeString());
        setDetailLoading(false);
      })
      .catch((cause: unknown) => {
        if (cancelled) {
          return;
        }
        setDetailError(toApiError(cause));
        setDetailLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedRunId, reloadToken]);

  function openRun(runId: string): void {
    setSelectedRunId(runId);
    setSubjectFilter('all');
  }

  function closeRun(): void {
    setSelectedRunId(null);
    setDetail(null);
    setDetailError(null);
  }

  const visibleReports = detail?.reports.filter((scorecard) => subjectFilter === 'all' || scorecard.subject === subjectFilter) ?? [];

  const reload = (): void => setReloadToken((token) => token + 1);
  const overall: EvaluationCheckStatus = detail?.reports.every((scorecard) => scorecard.summary.fail === 0)
    ? detail.reports.every((scorecard) => scorecard.summary.warn === 0)
      ? 'pass'
      : 'warn'
    : 'fail';
  const loading = (text: string) => (
    <div className={styles.body}>
      <p className={styles.loading} role="status">
        {text}
      </p>
    </div>
  );

  return (
    <div className={styles.page}>
      {selectedRunId === null ? (
        <>
          <PageHeader title="Đánh giá tự động" meta={listUpdatedAt !== null ? `Cập nhật lúc ${listUpdatedAt}` : undefined}>
            <Button variant="secondary" loading={listLoading} onClick={reload}>
              Làm mới
            </Button>
            <Button
              variant="primary"
              loading={triggering}
              disabled={runStatus?.status === 'running'}
              onClick={() => {
                void handleTriggerRun();
              }}
            >
              Chạy đánh giá
            </Button>
          </PageHeader>

          {runStatus?.status === 'running' ? (
            <p className={styles.notice} role="status">
              Đang chạy đánh giá (bắt đầu {formatTime(runStatus.startedAt)})…
            </p>
          ) : null}
          {successNote !== null ? (
            <p className={`${styles.notice} ${styles.ok}`} role="status">
              {successNote}
            </p>
          ) : null}
          {runStatus?.status === 'error' ? (
            <div className={`${styles.notice} ${styles.danger}`} role="alert">
              <p>{runStatus.error ?? 'Lần chạy đánh giá đã lỗi.'}</p>
              <Button
                variant="secondary"
                onClick={() => {
                  void handleTriggerRun();
                }}
              >
                Thử lại
              </Button>
            </div>
          ) : null}

          <Panel flush>
            {listLoading ? (
              loading('Đang tải dữ liệu…')
            ) : listError !== null ? (
              <div className={styles.body}>
                <ErrorState
                  code={listError.code}
                  message={listError.message}
                  requestId={listError.requestId}
                  action={
                    <Button variant="secondary" onClick={reload}>
                      Thử lại
                    </Button>
                  }
                />
              </div>
            ) : runs.length === 0 ? (
              <EmptyState title="Chưa có lần đánh giá nào" description="Bấm Chạy đánh giá để tạo kết quả đầu tiên." />
            ) : (
              <>
                <Table caption="Danh sách các lần chạy đánh giá tự động">
                  <thead>
                    <tr>
                      {['Thời gian', 'Trạng thái', 'Kết quả', 'Nhóm', 'Việc'].map((head) => (
                        <th key={head} scope="col">
                          {head}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {runs.map((run) => (
                      <tr key={run.runId}>
                        <td title={run.runId}>{formatDateTime(run.createdAt)}</td>
                        <td>
                          <EvalStatusBadge status={run.overallStatus} />
                        </td>
                        <td>{countsText(run.combinedSummary)}</td>
                        <td>{run.subjects.length > 0 ? run.subjects.map((subject) => subjectMeta(subject).title).join(' · ') : '—'}</td>
                        <td>
                          <button type="button" className={styles.small} onClick={() => openRun(run.runId)}>
                            Xem chi tiết
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </Table>
                <p className={styles.pager}>
                  <span className={styles.muted}>
                    {runs.length} trên {total} lần gần nhất
                  </span>
                </p>
              </>
            )}
          </Panel>
        </>
      ) : (
        <>
          <div>
            <button type="button" className={`${styles.quiet} ${styles.small}`} onClick={closeRun}>
              <Icon name="back" /> Danh sách đánh giá
            </button>
          </div>
          <PageHeader
            title="Chi tiết đánh giá"
            meta={
              <>
                {selectedRunId}
                {detail !== null && detail.createdAt !== '' ? ` · ${formatDateTime(detail.createdAt)}` : ''}{' '}
                {detail !== null && <EvalStatusBadge status={overall} />}
              </>
            }
          >
            <Button variant="secondary" loading={detailLoading} onClick={reload}>
              Làm mới
            </Button>
            <Button variant="secondary" disabled={detail === null} onClick={downloadReport}>
              <Icon name="download" /> Tải JSON
            </Button>
          </PageHeader>

          <div className={styles.tabs} role="group" aria-label="Lọc theo gate">
            {SUBJECT_FILTERS.map((filter) => (
              <button
                key={filter.value}
                type="button"
                aria-pressed={subjectFilter === filter.value}
                onClick={() => setSubjectFilter(filter.value)}
              >
                {filter.label}
              </button>
            ))}
          </div>

          {detailLoading ? (
            <p className={styles.loading} role="status">
              Đang tải dữ liệu…
            </p>
          ) : detailError !== null ? (
            <ErrorState
              code={detailError.code}
              message={detailError.message}
              requestId={detailError.requestId}
              action={
                <Button variant="secondary" onClick={reload}>
                  Thử lại
                </Button>
              }
            />
          ) : visibleReports.length === 0 ? (
            <EmptyState
              title={
                detail !== null && detail.reports.length > 0
                  ? 'Không có scorecard nào cho gate đã chọn.'
                  : 'Run này không có scorecard nào.'
              }
            />
          ) : (
            visibleReports.map((scorecard) => <SubjectSection key={scorecard.subject} scorecard={scorecard} />)
          )}
          {detailUpdatedAt !== null && detailError === null ? <p className={styles.meta}>Cập nhật lúc {detailUpdatedAt}</p> : null}
        </>
      )}
    </div>
  );
}
