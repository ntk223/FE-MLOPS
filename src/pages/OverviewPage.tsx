import { LlmHealthPanel } from '../components/LlmHealth';
import { MonitoringAlertsPanel } from '../components/MonitoringAlerts';
import { useEffect, useState } from 'react';
import type { ReactElement } from 'react';
import { Link } from 'react-router-dom';
import type { ApiError } from '../contracts/api';
import type { AuditLog, AuditLogListResult, EvaluationRunListResult, EvaluationRunSummary, QueueStats } from '../api/client';
import { AdminStatisticsPanel } from '../components/admin/AdminStatisticsPanel';
import { AdvisorOverviewPage } from './AdvisorOverviewPage';
import { apiClient } from '../api';
import { actionLabel, actionTone, entityLabel } from '../features/audit/audit-labels';
import { Button, ErrorState, PageHeader, Panel } from '../components/ui';
import styles from '../components/ui/ui.module.css';
import { toneClass } from './AuditPage';

/** Học phần theo dõi rủi ro — module lỗi/không có sinh viên flagged → bỏ qua. */
const MODULE_CODES: readonly string[] = ['AAA', 'BBB', 'CCC', 'DDD', 'EEE', 'FFF', 'GGG'];

const ACTIVITY_LIMIT = 6;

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
    message: 'Không thể tải tổng quan hệ thống. Vui lòng thử lại.',
  };
}

/* ------------------------------------------------------------------ */
/* Định dạng thời gian vi-VN                                           */
/* ------------------------------------------------------------------ */

const UPDATED_FORMATTER = new Intl.DateTimeFormat('vi-VN', {
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
});

/** "Cập nhật lúc HH:mm:ss" sau mỗi lần fetch thành công. */
function nowTimeString(): string {
  return UPDATED_FORMATTER.format(new Date());
}

const EVAL_DATE_FORMATTER = new Intl.DateTimeFormat('vi-VN', {
  dateStyle: 'medium',
  timeStyle: 'short',
});

function formatEvalDateTime(iso: string): string {
  if (iso === '') {
    return '—';
  }
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return iso;
  }
  return EVAL_DATE_FORMATTER.format(date);
}

const SHORT_TIME_FORMATTER = new Intl.DateTimeFormat('vi-VN', {
  hour: '2-digit',
  minute: '2-digit',
});

/** Giờ ngắn "HH:mm" cho dòng hoạt động gần đây. */
function formatShortTime(iso: string): string {
  const date = new Date(iso);
  if (iso === '' || Number.isNaN(date.getTime())) {
    return '—';
  }
  return SHORT_TIME_FORMATTER.format(date);
}

/** One module: share of tracked students above the model threshold. */
interface ModuleRiskRow {
  codeModule: string;
  flaggedTotal: number;
  aboveThreshold: number;
  percent: number;
}

/** Chuyển kết quả getQueueStats({codeModule}) → hàng chart; 0 flagged → bỏ. */
function toRiskRow(codeModule: string, stats: QueueStats): ModuleRiskRow | null {
  if (stats.flaggedTotal <= 0) {
    return null;
  }
  return {
    codeModule,
    flaggedTotal: stats.flaggedTotal,
    aboveThreshold: stats.aboveThreshold,
    percent: Math.round((stats.aboveThreshold / stats.flaggedTotal) * 100),
  };
}

function RiskBarRow({ row }: { row: ModuleRiskRow }): ReactElement {
  return (
    <div className={styles.barRow}>
      <strong>{row.codeModule}</strong>
      <div
        className={styles.bar}
        role="img"
        aria-label={`${row.codeModule}: ${row.aboveThreshold}/${row.flaggedTotal} sinh viên vượt ngưỡng (${row.percent}%)`}
      >
        <span className={styles.barDone} style={{ width: `${row.percent}%` }} />
      </div>
      <span className={styles.nowrap}>
        {row.aboveThreshold}/{row.flaggedTotal}
      </span>
    </div>
  );
}

const OVERALL: Record<string, [string, string]> = {
  pass: ['ok', 'Đạt'],
  warn: ['warn', 'Cảnh báo'],
  fail: ['danger', 'Không đạt'],
  skipped: ['', 'Bỏ qua'],
};

function LatestEvaluation({ run }: { run: EvaluationRunSummary | null }): ReactElement {
  if (run === null) return <p className={styles.muted}>Chưa có lần đánh giá nào.</p>;
  const [tone, label] = OVERALL[run.overallStatus] ?? OVERALL.skipped;
  const summary = run.combinedSummary;
  return (
    <div className={styles.stackTight}>
      <p className={styles.inline}>
        <span className={`${styles.badge} ${tone ? styles[tone] : ''}`}>{label}</span>
        <span className={styles.muted}>{formatEvalDateTime(run.createdAt)}</span>
      </p>
      <p>
        {summary.pass} đạt · {summary.warn} cảnh báo · {summary.fail} lỗi
      </p>
      <p className={styles.meta}>{run.runId}</p>
    </div>
  );
}

