/** SCR-10 (admin): advisor feedback as an evaluation of the model. No advisor names, no free text. */
import { useEffect, useRef, useState } from 'react';
import { Dialog } from '../components/ui/Dialog';
import { LoadError } from '../components/ui/LoadError';
import { Icon, InfoTip, PageHeader, Panel, Table as DataGrid } from '../components/ui';
import { DEFER_REASONS, DISAGREE_REASONS, errorCode } from '../features/advisor/feedback';
import { isForbidden } from '../features/advisor/work';
import { emptyScope, reportsApi } from '../features/reports/api';
import type { FeedbackReport, FeedbackSummary, Replay, Scope } from '../features/reports/api';
import { exportError, saveBlob } from '../features/reports/download';
import { count, dash, percent } from '../features/reports/format';
import { ScopeFilters } from '../features/reports/ScopeFilters';
import { ScopeSelect } from '../features/reports/ScopeSelect';
import { CHOOSE, termFile, useCurrentTerm, useScopeOptions } from '../features/reports/scope-options';
import { useLoad } from '../features/reports/use-load';
import type { Loaded } from '../features/reports/use-load';
import styles from '../components/ui/ui.module.css';
import dialog from '../components/ui/Dialog.module.css';

const bandLabels: Record<string, string> = {
  at_or_above_threshold: 'Từ ngưỡng trở lên',
  near_threshold: 'Gần ngưỡng',
  below_threshold: 'Dưới ngưỡng',
  unknown: 'Không xác định',
};
const reasonLabels: Record<string, string> = { ...DISAGREE_REASONS, unspecified: 'Không chọn lý do' };

