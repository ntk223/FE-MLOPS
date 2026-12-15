/** SCR-06 (admin, also the ML account): model quality and fairness. Missing data is never shown as 0. */
import { LlmHealthPanel } from '../components/LlmHealth';
import { Link } from 'react-router-dom';
import { LoadError } from '../components/ui/LoadError';
import { InfoTip, PageHeader, Panel, Table } from '../components/ui';
import { useState } from 'react';
import type { ReactNode } from 'react';
import { emptyScope, reportsApi } from '../features/reports/api';
import type { Evaluation, FeedbackSummary, ModelCard, Monitoring, Unavailable } from '../features/reports/api';
import { count, dash, decimal, percent } from '../features/reports/format';
import { glossary } from '../features/reports/glossary';
import { ScopeSelect } from '../features/reports/ScopeSelect';
import { useScopeOptions, useCurrentTerm } from '../features/reports/scope-options';
import { useLoad } from '../features/reports/use-load';
import type { Loaded } from '../features/reports/use-load';
import styles from '../components/ui/ui.module.css';

const gateLabels: Record<string, string> = { pass: 'ĐẠT', warn: 'CẢNH BÁO', fail: 'KHÔNG ĐẠT', skipped: 'BỎ QUA' };
const dimensionLabels: Record<string, string> = {
  gender: 'Giới tính',
  code_module: 'Học phần',
  age_band: 'Tuổi',
  disability: 'Khuyết tật',
  imd_band: 'IMD',
  highest_education: 'Học vấn',
  region: 'Vùng',
  code_presentation: 'Đợt học',
};
const policyLabels: Record<string, string> = { threshold_0_5: 'ngưỡng 0,5', top20_budget: 'xem xét 20% đầu danh sách' };

function Missing({ section }: { section: Unavailable }) {
  return <p className={styles.muted}>{section.message}</p>;
}

function Calibration({ bins }: { bins: NonNullable<Evaluation['calibration_bins']> }) {
  const points = bins.filter((b) => b.mean_score !== null && b.observed_rate !== null);
  return (
    <Panel title="Calibration">
      <svg
        viewBox="-2 -2 104 104"
        width="220"
        role="img"
        aria-label="Biểu đồ calibration: điểm dự đoán trung bình so với tỷ lệ quan sát; số liệu ở bảng bên dưới"
      >
        <rect x="0" y="0" width="100" height="100" fill="none" stroke="var(--color-border-strong)" />
        <line x1="0" y1="100" x2="100" y2="0" stroke="var(--color-border-strong)" strokeDasharray="3" />
        {points.map((b) => (
          <circle key={b.lower} cx={b.mean_score! * 100} cy={100 - b.observed_rate! * 100} r="2.5" fill="var(--color-primary)" />
        ))}
      </svg>
      <Table>
        <thead>
          <tr>
            <th scope="col">Khoảng điểm</th>
            <th scope="col">Số mẫu</th>
            <th scope="col">Điểm trung bình</th>
            <th scope="col">Tỷ lệ quan sát</th>
          </tr>
        </thead>
        <tbody>
          {bins.map((b) => (
            <tr key={b.lower}>
              <th scope="row">
                {decimal(b.lower)}–{decimal(b.upper)}
              </th>
              <td>{count(b.count)}</td>
              <td>{decimal(b.mean_score)}</td>
              <td>{decimal(b.observed_rate)}</td>
            </tr>
          ))}
        </tbody>
      </Table>
    </Panel>
  );
}

const gateTone: Record<string, string> = { pass: 'ok', warn: 'warn', fail: 'danger' };
export const FNR_LIMIT = 0.1;
const NOT_MEASURED = 'chưa đo';

/** Largest FNR gap over every policy and attribute; null when the report has no gap at all. */
export function maxFnrGap(evaluation: Evaluation): number | null {
  const gaps = Object.values(evaluation.fairness?.policies ?? {})
    .flatMap((p) => p.dimensions.map((d) => d.max_fnr_gap))
    .filter((g): g is number => g != null);
  return gaps.length ? Math.max(...gaps) : null;
}

export type Signal = 'pass' | 'warn' | 'fail' | 'unknown';
const asSignal = (status: string | null | undefined): Signal =>
  status === 'pass' || status === 'warn' || status === 'fail' ? status : 'unknown';
const signalText: Record<Signal, string> = { pass: 'đạt', warn: 'cảnh báo', fail: 'không đạt', unknown: NOT_MEASURED };

