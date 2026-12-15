/** FE-7..FE-10: coverage, feedback, model quality, audit filters, weekly list size, about, WCAG and wording. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { LearnGuardApiClient } from '../src/api/client';
import { actionLabel } from '../src/features/audit/audit-labels';
import { weekRows } from '../src/features/advisor/work';
import { workApi } from '../src/features/advisor/work-api';
import { emptyScope, reportsApi, scopeQuery } from '../src/features/reports/api';
import { cleanCoverageCsv, exportError } from '../src/features/reports/download';
import { AboutPage } from '../src/pages/AboutPage';
import { Rows } from '../src/pages/AdvisorWorkPage';
import { AuditView, auditQuery, emptyAuditFilters } from '../src/pages/AuditPage';
import { BoardMetricsView, CoverageView, LOW, ObservationsView } from '../src/pages/CoveragePage';
import { boardApi } from '../src/features/advisor/board-api';
import {
  FeedbackSummaryView,
  OfflineReportView,
  ReplayConfirm,
  ReplaySection,
  replayError,
  replaySummary,
} from '../src/pages/FeedbackPage';
import { ScopeFilters } from '../src/features/reports/ScopeFilters';
import { mergeOptions, termChoices, termFile, termLabel } from '../src/features/reports/scope-options';
import { provenanceText } from '../src/components/layout/AppShell';
import { AlertsView } from '../src/components/MonitoringAlerts';
import { StudentsTable } from '../src/pages/MyStudentsPage';
import { DisagreementView, EvaluationView, MonitoringView } from '../src/pages/ModelQualityPage';
import { saveSession } from '../src/utils/session';
import { DeferDialog, DisagreeDialog, ManualFlagDialog } from '../src/components/StudentActions';
import { ContactForm, ProfileActions } from '../src/pages/SupportProfilePage';
import { button, html, noop, route, withBrowser } from './ui-helpers';

const forbidden = { status: 403, code: 'FORBIDDEN', message: 'Forbidden by server' };
const broken = { status: 500, code: 'HTTP_500', message: 'Internal Server Error' };
const loading = { data: null, error: null, retry: noop };
const loaded = (data: unknown) => ({ data: data as never, error: null, retry: noop });
const failed = (error: unknown) => ({ data: null, error, retry: noop });
const text = (markup: string): string => markup.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');

/** Loading, 403 without retry, error with retry; server English never shown. */
function states(render: (state: never) => string, waiting: RegExp): void {
  assert.match(render(loading as never), waiting);
  const denied = render(failed(forbidden) as never);
  assert.match(denied, /Bạn không có quyền xem nội dung này\./);
  assert.doesNotMatch(denied, /Thử lại|Forbidden by server/);
  const error = render(failed(broken) as never);
  assert.match(error, /Thử lại/);
  assert.doesNotMatch(error, /Internal Server Error/);
}

const counts = {
  students: 40,
  needing_contact: 12,
  not_yet_contacted: 5,
  needs_review: 1,
  follow_ups_overdue: 2,
  contacted_last_7d: 7,
  open_cases: 4,
  closed_by_outcome: { resolved: 3, referred: 1, declined: 0, withdrawn: 0, other: 0 },
  suppressed: false,
};
const hiddenFields = [
  'students',
  'needing_contact',
  'not_yet_contacted',
  'needs_review',
  'follow_ups_overdue',
  'contacted_last_7d',
  'open_cases',
];
const small = {
  students: null,
  needing_contact: null,
  not_yet_contacted: null,
  needs_review: null,
  follow_ups_overdue: null,
  contacted_last_7d: null,
  open_cases: null,
  closed_by_outcome: null,
  suppressed: true,
  suppressed_reasons: Object.fromEntries(hiddenFields.map((name) => [name, 'small'])),
};

