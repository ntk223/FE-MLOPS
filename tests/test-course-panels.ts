/** Course-gap panels per role: goals, release decision, comparison, risk map, footer stamp, tips, labels. Static markup, no browser. */
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { StaticRouter } from 'react-router-dom/server';
import { LlmHealthView } from '../src/components/LlmHealth';
import { AppShell, provenanceText } from '../src/components/layout/AppShell';
import { glossary } from '../src/features/reports/glossary';
import { reportsApi } from '../src/features/reports/api';
import type { Coverage, ModelCard, Monitoring } from '../src/features/reports/api';
import { mockBoard } from '../src/mocks/board-data';
import { RISK_CONTROLS } from '../src/pages/AboutPage';
import { BoardView, SnoozeDialog } from '../src/pages/BoardPage';
import { CoverageView } from '../src/pages/CoveragePage';
import {
  EvaluationView,
  FNR_LIMIT,
  MonitoringView,
  ReleaseDecisionView,
  maxFnrGap,
  releaseSignals,
  releaseVerdict,
} from '../src/pages/ModelQualityPage';
import type { Signal } from '../src/pages/ModelQualityPage';
import { html, noop, route, withBrowser } from './ui-helpers';

const evaluation = (gate: string | null, gap: number | null) => ({
  available: true as const,
  model_version: 'v7',
  snapshot_version: 'snap-3',
  metrics: { roc_auc: 0.81, pr_auc: 0.55, brier_score: 0.14, ece: 0.03 },
  calibration_bins: null,
  workload_curve: [{ k_percent: 20, precision: 0.64, recall: 0.31 }],
  fairness: { policies: { top20_budget: { dimensions: [{ name: 'code_module', max_fnr_gap: gap, groups: [] }] } } },
  gate: gate ? { status: gate } : null,
});
const card = (gate: string | null = 'pass', gap: number | null = 0.04): ModelCard => ({
  evaluation: evaluation(gate, gap),
  evaluation_matches_release: true,
  active_release: {
    available: true,
    model_version: 'v7',
    snapshot_version: 'snap-3',
    updated_at: '2026-12-01T00:00:00Z',
    previous_release_id: 'v6',
  },
});
const monitoring = (schema: boolean | null, semantic: boolean | null, behavior = 'pass'): Monitoring => ({
  drift: {
    available: true,
    decision: 'OK',
    max_psi: 0.05,
    max_psi_feature: 'sum_click',
    schema_valid: schema,
    semantic_anomaly_detected: semantic,
  },
  behavioral_gate: { available: true, status: behavior, summary: { pass: 4, warn: 0, fail: 0 } },
});
const loaded = <T>(data: T | null) => ({ data, error: null, retry: noop });

/** Controls that a screen reader cannot name: not in a labelled <label>, no aria-label. */
function unlabeled(markup: string): string[] {
  const rest = markup.replace(/<label\b[^>]*>(?:(?!<\/label>)[\s\S])*<span>[^<]+<\/span>(?:(?!<\/label>)[\s\S])*<\/label>/g, '');
  return (rest.match(/<(?:input|select|textarea)\b[^>]*>/g) ?? []).filter(
    (tag) => !/aria-label(?:ledby)?=/.test(tag) && !/type="hidden"/.test(tag),
  );
}

