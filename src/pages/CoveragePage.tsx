/** SCR-05: aggregate coverage for managers and admins. No student identities. */
import { useRef, useState } from 'react';
import { LoadError } from '../components/ui/LoadError';
import { Icon, InfoTip, PageHeader, Panel, Table } from '../components/ui';
import { emptyScope, reportsApi } from '../features/reports/api';
import type { Coverage, CoverageRow, Distribution, Observations, Scope, SuppressionReason } from '../features/reports/api';
import { cleanCoverageCsv, exportError, saveBlob } from '../features/reports/download';
import { count, dash, dateTime, percent } from '../features/reports/format';
import { ScopeFilters } from '../features/reports/ScopeFilters';
import { termFile, termLabel, useCurrentTerm } from '../features/reports/scope-options';
import { useLoad } from '../features/reports/use-load';
import type { Loaded } from '../features/reports/use-load';
import { boardApi } from '../features/advisor/board-api';
import type { BoardMetrics } from '../features/advisor/board-api';
import { DISMISS_REASONS } from '../features/advisor/board-api';
import { DemoClockBar } from '../components/DemoClockBar';
import { readSession } from '../utils/session';
import { observations as observationLabels, outcomes as outcomeLabels } from './SupportProfilePage';
import styles from '../components/ui/ui.module.css';

/** The server sends `null` for a hidden count and says why in `suppressed_reasons`; 0 is a real zero. */
export const LOW = '<10';
export const HIDDEN = 'Ẩn để bảo vệ số nhỏ';
/** A hidden count is never shown as 0, NaN or blank. */
export const shown = (value: number | null | undefined, reason?: SuppressionReason): string =>
  value == null || Number.isNaN(value) ? (reason === 'complementary' ? HIDDEN : LOW) : count(value);
type Field =
  'students' | 'needing_contact' | 'not_yet_contacted' | 'needs_review' | 'follow_ups_overdue' | 'contacted_last_7d' | 'open_cases';
const field =
  (name: Field) =>
  (row: CoverageRow): string =>
    shown(row[name], row.suppressed_reasons?.[name]);
/** A figure computed from two counts is hidden when either one is; no need to contact is a real zero. */
const uncontacted = (row: CoverageRow): string => {
  if (row.needing_contact === 0) return count(0);
  return row.needing_contact == null || row.contacted_last_7d == null ? HIDDEN : count(row.needing_contact - row.contacted_last_7d);
};
const contactRate = (row: CoverageRow, none: string): string => {
  if (row.needing_contact === 0) return none;
  return row.needing_contact == null || row.contacted_last_7d == null ? HIDDEN : percent(row.contacted_last_7d / row.needing_contact);
};

export function CoverageTotals({ totals }: { totals: CoverageRow }) {
  const cards: [string, string, string?][] = [
    ['SV theo dõi', field('students')(totals)],
    ['Cần liên hệ', field('needing_contact')(totals)],
    ['Đã liên hệ trong 7 ngày', contactRate(totals, dash), `${field('contacted_last_7d')(totals)} / ${field('needing_contact')(totals)}`],
    ['Chưa từng liên hệ', field('not_yet_contacted')(totals)],
    ['Ca quá hạn', field('follow_ups_overdue')(totals)],
  ];
  return (
    <ul className={styles.stats}>
      {cards.map(([label, value, detail]) => (
        <li key={label}>
          <span>{label}</span>
          <strong>{value}</strong>
          {detail && <span>{detail}</span>}
        </li>
      ))}
    </ul>
  );
}

type Column = [string, (row: CoverageRow) => string];
const moduleColumns: Column[] = [
  ['SV', field('students')],
  ['Cần liên hệ', field('needing_contact')],
  ['Đã liên hệ 7 ngày', field('contacted_last_7d')],
  ['Chưa liên hệ 7 ngày', uncontacted],
  ['Chưa từng liên hệ', field('not_yet_contacted')],
  ['Cần xem xét thủ công', field('needs_review')],
];
const advisorColumns: Column[] = [
  ['SV', field('students')],
  ['Cần liên hệ', field('needing_contact')],
  ['Ca mở', field('open_cases')],
  ['Quá hạn', field('follow_ups_overdue')],
];

