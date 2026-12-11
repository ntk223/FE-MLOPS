import { RiskBadge } from '../components/ui/RiskBadge';
import { AdvisorDashboardInsights } from '../components/advisor/AdvisorDashboardInsights';
import { useEffect, useMemo, useState } from 'react';
import type { ReactElement } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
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
  { value: 'risk_score', label: 'Ưu tiên cần quan tâm' },
  { value: 'uncertainty', label: 'Ưu tiên cần xác minh' },
  { value: 'scored_at', label: 'Đánh giá gần nhất' },
];

const STATUS_OPTIONS: SelectOption[] = [
  { value: '', label: 'Tất cả' },
  { value: 'scored', label: 'Đã có đánh giá' },
  { value: 'insufficient_data', label: 'Thiếu dữ liệu' },
  { value: 'manual_review', label: 'Cần xem xét thủ công' },
  { value: 'no_prediction', label: 'Không có dự đoán' },
];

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
  const [searchParams, setSearchParams] = useSearchParams();
  const filters = useMemo<QueueFilters>(() => {
    const status = searchParams.get('status') ?? '';
    const moduleCode = searchParams.get('module') ?? '';
    const presentationCode = searchParams.get('presentation') ?? '';
    const sortBy = searchParams.get('sort') ?? '';
    return {
      moduleCode: MODULE_OPTIONS.some((option) => option.value === moduleCode) ? moduleCode : '',
      presentationCode: PRESENTATION_OPTIONS.some((option) => option.value === presentationCode) ? presentationCode : '',
      riskState: isPredictionStatus(status) ? status : '',
      sortBy: SORT_OPTIONS.some((option) => option.value === sortBy) ? sortBy as PredictionOrderBy : 'risk_score',
    };
  }, [searchParams]);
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
    const next = { ...filters, ...patch };
    const params = new URLSearchParams();
    if (next.moduleCode) params.set('module', next.moduleCode);
    if (next.presentationCode) params.set('presentation', next.presentationCode);
    if (next.riskState) params.set('status', next.riskState);
    if (next.sortBy !== 'risk_score') params.set('sort', next.sortBy);
    setSearchParams(params);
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
      header: 'Mức nguy cơ',
      render: (row) => <RiskBadge status={row.status} predictedLabel={row.predictedLabel} />,
    },
    {
      key: 'status',
      header: 'Hướng xem xét',
      render: (row) => <div className={styles.rowContext}>
        <StatusBadge status={row.status} reason={row.reviewReason} />
        <span>{row.status === 'manual_review' ? 'Đối chiếu dữ liệu trước khi kết luận'
          : row.status === 'insufficient_data' ? 'Kiểm tra và bổ sung dữ liệu học tập'
          : row.status === 'no_prediction' ? 'Kiểm tra tình trạng cập nhật hồ sơ'
          : row.predictedLabel === null ? 'Kiểm tra kết quả đánh giá'
          : row.predictedLabel === 1 ? 'Xem hoạt động học tập và bài đã nộp'
          : 'Tiếp tục theo dõi việc học'}</span>
      </div>,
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
        <h1 className={styles.title}>Không gian cố vấn</h1>
        <p className={styles.subtitle}>
          Nhận diện hồ sơ cần quan tâm, đối chiếu dữ liệu và lựa chọn hướng hỗ trợ phù hợp.
        </p>
        </div>
        <Button variant="secondary" disabled={loading} onClick={() => setReloadToken((token) => token + 1)}>Tải lại</Button>
      </header>

      <AdvisorDashboardInsights moduleCode={filters.moduleCode} presentationCode={filters.presentationCode}
        reloadToken={reloadToken} onReload={() => setReloadToken((token) => token + 1)}
        onSelectModule={(moduleCode) => handleFilterChange({ moduleCode, riskState: '' })}
        onSelectStatus={(riskState) => handleFilterChange({ riskState })} />

      <div className={styles.listHeading}>
        <div><h2>Danh sách hồ sơ</h2><p>Chọn hồ sơ để xem hoạt động học tập, trao đổi với trợ lý và ghi nhận hỗ trợ.</p></div>
        {queueUpdatedAt && <span>Cập nhật lúc {queueUpdatedAt}</span>}
      </div>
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
          onClick={() => handleFilterChange(DEFAULT_FILTERS)}>Đặt lại</Button>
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
              action={<Button variant="secondary" onClick={() => handleFilterChange(DEFAULT_FILTERS)}>Đặt lại bộ lọc</Button>} />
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
          Mức nguy cơ giúp xác định hồ sơ cần quan tâm. Cố vấn cần xem dữ liệu học tập và trao đổi với sinh viên trước khi quyết định hỗ trợ.
        </p>
      </div>
    </div>
  );
}