function ActivityRow({ log }: { log: AuditLog }): ReactElement {
  return (
    <li className={styles.inline}>
      <span className={styles.muted}>{formatShortTime(log.at)}</span>
      <span className={`${styles.badge} ${toneClass[actionTone(log.action)]}`}>{actionLabel(log.action)}</span>
      <span>{log.actorName ?? 'Hệ thống'}</span>
      <span className={styles.meta}>
        {entityLabel(log.entity)}
        {log.entityId !== null ? ` #${log.entityId}` : ''}
      </span>
    </li>
  );
}

export type OverviewVariant = 'admin' | 'advisor';

/** Admin sees the system overview; advisors get the learning overview. */
export function OverviewPage({ variant = 'admin' }: { variant?: OverviewVariant }): ReactElement {
  return variant === 'advisor' ? <AdvisorOverviewPage /> : <SystemOverviewPage />;
}

function SystemOverviewPage(): ReactElement {
  const [adminChartDays, setAdminChartDays] = useState(7);
  const [stats, setStats] = useState<QueueStats | null>(null);
  const [moduleRows, setModuleRows] = useState<ModuleRiskRow[]>([]);
  const [latestRun, setLatestRun] = useState<EvaluationRunSummary | null>(null);
  const [recentLogs, setRecentLogs] = useState<AuditLogListResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<ApiError | null>(null);
  /** Bumped by "Làm mới" / "Thử lại" to refetch. */
  const [reloadToken, setReloadToken] = useState(0);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    // The main counts are required; the other blocks fall back to empty.
    Promise.all([
      apiClient.getQueueStats({}),
      Promise.allSettled(MODULE_CODES.map((codeModule) => apiClient.getQueueStats({ codeModule }))),
      apiClient.listEvaluations(1).catch((): EvaluationRunListResult | null => null),
      apiClient.listAuditLogs({ limit: ACTIVITY_LIMIT }).catch((): AuditLogListResult | null => null),
    ])
      .then(([mainStats, moduleSettled, evalResult, logResult]) => {
        if (cancelled) return;
        const rows = moduleSettled
          .map((settled, index) => (settled.status === 'fulfilled' ? toRiskRow(MODULE_CODES[index], settled.value) : null))
          .filter((row): row is ModuleRiskRow => row !== null)
          // Highest share first, then the larger group.
          .sort((a, b) => b.percent - a.percent || b.flaggedTotal - a.flaggedTotal);
        setStats(mainStats);
        setModuleRows(rows);
        setLatestRun(evalResult?.runs[0] ?? null);
        setRecentLogs(logResult);
        setUpdatedAt(nowTimeString());
        setLoading(false);
      })
      .catch((cause: unknown) => {
        if (cancelled) return;
        setError(toApiError(cause));
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [reloadToken]);

  const reload = (): void => setReloadToken((token) => token + 1);
  const counts: [string, number][] = [
    ['Sinh viên đang theo dõi', stats?.flaggedTotal ?? 0],
    ['Vượt ngưỡng của mô hình', stats?.aboveThreshold ?? 0],
    ['Cần xem xét thủ công', stats?.manualReview ?? 0],
    ['Thiếu dữ liệu', stats?.insufficientData ?? 0],
  ];

  return (
    <div className={styles.page}>
      <PageHeader title="Tổng quan" meta={updatedAt !== null ? `Cập nhật lúc ${updatedAt}` : undefined}>
        <Button variant="secondary" loading={loading} onClick={reload}>
          Làm mới
        </Button>
      </PageHeader>

      <MonitoringAlertsPanel key={reloadToken} />

      {loading ? (
        <p className={styles.loading} role="status">
          Đang tải tổng quan…
        </p>
      ) : error !== null ? (
        <ErrorState
          code={error.code}
          message={error.message}
          requestId={error.requestId}
          action={
            <Button variant="secondary" onClick={reload}>
              Thử lại
            </Button>
          }
        />
      ) : (
        <>
          <ul className={styles.stats}>
            {counts.map(([label, value]) => (
              <li key={label}>
                <span>{label}</span>
                <strong>{value.toLocaleString('vi-VN')}</strong>
              </li>
            ))}
          </ul>
          <AdminStatisticsPanel reloadToken={reloadToken} days={adminChartDays} onDaysChange={setAdminChartDays} />
          <div className={styles.split}>
            <Panel title="Vượt ngưỡng theo học phần">
              {moduleRows.length === 0 ? (
                <p className={styles.muted}>Chưa có dữ liệu cho học phần nào.</p>
              ) : (
                moduleRows.map((row) => <RiskBarRow key={row.codeModule} row={row} />)
              )}
            </Panel>
            <Panel title="Đánh giá gần nhất" actions={<Link to="/evaluations">Xem chi tiết</Link>}>
              <LatestEvaluation run={latestRun} />
            </Panel>
          </div>
          <LlmHealthPanel />
          <Panel title="Hoạt động gần đây" actions={<Link to="/audit">Xem tất cả</Link>}>
            {recentLogs === null || recentLogs.logs.length === 0 ? (
              <p className={styles.muted}>Chưa có hoạt động nào.</p>
            ) : (
              <ul className={styles.plainList}>
                {recentLogs.logs.map((log) => (
                  <ActivityRow key={log.logId} log={log} />
                ))}
              </ul>
            )}
          </Panel>
        </>
      )}
    </div>
  );
}
