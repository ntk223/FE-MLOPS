import { useEffect, useMemo, useState } from 'react';
import type { ReactElement } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import type { ApiError, PredictionPage, PredictionOrderBy, PredictionStatus, StudentFilters, StudentPrediction } from '../contracts/api';
import { apiClient } from '../api';
import { AdvisorService } from '../features/advisor/advisor-service';
import {
  Button,
  EmptyState,
  ErrorState,
  Icon,
  InfoTip,
  LevelBadge,
  PageHeader,
  Panel,
  RiskBar,
  Select,
  StatusBadge,
  Table,
} from '../components/ui';
import { readSession } from '../utils/session';
import { useScopeOptions } from '../features/reports/scope-options';
import type { SelectOption } from '../components/ui';
import styles from '../components/ui/ui.module.css';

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
  return value === 'scored' || value === 'insufficient_data' || value === 'manual_review' || value === 'no_prediction';
}

export function buildApiFilters(filters: QueueFilters): StudentFilters {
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
        requestId: typeof record.requestId === 'string' ? record.requestId : undefined,
      };
    }
  }
  return {
    code: 'UNKNOWN_ERROR',
    message: 'Không thể tải danh sách ưu tiên. Vui lòng thử lại.',
  };
}

/** Stable unique key of a prediction row. */
function rowKey(row: StudentPrediction): string {
  return `${row.codeModule}-${row.codePresentation}-${row.studentKey}`;
}

/** The queue filters a `/profiles?status=…&module=…` link asks for; anything unknown is ignored. */
export function filtersFromSearch(searchParams: URLSearchParams, presentations: readonly string[]): QueueFilters {
  const status = searchParams.get('status') ?? '';
  const moduleCode = searchParams.get('module') ?? '';
  const sortBy = searchParams.get('sort') ?? '';
  const presentation = searchParams.get('presentation') ?? '';
  return {
    moduleCode: MODULE_OPTIONS.some((option) => option.value === moduleCode) ? moduleCode : '',
    presentationCode: presentations.includes(presentation) ? presentation : '',
    riskState: isPredictionStatus(status) ? status : '',
    sortBy: SORT_OPTIONS.some((option) => option.value === sortBy) ? (sortBy as PredictionOrderBy) : DEFAULT_FILTERS.sortBy,
  };
}

/** A link naming a presentation cannot be checked until the presentation list is known; other links are not delayed. */
export function waitsForPresentations(searchParams: URLSearchParams, ready: boolean): boolean {
  return !ready && (searchParams.get('presentation') ?? '') !== '';
}

