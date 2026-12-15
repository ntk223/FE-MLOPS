/** Words computed from the activity payload for the advisor's student profile. */
import type { ActivityDay, ActivitySubmission, ActivitySummary, ActivityWeek } from '../../api/client';
import { formatNumber } from './work';

export interface Gap {
  text: string;
  below: boolean;
}

/** How far the student is from the class median, in the metric's own unit. */
export function gapText(value: number | null, median: number | null, unit: string, less = 'Thấp hơn', more = 'Cao hơn'): Gap {
  if (value === null) return { text: 'Chưa có điểm', below: false };
  if (median === null) return { text: 'Chưa đủ dữ liệu lớp', below: false };
  // Compare what is shown: values are rounded to one decimal.
  const diff = Math.round((value - median) * 10) / 10;
  if (diff === 0) return { text: 'Bằng lớp', below: false };
  return { text: `${diff < 0 ? less : more} lớp ${formatNumber(Math.abs(diff))} ${unit}`, below: diff < 0 };
}

export function submittedText(submitted: number, due: number): Gap {
  if (due === 0) return { text: 'Chưa có bài đến hạn', below: false };
  return submitted < due ? { text: `Thiếu ${due - submitted} bài`, below: true } : { text: 'Đã nộp đủ', below: false };
}

/** One plain sentence about the course weeks; the pre-course bucket is ignored. */
export function weeklyHeadline(weeks: ActivityWeek[]): string {
  const course = weeks.filter((w) => w.fromDay >= 0);
  const last = course[course.length - 1];
  if (!last) return 'Chưa có dữ liệu hoạt động theo tuần';
  if (course.every((w) => w.clicks === 0)) return 'Chưa có hoạt động từ đầu khóa';
  if (last.clicks === 0) {
    let first = course.length - 1;
    while (first > 0 && course[first - 1].clicks === 0) first -= 1;
    return `Không hoạt động từ ${course[first].label.toLowerCase()}`;
  }
  if (last.classMedian === null) return `${last.label}: ${formatNumber(last.clicks)} lượt nhấp`;
  if (last.classP25 !== null && last.clicks < last.classP25) return `${last.label} thấp hơn 3/4 số sinh viên trong lớp`;
  if (last.clicks < last.classMedian) return `${last.label} thấp hơn sinh viên điển hình`;
  return `${last.label} ${last.clicks === last.classMedian ? 'bằng' : 'cao hơn'} sinh viên điển hình`;
}

/** State of one assessment as of the cutoff day: later submissions are not counted. */
export function submissionState(
  sub: ActivitySubmission,
  cutoffDay: number,
): { state: 'missing' | 'late' | 'ontime' | 'submitted'; text: string } {
  const { submittedDay, assessmentDay } = sub;
  if (sub.status === 'not_submitted' || (submittedDay !== null && submittedDay > cutoffDay)) return { state: 'missing', text: 'Chưa nộp' };
  if (submittedDay === null || assessmentDay === null) return { state: 'submitted', text: 'Đã nộp' };
  const late = submittedDay - assessmentDay;
  return late > 0 ? { state: 'late', text: `Muộn ${late} ngày` } : { state: 'ontime', text: 'Đúng hạn' };
}

/** Position of a course day on the week axis, in units of one bucket (index 0 = first bucket). */
export function dayPosition(day: number, weeks: { fromDay: number; toDay: number }[]): number | null {
  const index = weeks.findIndex((w) => day >= w.fromDay && day <= w.toDay);
  if (index < 0) return null;
  const { fromDay, toDay } = weeks[index];
  return index - 0.5 + (day - fromDay + 0.5) / (toDay - fromDay + 1);
}

/** A round axis maximum that splits into four whole steps. */
export function axisMax(value: number): number {
  const raw = Math.max(value, 4) / 4;
  const unit = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * unit).find((s) => s >= raw && Number.isInteger(s)) ?? Math.ceil(raw);
  return step * 4;
}

export function percentileText(percentile: number | null): string {
  return percentile === null ? '' : `Cao hơn ${formatNumber(percentile)}% lớp`;
}

function changeWords(from: number, to: number): string {
  if (from === to) return 'Không đổi';
  if (from === 0) return `Tăng ${formatNumber(to)} lượt`;
  return `${to < from ? 'Giảm' : 'Tăng'} ${formatNumber(Math.round((Math.abs(to - from) / from) * 100))}%`;
}

export interface Change {
  from: number;
  to: number;
}

/** Clicks of weeks 1–2 and 3–4. The student's own values fall back to the weekly buckets. */
export function recentChange(summary: ActivitySummary | null, weeks: ActivityWeek[]): { own: Change | null; cls: Change | null; gap: Gap } {
  const sum = (first: number): number | null => {
    const pair = weeks.filter((w) => w.fromDay === first || w.fromDay === first + 7);
    return pair.length === 2 ? pair[0].clicks + pair[1].clicks : null;
  };
  const change = (from: number | null, to: number | null): Change | null => (from === null || to === null ? null : { from, to });
  const own = change(summary?.clicksW12 ?? sum(0), summary?.clicksW34 ?? sum(14));
  const cls = change(summary?.classMedianClicksW12 ?? null, summary?.classMedianClicksW34 ?? null);
  if (!own) return { own, cls, gap: { text: 'Chưa đủ dữ liệu', below: false } };
  const ratio = (c: Change): number => (c.from === 0 ? Math.sign(c.to) : (c.to - c.from) / c.from);
  return {
    own,
    cls,
    gap: {
      text: `${changeWords(own.from, own.to)}${cls ? ` · lớp ${changeWords(cls.from, cls.to).toLowerCase()}` : ''}`,
      below: own.to < own.from && (!cls || ratio(own) < ratio(cls)),
    },
  };
}

/** Days from the last click to the cutoff day; `days` null when there is no click at all. */
export function sinceLastActivity(days: ActivityDay[], cutoffDay: number): { days: number | null; text: string; below: boolean } {
  if (!days.length) return { days: null, text: 'Chưa có dữ liệu theo ngày', below: false };
  const active = days.filter((d) => d.clicks > 0 && d.day <= cutoffDay).map((d) => d.day);
  if (!active.length) return { days: null, text: 'Chưa có lượt nhấp nào', below: true };
  const last = Math.max(...active);
  return { days: cutoffDay - last, text: `Lần cuối: ngày ${last}`, below: cutoffDay - last >= 7 };
}
