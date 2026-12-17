/** FE-19: daily risk trajectory card and its polling. */
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { TrajectoryView } from '../src/components/RiskTrajectory';
import { pollTrajectory } from '../src/features/advisor/trajectory';
import type { Trajectory, TrajectoryPoint } from '../src/features/advisor/trajectory';
import { workApi } from '../src/features/advisor/work-api';
import { html, noop, withBrowser } from './ui-helpers';

const point = (day: number, extra: Partial<TrajectoryPoint> = {}): TrajectoryPoint => ({
  cutoff_day: day,
  week: Math.floor((day + 1) / 7),
  status: 'not_available',
  scored_at: null,
  ...extra,
});

const view = (data: Trajectory | null, error: unknown = null): string =>
  html(createElement(TrajectoryView, { data, error, onRetry: noop }));

export async function runTrajectoryTests(): Promise<void> {
  assert.match(view(null), /Đang tải diễn biến nguy cơ/);
  assert.match(view(null, new Error('x')), /Không thể tải diễn biến nguy cơ/);
  assert.match(view({ points: [point(13), point(14)] }), /Chưa có kết quả đánh giá/);

  const advisor = view({
    points: [point(20, { status: 'scored', risk_level: 'Cao' }), point(14, { status: 'scored', risk_level: 'Thấp' }), point(21)],
  });
  assert.match(advisor, /Mức mới nhất.*Cao.*Ngày 20 \(tuần 3\).*Tăng từ mức Thấp/);
  assert.equal(advisor.match(/<circle/g)?.length, 2);
  assert.doesNotMatch(advisor, /ngưỡng|%</);

  const daily = Array.from({ length: 30 }, (_, i) =>
    point(13 + i, { status: 'scored', risk_score: 0.3 + i / 100, threshold: 0.6, scored_at: '2026-12-18T08:00:00Z' }),
  );
  const admin = view({ points: daily });
  assert.equal(admin.match(/<circle/g)?.length, 30);
  assert.match(admin, /Điểm mới nhất.*59%.*ngưỡng 60%.*Tăng 1 điểm % so với điểm trước.*2026/);
  assert.match(admin, /Ngày 13 \(tuần 2\): 30% · ngưỡng 60%/);

  await withBrowser(async (reply) => {
    const log = reply(() => [200, { points: [] }]);
    await workApi.trajectory({ code_module: 'AAA', code_presentation: '2014B', student_key: 's 1' });
    assert.match(log[0].url, /\/predictions\/AAA\/2014B\/s%201\/trajectory$/);
  });

  // Polls again after both a failure and an answer, and stops when told to.
  let calls = 0;
  const seen: string[] = [];
  await new Promise<void>((done) => {
    const stop = pollTrajectory(
      () => (++calls === 1 ? Promise.reject(new Error('down')) : Promise.resolve({ points: [] })),
      () => {
        seen.push('data');
        if (calls === 3) {
          stop();
          done();
        }
      },
      () => seen.push('error'),
      1,
    );
  });
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.equal(calls, 3);
  assert.deepEqual(seen, ['error', 'data', 'data']);
}