function admin(): void {
  // goals, comparison and tips
  const evalMarkup = html(createElement(EvaluationView, loaded(card('pass', 0.04))));
  for (const text of [
    'Mục tiêu và thực tế',
    '0,31 / mục tiêu ≥ 0,30',
    '0,64 / mục tiêu ≥ 0,70',
    'Chênh lệch FNR lớn nhất: 0,04 / giới hạn 0,10',
    'Champion (đang chạy)',
  ])
    assert.ok(evalMarkup.includes(text), text);
  assert.doesNotMatch(evalMarkup, /Challenger|Quy tắc đơn giản/i);
  for (const tip of [glossary.rocAuc, glossary.prAuc, glossary.brier, glossary.ece, glossary.gate, glossary.champion])
    assert.ok(evalMarkup.includes(tip), tip);
  assert.doesNotMatch(evalMarkup, /A\/B|DPIA|nhãn kết quả thật/i);
  // a missing recall or gap is never 0
  const missing = html(
    createElement(EvaluationView, loaded({ ...card(), evaluation: { ...evaluation(null, null), workload_curve: null } } as ModelCard)),
  );
  assert.match(missing, /Recall trong 20% đầu: chưa đo/);
  assert.match(missing, /Chênh lệch FNR lớn nhất: chưa đo/);

  // fairness badge at the limit and above it
  assert.equal(maxFnrGap(evaluation('pass', 0.1) as never), 0.1);
  assert.match(html(createElement(EvaluationView, loaded(card('pass', 0.1)))), /0,10 ≤ 0,10 — ĐẠT/);
  assert.match(html(createElement(EvaluationView, loaded(card('pass', 0.64)))), /0,64 &gt; 0,10 — KHÔNG ĐẠT/);

  // release decision: signals come only from the endpoints; nothing is invented
  const good = releaseSignals(card('pass', 0.04), monitoring(true, false));
  assert.deepEqual(
    good.map((s) => s.signal),
    ['pass', 'pass', 'pass', 'pass'],
  );
  assert.equal(releaseVerdict(good), 'Các cổng đều đạt.');
  assert.equal(releaseVerdict(releaseSignals(card('pass', 0.64), monitoring(true, false))), 'Có cổng không đạt: chưa nên phát hành.');
  assert.equal(releaseVerdict(releaseSignals(card('fail', 0.04), monitoring(true, false))), 'Có cổng không đạt: chưa nên phát hành.');
  assert.equal(releaseSignals(card(), monitoring(false, false))[0].signal, 'fail');
  assert.equal(releaseSignals(card(), monitoring(true, true))[0].signal, 'fail');
  assert.equal(releaseSignals(card(), monitoring(null, null))[0].signal, 'unknown');
  assert.equal(releaseSignals(card(), null)[2].signal, 'unknown', 'no monitoring data: behaviour not measured');
  assert.equal(releaseVerdict(releaseSignals(card(), null)), 'Chưa đủ dữ liệu để kết luận.');
  assert.equal(releaseVerdict([{ signal: 'pass' as Signal }, { signal: 'warn' as Signal }]), 'Có cảnh báo: cần xem xét.');
  const decision = html(createElement(ReleaseDecisionView, { card: loaded(card()), monitoring: loaded(monitoring(true, false)) }));
  for (const text of [
    'Quyết định phát hành',
    'Dữ liệu',
    'Hành vi',
    'Công bằng',
    'Cách quay lại: bản v6',
    'Dữ liệu → Kiểm tra → Huấn luyện → Cổng → Phát hành → Giám sát',
  ])
    assert.ok(decision.includes(text), text);
  assert.ok(decision.includes(glossary.release));
  assert.doesNotMatch(decision, /Quyết định cuối|người duyệt: chưa đo/i);
  assert.match(
    html(createElement(ReleaseDecisionView, { card: loaded({ ...card(), active_release: undefined }), monitoring: loaded(null) })),
    /Cách quay lại: chưa đo/,
  );
  assert.equal(
    html(createElement(ReleaseDecisionView, { card: loaded(null), monitoring: loaded(null) })),
    '',
    'nothing while the card loads',
  );

  const health = {
    enabled: true as const,
    window_days: 7,
    min_count: 10,
    calls: 20,
    ok_rate: 0.9,
    api_error_rate: 0.05,
    validation_failed_rate: 0.05,
    latency_ms_p50: 120,
    latency_ms_p95: 300,
    briefs: 20,
    fallback_rate: 0.1,
    not_measured_label: 'chưa đo',
  };
  const healthMarkup = html(createElement(LlmHealthView, loaded(health)));
  for (const value of ['Số lượt gọi', '20', '10%', '5%', '120 ms', '300 ms', 'Giải thích']) assert.ok(healthMarkup.includes(value), value);
  const unmeasured = html(
    createElement(
      LlmHealthView,
      loaded({ ...health, calls: null, fallback_rate: null, validation_failed_rate: null, latency_ms_p50: null, latency_ms_p95: null }),
    ),
  );
  assert.match(unmeasured, /Chưa đủ lượt gọi \(&lt;10\) để thống kê/);
  assert.doesNotMatch(unmeasured, /chưa đo/);
  assert.match(html(createElement(LlmHealthView, loaded({ ...health, calls: 9 }))), /Chưa đủ lượt gọi/);
  assert.match(html(createElement(LlmHealthView, loaded({ ...health, calls: 10 }))), /Số lượt gọi/);
  assert.match(
    html(createElement(LlmHealthView, loaded({ enabled: false as const, reason: 'table_unavailable', message: 'Chưa bật giám sát.' }))),
    /Chưa bật giám sát/,
  );
  const drift = monitoring(true, false);
  if (drift.drift.available)
    Object.assign(drift.drift, {
      triage_state: 'WARN_MONITOR',
      drifted_features: [{ feature: 'clicks', psi: 0.12, ks_stat: null, ks_pvalue: null }],
      slice_drift: { pattern: null, by_module: [{ code_module: 'AAA', psi: 0.15 }] },
      volume_ratio: 1.2,
      semantic_anomalies: ['Thiếu giá trị'],
      schema_errors: ['Sai cột'],
    });
  const driftMarkup = html(createElement(MonitoringView, loaded(drift)));
  for (const value of ['cần tiếp tục theo dõi', '0,10', 'clicks', '0,12', 'AAA', '0,15', 'Thiếu giá trị', 'Sai cột', 'chưa đo'])
    assert.ok(driftMarkup.includes(value), value);
  assert.match(html(createElement(MonitoringView, loaded(monitoring(null, null)))), /chưa đo/);

  // monitoring tip
  assert.ok(html(createElement(MonitoringView, loaded(monitoring(true, false)))).includes(glossary.psi));
}

