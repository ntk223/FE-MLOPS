/** Aggregate and admin screens: SCR-05, SCR-06 and SCR-10. */
import { LearnGuardApiClient } from '../../api/client';

const client = new LearnGuardApiClient((import.meta.env.VITE_BACKEND_API_URL ?? '').trim());

export interface Scope {
  module: string;
  presentation: string;
}
export const emptyScope: Scope = { module: '', presentation: '' };
export function scopeQuery(scope: Scope): string {
  const params = new URLSearchParams();
  if (scope.module) params.set('code_module', scope.module);
  if (scope.presentation) params.set('code_presentation', scope.presentation);
  const query = params.toString();
  return query ? `?${query}` : '';
}

/** Why a count is `null`: 'small' is 1..9; 'complementary' is hidden so a small count cannot be worked out. */
export type SuppressionReason = 'small' | 'complementary';
/** Keyed by field name; nested counts use `closed_by_outcome.<code>` / `dismissed_by_reason.<code>`. */
export type SuppressedReasons = Partial<Record<string, SuppressionReason>>;

/** C-5. A `null` count is hidden (see `suppressed_reasons`); 0 is a real zero. Admin rows are never hidden. */
export interface CoverageRow {
  students: number | null;
  needing_contact: number | null;
  not_yet_contacted: number | null;
  needs_review: number | null;
  follow_ups_overdue: number | null;
  contacted_last_7d: number | null;
  open_cases: number | null;
  closed_by_outcome: Record<string, number | null> | null;
  suppressed?: boolean;
  suppressed_reasons?: SuppressedReasons;
}
export interface Coverage {
  generated_at: string;
  /** The presentation the numbers belong to (the current one unless an admin asked otherwise). */
  code_presentation?: string;
  min_group_size: number;
  totals: CoverageRow;
  by_module: (CoverageRow & { code_module: string })[];
  by_advisor: (CoverageRow & { advisor_id: number | null; advisor_name: string | null })[];
}

/** A `null` count is a hidden cell (below 10, or hidden so a neighbour cannot be derived). */
export interface Distribution {
  students: number | null;
  counts: Record<string, number | null>;
}
export interface Observations {
  min_group_size: number;
  by_module: {
    code_module: string;
    needs_support: Distribution | null;
    main_barrier: Distribution | null;
    support_given: Distribution | null;
  }[];
}

export interface VerdictGroup {
  total: number;
  agree: number;
  disagree: number;
  agree_rate: number | null;
  disagree_rate: number | null;
}
export interface FeedbackSummary {
  min_group_size: number;
  assessments: {
    overall: VerdictGroup;
    by_module: (VerdictGroup & { code_module: string })[];
    by_module_and_risk_band: (VerdictGroup & { code_module: string; risk_band: string; risk_band_label?: string })[];
  };
  disagreement_reasons: { total: number; items: { reason_code: string | null }[] };
  /** C-10; absent on a backend that does not send them yet. */
  deferrals?: { total: number; by_reason: Record<string, number> };
  manual_flags?: { total: number };
}

export interface OutcomeCounts {
  total: number;
  true_positive: number;
  false_positive: number;
  false_negative: number;
  true_negative: number;
  precision: number | null;
  recall: number | null;
}
/** C-11: `feedback-report.v1`, or `available: false`. */
export interface FeedbackReport {
  available?: boolean;
  reason?: string;
  models?: {
    model_version: string;
    outcomes: { contacted: OutcomeCounts; not_contacted: OutcomeCounts };
    missed_cases: { advisor_added: number; ended_at_risk: number };
  }[];
}

export interface Replay {
  created: number;
  updated: number;
  without_result: number;
}

export interface Unavailable {
  available: false;
  reason: string;
  message: string;
}
export type Section<T> = Unavailable | ({ available: true } & T);

