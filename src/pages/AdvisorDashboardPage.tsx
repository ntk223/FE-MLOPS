import { useEffect, useState } from 'react';
import type { ReactElement } from 'react';
import { useNavigate } from 'react-router-dom';
import type {
  ApiError,
  PredictionPage,
  PredictionOrderBy,
  PredictionStatus,
  StudentFilters,
  StudentPrediction,
} from '../contracts/api';
import { apiClient } from '../api';
import { AdvisorService } from '../features/advisor/advisor-service';
import {
  Button,
  DataTable,
  EmptyState,
  ErrorState,
  RiskBar,
  Select,
  StatusBadge,
} from '../components/ui';
import type { DataTableColumn, SelectOption } from '../components/ui';
import styles from './AdvisorDashboardPage.module.css';

export interface AdvisorDashboardPageProps {
  /**
   * Legacy prop kept for App.tsx compatibility. The page loads its own data
   * through AdvisorService; this prop is intentionally not rendered.
   */
  predictions?: StudentPrediction[];
  /** Legacy prop kept for App.tsx compatibility; invoked when a row is opened. */
  onSelect?: (ref: StudentPrediction) => void;
}

const PAGE_SIZE = 15;

const advisorService = new AdvisorService(apiClient);

interface QueueFilters {
  moduleCode: string;
  presentationCode: string;
  riskState: string;
  sortBy: PredictionOrderBy;
}

const DEFAULT_FILTERS: QueueFilters = {
  moduleCode: '',
  presentationCode: '',
  riskState: '',
  sortBy: 'risk_score',
};

const MODULE_OPTIONS: SelectOption[] = [
  { value: '', label: 'Tất cả' },
  { value: 'AAA', label: 'AAA' },
  { value: 'BBB', label: 'BBB' },
  { value: 'CCC', label: 'CCC' },
  { value: 'DDD', label: 'DDD' },
  { value: 'EEE', label: 'EEE' },
  { value: 'FFF', label: 'FFF' },
  { value: 'GGG', label: 'GGG' },
];

const PRESENTATION_OPTIONS: SelectOption[] = [
  { value: '', label: 'Tất cả' },
  { value: '2013B', label: '2013B' },
  { value: '2013J', label: '2013J' },
  { value: '2014B', label: '2014B' },
  { value: '2014J', label: '2014J' },
];

const SORT_OPTIONS: SelectOption[] = [
  { value: 'risk_score', label: 'Điểm nguy cơ cao nhất' },
  { value: 'uncertainty', label: 'Độ không chắc chắn cao nhất' },
  { value: 'scored_at', label: 'Chấm điểm gần nhất' },
];

const STATUS_OPTIONS: SelectOption[] = [
  { value: '', label: 'Tất cả' },
  { value: 'scored', label: 'Có điểm nguy cơ' },
  { value: 'insufficient_data', label: 'Thiếu dữ liệu' },
  { value: 'manual_review', label: 'Cần xem xét thủ công' },
  { value: 'no_prediction', label: 'Không có dự đoán' },
];

/**
 * §3.9-bis: non-scored statuses must show an explicit reason label instead of
 * a bar or a default score.
 */
const NO_SCORE_REASONS: Record<Exclude<PredictionStatus, 'scored'>, string> = {
  insufficient_data: 'Thiếu dữ liệu để chấm điểm',
  manual_review: 'Chờ xem xét thủ công',
  no_prediction: 'Không có dự đoán',
};

function isPredictionStatus(value: string): value is PredictionStatus {
  return (
    value === 'scored' ||
    value === 'insufficient_data' ||
    value === 'manual_review' ||
    value === 'no_prediction'
  );
}

function buildApiFilters(filters: QueueFilters): StudentFilters {
  const apiFilters: StudentFilters = {};
  if (filters.moduleCode !== '') {
    apiFilters.codeModule = filters.moduleCode;
  }
  if (filters.presentationCode !== '') {
    apiFilters.codePresentation = filters.presentationCode;
  }
  if (isPredictionStatus(filters.riskState)) {
    apiFilters.status = filters.riskState;
  }
  return apiFilters;
}

function toApiError(error: unknown): ApiError {
  if (typeof error === 'object' && error !== null) {
    const record = error as Record<string, unknown>;
    if (typeof record.code === 'string' && typeof record.message === 'string') {
      return {
        code: record.code,
        message: record.message,
        requestId:
          typeof record.requestId === 'string' ? record.requestId : undefined,
      };
    }
  }
  return {
    code: 'UNKNOWN_ERROR',
    message: 'Không thể tải danh sách ưu tiên. Vui lòng thử lại.',
  };
}

