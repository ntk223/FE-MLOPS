import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { ProfileRoute } from '../src/App';
import { ClassStatisticsForbidden, ProfileForbidden, SupportProfilePage } from '../src/pages/SupportProfilePage';
import { StudentDetailPage } from '../src/pages/StudentDetailPage';
import { NoAssignedProfiles } from '../src/pages/AdvisorOverviewPage';
import { ActivityInsight, withClassMean } from '../src/components/ActivityInsight';
import { compareWithClass } from '../src/features/advisor/class-comparison';
import { LearnGuardApiClient } from '../src/api/client';
import type { ClassMetricKey } from '../src/api/client';
import { MockApiClient } from '../src/mocks/mock-client';

export async function runClassStatisticsTests() {
  const original = globalThis.fetch;
  const ref = { codeModule: 'AAA', codePresentation: '2014B' };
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
    code_presentation: '2014B',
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
    assert.equal(requested, 'http://api.test/predictions/AAA/2014B/class-statistics?cutoff_day=27');
    assert.equal(result.studentCount, 3);
    assert.deepEqual(result.metrics.active_days, { mean: 10, sampleSize: 3, missingCount: 0 });
    assert.equal(result.daily[0].meanClicks, 1);
    assert.equal(compareWithClass(7, result.metrics.active_days, 'ngày'), 'Thấp hơn lớp 3 ngày');
    assert.equal(compareWithClass(12, result.metrics.active_days, 'ngày'), 'Cao hơn lớp 2 ngày');
    assert.equal(compareWithClass(10, result.metrics.active_days, 'ngày'), 'Tương đương trung bình lớp');
    assert.equal(compareWithClass(null, result.metrics.active_days, 'ngày'), 'Chưa có số liệu sinh viên để so sánh');
    assert.equal(compareWithClass(0, { mean: null, sampleSize: 0, missingCount: 3 }, 'điểm'), 'Chưa có dữ liệu lớp để so sánh');
    assert.equal(compareWithClass(1, { mean: 0, sampleSize: 3, missingCount: 0 }, 'bài'), 'Cao hơn lớp 1 bài');
    const week = { label: 'Tuần 1', tick: 'Tuần 1', fromDay: 0, toDay: 6, clicks: 3, daysActive: 1 };
    const [point] = withClassMean([{ ...week, classP25: null, classMedian: null, classP75: null, classDaysActive: null }], result.daily);
    assert.equal(point.classMean, 7);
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
    const activity = { ...(await mock.getStudentActivity(student)), classSize: 30 };
    const cohort = { ...stats, cutoffDay: activity.cutoffDay, studentCount: 30 };
    const page = (classStats?: typeof stats, size = 30) =>
      renderToStaticMarkup(createElement(ActivityInsight, { activity: { ...activity, classSize: size }, classStats }));
    const html = page(cohort);
    assert.match(html, /So sánh với trung bình của 30 sinh viên/);
    assert.match(html, /Trung bình lớp/);
    assert.equal(html.match(/aria-label="So với sinh viên điển hình"/g)?.length, 1, 'one set of metric cards');
    assert.doesNotMatch(html, /NaN|undefined/);
    for (const hidden of [page(), page({ ...cohort, cutoffDay: cohort.cutoffDay - 1 }), page(cohort, 5)])
      assert.doesNotMatch(hidden, /Trung bình lớp|So sánh với trung bình/);

    const router = (element: ReturnType<typeof createElement>) => renderToStaticMarkup(createElement(MemoryRouter, null, element));
    assert.match(router(createElement(ProfileForbidden)), /không có quyền xem sinh viên này.*kỳ hiện tại.*href="\/priority-list"/);
    assert.match(router(createElement(ClassStatisticsForbidden)), /chưa được phân công lớp này/);
    assert.match(router(createElement(NoAssignedProfiles)), /Chưa có hồ sơ nào trong kỳ hiện tại/);

    // Rescore is admin-only: the only page with that action is never the advisor's profile route.
    const store = globalThis.sessionStorage;
    const session = (role: string) =>
      Object.defineProperty(globalThis, 'sessionStorage', {
        configurable: true,
        value: { getItem: () => JSON.stringify({ accessToken: 't', expiresAt: Date.now() + 60000, role, displayName: 'x' }) },
      });
    try {
      session('advisor');
      assert.equal(ProfileRoute().type, SupportProfilePage);
      session('admin');
      assert.equal(ProfileRoute().type, StudentDetailPage);
    } finally {
      Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: store });
    }
    console.log('Class statistics: API mapping, scope, corrupt answers, arithmetic, profile merge and mock cohort pass.');
  } finally {
    globalThis.fetch = original;
  }
}