export interface FairnessGroup {
  group: string | number;
  sample_count: number;
  false_negative_rate: number | null;
  small_sample: boolean;
  alerted_count_top_20_pct?: number | null;
  precision_at_top_20_pct?: number | null;
}
export interface Evaluation {
  model_version: string | null;
  snapshot_version: string | null;
  metrics: Partial<Record<'roc_auc' | 'pr_auc' | 'brier_score' | 'ece', number | null>>;
  calibration_bins: { lower: number; upper: number; count: number; mean_score: number | null; observed_rate: number | null }[] | null;
  workload_curve: { k_percent: number; precision: number | null; recall: number | null }[] | null;
  fairness: {
    policies: Record<string, { dimensions: { name: string; max_fnr_gap: number | null; groups: FairnessGroup[] }[] }>;
  } | null;
  gate: { status: string } | null;
}
export interface ModelCard {
  evaluation: Section<Evaluation>;
  evaluation_matches_release: boolean | null;
  active_release?: Section<{
    model_version: string | null;
    snapshot_version: string | null;
    updated_at: string | null;
    previous_release_id: string | null;
  }>;
}
export interface SystemInfo {
  model_version: string | null;
  model_name: string | null;
  data_snapshot_date: string | null;
  trained_at: string | null;
  last_scored_at: string | null;
  current_presentation?: string | null;
  available_presentations?: string[];
}
export type LlmHealth =
  | { enabled: false; reason: string; message: string }
  | {
      enabled: true;
      window_days: number;
      min_count: number;
      calls: number | null;
      ok_rate: number | null;
      api_error_rate: number | null;
      validation_failed_rate: number | null;
      latency_ms_p50: number | null;
      latency_ms_p95: number | null;
      briefs: number | null;
      fallback_rate: number | null;
      not_measured_label: string;
    };
export interface Monitoring {
  drift: Section<{
    decision: string;
    max_psi: number | null;
    max_psi_feature: string | null;
    psi_by_feature?: Record<string, number> | null;
    schema_valid?: boolean | null;
    semantic_anomaly_detected?: boolean | null;
    recommended_action?: string | null;
    triage_state?: string | null;
    drifted_features?: { feature: string; psi: number | null; ks_stat: number | null; ks_pvalue: number | null }[] | null;
    slice_drift?: { pattern: string | null; by_module: { code_module: string; psi: number | null }[] | null } | null;
    volume_ratio?: number | null;
    semantic_anomalies?: unknown[] | null;
    schema_errors?: unknown[] | null;
    not_measured?: string[];
  }>;
  behavioral_gate: Section<{
    status: string;
    summary: { pass: number; warn: number; fail: number };
    checks?: { id: string; name: string; status: string }[];
  }>;
}

export type AlertSeverity = 'info' | 'warn' | 'critical';
/** GET /monitoring/alerts (admin): aggregate numbers only. */
export interface MonitoringAlert {
  code: string;
  severity: AlertSeverity;
  title: string;
  detail: string;
  metric: string | null;
  value: number | string | null;
  threshold: number | string | number[] | null;
  since: string;
}
export interface MonitoringAlerts {
  generated_at: string;
  alerts: MonitoringAlert[];
  counts: { total: number } & Record<AlertSeverity, number>;
}

export const reportsApi = {
  coverage: (scope: Scope) => client.request<Coverage>(`/coverage/summary${scopeQuery(scope)}`),
  coverageCsv: (scope: Scope) => client.request<Blob>(`/coverage/export.csv${scopeQuery(scope)}`, { blob: true }),
  /** No query: the backend refuses parameters from a manager. */
  observations: () => client.request<Observations>('/observations/summary'),
  feedback: (scope: Scope) => client.request<FeedbackSummary>(`/feedback/summary${scopeQuery(scope)}`),
  feedbackCsv: (scope: Scope) => client.request<Blob>(`/feedback/export.csv${scopeQuery(scope)}`, { blob: true }),
  assessmentsCsv: (scope: Scope) => client.request<Blob>(`/assessments/export.csv${scopeQuery(scope)}`, { blob: true }),
  mlExport: (scope: Scope) => client.request<Blob>(`/feedback/ml-export${scopeQuery(scope)}`, { blob: true }),
  feedbackReport: () => client.request<FeedbackReport>('/feedback/report'),
  replay: (scope: Scope) =>
    client.request<Replay>('/outcomes/replay', {
      method: 'POST',
      body: { code_module: scope.module, code_presentation: scope.presentation },
    }),
  systemInfo: () => client.request<SystemInfo>('/system/info'),
  llmHealth: () => client.request<LlmHealth>('/monitoring/llm-health'),
  modelCard: () => client.request<ModelCard>('/model-card'),
  monitoring: () => client.request<Monitoring>('/monitoring/status'),
  monitoringAlerts: () => client.request<MonitoringAlerts>('/monitoring/alerts'),
};