async function roles(): Promise<void> {
  await withBrowser(async (reply) => {
    const requests = reply(({ url }) =>
      url.endsWith('/system/info')
        ? [200, { model_version: 'v7', model_name: null, data_snapshot_date: '2026-12-01', trained_at: null, last_scored_at: null }]
        : [200, { enabled: false, reason: 'table_unavailable', message: 'Chưa bật giám sát.' }],
    );
    for (const role of ['advisor', 'manager', 'admin'] as const) {
      const info = await reportsApi.systemInfo();
      assert.match(provenanceText(role, info), /v7.*2026-12-01/);
    }
    assert.equal((await reportsApi.llmHealth()).enabled, false);
    assert.equal(requests.filter((r) => r.url.endsWith('/system/info')).length, 3);
    assert.equal(requests.filter((r) => r.url.endsWith('/monitoring/llm-health')).length, 1);
    // admin: the risk map is complete and links to real screens
    const adminAbout = route('/about', 'admin');
    assert.match(adminAbout, /Rủi ro và cách kiểm soát/);
    assert.deepEqual(
      RISK_CONTROLS.map((r) => r.id),
      ['R-01', 'R-02', 'R-03', 'R-04', 'R-05', 'R-06', 'R-07', 'R-08'],
    );
    for (const r of RISK_CONTROLS) {
      assert.ok(adminAbout.includes(`>${r.id}<`), r.id);
      assert.ok(adminAbout.includes(`href="${r.to}"`), r.to);
    }
    assert.doesNotMatch(adminAbout, /Người chịu trách nhiệm chính thức|chủ sở hữu rủi ro/i);
    assert.match(adminAbout, /không phải SHAP/);
    assert.doesNotMatch(adminAbout, /mức trung thực của giải thích: chưa đo/);
    assert.doesNotMatch(adminAbout, /A\/B|DPIA|nhãn kết quả thật/i);
    assert.match(adminAbout, /Recall trong 20% đầu: chưa đo/, 'no card loaded yet: not 0');

    // advisor and manager: plain language, no risk map, no ML numbers or terms
    for (const role of ['advisor', 'manager'] as const) {
      const about = route('/about', role);
      assert.match(about, /Đây là gợi ý, không phải quyết định/, role);
      assert.doesNotMatch(
        about,
        /Rủi ro và cách kiểm soát|Kết quả kiểm tra hiện có|ROC|PR-AUC|Recall|Precision|FNR|PSI|SHAP|A\/B|DPIA/,
        role,
      );
    }

    // footer stamp for all three roles
    const shell = (role: 'advisor' | 'manager' | 'admin') =>
      renderToStaticMarkup(
        createElement(
          StaticRouter,
          { location: '/about' },
          createElement(AppShell, { role, displayName: 'X', onLogout: noop }, 'nội dung'),
        ),
      );
    for (const role of ['advisor', 'manager'] as const) {
      const footer = shell(role).match(/<footer[^>]*>([\s\S]*?)<\/footer>/)?.[1] ?? '';
      assert.match(footer, /Phiên bản mô hình: chưa đo/, role);
      assert.match(footer, /Ngày dữ liệu: chưa đo/, role);
      assert.doesNotMatch(footer, /ROC|AUC|FNR|PSI|\d,\d/, `${role}: no ML numbers`);
    }
    assert.match(shell('admin'), /<footer[^>]*>Phiên bản mô hình: chưa đo/);
    for (const role of ['advisor', 'manager', 'admin'] as const) {
      assert.equal(
        provenanceText(role, {
          model_version: 'v7',
          model_name: null,
          data_snapshot_date: '2026-12-01',
          trained_at: null,
          last_scored_at: null,
        }),
        'Phiên bản mô hình: v7 · Ngày dữ liệu: 2026-12-01',
      );
      assert.equal(provenanceText(role, null), 'Phiên bản mô hình: chưa đo · Ngày dữ liệu: chưa đo');
    }
  });
}