export function AdvisorDashboardPage({ onSelect }: AdvisorDashboardPageProps): ReactElement {
  const navigate = useNavigate();
  const { presentations, ready } = useScopeOptions();
  // Advisors read levels in words; scores stay on the admin screens.
  const advisor = readSession()?.role === 'advisor';
  const presentationOptions: SelectOption[] = [{ value: '', label: 'Tất cả' }, ...presentations.map((value) => ({ value, label: value }))];
  const [searchParams, setSearchParams] = useSearchParams();
  const waiting = waitsForPresentations(searchParams, ready);
  // Keyed by value so a presentation list that arrives later does not refetch an unchanged queue.
  const filtersKey = JSON.stringify(filtersFromSearch(searchParams, presentations));
  const filters = useMemo<QueueFilters>(() => JSON.parse(filtersKey) as QueueFilters, [filtersKey]);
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
    if (waiting) {
      setLoading(true);
      return;
    }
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
  }, [filters, offset, reloadToken, waiting]);

  function handleFilterChange(patch: Partial<QueueFilters>): void {
    const next = { ...filters, ...patch };
    const params = new URLSearchParams();
    if (next.moduleCode) params.set('module', next.moduleCode);
    if (next.presentationCode) params.set('presentation', next.presentationCode);
    if (next.riskState) params.set('status', next.riskState);
    if (next.sortBy !== DEFAULT_FILTERS.sortBy) params.set('sort', next.sortBy);
    setSearchParams(params, { replace: true });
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

  const sortLabel = SORT_OPTIONS.find((option) => option.value === filters.sortBy)?.label;
  const pristine = Object.entries(filters).every(([key, value]) => value === DEFAULT_FILTERS[key as keyof QueueFilters]);
  const reset = (): void => {
    setSearchParams({}, { replace: true });
    setOffset(0);
  };
  const reload = (): void => setReloadToken((token) => token + 1);

  return (
    <div className={styles.page}>
      <PageHeader
        title="Hồ sơ học tập"
        back={advisor ? { to: '/overview', label: 'Tổng quan học tập' } : undefined}
        meta={queueUpdatedAt !== null ? `Cập nhật lúc ${queueUpdatedAt}` : undefined}
      >
        {!advisor && (
          <InfoTip end>Vạch trên thanh điểm là ngưỡng cảnh báo. Độ không chắc chắn đo độ gần 50%, không phải khoảng tin cậy.</InfoTip>
        )}
        <Button variant="secondary" disabled={loading} onClick={reload}>
          Tải lại
        </Button>
      </PageHeader>

      <section className={styles.filters} aria-label="Bộ lọc danh sách">
        <Select
          id="filter-module"
          label="Học phần"
          options={MODULE_OPTIONS}
          value={filters.moduleCode}
          onChange={(event) => handleFilterChange({ moduleCode: event.target.value })}
        />
        <Select
          id="filter-presentation"
          label="Kỳ học"
          options={presentationOptions}
          value={filters.presentationCode}
          onChange={(event) => handleFilterChange({ presentationCode: event.target.value })}
        />
        <Select
          id="filter-status"
          label="Trạng thái"
          options={STATUS_OPTIONS}
          value={filters.riskState}
          onChange={(event) => handleFilterChange({ riskState: event.target.value })}
        />
        <Select
          id="filter-sort"
          label="Sắp xếp theo"
          options={SORT_OPTIONS}
          value={filters.sortBy}
          onChange={(event) => handleFilterChange({ sortBy: event.target.value as PredictionOrderBy })}
        />
        {!pristine && (
          <Button variant="ghost" onClick={reset}>
            Đặt lại
          </Button>
        )}
      </section>

      <Panel flush title={loading ? 'Đang tải danh sách…' : error ? 'Chưa tải được danh sách' : `${total.toLocaleString('vi-VN')} hồ sơ`}>
        {loading ? (
          <div className={styles.body}>
            <p className={styles.loading} role="status">
              Đang tải danh sách ưu tiên…
            </p>
          </div>
        ) : error !== null ? (
          <div className={styles.body}>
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
          </div>
        ) : rows.length === 0 ? (
          <EmptyState
            title="Không có hồ sơ khớp bộ lọc"
            description="Thử chọn học phần, kỳ học khác hoặc đặt lại bộ lọc."
            action={
              <Button variant="secondary" onClick={reset}>
                Đặt lại bộ lọc
              </Button>
            }
          />
        ) : (
          <>
            <Table caption={`Danh sách hồ sơ: ${sortLabel}`}>
              <thead>
                <tr>
                  {['Sinh viên', 'Học phần / Kỳ', advisor ? 'Mức nguy cơ' : 'Điểm nguy cơ', 'Trạng thái', 'Hành động'].map((head) => (
                    <th key={head} scope="col">
                      {head}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={rowKey(row)}>
                    <td>
                      <strong>{row.studentKey}</strong>
                    </td>
                    <td className={styles.nowrap}>
                      {row.codeModule} · {row.codePresentation}
                    </td>
                    <td>
                      {row.status === 'scored' && advisor ? (
                        row.predictedLabel === null ? (
                          <span className={styles.muted}>Chưa xác định</span>
                        ) : (
                          <LevelBadge level={row.predictedLabel === 1 ? 'Cao' : 'Thấp'} />
                        )
                      ) : row.status === 'scored' ? (
                        <RiskBar riskScore={row.riskScore} threshold={row.threshold} uncertainty={row.uncertainty} />
                      ) : (
                        <span className={styles.muted}>{NO_SCORE_REASONS[row.status]}</span>
                      )}
                    </td>
                    <td>
                      {row.reviewReason !== null ? (
                        <StatusBadge status={row.status} reason={row.reviewReason} />
                      ) : (
                        <StatusBadge status={row.status} />
                      )}
                    </td>
                    <td>
                      <button type="button" className={styles.small} onClick={() => openProfile(row)}>
                        Xem hồ sơ
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </Table>
            <div className={styles.pager}>
              <span className={styles.muted}>
                {offset + 1}–{offset + rows.length} trên {total}
              </span>
              <Button variant="secondary" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}>
                <Icon name="back" /> Trước
              </Button>
              <Button variant="secondary" disabled={!hasMore} onClick={() => setOffset(offset + PAGE_SIZE)}>
                Sau
              </Button>
            </div>
          </>
        )}
      </Panel>
    </div>
  );
}