/** The four release checks, read only from what the model card and monitoring endpoints return. */
export function releaseSignals(card: ModelCard, monitoring: Monitoring | null): { label: string; signal: Signal }[] {
  const drift = monitoring?.drift.available ? monitoring.drift : null;
  const data: Signal = !drift
    ? 'unknown'
    : drift.schema_valid === false || drift.semantic_anomaly_detected === true
      ? 'fail'
      : drift.schema_valid === true && drift.semantic_anomaly_detected === false
        ? 'pass'
        : 'unknown';
  const evaluation = card.evaluation.available ? card.evaluation : null;
  const gap = evaluation ? maxFnrGap(evaluation) : null;
  const behavior = monitoring?.behavioral_gate.available ? asSignal(monitoring.behavioral_gate.status) : 'unknown';
  return [
    { label: 'Dữ liệu', signal: data },
    { label: 'Chất lượng mô hình', signal: evaluation ? asSignal(evaluation.gate?.status) : 'unknown' },
    { label: 'Hành vi', signal: behavior },
    { label: 'Công bằng', signal: gap == null ? 'unknown' : gap <= FNR_LIMIT ? 'pass' : 'fail' },
  ];
}

export function releaseVerdict(signals: { signal: Signal }[]): string {
  if (signals.some((s) => s.signal === 'fail')) return 'Có cổng không đạt: chưa nên phát hành.';
  if (signals.every((s) => s.signal === 'pass')) return 'Các cổng đều đạt.';
  if (signals.some((s) => s.signal === 'unknown')) return 'Chưa đủ dữ liệu để kết luận.';
  return 'Có cảnh báo: cần xem xét.';
}

export function ReleaseDecisionView({ card, monitoring }: { card: Loaded<ModelCard>; monitoring: Loaded<Monitoring> }) {
  if (!card.data) return null;
  const signals = releaseSignals(card.data, monitoring.data);
  const release = card.data.active_release?.available ? card.data.active_release : null;
  return (
    <Panel title="Quyết định phát hành" help={<InfoTip>{glossary.release}</InfoTip>}>
      <ul className={styles.stats}>
        {signals.map((s) => (
          <li key={s.label}>
            <span>{s.label}</span>
            <strong>{signalText[s.signal]}</strong>
          </li>
        ))}
      </ul>
      <p>
        {releaseVerdict(signals)} Cách quay lại: {release?.previous_release_id ? `bản ${release.previous_release_id}` : NOT_MEASURED}.
      </p>
      <p className={styles.muted}>Dữ liệu → Kiểm tra → Huấn luyện → Cổng → Phát hành → Giám sát.</p>
    </Panel>
  );
}