function manager(): void {
  const row = {
    students: 40,
    needing_contact: 10,
    not_yet_contacted: 2,
    needs_review: 1,
    follow_ups_overdue: 0,
    contacted_last_7d: 8,
    open_cases: 3,
    closed_by_outcome: {},
  };
  const coverage: Coverage = {
    generated_at: '2026-12-01T00:00:00Z',
    min_group_size: 10,
    totals: row,
    by_module: [{ ...row, code_module: 'AAA' }],
    by_advisor: [],
  };
  const view = html(createElement(CoverageView, loaded(coverage)));
  assert.match(view, /Mục tiêu và thực tế/);
  assert.match(view, /Đã liên hệ trong 7 ngày: 80% \/ mục tiêu 80%/);
  assert.doesNotMatch(view, /Ca đã đóng hoặc có hẹn/);
  assert.doesNotMatch(view, /ROC|AUC|FNR|PSI|Recall|Precision|A\/B|DPIA/);
  // a hidden count never becomes a rate
  const hidden = html(createElement(CoverageView, loaded({ ...coverage, totals: { ...row, contacted_last_7d: null } })));
  assert.match(hidden, /Đã liên hệ trong 7 ngày: Ẩn để bảo vệ số nhỏ \/ mục tiêu 80%/);
}

function advisor(): void {
  // every control on the board has an accessible name, and the four that lacked a visible-text name now carry one
  const board = html(createElement(BoardView, { board: mockBoard() }));
  assert.deepEqual(unlabeled(board), []);
  for (const name of ['Học phần', 'Lý do', 'Thời gian trên bảng']) assert.ok(board.includes(`<select aria-label="${name}"`), name);
  const snooze = html(
    createElement(SnoozeDialog, { today: '2026-12-10', count: 1, busy: false, error: '', onSubmit: noop, onClose: noop }),
  );
  assert.deepEqual(unlabeled(snooze), []);
  assert.match(snooze, /<input type="date" aria-label="[^"]+"/);
  // the checker itself must catch a bare control
  assert.equal(unlabeled('<div><input value="x"/><select><option>a</option></select></div>').length, 2);
}

export async function runCoursePanelTests(): Promise<void> {
  assert.equal(FNR_LIMIT, 0.1);
  admin();
  await roles();
  manager();
  advisor();
  console.log('Course panels: goals, release decision, comparison, risk map, footer stamp, tips and board labels per role.');
}
