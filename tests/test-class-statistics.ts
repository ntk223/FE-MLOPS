import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { LearnGuardApiClient } from '../src/api/client';
import type { ClassMetricKey } from '../src/api/client';
import { MockApiClient } from '../src/mocks/mock-client';
import { compareWithClass } from '../src/features/advisor/class-comparison';
import { StudentLearningOverview } from '../src/components/predictions/StudentLearningOverview';

export async function runClassStatisticsTests() {
  const original = globalThis.fetch;
  const ref = { codeModule: 'AAA', codePresentation: '2014J' };
  const keys: ClassMetricKey[] = [
    'total_clicks',
    'active_days',
    'average_score',
    'submitted_assignments',
    'clicks_weeks_1_2',
    'clicks_weeks_3_4',
    'days_since_last_activity',
  ];
  const raw = {
    code_module: 'AAA',
    code_presentation: '2014J',
    cutoff_day: 27,
    student_count: 3,
    source: 'oulad_active_registrations',
    includes_current_student: true,
    metrics: Object.fromEntries(keys.map((key) => [key, { mean: 10, sample_size: 3, missing_count: 0 }])),
    daily: Array.from({ length: 42 }, (_, i) => ({ day: i - 14, mean_clicks: 1 })),
  };
  try {
    let requested = '';
    globalThis.fetch = async (url) => {
      requested = String(url);
      return new Response(JSON.stringify(raw));
    };
    const client = new LearnGuardApiClient('http://api.test');
    const result = await client.getClassStatistics(ref, 27);
    assert.equal(requested, 'http://api.test/predictions/AAA/2014J/class-statistics?cutoff_day=27');
    assert.equal(result.studentCount, 3);
    assert.deepEqual(result.metrics.active_days, { mean: 10, sampleSize: 3, missingCount: 0 });
    assert.equal(result.daily[0].meanClicks, 1);
    assert.equal(compareWithClass(7, result.metrics.active_days, 'ngày'), 'Thấp hơn lớp 3 ngày');
    assert.equal(compareWithClass(12, result.metrics.active_days, 'ngày'), 'Cao hơn lớp 2 ngày');
    assert.equal(compareWithClass(10, result.metrics.active_days, 'ngày'), 'Tương đương trung bình lớp');
    assert.equal(compareWithClass(null, result.metrics.active_days, 'ngày'), 'Chưa có số liệu sinh viên để so sánh');
    assert.equal(compareWithClass(0, { mean: null, sampleSize: 0, missingCount: 3 }, 'điểm'), 'Chưa có dữ liệu lớp để so sánh');
    assert.equal(compareWithClass(1, { mean: 0, sampleSize: 3, missingCount: 0 }, 'bài'), 'Cao hơn lớp 1 bài');
    for (const corrupt of [
      { ...raw, cutoff_day: 21 },
      { ...raw, code_module: 'BBB' },
      { ...raw, daily: [] },
      { ...raw, metrics: { ...raw.metrics, active_days: { mean: null, sample_size: 3, missing_count: 0 } } },
    ]) {
      globalThis.fetch = async () => new Response(JSON.stringify(corrupt));
      await assert.rejects(() => client.getClassStatistics(ref, 27));
    }
    const mock = new MockApiClient();
    const rows = (await mock.listPredictions({ limit: 200 })).items;
    const student = rows[0];
    const stats = await mock.getClassStatistics(student, student.cutoffDay);
    assert.equal(
      stats.studentCount,
      rows.filter((s) => s.codeModule === student.codeModule && s.codePresentation === student.codePresentation).length,
    );
    const activity = await mock.getStudentActivity(student);
    const html = renderToStaticMarkup(
      createElement(StudentLearningOverview, { prediction: student, activity, loading: false, error: false, classStats: stats }),
    );
    assert.match(html, /TB lớp/);
    assert.match(html, /Trung bình lớp/);
    assert.doesNotMatch(html, /NaN|undefined/);
    const stale = renderToStaticMarkup(
      createElement(StudentLearningOverview, {
        prediction: student,
        activity,
        loading: false,
        error: false,
        classStats: { ...stats, codeModule: 'WRONG' },
      }),
    );
    assert.doesNotMatch(stale, /TB lớp/);
    console.log('Class statistics: API mapping, scope, missing/zero values, arithmetic, chart and mock cohort pass.');
  } finally {
    globalThis.fetch = original;
  }
}