function coverageTests(): void {
  const view = (state: never) => html(createElement(CoverageView, state));
  states(view, /Đang tải số liệu…/);
  const data = {
    generated_at: '2026-01-02T03:04:00Z',
    min_group_size: 10,
    totals: counts,
    by_module: [
      { code_module: 'AAA', ...counts },
      { code_module: 'BBB', ...counts },
      { code_module: 'CCC', ...small },
    ],
    by_advisor: [
      { advisor_id: 1, advisor_name: 'Cố vấn A', ...counts },
      { advisor_id: null, advisor_name: null, ...small },
    ],
  };
  const markup = view(loaded(data) as never);
  assert.match(text(markup), /Đã liên hệ trong 7 ngày: 58% \/ mục tiêu 80%/);
  assert.doesNotMatch(text(markup), /Ca đã đóng hoặc có hẹn/);
  const hiddenGoals = view(loaded({ ...data, totals: small }) as never);
  assert.match(hiddenGoals, /Đã liên hệ trong 7 ngày: Ẩn để bảo vệ số nhỏ/);
  // Per-field reasons: 'small' is <10, 'complementary' says why, a real 0 stays 0.
  const mixed = {
    ...counts,
    needing_contact: null,
    contacted_last_7d: null,
    needs_review: 0,
    follow_ups_overdue: 0,
    closed_by_outcome: { resolved: null, referred: null, declined: 0, withdrawn: 0, other: 0 },
    suppressed_reasons: {
      needing_contact: 'complementary',
      contacted_last_7d: 'small',
      'closed_by_outcome.resolved': 'small',
      'closed_by_outcome.referred': 'complementary',
    },
  };
  const perField = view(loaded({ ...data, totals: mixed, by_module: [{ code_module: 'AAA', ...mixed }], by_advisor: [] }) as never);
  assert.match(
    perField,
    /<th scope="row">AAA<\/th><td>40<\/td><td>Ẩn để bảo vệ số nhỏ<\/td><td>&lt;10<\/td><td>Ẩn để bảo vệ số nhỏ<\/td><td>5<\/td><td>0<\/td>/,
  );
  assert.match(perField, /<span>Ca quá hạn<\/span><strong>0<\/strong>/);
  assert.match(
    perField,
    /<td>&lt;10<\/td><\/tr><tr><th scope="row">[^<]*<\/th><td>Ẩn để bảo vệ số nhỏ<\/td><\/tr><tr><th scope="row">[^<]*<\/th><td>0<\/td>/,
  );

  const metrics = {
    new_7d: null,
    handled_7d: 0,
    open_backlog: 12,
    median_days_to_first_contact: null,
    dismissed_by_reason: { already_contacted: null },
    code_presentation: '2014J',
    suppressed_reasons: { new_7d: 'small', median_days_to_first_contact: 'small', 'dismissed_by_reason.already_contacted': 'small' },
  };
  const board = html(createElement(BoardMetricsView, loaded(metrics) as never));
  assert.match(
    board,
    /<strong>&lt;10<\/strong>[\s\S]*<strong>0<\/strong>[\s\S]*<strong>12<\/strong>[\s\S]*<strong>Ẩn \(dưới 10 ca\)<\/strong>/,
  );
  assert.match(board, /Đã liên hệ rồi<\/th><td>&lt;10<\/td>/);
  // AC-08.1, AC-08.3: suppressed cell, bar chart plus number table, advisor load.
  assert.ok(markup.includes(`<td>${LOW.replace('<', '&lt;')}</td>`));
  assert.doesNotMatch(markup, /NaN|undefined|<td><\/td>|<strong><\/strong>/);
  assert.match(markup, /role="img" aria-label="AAA: đã liên hệ 7, chưa liên hệ 5"/);
  assert.doesNotMatch(markup, /aria-label="CCC/);
  for (const label of ['Số liệu theo học phần', 'Tải theo cố vấn', 'Ca mở', 'Cố vấn A', 'Chưa phân công', 'Kết quả đóng ca', 'Đã ổn'])
    assert.ok(markup.includes(label), label);
  assert.match(
    view(loaded({ ...data, totals: { ...counts, students: 0 }, by_module: [], by_advisor: [] }) as never),
    /Chưa có sinh viên nào được chấm/,
  );

  const observed = (state: never, module = '') => html(createElement(ObservationsView, { ...(state as object), module } as never));
  states(observed as never, /Đang tải quan sát…/);
  const observations = {
    min_group_size: 10,
    by_module: [
      {
        code_module: 'AAA',
        needs_support: { students: 18, counts: { yes: 11, no: 4, unclear: 3 } },
        main_barrier: null,
        support_given: null,
      },
      { code_module: 'CCC', needs_support: null, main_barrier: null, support_given: null },
    ],
  };
  const shown = observed(loaded(observations) as never);
  assert.match(shown, /18 SV: có 11 · không 4 · chưa rõ 3/);
  assert.doesNotMatch(shown, /CCC/); // AC-08.5: no distribution for a small module
  assert.match(observed(loaded(observations) as never, 'CCC'), /Chưa đủ 10 sinh viên/);
  // FIX-04: a hidden count inside a shown distribution is <10, not omitted, 0 or NaN.
  const partial = observed(
    loaded({
      min_group_size: 10,
      by_module: [
        {
          code_module: 'AAA',
          needs_support: { students: 25, counts: { yes: 14, no: null, unclear: null } },
          main_barrier: null,
          support_given: null,
        },
      ],
    }) as never,
  );
  assert.match(partial, /25 SV: có 14 · không &lt;10 · chưa rõ &lt;10/);
  assert.doesNotMatch(partial, /NaN|null|undefined/);
}

const group = { total: 7, agree: 5, disagree: 2, agree_rate: null, disagree_rate: null };
const summary = {
  min_group_size: 10,
  assessments: {
    overall: { total: 20, agree: 15, disagree: 5, agree_rate: 0.75, disagree_rate: 0.25 },
    by_module: [{ code_module: 'AAA', ...group }],
    by_module_and_risk_band: [{ code_module: 'AAA', risk_band: 'near_threshold', ...group }],
  },
  disagreement_reasons: { total: 2, items: [{ reason_code: 'not_at_risk', reason: 'FREE-TEXT-NOTE' }, { reason_code: 'not_at_risk' }] },
  deferrals: { total: 3, by_reason: { overloaded: 3 } },
  manual_flags: { total: 4 },
};

function feedbackTests(): void {
  const view = (state: never) => html(createElement(FeedbackSummaryView, state));
  states(view, /Đang tải phản hồi…/);
  const markup = view(loaded(summary) as never);
  // AC-17.1: counts shown, rate blank with the reason; no free text.
  assert.match(markup, /<td>7<\/td><td>5<\/td><td>2<\/td><td>— \(dưới 10\)<\/td>/);
  assert.match(markup, /75%/);
  assert.match(markup, /Hoãn: đang quá tải<\/td><td>3<\/td>/);
  assert.match(markup, /Cố vấn thêm thủ công<\/td><td>4<\/td>/);
  assert.doesNotMatch(markup, /FREE-TEXT-NOTE/);
  const partial = view(loaded({ ...summary, deferrals: undefined, manual_flags: undefined }) as never);
  assert.match(partial, /Cố vấn thêm thủ công<\/td><td>—<\/td>/);

  const report = (state: never) => html(createElement(OfflineReportView, state));
  states(report, /Đang tải báo cáo ngoại tuyến…/);
  // AC-17.4: no report is "none", not zeros.
  for (const state of [
    loaded({ available: false, reason: 'not_configured' }),
    failed({ code: 'HTTP_404', message: 'Not Found', status: 404 }),
  ]) {
    const none = report(state as never);
    assert.match(none, /Chưa có báo cáo ngoại tuyến\./);
    assert.doesNotMatch(none, /<td>/);
  }
  const outcome = { total: 50, true_positive: 10, false_positive: 20, false_negative: 5, true_negative: 15, precision: 0.33, recall: null };
  const replayed = report(
    loaded({
      models: [
        {
          model_version: 'v7',
          outcomes: { contacted: outcome, not_contacted: outcome },
          missed_cases: { advisor_added: 7, ended_at_risk: 3 },
        },
      ],
    }) as never,
  );
  // AC-18.1: replayed numbers say where they come from, without the old wording.
  assert.match(replayed, /OULAD, không phải kết quả thật/);
  assert.doesNotMatch(replayed, /mô phỏng|giả lập|simulated/i);
  assert.match(replayed, /Ca bỏ sót: 10/);
  assert.match(replayed, /<td>33%<\/td><td>—<\/td>/);

  // Closed sets: the replay form and the scope filters use labelled selects, not free text.
  const form = html(createElement(ReplaySection, { onDone: noop }));
  assert.match(
    form,
    /<label>Học phần cần nhập<select[^>]*><option value=""[^>]*>Chọn…<\/option>(<option value="[A-G]{3}">[A-G]{3}<\/option>){7}<\/select><\/label>/,
  );
  assert.match(form, /<label>Đợt cần nhập<select[^>]*><option value=""[^>]*>Chọn…<\/option><\/select><\/label>/);
  assert.doesNotMatch(form, /<input/);
  assert.match(button(form, 'Nhập kết quả'), /disabled/);
  const filters = html(createElement(ScopeFilters, { scope: emptyScope, modules: ['AAA', 'ZZZ'], onApply: noop }));
  assert.match(filters, /<option value=""[^>]*>Tất cả<\/option><option value="AAA">AAA<\/option>[\s\S]*<option value="ZZZ">ZZZ<\/option>/);
  assert.match(filters, /Đợt học<select[^>]*><option value=""[^>]*>Kỳ hiện tại<\/option>/);
  // Roles that only see the current term get no term selector.
  assert.doesNotMatch(html(createElement(ScopeFilters, { scope: emptyScope, modules: [], onApply: noop, showTerm: false })), /Đợt học/);
  assert.equal(termLabel('2014J'), 'Kỳ 2014J');
  assert.equal(termLabel(''), '');
  assert.equal(termFile('coverage.csv', '2014J'), 'coverage-2014J.csv');
  assert.equal(termFile('bang-viec.csv', null), 'bang-viec.csv');
  assert.match(provenanceText('advisor', { current_presentation: '2014J' } as never), /^Kỳ 2014J · /);
  assert.doesNotMatch(provenanceText('manager', null), /Kỳ/);
  assert.doesNotMatch(filters, /<input/);
  // Data filters offer only what the server lists; without a list, only the current term.
  assert.deepEqual(termChoices({ current_presentation: '2014J', available_presentations: ['2014J', '2014B'] }).available, [
    '2014B',
    '2014J',
  ]);
  assert.deepEqual(termChoices({ current_presentation: '2014J' }), { current: '2014J', available: ['2014J'] });
  assert.deepEqual(termChoices({ current_presentation: '2014J', available_presentations: [] }).available, ['2014J']);
  assert.deepEqual(termChoices(null), { current: '', available: [] });
  assert.doesNotMatch(filters, /2013B|2013J/);
  assert.doesNotMatch(route('/', 'admin'), /<option value="2013/);
  assert.deepEqual(mergeOptions(['2014J', '2013B'], ['2015J', null, '2014J', '']), ['2013B', '2014J', '2015J']);

  const dialog = html(
    createElement(ReplayConfirm, { target: { module: 'AAA', presentation: '2014J' }, busy: false, onConfirm: noop, onClose: noop }),
  );
  assert.match(dialog, /OULAD[\s\S]*không phải kết quả thật/);
  assert.doesNotMatch(dialog + form, /mô phỏng|giả lập|simulated/i);
  assert.match(dialog, /Nên nhập trước khi chấm lại/);
  assert.match(
    replaySummary({ created: 300, updated: 0, without_result: 2 }),
    /^Lần nhập gần nhất: tạo 300 · cập nhật 0 · thiếu kết quả 2/,
  );
  assert.equal(
    replayError({ code: 'HTTP_503', message: 'oulad_data_not_configured (set it)', status: 503 }),
    'Chưa cấu hình dữ liệu OULAD.',
  );
  assert.equal(replayError({ code: 'OUTCOME_CONFLICT', message: 'x', status: 409 }), 'Đang có lần nhập khác chạy. Thử lại sau.');
  assert.match(exportError({ code: 'EXPORT_TOO_LARGE', message: 'x', status: 400 }), /quá lớn/);
}

function modelQualityTests(): void {
  const card = (state: never) => html(createElement(EvaluationView, state));
  states(card, /Đang tải thẻ mô hình…/);
  const evaluation = {
    available: true,
    model_version: 'v7',
    snapshot_version: 's1',
    metrics: { roc_auc: 0.81, pr_auc: null },
    calibration_bins: [{ lower: 0, upper: 0.1, count: 3, mean_score: 0.05, observed_rate: null }],
    workload_curve: [{ k_percent: 10, precision: 0.7, recall: 0.2 }],
    fairness: {
      policies: {
        top20_budget: {
          dimensions: [
            {
              name: 'gender',
              max_fnr_gap: 0.04,
              groups: [
                { group: 'F', sample_count: 500, false_negative_rate: 0.3, small_sample: false },
                { group: 'X', sample_count: 3, false_negative_rate: 1, small_sample: true },
              ],
            },
          ],
        },
      },
    },
    gate: { status: 'warn' },
  };
  const markup = card(loaded({ evaluation, evaluation_matches_release: false }) as never);
  assert.match(markup, /Gate: (<!-- -->)?CẢNH BÁO/);
  assert.match(markup, /không khớp bản phát hành/);
  assert.match(markup, /0,81/);
  assert.match(markup, /PR-AUC<\/span><strong>—/);
  // AC-09.2: small group marked, gap is the one without it.
  assert.match(markup, /<td>X<\/td><td>3<\/td><td>1,00<\/td><td>mẫu nhỏ<\/td>/);
  assert.match(text(markup), /Chênh lệch tối đa: 0,04/);
  assert.match(text(markup), /0,04 ≤ 0,10 — ĐẠT/);
  const failGap = {
    ...evaluation,
    fairness: { policies: { top20_budget: { dimensions: [{ name: 'gender', max_fnr_gap: 0.11, groups: [] }] } } },
  };
  assert.match(text(card(loaded({ evaluation: failGap, evaluation_matches_release: true }) as never)), /0,11 &gt; 0,10 — KHÔNG ĐẠT/);
  assert.doesNotMatch(text(markup), /Quy tắc đơn giản|Challenger/i);
  const none = card(
    loaded({
      evaluation: { available: false, reason: 'file_missing', message: 'Chưa có báo cáo đánh giá.' },
      evaluation_matches_release: null,
    }) as never,
  );
  assert.match(text(none), /Chưa có báo cáo đánh giá\./);
  assert.doesNotMatch(text(none), /file_missing/);

  const monitoring = (state: never) => html(createElement(MonitoringView, state));
  states(monitoring, /Đang tải trạng thái giám sát…/);
  const status = monitoring(
    loaded({
      drift: { available: true, decision: 'ok', max_psi: 0.08, max_psi_feature: 'clicks' },
      behavioral_gate: { available: false, reason: 'not_configured', message: 'Chưa cấu hình.' },
    }) as never,
  );
  assert.match(text(status), /PSI lớn nhất: 0,08/);
  assert.match(text(status), /Chưa cấu hình\./);
  assert.doesNotMatch(text(status), /not_configured/);

  const disagreement = (state: never) => html(createElement(DisagreementView, state));
  states(disagreement, /Đang tải phản hồi…/);
  assert.match(disagreement(loaded(summary) as never), /— \(dưới 10\)/);
}

function auditTests(): void {
  assert.deepEqual(auditQuery(emptyAuditFilters, 0), { limit: 50 });
  assert.deepEqual(auditQuery({ ...emptyAuditFilters, userId: '3', studentKey: ' 11391 ', from: '2026-01-01', to: '2026-01-31' }, 50), {
    limit: 50,
    userId: '3',
    studentKey: '11391',
    from: '2026-01-01T00:00:00+07:00',
    to: '2026-01-31T23:59:59.999+07:00',
    offset: 50,
  });
  const view = (result: unknown, error: unknown = null, offset = 0) =>
    html(createElement(AuditView, { result: result as never, error, offset, onPage: noop, onRetry: noop }));
  assert.match(view(null), /Đang tải nhật ký…/);
  assert.match(view(null, forbidden), /Bạn không có quyền xem nội dung này\./); // AC-11.2
  assert.match(view(null, broken), /Không thể tải nhật ký\./);
  assert.match(view({ logs: [], total: 0 }), /Không có bản ghi khớp bộ lọc\./);
  const log = {
    logId: 1,
    at: '2026-01-01T00:00:00Z',
    userId: 3,
    actorEmail: null,
    actorName: 'Người Xem',
    action: 'prediction_detail',
    entity: 'student',
    entityId: '11391',
    payload: null,
  };
  const page = view({ logs: [log, { ...log, logId: 2, action: 'authorization_denied' }], total: 128 }, null, 50);
  for (const label of ['Người Xem', 'Xem hồ sơ sinh viên', 'Cho phép', 'Từ chối', '11391']) assert.ok(page.includes(label), label);
  assert.match(text(page), /51–52 trong 128/);
  assert.notEqual(actionLabel('coverage_export'), 'coverage_export');
  assert.equal(actionLabel('brief_generate'), 'Tạo bản tóm tắt');
  assert.equal(actionLabel('prediction_stats'), 'Xem thống kê dự đoán');
  assert.equal(actionLabel('evaluation_list'), 'Xem danh sách đánh giá');
  const entities = view({ logs: [{ ...log, entity: 'predictions' }], total: 1 });
  assert.match(entities, /Dự đoán/);
  assert.doesNotMatch(entities, /predictions/);
}

const item = (student_key: string, category = 'not_recently_contacted') => ({
  student_key,
  code_module: 'AAA',
  code_presentation: '2014J',
  category,
});

function weekRowsTests(): void {
  // AC-06.1: both sections together stay within the weekly list size.
  const due = ['1', '2', '3'].map((key) => item(key)) as never;
  const items = ['3', '4', '5', '6', '7', '8'].map((key) => item(key)) as never;
  const week = weekRows(due, items, 5);
  assert.equal(week.due.length + week.contact.length, 5);
  assert.deepEqual(
    week.contact.map((row) => row.student_key),
    ['4', '5'],
  );
  assert.equal(weekRows(due, items, 2).contact.length, 0);
  assert.equal(weekRows(due, items, 2).moreDue, true);
  assert.doesNotMatch(route('/priority-list', 'advisor'), /Năng lực tuần/);
}

/** NFR-U3, NFR-A1, NFR-A2, NFR-T1. */
function wordingAndAccessibilityTests(): void {
  const banned = /\b(AUC|SHAP|threshold|uncertainty|model[ _]version|precision|recall|drift|PSI|FNR|calibration|score)\b/i;
  const about = html(createElement(AboutPage));
  for (const section of ['Hệ thống dùng gì', 'Giới hạn đã biết', 'không phải quyết định', 'Ai xem được gì'])
    assert.ok(about.includes(section), section);
  saveSession({
    ...{ role: 'advisor', email: 'a@example.test', displayName: 'A' },
    accessToken: 'x',
    expiresAt: Date.now() + 3_600_000,
  } as never);
  const rows = html(
    createElement(Rows, {
      contact: true,
      onDone: noop,
      items: [
        { ...item('1'), last_contact: null, status: 'scored', risk_level: 'high', risk_score: 0.9, threshold: 0.5, trend: 'rising' },
      ] as never,
    }),
  );
  const student = { code_module: 'AAA', code_presentation: '2014J', student_key: '1' };
  const dialog = { reason: 'other', busy: false, error: null, onReason: noop, onClose: noop, onSubmit: noop };
  const forms = [
    html(createElement(ContactForm, { student, contact: null, onSaved: noop, onCancel: noop })),
    html(
      createElement(ProfileActions, {
        student,
        onDone: noop,
        detail: { status: 'scored', risk_level: 'low', risk_score: 0.1, threshold: 0.5 } as never,
      }),
    ),
    html(createElement(DisagreeDialog, { ...dialog, note: '', onNote: noop })),
    html(createElement(DeferDialog, dialog)),
    html(
      createElement(ManualFlagDialog, {
        student,
        date: '2030-01-01',
        busy: false,
        half: false,
        error: null,
        onDate: noop,
        onClose: noop,
        onSubmit: noop,
      }),
    ),
  ];
  for (const markup of [
    about,
    rows,
    ...forms,
    route('/priority-list', 'advisor'),
    route('/follow-ups', 'advisor'),
    route('/students', 'advisor'),
    route('/about', 'advisor'),
  ]) {
    assert.doesNotMatch(text(markup), banned);
  }
  assert.match(text(rows), /\bCao\b/); // level is written as text, not colour only
  assert.match(route('/about', 'manager'), /Hệ thống hoạt động thế nào/);

  const tokens = readFileSync('src/styles/tokens.css', 'utf8');
  const colour = (name: string): string => tokens.match(new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})`))![1];
  const light = (hex: string): number =>
    [1, 3, 5]
      .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
      .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
      .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
  for (const fg of ['color-text', 'color-text-muted', 'color-text-faint', 'color-primary']) {
    for (const bg of ['color-bg', 'color-surface']) {
      const [a, b] = [light(colour(fg)), light(colour(bg))].sort((x, y) => y - x);
      assert.ok((a + 0.05) / (b + 0.05) >= 4.5, `${fg} on ${bg}`);
    }
  }
}

function alertAndStudentListTests(): void {
  const view = (state: never) => html(createElement(AlertsView, state));
  states(view, /Đang tải cảnh báo…/);
  const none = { generated_at: '2026-01-02T03:04:00Z', alerts: [], counts: { total: 0, critical: 0, warn: 0, info: 0 } };
  assert.match(view(loaded(none) as never), /Không có cảnh báo nào\./);
  const alert = (severity: string) => ({
    code: severity,
    severity,
    title: `Tiêu đề ${severity}`,
    detail: `Chi tiết ${severity}`,
    metric: null,
    value: null,
    threshold: null,
    since: '2026-01-02T03:04:00Z',
  });
  const markup = view(
    loaded({ ...none, alerts: ['critical', 'warn', 'info'].map(alert), counts: { total: 3, critical: 1, warn: 1, info: 1 } }) as never,
  );
  // Severity is written out next to an icon, not shown by colour alone.
  for (const label of ['Nghiêm trọng', 'Cảnh báo', 'Thông tin']) assert.match(markup, new RegExp(`<svg[\\s\\S]*?</svg>${label}<`));
  assert.match(text(markup), /1 nghiêm trọng · 1 cảnh báo · 1 thông tin/);

  const row = {
    person_key: 'p1',
    modules: [{ code_module: 'AAA', code_presentation: '2014J', student_key: '1', level: 'Cao', flagged: true }],
    level: 'Cao',
    flagged_modules: 1,
    total_modules: 1,
    last_contact: null,
    follow_up_date: null,
    status: 'not_contacted',
  };
  const table = (extra: object) => html(createElement(StudentsTable, { items: [{ ...row, ...extra }] as never, onOpen: noop }));
  const onBoard = table({
    reasons: [
      { code: 'a', label: 'Lý do một' },
      { code: 'b', label: 'Lý do hai' },
    ],
    board_state: 'on_board',
  });
  assert.match(onBoard, /<td>Lý do một · Lý do hai<\/td>/);
  assert.match(onBoard, /Đã có trong bảng việc/);
  assert.doesNotMatch(onBoard, /Thêm vào Bảng việc/);
  const off = table({ reasons: [], board_state: null });
  assert.match(off, /Thêm vào Bảng việc/);
  assert.doesNotMatch(off, /Đã có trong bảng việc/);
}

function routeTests(): void {
  const denied = /Không có quyền truy cập/;
  // AC-09.1, AC-08.2, AC-17.3
  for (const role of ['advisor', 'manager'] as const) {
    for (const path of ['/model-quality', '/feedback', '/audit']) assert.match(route(path, role), denied, `${role} ${path}`);
    assert.doesNotMatch(route('/about', role), /href="\/(model-quality|feedback|audit)"/);
  }
  assert.match(route('/predictions/AAA/2014J/1', 'manager'), denied);
  assert.match(route('/model-quality', 'admin'), /Chất lượng mô hình và công bằng/);
  assert.match(route('/feedback', 'admin'), /Tải JSON cho ML/);
  assert.match(route('/coverage', 'admin'), /Xuất CSV/);
  assert.match(route('/audit', 'admin'), /Nhật ký kiểm toán[\s\S]*Mã sinh viên[\s\S]*Từ[\s\S]*Đến/);
}

export async function runReportsUiTests(): Promise<void> {
  const csv =
    '\uFEFFtype,code_module,note\r\ntotal,Không có dữ liệu,"a,b"\r\nadvisor,"Không có dữ liệu","line 1\nline 2"\r\nmodule,AAA,Không có dữ liệu\r\n';
  assert.equal(
    new TextDecoder('utf-8', { ignoreBOM: true }).decode(await (await cleanCoverageCsv(new Blob([csv]))).arrayBuffer()),
    '\uFEFFtype,code_module,note\r\ntotal,,"a,b"\r\nadvisor,,"line 1\nline 2"\r\nmodule,AAA,Không có dữ liệu\r\n',
  );
  await withBrowser(async (reply) => {
    coverageTests();
    feedbackTests();
    modelQualityTests();
    auditTests();
    weekRowsTests();
    wordingAndAccessibilityTests();
    routeTests();
    alertAndStudentListTests();

    const sent = reply(() => [200, { logs: [], total: 0, limit: 50, actions: [], entities: [] }]);
    // AC-08.4: export carries the same filter as the summary.
    assert.equal(scopeQuery({ module: 'AAA', presentation: '' }), '?code_module=AAA');
    assert.ok((await reportsApi.coverageCsv({ module: 'AAA', presentation: '' })) instanceof Blob);
    await reportsApi.observations();
    await reportsApi.replay({ module: 'AAA', presentation: '2014J' });
    await reportsApi.mlExport(emptyScope);
    await new LearnGuardApiClient('').listAuditLogs({ userId: '3', studentKey: '11391', from: '2026-01-01', to: '2026-01-31', offset: 50 });
    assert.match(sent[0].url, /\/coverage\/export\.csv\?code_module=AAA$/);
    assert.match(sent[1].url, /\/observations\/summary$/);
    assert.deepEqual([sent[2].method, sent[2].body], ['POST', { code_module: 'AAA', code_presentation: '2014J' }]);
    assert.match(sent[3].url, /\/feedback\/ml-export$/);
    assert.match(sent[4].url, /\/audit-logs\?user_id=3&student_key=11391&from=2026-01-01&to=2026-01-31&offset=50$/);

    // Admin term choice: board metrics take ?presentation=, coverage takes ?code_presentation=.
    const terms = reply(() => [200, {}]);
    await boardApi.metrics('2013J');
    await boardApi.metrics();
    await reportsApi.coverage({ module: '', presentation: '2013J' });
    assert.match(terms[0].url, /\/manager\/board-metrics\?presentation=2013J$/);
    assert.match(terms[1].url, /\/manager\/board-metrics$/);
    assert.match(terms[2].url, /\/coverage\/summary\?code_presentation=2013J$/);

    // The weekly list size is the server default: no capacity parameter, no capacity endpoint.
    const queue = reply(() => [200, {}]);
    await workApi.priority('AAA');
    assert.match(queue[0].url, /\/priority-list\?assigned=me&code_module=AAA$/);
  });
}