/** Stable unique key of a prediction row (same as DataTable getRowKey). */
function rowKey(row: StudentPrediction): string {
  return `${row.codeModule}-${row.codePresentation}-${row.studentKey}`;
}

export function AdvisorDashboardPage({
  onSelect,
}: AdvisorDashboardPageProps): ReactElement {
  const navigate = useNavigate();
  const [filters, setFilters] = useState<QueueFilters>(DEFAULT_FILTERS);
  const [offset, setOffset] = useState(0);
  const [rows, setRows] = useState<StudentPrediction[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<ApiError | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [reloadToken, setReloadToken] = useState(0);

  /** "Cập nhật lúc HH:mm:ss" — set sau mỗi lần fetch hàng đợi thành công. */
  const [queueUpdatedAt, setQueueUpdatedAt] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    advisorService
      .getPriorityQueue({
        ...buildApiFilters(filters),
        orderBy: filters.sortBy,
        limit: PAGE_SIZE,
        offset,
      })
      .then((page: PredictionPage) => {
        if (cancelled) {
          return;
        }
        setRows(page.items);
        setTotal(page.total);
        setHasMore(offset + page.items.length < page.total);
        setQueueUpdatedAt(
          new Intl.DateTimeFormat('vi-VN', {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
          }).format(new Date()),
        );
        setLoading(false);
      })
      .catch((cause: unknown) => {
        if (cancelled) {
          return;
        }
        setError(toApiError(cause));
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [filters, offset, reloadToken]);

  function handleFilterChange(patch: Partial<QueueFilters>): void {
    setFilters((previous) => ({ ...previous, ...patch }));
    setOffset(0);
  }

  function openProfile(row: StudentPrediction): void {
    onSelect?.(row);
    navigate(
      `/predictions/${encodeURIComponent(row.codeModule)}` +
        `/${encodeURIComponent(row.codePresentation)}` +
        `/${encodeURIComponent(row.studentKey)}`,
    );
  }

  const columns: Array<DataTableColumn<StudentPrediction>> = [
    {
      key: 'student',
      header: 'Sinh viên',
      render: (row) => (
        <button
          type="button"
          className={styles.studentLink}
          onClick={() => openProfile(row)}
        >
          <span className={styles.studentAvatar} aria-hidden="true">SV</span>
          <span>{row.studentKey}</span>
        </button>
      ),
    },
    {
      key: 'module',
      header: 'Học phần / Kỳ',
      render: (row) => `${row.codeModule} · ${row.codePresentation}`,
    },
    {
      key: 'risk',
      header: 'Điểm nguy cơ',
      render: (row) => {
        if (row.status === 'scored') {
          return (
            <RiskBar
              riskScore={row.riskScore}
              threshold={row.threshold}
              uncertainty={row.uncertainty}
            />
          );
        }
        return (
          <span
            className={
              row.status === 'insufficient_data'
                ? styles.noScoreReason
                : `${styles.noScoreReason} ${styles.noScoreReasonWarn}`
            }
          >
            {NO_SCORE_REASONS[row.status]}
          </span>
        );
      },
    },
    {
      key: 'status',
      header: 'Trạng thái',
      render: (row) =>
        row.reviewReason !== null ? (
          <StatusBadge status={row.status} reason={row.reviewReason} />
        ) : (
          <StatusBadge status={row.status} />
        ),
    },
    {
      key: 'actions',
      header: 'Hành động',
      render: (row) => (
        <Button
          variant="secondary"
          onClick={() => openProfile(row)}
        >
          Xem hồ sơ
        </Button>
      ),
    },
  ];

  const rangeStart = rows.length > 0 ? offset + 1 : 0;
  const rangeEnd = offset + rows.length;
  // Backend trả total thật — phân trang chính xác, không cần heuristic.
  const totalLabel = `${total}`;

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div>
        <p className={styles.eyebrow}>Đồng hành cùng sinh viên</p>
        <h1 className={styles.title}>Theo dõi học tập</h1>
        <p className={styles.subtitle}>
          Nhận diện hồ sơ cần quan tâm, đối chiếu dữ liệu và lựa chọn hướng hỗ trợ phù hợp.
        </p>
        </div>
        <Button variant="secondary" disabled={loading} onClick={() => setReloadToken((token) => token + 1)}>Tải lại</Button>
      </header>

      <section className={styles.supportGuide} aria-label="Quy trình hỗ trợ học tập">
        <div><span className={styles.stepNumber}>01</span><span><strong>Quan sát</strong><small>Xem điểm và trạng thái hồ sơ</small></span></div>
        <div><span className={styles.stepNumber}>02</span><span><strong>Thấu hiểu</strong><small>Đối chiếu tín hiệu học tập</small></span></div>
        <div><span className={styles.stepNumber}>03</span><span><strong>Đồng hành</strong><small>Rà soát, trao đổi và ghi nhận</small></span></div>
      </section>
      <section className={styles.filterBar} aria-label="Bộ lọc danh sách">
        <Select
          id="filter-module"
          label="Học phần"
          options={MODULE_OPTIONS}
          value={filters.moduleCode}
          onChange={(event) =>
            handleFilterChange({ moduleCode: event.target.value })
          }
        />
        <Select
          id="filter-presentation"
          label="Kỳ học"
          options={PRESENTATION_OPTIONS}
          value={filters.presentationCode}
          onChange={(event) =>
            handleFilterChange({ presentationCode: event.target.value })
          }
        />
        <Select
          id="filter-status"
          label="Trạng thái"
          options={STATUS_OPTIONS}
          value={filters.riskState}
          onChange={(event) =>
            handleFilterChange({ riskState: event.target.value })
          }
        />
        <Select id="filter-sort" label="Sắp xếp theo" options={SORT_OPTIONS} value={filters.sortBy}
          onChange={(event) => handleFilterChange({ sortBy: event.target.value as PredictionOrderBy })} />
        <Button variant="ghost" disabled={Object.entries(filters).every(([key, value]) => value === DEFAULT_FILTERS[key as keyof QueueFilters])}
          onClick={() => { setFilters(DEFAULT_FILTERS); setOffset(0); }}>Đặt lại</Button>
      </section>

      <div className={styles.resultsInfo}>
        <p role="status" aria-live="polite">{loading ? 'Đang tải danh sách…' : error ? 'Chưa tải được danh sách' : `${total.toLocaleString('vi-VN')} hồ sơ · ${SORT_OPTIONS.find((option) => option.value === filters.sortBy)?.label}`}</p>
        <span className={styles.scrollHint}>Vuốt ngang để xem đủ bảng</span>
      </div>
      <div className={styles.tableRegion} aria-busy={loading}>
        <div className={styles.tableCard}>
          {loading ? (
            <div className={styles.skeleton} role="status" aria-label="Đang tải danh sách ưu tiên…">
              {Array.from({ length: 4 }, (_, index) => (
                <div
                  key={index}
                  className={styles.skeletonRow}
                  style={{ width: `${100 - index * 7}%` }}
                />
              ))}
            </div>
          ) : error !== null ? (
            <div className={styles.errorBox}>
              <ErrorState
                code={error.code}
                message={error.message}
                requestId={error.requestId}
              />
              <div className={styles.errorActions}>
                <Button
                  variant="secondary"
                  onClick={() => setReloadToken((token) => token + 1)}
                >
                  Thử lại
                </Button>
              </div>
            </div>
          ) : rows.length === 0 ? (
            <EmptyState title="Không có hồ sơ khớp bộ lọc" description="Thử chọn học phần, kỳ học khác hoặc đặt lại bộ lọc."
              action={<Button variant="secondary" onClick={() => { setFilters(DEFAULT_FILTERS); setOffset(0); }}>Đặt lại bộ lọc</Button>} />
          ) : (
            <>
              <DataTable
                columns={columns}
                rows={rows}
                getRowKey={rowKey}
                caption={`Danh sách hồ sơ: ${SORT_OPTIONS.find((option) => option.value === filters.sortBy)?.label}`}
              />
              <div className={styles.tableFooter}>
                <span className={styles.rangeText}>
                  Hiển thị <strong>{rangeStart}–{rangeEnd}</strong> trên{' '}
                  <strong>{totalLabel}</strong> sinh viên
                </span>
                <div className={styles.paginationActions}>
                  <Button
                    variant="secondary"
                    disabled={offset === 0}
                    onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}
                  >
                    ← Trước
                  </Button>
                  <Button
                    variant="secondary"
                    disabled={!hasMore}
                    onClick={() => setOffset(offset + PAGE_SIZE)}
                  >
                    Sau →
                  </Button>
                </div>
              </div>
            </>
          )}
        </div>
        <p className={styles.updatedAt}>
          {queueUpdatedAt !== null ? `Cập nhật lúc ${queueUpdatedAt} · ` : ''}
          Vạch trên thanh điểm là ngưỡng cảnh báo. Chỉ số không chắc chắn đo độ gần 50%, không phải khoảng tin cậy. Trạng thái thiếu dữ liệu cần được xem xét riêng.
        </p>
      </div>
    </div>
  );
}
