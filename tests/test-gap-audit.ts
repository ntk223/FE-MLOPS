import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { FeedbackSummaryView } from '../src/pages/FeedbackPage';
import { actionLabel, entityLabel } from '../src/features/audit/audit-labels';
import { signalLabel } from '../src/features/advisor/feature-labels';
import { activityCategoryLabel, submissionTitle } from '../src/pages/StudentDetailPage';
import { fromRunStatus, subjectMeta, triggerErrorMessage } from '../src/pages/EvaluationsPage';
import { workApi } from '../src/features/advisor/work-api';

for (const action of [
  'assignment_create',
  'intervention_update',
  'assessment_create',
  'feedback_summary',
  'follow_up_list',
  'prediction_export',
  'trajectory_read',
  'priority_list',
]) {
  assert.notEqual(actionLabel(action), action);
}
assert.equal(actionLabel('unknown_action'), 'Hoạt động hệ thống');

// Audit: every action and entity the backend writes has its own label, never a code
for (const action of ['unassigned_list', 'deferral_list', 'manual_flag_list', 'prediction_activity', 'brief_read']) {
  assert.notEqual(actionLabel(action), 'Hoạt động hệ thống', action);
}
for (const entity of [
  'ml_prediction',
  'assignment',
  'intervention',
  'assessment',
  'deferral',
  'manual_flag',
  'feedback',
  'outcome',
  'auth',
  'endpoint',
  'chat_session',
]) {
  assert.notEqual(entityLabel(entity), 'Đối tượng hệ thống', entity);
}

// Student detail: one-hot features, click categories and assessment types are translated
assert.equal(signalLabel('region_Wales'), 'Khu vực: Wales');
assert.equal(activityCategoryLabel('resource'), 'Tài liệu');
assert.equal(activityCategoryLabel('forumng'), 'Diễn đàn');
assert.match(
  submissionTitle({ assessmentType: 'CMA', status: 'submitted', submittedDay: 20, score: 30, weight: 2 } as never),
  /^Bài máy chấm · /,
);

// Evaluations: no raw group name, server error string or setting name on screen
assert.equal(subjectMeta('simulated').title, 'Phát lại');
assert.equal(fromRunStatus({ status: 'error', error: 'ml_runner_not_configured' } as never).error, null);
assert.doesNotMatch(triggerErrorMessage('HTTP_503'), /_not_configured/);

// Metric strip: an odd number of cells must not leave a grey hole on narrow screens
const css = readFileSync('src/components/ui/ui.module.css', 'utf8');
assert.match(css, /\.stats \{\s*display: flex;\s*flex-wrap: wrap;/);

// Reassign and remove: a table row has more fields than the backend's StudentRef accepts
const ref = { code_module: 'AAA', code_presentation: '2014J', student_key: 'k1' };
const row = { ...ref, advisor_id: 7, advisor_name: 'A', assigned_at: '2026-01-01T00:00:00Z' };
const bodies: unknown[] = [];
const realFetch = globalThis.fetch;
globalThis.fetch = (async (_url: unknown, init?: RequestInit) => {
  bodies.push(JSON.parse(String(init?.body)));
  return new Response('{}', { status: 200 });
}) as typeof fetch;
void Promise.all([workApi.assign(8, [row]), workApi.removeAssignments([row])]).then(() => {
  globalThis.fetch = realFetch;
  assert.deepEqual(bodies, [{ advisor_id: 8, students: [ref] }, { students: [ref] }]);
});

// Feedback: only deferrals in scope must not leave an empty risk-band panel
const noVerdicts = { total: 0, agree: 0, disagree: 0, agree_rate: null, disagree_rate: null };
const deferralsOnly = renderToStaticMarkup(
  createElement(FeedbackSummaryView, {
    data: {
      min_group_size: 10,
      assessments: { overall: noVerdicts, by_module: [], by_module_and_risk_band: [] },
      disagreement_reasons: { total: 0, items: [] },
      deferrals: { total: 1, by_reason: { overloaded: 1 } },
      manual_flags: { total: 0 },
    },
    error: null,
    retry: () => {},
  }),
);
assert.match(deferralsOnly, /Chưa có đánh giá trong phạm vi này\./);
assert.doesNotMatch(deferralsOnly, /Dải rủi ro</);
