import { useEffect, useState } from 'react';
import type { ReactElement } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { apiClient } from '../api';
import type { QueueStats } from '../api/client';
import type { PredictionStatus, StudentPrediction } from '../contracts/api';
import { useScopeOptions } from '../features/reports/scope-options';
import { Button, EmptyState, LevelBadge, PageHeader, Panel, Table } from '../components/ui';
import { LoadError } from '../components/ui/LoadError';
import styles from '../components/ui/ui.module.css';

const MODULE_CODES: readonly string[] = ['AAA', 'BBB', 'CCC', 'DDD', 'EEE', 'FFF', 'GGG'];

const STATUSES: ReadonlyArray<{ status: PredictionStatus; label: string; count: (stats: QueueStats) => number }> = [
  { status: 'scored', label: 'Đã có đánh giá', count: (s) => s.scored },
  { status: 'manual_review', label: 'Cần cố vấn xem xét', count: (s) => s.manualReview },
  { status: 'insufficient_data', label: 'Thiếu dữ liệu', count: (s) => s.insufficientData },
  { status: 'no_prediction', label: 'Chưa có đánh giá', count: (s) => s.noPrediction },
];

/** The filtered profile list behind a number or a bar. */
export function overviewTarget(filter: { status?: PredictionStatus; module?: string } = {}): string {
  const params = new URLSearchParams();
  if (filter.status) params.set('status', filter.status);
  if (filter.module) params.set('module', filter.module);
  const query = params.toString();
  return query ? `/profiles?${query}` : '/profiles';
}

const profileUrl = (row: StudentPrediction): string =>
  `/predictions/${encodeURIComponent(row.codeModule)}/${encodeURIComponent(row.codePresentation)}/${encodeURIComponent(row.studentKey)}`;

interface ModuleStats {
  code: string;
  stats: QueueStats;
}

interface Overview {
  stats: QueueStats;
  modules: ModuleStats[];
  missing: number;
}

export function NoAssignedProfiles(): ReactElement {
  return (
    <EmptyState title="Chưa có hồ sơ nào trong kỳ hiện tại" description="Tổng quan hiện khi bạn được phân công sinh viên trong kỳ này." />
  );
}

