/** CHART-02-fe: activity mapping, computed wording and the student profile charts. */
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { ActivityChart, ActivityInsight, NO_CLASS, SMALL_CLASS, TYPICAL, USUAL } from '../src/components/ActivityInsight';
import {
  axisMax,
  dayPosition,
  gapText,
  percentileText,
  recentChange,
  sinceLastActivity,
  submissionState,
  submittedText,
  weeklyHeadline,
} from '../src/features/advisor/activity-insight';
import { workApi } from '../src/features/advisor/work-api';
import { html, withBrowser } from './ui-helpers';

const spans: [string, number, number][] = [
  ['Trước khóa', -14, -1],
  ['Tuần 1', 0, 6],
  ['Tuần 2', 7, 13],
  ['Tuần 3', 14, 20],
  ['Tuần 4', 21, 27],
];

function payload(clicks: number[], classSize: number): unknown {
  const known = <T>(value: T): T | null => (classSize >= 10 ? value : null);
  return {
    cutoff_day: 27,
    class_size: classSize,
    weeks: spans.map(([label, from_day, to_day], i) => ({
      label,
      from_day,
      to_day,
      clicks: clicks[i],
      days_active: clicks[i] ? 2 : 0,
      class_p25: known(10),
      class_median: known(40),
      class_p75: known(90),
      class_median_days_active: known(4),
    })),
    days: Array.from({ length: 42 }, (_, i) => ({
      day: i - 14,
      clicks: i - 14 === 2 ? 30 : 0,
      class_p25: known(1),
      class_median: known(6),
      class_p75: known(12),
    })),
    summary: {
      clicks: 30,
      class_median_clicks: known(160),
      days_active: 1,
      class_median_days_active: known(14),
      avg_score: null,
      class_median_avg_score: known(72.5),
      submitted: 1,
      due: 2,
      clicks_percentile: known(8),
      avg_score_percentile: null,
      clicks_w12: 35,
      clicks_w34: 0,
      class_median_clicks_w12: known(80),
      class_median_clicks_w34: known(60),
    },
    submissions: [
      {
        assessment_type: 'TMA',
        assessment_day: 12,
        submitted_day: 15,
        score: 55,
        weight: 10,
        status: 'submitted',
        class_median_score: known(74),
      },
      {
        assessment_type: 'CMA',
        assessment_day: 20,
        submitted_day: null,
        score: null,
        weight: 5,
        status: 'not_submitted',
        class_median_score: null,
      },
    ],
    activity_breakdown: [{ category: 'forumng', clicks: 20, class_median_clicks: known(55) }],
  };
}