export function EvaluationView({ data, error, retry }: Loaded<ModelCard>) {
  if (error) return <LoadError error={error} message="Không thể tải thẻ mô hình. Vui lòng thử lại." onRetry={retry} />;
  if (!data)
    return (
      <p className={styles.loading} role="status">
        Đang tải thẻ mô hình…
      </p>
    );
  const evaluation = data.evaluation;
  if (!evaluation.available)
    return (
      <Panel title="Báo cáo đánh giá">
        <Missing section={evaluation} />
      </Panel>
    );
  const metrics: [string, number | null | undefined, string][] = [
    ['ROC-AUC', evaluation.metrics.roc_auc, glossary.rocAuc],
    ['PR-AUC', evaluation.metrics.pr_auc, glossary.prAuc],
    ['Brier', evaluation.metrics.brier_score, glossary.brier],
    ['ECE', evaluation.metrics.ece, glossary.ece],
  ];
  const top = evaluation.workload_curve?.find((p) => p.k_percent === 20);
  const gap = maxFnrGap(evaluation);
  return (
    <>
      <Panel
        title="Mục tiêu và thực tế"
        help={
          <InfoTip>Recall là tỷ lệ người gặp khó được tìm thấy; precision là tỷ lệ gợi ý thực sự gặp khó trong dữ liệu kiểm tra.</InfoTip>
        }
      >
        <p>
          Recall trong 20% đầu: {top?.recall == null ? NOT_MEASURED : decimal(top.recall)} / mục tiêu ≥ 0,30 · Precision:{' '}
          {top?.precision == null ? NOT_MEASURED : decimal(top.precision)} / mục tiêu ≥ 0,70 · Chênh lệch FNR lớn nhất:{' '}
          {gap == null ? NOT_MEASURED : decimal(gap)} / giới hạn {decimal(FNR_LIMIT)}.
        </p>
        <p>
          Liên hệ trong 7 ngày: xem <Link to="/coverage">độ phủ</Link> · Không đồng ý theo học phần: xem bảng phản hồi bên dưới.
        </p>
      </Panel>
      <Panel title="So sánh mô hình" help={<InfoTip>{glossary.champion}</InfoTip>}>
        <Table caption="Mô hình đang chạy">
          <thead>
            <tr>
              <th scope="col">Vai trò</th>
              <th scope="col">Phiên bản</th>
              <th scope="col">ROC-AUC</th>
              <th scope="col">Recall 20%</th>
              <th scope="col">Precision 20%</th>
              <th scope="col">Chênh lệch FNR</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row">Champion (đang chạy)</th>
              <td>{evaluation.model_version ?? NOT_MEASURED}</td>
              <td>{decimal(evaluation.metrics.roc_auc)}</td>
              <td>{top?.recall == null ? NOT_MEASURED : decimal(top.recall)}</td>
              <td>{top?.precision == null ? NOT_MEASURED : decimal(top.precision)}</td>
              <td>{gap == null ? NOT_MEASURED : decimal(gap)}</td>
            </tr>
          </tbody>
        </Table>
      </Panel>
      {data.evaluation_matches_release === false && (
        <p className={`${styles.notice} ${styles.warn}`} role="alert">
          Báo cáo đánh giá không khớp bản phát hành đang chạy.
        </p>
      )}
      <div className={styles.inline}>
        <span className={`${styles.badge} ${styles[gateTone[evaluation.gate?.status ?? '']] ?? ''}`}>
          Gate: {evaluation.gate ? (gateLabels[evaluation.gate.status] ?? evaluation.gate.status) : dash}
        </span>
        <InfoTip label="Giải thích cổng">{glossary.gate}</InfoTip>
        <span className={styles.muted}>
          Phiên bản {evaluation.model_version ?? dash} · dữ liệu {evaluation.snapshot_version ?? dash}
        </span>
      </div>
      <ul className={styles.stats}>
        {metrics.map(([label, value, tip]) => (
          <li key={label}>
            <span>{label}</span>
            <strong>{decimal(value)}</strong>
            <InfoTip label={`Giải thích ${label}`}>{tip}</InfoTip>
          </li>
        ))}
      </ul>
      <div className={styles.halves}>
        <Panel title="Đường cong tải">
          {!evaluation.workload_curve ? (
            <p className={styles.muted}>Chưa có số liệu đường cong tải.</p>
          ) : (
            <Table>
              <thead>
                <tr>
                  <th scope="col">Tỷ lệ SV được xem xét</th>
                  <th scope="col">Độ chính xác (precision)</th>
                  <th scope="col">Độ phủ (recall)</th>
                </tr>
              </thead>
              <tbody>
                {evaluation.workload_curve.map((p) => (
                  <tr key={p.k_percent}>
                    <th scope="row">{p.k_percent}%</th>
                    <td>{decimal(p.precision)}</td>
                    <td>{decimal(p.recall)}</td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </Panel>
        {evaluation.calibration_bins ? (
          <Calibration bins={evaluation.calibration_bins} />
        ) : (
          <Panel title="Calibration">
            <p className={styles.muted}>Chưa có số liệu calibration.</p>
          </Panel>
        )}
      </div>
      <Panel
        title="FNR theo nhóm"
        help={<InfoTip>FNR: tỷ lệ sinh viên thực sự gặp khó mà mô hình bỏ sót. Nhóm mẫu nhỏ không tính vào chênh lệch tối đa.</InfoTip>}
      >
        {!evaluation.fairness ? (
          <p className={styles.muted}>Chưa có số liệu công bằng.</p>
        ) : (
          Object.entries(evaluation.fairness.policies).map(([name, policy]) => (
            <details className={styles.details} key={name} open>
              <summary>Chính sách: {policyLabels[name] ?? name}</summary>
              <Table>
                <thead>
                  <tr>
                    <th scope="col">Thuộc tính</th>
                    <th scope="col">Nhóm</th>
                    <th scope="col">Số mẫu</th>
                    <th scope="col">FNR</th>
                    <th scope="col">Ghi chú</th>
                    <th scope="col">Được gợi ý</th>
                    <th scope="col">Precision 20%</th>
                  </tr>
                </thead>
                <tbody>
                  {policy.dimensions.flatMap((d) => [
                    ...d.groups.map((g) => (
                      <tr key={`${d.name}-${g.group}`}>
                        <th scope="row">{dimensionLabels[d.name] ?? d.name}</th>
                        <td>{g.group}</td>
                        <td>{count(g.sample_count)}</td>
                        <td>{decimal(g.false_negative_rate)}</td>
                        <td>{g.small_sample ? 'mẫu nhỏ' : ''}</td>
                        <td>{g.alerted_count_top_20_pct == null ? 'chưa đo' : count(g.alerted_count_top_20_pct)}</td>
                        <td>{g.precision_at_top_20_pct == null ? 'chưa đo' : decimal(g.precision_at_top_20_pct)}</td>
                      </tr>
                    )),
                    <tr key={`${d.name}-gap`}>
                      <th scope="row">{dimensionLabels[d.name] ?? d.name}</th>
                      <td colSpan={6}>
                        <span
                          className={`${styles.badge} ${d.max_fnr_gap == null ? '' : d.max_fnr_gap <= 0.1 ? styles.ok : styles.danger}`}
                        >
                          Chênh lệch tối đa:{' '}
                          {d.max_fnr_gap == null
                            ? 'chưa đo'
                            : `${decimal(d.max_fnr_gap)} ${d.max_fnr_gap <= 0.1 ? '≤' : '>'} 0,10 — ${d.max_fnr_gap <= 0.1 ? 'ĐẠT' : 'KHÔNG ĐẠT'}`}
                        </span>
                      </td>
                    </tr>,
                  ])}
                </tbody>
              </Table>
            </details>
          ))
        )}
      </Panel>
    </>
  );
}

const triageLabels: Record<string, string> = {
  NO_DRIFT: 'Chưa phát hiện sai lệch.',
  WARN_MONITOR: 'Có dấu hiệu sai lệch, cần tiếp tục theo dõi.',
  DRIFT_RETRAIN_RECOMMENDED: 'Sai lệch đáng kể, nên xem xét huấn luyện lại.',
  DATA_QUALITY_OR_SEMANTIC_FAILURE: 'Dữ liệu có vấn đề về chất lượng hoặc ý nghĩa, cần kiểm tra.',
};
const measured = (value: number | null | undefined) => (value == null ? 'chưa đo' : decimal(value));
function listDetails(items: unknown[] | null | undefined): string {
  if (items == null) return 'chưa đo';
  if (!items.length) return 'không có';
  return items.map((item) => (typeof item === 'string' ? item : JSON.stringify(item))).join('; ');
}
function DriftDetails({ drift }: { drift: Extract<Monitoring['drift'], { available: true }> }) {
  return (
    <>
      <p>Kết luận: {triageLabels[drift.triage_state ?? ''] ?? 'chưa đo'} Sai lệch dữ liệu không tự chứng minh mô hình thất bại.</p>
      <p>
        PSI lớn nhất: {measured(drift.max_psi)}
        {drift.max_psi_feature && ` (${drift.max_psi_feature})`}
      </p>
      <p>
        Tỷ lệ khối lượng dữ liệu: {measured(drift.volume_ratio)} · Kiểm tra cấu trúc:{' '}
        {drift.schema_valid == null ? 'chưa đo' : drift.schema_valid ? 'đạt' : 'không đạt'}
      </p>
      <p>Bất thường ngữ nghĩa: {listDetails(drift.semantic_anomalies)}</p>
      <p>Lỗi cấu trúc: {listDetails(drift.schema_errors)}</p>
      <p>Ngưỡng PSI: 0,10. Đặc trưng vượt ngưỡng:</p>
      {drift.drifted_features == null ? (
        <p>chưa đo</p>
      ) : drift.drifted_features.length === 0 ? (
        <p>Không có đặc trưng vượt ngưỡng.</p>
      ) : (
        <Table caption="PSI theo đặc trưng">
          <thead>
            <tr>
              <th scope="col">Đặc trưng</th>
              <th scope="col">PSI</th>
              <th scope="col">KS</th>
              <th scope="col">Giá trị p</th>
            </tr>
          </thead>
          <tbody>
            {drift.drifted_features.map((f) => (
              <tr key={f.feature}>
                <th scope="row">{f.feature}</th>
                <td>{measured(f.psi)}</td>
                <td>{measured(f.ks_stat)}</td>
                <td>{measured(f.ks_pvalue)}</td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
      <p>Sai lệch theo học phần:</p>
      {drift.slice_drift?.by_module == null ? (
        <p>chưa đo</p>
      ) : drift.slice_drift.by_module.length === 0 ? (
        <p>Không có dữ liệu học phần.</p>
      ) : (
        <Table>
          <thead>
            <tr>
              <th scope="col">Học phần</th>
              <th scope="col">PSI</th>
            </tr>
          </thead>
          <tbody>
            {drift.slice_drift.by_module.map((row) => (
              <tr key={row.code_module}>
                <th scope="row">{row.code_module}</th>
                <td>{measured(row.psi)}</td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </>
  );
}

export function MonitoringView({ data, error, retry }: Loaded<Monitoring>) {
  return (
    <Panel title="Drift và gate hành vi" help={<InfoTip>{glossary.psi}</InfoTip>}>
      {error ? (
        <LoadError error={error} message="Không thể tải trạng thái giám sát." onRetry={retry} />
      ) : !data ? (
        <p className={styles.loading} role="status">
          Đang tải trạng thái giám sát…
        </p>
      ) : (
        <>
          {data.drift.available ? <DriftDetails drift={data.drift} /> : <Missing section={data.drift} />}
          {data.behavioral_gate.available ? (
            <>
              <p>
                Kiểm tra hành vi: {data.behavioral_gate.summary.pass} đạt · {data.behavioral_gate.summary.warn} cảnh báo ·{' '}
                {data.behavioral_gate.summary.fail} lỗi
              </p>
              {data.behavioral_gate.checks?.map((check) => (
                <p key={check.id}>
                  {check.name}: {gateLabels[check.status] ?? check.status}
                </p>
              ))}
            </>
          ) : (
            <Missing section={data.behavioral_gate} />
          )}
        </>
      )}
    </Panel>
  );
}

export function DisagreementView({ data, error, retry, filter }: Loaded<FeedbackSummary> & { filter?: ReactNode }) {
  return (
    <Panel title="Cố vấn không đồng ý" actions={<Link to="/feedback">Xem phản hồi chi tiết</Link>}>
      {filter}
      {error ? (
        <LoadError error={error} message="Không thể tải phản hồi." onRetry={retry} />
      ) : !data ? (
        <p className={styles.loading} role="status">
          Đang tải phản hồi…
        </p>
      ) : !data.assessments.by_module.length ? (
        <p className={styles.muted}>Chưa có phản hồi trong phạm vi này.</p>
      ) : (
        <Table>
          <thead>
            <tr>
              <th scope="col">Học phần</th>
              <th scope="col">Đánh giá</th>
              <th scope="col">Không đồng ý</th>
            </tr>
          </thead>
          <tbody>
            {data.assessments.by_module.map((g) => (
              <tr key={g.code_module}>
                <th scope="row">{g.code_module}</th>
                <td>{count(g.total)}</td>
                <td>{g.disagree_rate === null ? `${dash} (dưới ${data.min_group_size})` : percent(g.disagree_rate)}</td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </Panel>
  );
}

export function ModelQualityPage() {
  const card = useLoad(reportsApi.modelCard, 'card');
  const monitoring = useLoad(reportsApi.monitoring, 'monitoring');
  const current = useCurrentTerm();
  const [chosen, setChosen] = useState('');
  const term = chosen || (current ?? '');
  const options = useScopeOptions();
  const feedback = useLoad(
    () => (current === null ? new Promise<never>(() => {}) : reportsApi.feedback({ ...emptyScope, presentation: term })),
    `feedback|${term}|${current === null}`,
  );
  return (
    <div className={styles.page}>
      <PageHeader title="Chất lượng mô hình và công bằng" />
      <ReleaseDecisionView card={card} monitoring={monitoring} />
      <EvaluationView {...card} />
      <LlmHealthPanel />
      <MonitoringView {...monitoring} />
      <DisagreementView
        {...feedback}
        filter={
          <div className={styles.filters}>
            <ScopeSelect
              label="Đợt học của phản hồi"
              value={term}
              options={options.presentations}
              placeholder="Kỳ hiện tại"
              onChange={setChosen}
            />
          </div>
        }
      />
    </div>
  );
}