export function AdvisorOverviewPage(): ReactElement {
  const navigate = useNavigate();
  const { current } = useScopeOptions();
  const [reload, setReload] = useState(0);
  const [overview, setOverview] = useState<Overview | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [rows, setRows] = useState<StudentPrediction[] | null>(null);
  const [rowsError, setRowsError] = useState<unknown>(null);

  useEffect(() => {
    let active = true;
    setOverview(null);
    setError(null);
    setRows(null);
    setRowsError(null);
    // The server limits both calls to the students assigned to this advisor.
    Promise.all([
      apiClient.getQueueStats({}),
      Promise.allSettled(MODULE_CODES.map((codeModule) => apiClient.getQueueStats({ codeModule }))),
    ])
      .then(([stats, settled]) => {
        if (!active) return;
        const modules = settled.flatMap((result, index) =>
          result.status === 'fulfilled' && result.value.flaggedTotal > 0 ? [{ code: MODULE_CODES[index], stats: result.value }] : [],
        );
        setOverview({ stats, modules, missing: settled.filter((result) => result.status === 'rejected').length });
      })
      .catch((cause: unknown) => {
        if (active) setError(cause);
      });
    apiClient
      .listPredictions({ status: 'scored', orderBy: 'risk_score', limit: 5 })
      .then((page) => {
        if (active) setRows(page.items);
      })
      .catch((cause: unknown) => {
        if (active) setRowsError(cause);
      });
    return () => {
      active = false;
    };
  }, [reload]);

  const retry = (): void => setReload((token) => token + 1);
  const loading = (text: string) => (
    <p className={styles.loading} role="status">
      {text}
    </p>
  );
  const scale = Math.max(1, ...(overview?.modules.map((m) => m.stats.flaggedTotal) ?? []));

  return (
    <div className={styles.page}>
      <PageHeader title="Tổng quan học tập" meta={`Sinh viên được phân công cho bạn${current ? ` · Kỳ ${current}` : ''}`}>
        <Button variant="secondary" onClick={retry}>
          Làm mới
        </Button>
        <Link className={`${styles.linkButton} ${styles.buttonPrimary}`} to="/priority-list">
          Mở bảng việc
        </Link>
      </PageHeader>

      {error ? (
        <LoadError error={error} message="Chưa tải được tổng quan. Bạn vẫn có thể mở bảng việc." onRetry={retry} />
      ) : !overview ? (
        loading('Đang tải tổng quan…')
      ) : overview.stats.flaggedTotal === 0 ? (
        <NoAssignedProfiles />
      ) : (
        <>
          <ul className={styles.stats}>
            {(
              [
                ['Hồ sơ đang theo dõi', overview.stats.flaggedTotal, overviewTarget()],
                ['Cần quan tâm', overview.stats.aboveThreshold, overviewTarget({ status: 'scored' })],
                ['Chờ cố vấn xem xét', overview.stats.manualReview, overviewTarget({ status: 'manual_review' })],
                ['Cần bổ sung dữ liệu', overview.stats.insufficientData, overviewTarget({ status: 'insufficient_data' })],
              ] as const
            ).map(([label, value, to]) => (
              <li key={label}>
                <span>{label}</span>
                <strong>{value.toLocaleString('vi-VN')}</strong>
                <Link to={to} aria-label={`Xem danh sách: ${label}`}>
                  Xem danh sách
                </Link>
              </li>
            ))}
          </ul>
          <div className={styles.fluidHalves}>
            <Panel title="Hồ sơ theo học phần">
              {overview.modules.length === 0 ? (
                <p className={styles.muted}>Chưa có hồ sơ nào.</p>
              ) : (
                <div className={styles.stackTight}>
                  <div className={styles.legend}>
                    <span>
                      <i className={styles.barDone} />
                      Cần quan tâm
                    </span>
                    <span>
                      <i className={styles.barTodo} />
                      Hồ sơ khác
                    </span>
                  </div>
                  {overview.modules.map(({ code, stats }) => (
                    <button
                      key={code}
                      type="button"
                      className={`${styles.barRow} ${styles.barButton}`}
                      aria-label={`Học phần ${code}: ${stats.aboveThreshold} cần quan tâm trên ${stats.flaggedTotal} hồ sơ. Xem danh sách.`}
                      onClick={() => navigate(overviewTarget({ module: code }))}
                    >
                      <strong>{code}</strong>
                      <span className={styles.bar} aria-hidden="true">
                        <span className={styles.barDone} style={{ width: `${(stats.aboveThreshold / scale) * 100}%` }} />
                        <span
                          className={styles.barTodo}
                          style={{ width: `${((stats.flaggedTotal - stats.aboveThreshold) / scale) * 100}%` }}
                        />
                      </span>
                      <span className={styles.nowrap}>
                        {stats.aboveThreshold}/{stats.flaggedTotal}
                      </span>
                    </button>
                  ))}
                </div>
              )}
              {overview.missing > 0 && (
                <p role="status" className={styles.muted}>
                  Chưa tải được {overview.missing} học phần. Bấm Làm mới để thử lại.
                </p>
              )}
            </Panel>
            <Panel title="Tình trạng hồ sơ">
              <div className={styles.stackTight}>
                {STATUSES.map(({ status, label, count }) => {
                  const value = count(overview.stats);
                  return (
                    <button
                      key={status}
                      type="button"
                      className={`${styles.barRow} ${styles.barButton}`}
                      aria-label={`${label}: ${value} hồ sơ. Xem danh sách.`}
                      onClick={() => navigate(overviewTarget({ status }))}
                    >
                      <span>{label}</span>
                      <span className={styles.bar} aria-hidden="true">
                        <span
                          className={styles.barDone}
                          style={{ width: `${(value / Math.max(1, overview.stats.flaggedTotal)) * 100}%` }}
                        />
                      </span>
                      <span className={styles.nowrap}>{value}</span>
                    </button>
                  );
                })}
              </div>
            </Panel>
          </div>
        </>
      )}

      <Panel flush title="Hồ sơ nên xem trước" actions={<Link to={overviewTarget({ status: 'scored' })}>Xem danh sách</Link>}>
        {rowsError ? (
          <LoadError error={rowsError} message="Chưa tải được danh sách hồ sơ." onRetry={retry} />
        ) : rows === null ? (
          loading('Đang tải hồ sơ…')
        ) : rows.length === 0 ? (
          <div className={styles.body}>
            <p className={styles.muted}>Chưa có hồ sơ nào được đánh giá.</p>
          </div>
        ) : (
          <Table caption="Năm hồ sơ cần xem trước">
            <thead>
              <tr>
                {['Sinh viên', 'Học phần / Kỳ', 'Mức nguy cơ'].map((head) => (
                  <th key={head} scope="col">
                    {head}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={`${row.codeModule}-${row.codePresentation}-${row.studentKey}`}>
                  <th scope="row">
                    <Link to={profileUrl(row)}>{row.studentKey}</Link>
                  </th>
                  <td>
                    {row.codeModule} · {row.codePresentation}
                  </td>
                  <td>
                    {row.predictedLabel === null ? (
                      <span className={styles.muted}>Chưa xác định</span>
                    ) : (
                      <LevelBadge level={row.predictedLabel === 1 ? 'Cao' : 'Thấp'} />
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Panel>
      <p className={styles.muted}>
        Mở hồ sơ để xem hoạt động học tập, trao đổi với sinh viên rồi ghi nhận kết quả. Việc cần làm tiếp nằm ở{' '}
        <Link to="/follow-ups">Theo dõi đến hạn</Link>.
      </p>
    </div>
  );
}