function CountTable({
  caption,
  first,
  columns,
  rows,
}: {
  caption: string;
  first: string;
  columns: Column[];
  rows: [string, CoverageRow][];
}) {
  return (
    <Table caption={caption}>
      <thead>
        <tr>
          <th scope="col">{first}</th>
          {columns.map(([label]) => (
            <th scope="col" key={label}>
              {label}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map(([name, row]) => (
          <tr key={name}>
            <th scope="row">{name}</th>
            {columns.map(([label, value]) => (
              <td key={label}>{value(row)}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </Table>
  );
}

/** Stacked bars of students needing contact; the table below holds the same numbers. */
function ModuleBars({ rows }: { rows: Coverage['by_module'] }) {
  const largest = Math.max(1, ...rows.map((row) => row.needing_contact ?? 0));
  return (
    <>
      <p className={styles.legend}>
        <span>
          <i className={styles.barDone} />
          Đã liên hệ trong 7 ngày
        </span>
        <span>
          <i className={styles.barTodo} />
          Chưa liên hệ trong 7 ngày
        </span>
      </p>
      {rows.map((row) => {
        const done = row.contacted_last_7d;
        const total = row.needing_contact;
        return (
          <div className={styles.barRow} key={row.code_module}>
            <strong>{row.code_module}</strong>
            {done === null || total === null ? (
              <span>
                {field('contacted_last_7d')(row)} / {field('needing_contact')(row)} đã liên hệ
              </span>
            ) : (
              <>
                <div
                  className={styles.bar}
                  style={{ width: `${(total / largest) * 100}%` }}
                  role="img"
                  aria-label={`${row.code_module}: đã liên hệ ${done}, chưa liên hệ ${total - done}`}
                >
                  <span className={styles.barDone} style={{ flex: done }} />
                  <span className={styles.barTodo} style={{ flex: total - done }} />
                </div>
                <span>
                  {count(done)} / {count(total)} đã liên hệ
                </span>
              </>
            )}
          </div>
        );
      })}
    </>
  );
}

export function CoverageView({ data, error, retry }: Loaded<Coverage>) {
  if (error) return <LoadError error={error} message="Không thể tải số liệu. Vui lòng thử lại." onRetry={retry} />;
  if (!data)
    return (
      <p className={styles.loading} role="status">
        Đang tải số liệu…
      </p>
    );
  if (data.totals.students === 0 || (data.by_module.length === 0 && data.totals.students === null)) {
    return <p className={styles.notice}>Chưa có sinh viên nào được chấm trong phạm vi lọc. Thử bỏ bớt bộ lọc.</p>;
  }
  const closed = data.totals.closed_by_outcome;
  return (
    <>
      <Panel
        title="Mục tiêu và thực tế"
        help={<InfoTip>Chỉ tính các sinh viên cần liên hệ trong phạm vi đã chọn. Giá trị bị ẩn không được dùng để tính tỷ lệ.</InfoTip>}
      >
        <p>Đã liên hệ trong 7 ngày: {contactRate(data.totals, 'chưa đo')} / mục tiêu 80%.</p>
        <p>Số liệu chỉ phản ánh sinh viên được hiển thị; đã liên hệ không chứng minh sinh viên gặp khó hay mô hình đúng.</p>
      </Panel>
      <CoverageTotals totals={data.totals} />
      <Panel title="Sinh viên cần liên hệ theo học phần">
        <ModuleBars rows={data.by_module} />
        <details className={styles.details}>
          <summary>Xem bảng số liệu</summary>
          <CountTable
            caption="Số liệu theo học phần"
            first="Học phần"
            columns={moduleColumns}
            rows={data.by_module.map((row) => [row.code_module, row])}
          />
        </details>
      </Panel>
      <div className={styles.split}>
        <Panel flush title="Tải theo cố vấn">
          <CountTable
            caption="Tải theo cố vấn"
            first="Cố vấn"
            columns={advisorColumns}
            rows={data.by_advisor.map((row) => [
              row.advisor_id === null ? 'Chưa phân công' : (row.advisor_name ?? `Cố vấn #${row.advisor_id}`),
              row,
            ])}
          />
        </Panel>
        <Panel flush title="Kết quả đóng ca">
          <Table>
            <thead>
              <tr>
                <th scope="col">Kết quả</th>
                <th scope="col">Số ca</th>
              </tr>
            </thead>
            <tbody>
              {Object.entries(outcomeLabels).map(([code, label]) => (
                <tr key={code}>
                  <th scope="row">{label}</th>
                  <td>{shown(closed?.[code], data.totals.suppressed_reasons?.[`closed_by_outcome.${code}`])}</td>
                </tr>
              ))}
            </tbody>
          </Table>
        </Panel>
      </div>
    </>
  );
}

export function BoardMetricsView({ data, error, retry }: Loaded<BoardMetrics>) {
  const reasonOf = (name: string): SuppressionReason | undefined => data?.suppressed_reasons?.[name];
  // A hidden median must not read as "under 10 days": the limit is on the number of contacts behind it.
  const median = data?.median_days_to_first_contact ?? null;
  const cards: [string, string][] = data
    ? [
        ['Việc mới trong 7 ngày', shown(data.new_7d, reasonOf('new_7d'))],
        ['Việc đã xử lý trong 7 ngày', shown(data.handled_7d, reasonOf('handled_7d'))],
        ['Backlog đang mở', shown(data.open_backlog, reasonOf('open_backlog'))],
        [
          'Số ngày trung vị đến lần liên hệ đầu',
          median !== null ? String(median) : reasonOf('median_days_to_first_contact') ? 'Ẩn (dưới 10 ca)' : dash,
        ],
      ]
    : [];
  const reasons = Object.entries(data?.dismissed_by_reason ?? {});
  return (
    <Panel
      title="Bảng việc của cố vấn"
      help={<InfoTip>Số liệu tổng hợp, không theo từng cố vấn. Số dưới 10 được ẩn và hiện là {LOW}.</InfoTip>}
    >
      {error ? (
        <LoadError error={error} message="Không thể tải số liệu bảng việc. Vui lòng thử lại." onRetry={retry} />
      ) : !data ? (
        <p className={styles.loading} role="status">
          Đang tải số liệu…
        </p>
      ) : (
        <>
          <ul className={styles.stats}>
            {cards.map(([label, value]) => (
              <li key={label}>
                <span>{label}</span>
                <strong>{value}</strong>
              </li>
            ))}
          </ul>
          {reasons.length > 0 && (
            <Table caption="Việc bị bỏ qua theo lý do">
              <thead>
                <tr>
                  <th scope="col">Lý do bỏ qua</th>
                  <th scope="col">Số việc</th>
                </tr>
              </thead>
              <tbody>
                {reasons.map(([code, n]) => (
                  <tr key={code}>
                    <th scope="row">{DISMISS_REASONS[code as keyof typeof DISMISS_REASONS] ?? code}</th>
                    <td>{shown(n, reasonOf(`dismissed_by_reason.${code}`))}</td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </>
      )}
    </Panel>
  );
}

function distribution(value: Distribution | null, labels: Record<string, string>): string {
  if (!value) return LOW;
  const parts = Object.entries(value.counts)
    .filter(([, n]) => n === null || n === undefined || n > 0)
    .map(([code, n]) => `${(labels[code] ?? code).toLowerCase()} ${shown(n)}`);
  return `${shown(value.students)} SV: ${parts.join(' · ') || dash}`;
}

export function ObservationsView({ data, error, retry, module }: Loaded<Observations> & { module: string }) {
  const keys = ['needs_support', 'main_barrier', 'support_given'] as const;
  const rows = (data?.by_module ?? []).filter((row) => (!module || row.code_module === module) && keys.some((key) => row[key]));
  const note = (text: string) => <p className={styles.muted}>{text}</p>;
  return (
    <Panel
      flush
      title="Quan sát của cố vấn theo học phần"
      help={<InfoTip>Chỉ hiển thị khi có từ 10 sinh viên trở lên. Bảng này lọc theo học phần, không lọc theo đợt học.</InfoTip>}
    >
      {error ? (
        <LoadError error={error} message="Không thể tải quan sát. Vui lòng thử lại." onRetry={retry} />
      ) : !data ? (
        <p className={styles.loading} role="status">
          Đang tải quan sát…
        </p>
      ) : rows.length === 0 ? (
        note('Chưa đủ 10 sinh viên có ghi nhận để hiển thị.')
      ) : (
        <Table>
          <thead>
            <tr>
              <th scope="col">Học phần</th>
              <th scope="col">Cần hỗ trợ</th>
              <th scope="col">Rào cản chính</th>
              <th scope="col">Hỗ trợ đã làm</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.code_module}>
                <th scope="row">{row.code_module}</th>
                {keys.map((key) => (
                  <td key={key}>{distribution(row[key], observationLabels[key])}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </Panel>
  );
}

export function CoveragePage() {
  const [scope, setScope] = useState<Scope>(emptyScope);
  const [exportMessage, setExportMessage] = useState('');
  const summary = useLoad(() => reportsApi.coverage(scope), `${scope.module}|${scope.presentation}`);
  const observed = useLoad(reportsApi.observations, 'observations');
  const admin = readSession()?.role === 'admin';
  const board = useLoad(() => boardApi.metrics(admin ? scope.presentation : ''), `board-metrics|${scope.presentation}`);
  const current = useCurrentTerm();
  // The server says which term the numbers belong to; fall back to the one asked for.
  const term = summary.data?.code_presentation ?? (scope.presentation || current || '');
  const modules = useRef<string[]>([]);
  if (summary.data && !scope.module && !scope.presentation) modules.current = summary.data.by_module.map((row) => row.code_module);

  async function exportCsv() {
    setExportMessage('');
    try {
      saveBlob(await cleanCoverageCsv(await reportsApi.coverageCsv(scope)), termFile('coverage.csv', term));
    } catch (error) {
      setExportMessage(exportError(error));
    }
  }

  return (
    <div className={styles.page}>
      <PageHeader
        title="Độ phủ hỗ trợ"
        meta={
          [termLabel(term), summary.data ? `Cập nhật ${dateTime(summary.data.generated_at)}` : ''].filter(Boolean).join(' · ') || undefined
        }
      >
        <InfoTip end>Chỉ số tổng hợp, không có danh tính sinh viên.</InfoTip>
        <button type="button" onClick={() => void exportCsv()}>
          <Icon name="download" />
          Xuất CSV
        </button>
      </PageHeader>
      {exportMessage && (
        <p role="alert" className={`${styles.notice} ${styles.danger}`}>
          {exportMessage}
        </p>
      )}
      <ScopeFilters scope={scope} modules={modules.current} onApply={setScope} showTerm={admin} />
      {admin && <DemoClockBar />}
      <CoverageView {...summary} />
      <BoardMetricsView {...board} />
      <ObservationsView {...observed} module={scope.module} />
    </div>
  );
}