function Table({ head, rows }: { head: string[]; rows: string[][] }) {
  return (
    <DataGrid>
      <thead>
        <tr>
          {head.map((label) => (
            <th scope="col" key={label}>
              {label}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((cells, row) => (
          <tr key={row}>
            {cells.map((cell, i) => (
              <td key={i}>{cell}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </DataGrid>
  );
}

export function FeedbackSummaryView({ data, error, retry }: Loaded<FeedbackSummary>) {
  if (error) return <LoadError error={error} message="Không thể tải phản hồi. Vui lòng thử lại." onRetry={retry} />;
  if (!data)
    return (
      <p className={styles.loading} role="status">
        Đang tải phản hồi…
      </p>
    );
  const { overall, by_module_and_risk_band: groups } = data.assessments;
  const { deferrals, manual_flags: flags } = data;
  if (!overall.total && !deferrals?.total && !flags?.total) {
    return (
      <p className={styles.notice}>
        Chưa có phản hồi trong phạm vi này. Phản hồi xuất hiện khi cố vấn đồng ý, không đồng ý, hoãn hoặc thêm sinh viên.
      </p>
    );
  }
  const small = `Dưới ${data.min_group_size}: chỉ hiện số đếm`;
  const { items, total } = data.disagreement_reasons;
  const reasons = Object.entries(reasonLabels)
    .map(([code, label]) => [label, items.filter((item) => (item.reason_code ?? 'unspecified') === code).length] as const)
    .filter(([, n]) => n > 0);
  return (
    <>
      <ul className={styles.stats}>
        <li>
          <span>Đánh giá</span>
          <strong>{count(overall.total)}</strong>
        </li>
        <li>
          <span>Đồng ý</span>
          <strong>{count(overall.agree)}</strong>
          <span>{overall.agree_rate === null ? small : percent(overall.agree_rate)}</span>
        </li>
        <li>
          <span>Không đồng ý</span>
          <strong>{count(overall.disagree)}</strong>
          <span>{overall.disagree_rate === null ? small : percent(overall.disagree_rate)}</span>
        </li>
      </ul>
      <Panel
        flush
        title="Theo học phần và dải rủi ro"
        help={<InfoTip>Nhóm dưới {data.min_group_size} chỉ hiện số đếm, không hiện tỷ lệ.</InfoTip>}
      >
        {groups.length === 0 ? (
          <p className={styles.empty}>Chưa có đánh giá trong phạm vi này.</p>
        ) : (
          <Table
            head={['Học phần', 'Dải rủi ro', 'Tổng', 'Đồng ý', 'Không đồng ý', 'Tỷ lệ không đồng ý']}
            rows={groups.map((g) => [
              g.code_module,
              bandLabels[g.risk_band] ?? g.risk_band_label ?? g.risk_band,
              count(g.total),
              count(g.agree),
              count(g.disagree),
              g.disagree_rate === null ? `${dash} (dưới ${data.min_group_size})` : percent(g.disagree_rate),
            ])}
          />
        )}
      </Panel>
      <div className={styles.halves}>
        <Panel flush title="Lý do không đồng ý">
          {items.length < total && (
            <p>
              Chỉ đếm {count(items.length)} lý do gần nhất trong tổng số {count(total)}.
            </p>
          )}
          {reasons.length ? (
            <Table head={['Lý do', 'Số']} rows={reasons.map(([label, n]) => [label, count(n)])} />
          ) : (
            <p>Chưa có lượt không đồng ý.</p>
          )}
        </Panel>
        <Panel flush title="Chưa xử lý và thêm thủ công">
          <Table
            head={['Loại', 'Số']}
            rows={[
              ...Object.entries(DEFER_REASONS).map(([code, label]) => [
                `Hoãn: ${label.toLowerCase()}`,
                deferrals ? count(deferrals.by_reason[code] ?? 0) : dash,
              ]),
              ['Cố vấn thêm thủ công', count(flags?.total)],
            ]}
          />
          {(!deferrals || !flags) && <p>Máy chủ chưa cung cấp đủ số liệu này.</p>}
        </Panel>
      </div>
    </>
  );
}

/** C-11. A missing report is "none yet", never zeros. The numbers are computed on OULAD outcomes. */
export function OfflineReportView({ data, error, retry }: Loaded<FeedbackReport>) {
  const missing = errorCode(error) === 'HTTP_404' || data?.available === false || (data !== null && !data.models?.length);
  const title = 'Báo cáo ngoại tuyến';
  if (missing) {
    return (
      <Panel
        title={title}
        help={
          <InfoTip>
            Tải JSON cho ML rồi chạy: <code>python -m learnguard.evaluation.feedback_report</code>
          </InfoTip>
        }
      >
        <p className={styles.muted}>Chưa có báo cáo ngoại tuyến.</p>
      </Panel>
    );
  }
  if (error)
    return (
      <Panel title={title}>
        <LoadError error={error} message="Không thể tải báo cáo ngoại tuyến." onRetry={retry} />
      </Panel>
    );
  if (!data)
    return (
      <p className={styles.loading} role="status">
        Đang tải báo cáo ngoại tuyến…
      </p>
    );
  return (
    <>
      {data.models!.map((model) => {
        const { contacted, not_contacted: others } = model.outcomes;
        return (
          <Panel
            flush
            key={model.model_version}
            title={`Báo cáo ngoại tuyến · mô hình ${model.model_version}`}
            help={
              <InfoTip>
                Tính trên kết quả từ bộ dữ liệu OULAD, không phải kết quả thật của trường. Sinh viên đã được liên hệ mà không gặp khó{' '}
                <strong>không</strong> có nghĩa mô hình sai: can thiệp làm thay đổi kết quả.
              </InfoTip>
            }
          >
            <Table
              head={[
                'Nhóm',
                'Số SV',
                'Đúng: cảnh báo và gặp khó',
                'Cảnh báo, không gặp khó',
                'Bỏ sót',
                'Đúng: không cảnh báo',
                'Độ chính xác (precision)',
                'Độ phủ (recall)',
              ]}
              rows={(
                [
                  ['Đã liên hệ', contacted],
                  ['Chưa liên hệ', others],
                ] as const
              ).map(([label, o]) => [
                label,
                count(o.total),
                count(o.true_positive),
                count(o.false_positive),
                count(o.false_negative),
                count(o.true_negative),
                percent(o.precision),
                percent(o.recall),
              ])}
            />
            <p>
              Ca bỏ sót: {count(contacted.false_negative + others.false_negative)} · cố vấn đã thêm thủ công{' '}
              {count(model.missed_cases.advisor_added)} sinh viên, trong đó gặp khó {count(model.missed_cases.ended_at_risk)}.
            </p>
          </Panel>
        );
      })}
    </>
  );
}

export function replayError(error: unknown): string {
  const message = typeof error === 'object' && error !== null && 'message' in error ? String(error.message) : '';
  if (isForbidden(error)) return 'Bạn không có quyền nhập kết quả.';
  if (message.startsWith('oulad_data_not_configured')) return 'Chưa cấu hình dữ liệu OULAD.';
  if (errorCode(error) === 'OUTCOME_CONFLICT') return 'Đang có lần nhập khác chạy. Thử lại sau.';
  return 'Không thể nhập kết quả. Vui lòng thử lại.';
}

export const replaySummary = (r: Replay): string =>
  `Lần nhập gần nhất: tạo ${r.created} · cập nhật ${r.updated} · thiếu kết quả ${r.without_result}`;

export function ReplayConfirm({
  target,
  busy,
  onConfirm,
  onClose,
}: {
  target: Scope;
  busy: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <Dialog title="Nhập kết quả cuối kỳ" busy={busy} onClose={onClose}>
      <p>
        Kết quả được lấy từ bộ dữ liệu OULAD cho học phần {target.module}, đợt {target.presentation},{' '}
        <strong>không phải kết quả thật của trường</strong>.
      </p>
      <p>Nên nhập trước khi chấm lại cho đợt sau.</p>
      <div className={dialog.actions}>
        <button type="button" onClick={onClose} disabled={busy}>
          Hủy
        </button>
        <button type="button" className={styles.buttonPrimary} onClick={onConfirm} disabled={busy}>
          {busy ? 'Đang nhập…' : 'Xác nhận nhập'}
        </button>
      </div>
    </Dialog>
  );
}

export function ReplaySection({ onDone }: { onDone: () => void }) {
  const [target, setTarget] = useState<Scope>(emptyScope);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Replay | null>(null);
  const [message, setMessage] = useState('');
  const options = useScopeOptions();
  // Start on the current presentation once the server names it, unless the admin already chose one.
  useEffect(() => {
    if (options.current) setTarget((value) => (value.presentation ? value : { ...value, presentation: options.current }));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intentional: ref value tracked deliberately
  }, [options.current]);
  const ready = target.module !== '' && target.presentation !== '';
  const clean = { module: target.module, presentation: target.presentation };

  async function run() {
    setBusy(true);
    setMessage('');
    setResult(null);
    try {
      setResult(await reportsApi.replay(clean));
      onDone();
    } catch (error) {
      setMessage(replayError(error));
    } finally {
      setBusy(false);
      setConfirming(false);
    }
  }

  return (
    <Panel title="Kết quả cuối kỳ" help={<InfoTip>Lấy từ bộ dữ liệu OULAD, không phải kết quả thật của trường.</InfoTip>}>
      <div className={styles.filters}>
        <ScopeSelect
          label="Học phần cần nhập"
          value={target.module}
          options={options.modules}
          placeholder={CHOOSE}
          disabled={busy}
          onChange={(module) => setTarget({ ...target, module })}
        />
        <ScopeSelect
          label="Đợt cần nhập"
          value={target.presentation}
          options={options.presentations}
          placeholder={CHOOSE}
          disabled={busy}
          onChange={(presentation) => setTarget({ ...target, presentation })}
        />
        <button type="button" disabled={!ready || busy} onClick={() => setConfirming(true)}>
          Nhập kết quả
        </button>
      </div>
      {result && (
        <p role="status" className={`${styles.notice} ${styles.ok}`}>
          {replaySummary(result)}
        </p>
      )}
      {message && (
        <p role="alert" className={`${styles.notice} ${styles.danger}`}>
          {message}
        </p>
      )}
      {confirming && <ReplayConfirm target={clean} busy={busy} onConfirm={() => void run()} onClose={() => setConfirming(false)} />}
    </Panel>
  );
}

export function FeedbackPage() {
  const [scope, setScope] = useState<Scope>(emptyScope);
  const [message, setMessage] = useState('');
  const current = useCurrentTerm();
  // The current term unless the admin picked an earlier one; the feedback API would otherwise mix every term.
  const shown: Scope = { module: scope.module, presentation: scope.presentation || (current ?? '') };
  const key = `${shown.module}|${shown.presentation}|${current === null}`;
  const summary = useLoad(() => (current === null ? new Promise<never>(() => {}) : reportsApi.feedback(shown)), key);
  const report = useLoad(reportsApi.feedbackReport, 'report');
  const modules = useRef<string[]>([]);
  if (summary.data && !scope.module) modules.current = summary.data.assessments.by_module.map((row) => row.code_module);

  async function download(load: (scope: Scope) => Promise<Blob>, filename: string) {
    setMessage('');
    try {
      saveBlob(await load(shown), termFile(filename, shown.presentation));
    } catch (error) {
      setMessage(exportError(error));
    }
  }

  return (
    <div className={styles.page}>
      <PageHeader title="Phản hồi">
        <InfoTip end>Đánh giá mô hình, không đánh giá cố vấn. Không có tên cố vấn.</InfoTip>
        <button type="button" disabled={current === null} onClick={() => void download(reportsApi.feedbackCsv, 'feedback.csv')}>
          <Icon name="download" />
          Xuất CSV phản hồi
        </button>
        <button type="button" disabled={current === null} onClick={() => void download(reportsApi.assessmentsCsv, 'assessments.csv')}>
          <Icon name="download" />
          Xuất đánh giá
        </button>
        <button
          type="button"
          disabled={current === null}
          className={styles.buttonPrimary}
          onClick={() => void download(reportsApi.mlExport, 'feedback-ml-export.json')}
        >
          Tải JSON cho ML
        </button>
      </PageHeader>
      {message && (
        <p role="alert" className={`${styles.notice} ${styles.danger}`}>
          {message}
        </p>
      )}
      <ScopeFilters scope={scope} modules={modules.current} onApply={setScope} />
      <FeedbackSummaryView {...summary} />
      <ReplaySection onDone={report.retry} />
      <OfflineReportView {...report} />
    </div>
  );
}