export async function runActivityInsightTests(): Promise<void> {
  await withBrowser(async (reply) => {
    const student = { code_module: 'AAA', code_presentation: '2014B', student_key: 'a/b' };
    const sent = reply(() => [200, payload([5, 25, 10, 0, 0], 30)]);
    const activity = await workApi.activity(student);
    assert.match(sent[0].url, /\/predictions\/AAA\/2014B\/a%2Fb\/activity$/);
    assert.equal(activity.classSize, 30);
    assert.equal(activity.days.length, 42);
    assert.equal(activity.days[0].classMedian, 6);
    assert.equal(activity.summary?.clicksPercentile, 8);
    assert.equal(activity.activityBreakdown[0].classMedianClicks, 55);
    assert.equal(activity.weeks[1].classP75, 90);
    assert.equal(activity.summary?.classMedianAvgScore, 72.5);
    assert.equal(activity.submissions[0].classMedianScore, 74);

    assert.equal(weeklyHeadline(activity.weeks), 'Không hoạt động từ tuần 3');
    const week = (clicks: number[]) => activity.weeks.map((w, i) => ({ ...w, clicks: clicks[i] }));
    assert.equal(weeklyHeadline(week([9, 0, 0, 0, 0])), 'Chưa có hoạt động từ đầu khóa');
    assert.equal(weeklyHeadline(week([0, 1, 1, 1, 5])), 'Tuần 4 thấp hơn 3/4 số sinh viên trong lớp');
    assert.equal(weeklyHeadline(week([0, 1, 1, 1, 20])), 'Tuần 4 thấp hơn sinh viên điển hình');
    assert.equal(weeklyHeadline(week([0, 1, 1, 1, 50])), 'Tuần 4 cao hơn sinh viên điển hình');
    assert.equal(weeklyHeadline([]), 'Chưa có dữ liệu hoạt động theo tuần');

    assert.deepEqual(gapText(30, 160, 'lượt'), { text: 'Thấp hơn lớp 130 lượt', below: true });
    assert.deepEqual(gapText(80, 72.5, 'điểm'), { text: 'Cao hơn lớp 7,5 điểm', below: false });
    assert.equal(gapText(3, 3, 'ngày').text, 'Bằng lớp');
    assert.equal(gapText(3, null, 'ngày').text, 'Chưa đủ dữ liệu lớp');
    assert.equal(submittedText(0, 0).text, 'Chưa có bài đến hạn');
    assert.equal(submittedText(2, 2).text, 'Đã nộp đủ');
    assert.equal(submissionState(activity.submissions[0], 27).text, 'Muộn 3 ngày');
    assert.equal(submissionState({ ...activity.submissions[0], submittedDay: 12 }, 27).state, 'ontime');
    assert.equal(submissionState({ ...activity.submissions[0], submittedDay: 30 }, 27).state, 'missing');
    assert.equal(dayPosition(3, activity.weeks), 1);
    assert.equal(dayPosition(99, activity.weeks), null);
    assert.deepEqual([axisMax(0), axisMax(90), axisMax(170)], [4, 100, 200]);

    assert.equal(percentileText(8), 'Cao hơn 8% lớp');
    assert.equal(percentileText(null), '');
    assert.deepEqual(recentChange(activity.summary, activity.weeks), {
      own: { from: 35, to: 0 },
      cls: { from: 80, to: 60 },
      gap: { text: 'Giảm 100% · lớp giảm 25%', below: true },
    });
    // Without the summary fields the student's own totals come from the weekly buckets; the class stays unknown.
    assert.deepEqual(recentChange(null, week([9, 1, 2, 3, 4])), {
      own: { from: 3, to: 7 },
      cls: null,
      gap: { text: 'Tăng 133%', below: false },
    });
    assert.deepEqual(sinceLastActivity(activity.days, 27), { days: 25, text: 'Lần cuối: ngày 2', below: true });
    assert.equal(sinceLastActivity([], 27).days, null);

    const page = html(createElement(ActivityInsight, { activity }));
    for (const text of [
      'Cao hơn 8% lớp',
      '35 → 0',
      'Sinh viên điển hình: 80 → 60',
      'Ngày từ lần hoạt động cuối',
      'Theo ngày',
      'Theo tuần',
      'Loại hoạt động',
      'Diễn đàn',
      'Tổng lượt nhấp',
      'Ngày có hoạt động',
      '/28',
      'Sinh viên điển hình: 160',
      'Thấp hơn lớp 130 lượt',
      'Chưa có điểm',
      'Thiếu 1 bài',
      'Không hoạt động từ tuần 3',
      'Khoảng thường gặp',
      'Hạn nộp: ngày 12',
      'Bảng số liệu',
      '28 ngày đầu',
      'Muộn 3 ngày',
      'Chưa nộp',
    ])
      assert.ok(page.includes(text), text);
    assert.doesNotMatch(page, /Diễn biến|NaN|undefined|Lớp \(giữa\)|Nửa giữa|Lớp 25|Ngày của lớp|Chưa có số liệu lớp/);
    assert.ok(page.includes(`title="${TYPICAL.tip}"`) && page.includes(`title="${USUAL.tip}"`));
    assert.match(page, /aria-pressed="true"[^>]*>Theo ngày/);
    assert.match(html(createElement(ActivityChart, { activity, initial: 'tuần' })), /Ngày của SV điển hình[\s\S]*Trước khóa/);

    reply(() => [200, payload([0, 3, 4, 5, 6], 8)]);
    const small = html(createElement(ActivityInsight, { activity: await workApi.activity(student) }));
    // No class figures: one notice, and no class columns, lines or placeholders.
    assert.equal(small.split(SMALL_CLASS).length - 1, 1);
    assert.doesNotMatch(small, /Sinh viên điển hình|Khoảng thường gặp|Ngày của SV|Chưa đủ dữ liệu lớp|chưa có|NaN|undefined/);

    // An older backend without the additive fields still renders.
    reply(() => [200, { cutoff_day: 27, weeks: [], submissions: [] }]);
    const old = html(createElement(ActivityInsight, { activity: await workApi.activity(student) }));
    assert.match(
      old,
      /Chưa có số liệu[\s\S]*Chưa có dữ liệu hoạt động\.[\s\S]*Chưa có dữ liệu theo ngày[\s\S]*Chưa có dữ liệu theo loại[\s\S]*Chưa có bài đến hạn/,
    );
    assert.equal(old.split(NO_CLASS).length - 1, 1);
    assert.doesNotMatch(old, /Sinh viên điển hình|Lớp: chưa có/);
    assert.doesNotMatch(old, /NaN|undefined/);
  });
  console.log('activity insight tests passed');
}
