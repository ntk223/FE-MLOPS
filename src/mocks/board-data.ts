/** Mock board for tests and screenshots; same shape as GET /me/board in board-contract.md. */
import type { Board, BoardItem, BoardMetrics, Column } from '../features/advisor/board-api';

const R = {
  idle14_missed: { code: 'idle14_missed', label: 'Không học 14 ngày và trễ hạn nộp bài' },
  low_score: { code: 'low_score', label: 'Điểm bài kiểm tra thấp' },
  follow_up_due: { code: 'follow_up_due', label: 'Đến hạn theo dõi' },
  idle14: { code: 'idle14', label: 'Không học 14 ngày' },
  missed_deadline: { code: 'missed_deadline', label: 'Trễ hạn nộp bài' },
  model_flag: { code: 'model_flag', label: 'Cần chú ý theo hệ thống' },
  manual: { code: 'manual', label: 'Bạn tự thêm' },
};

let nextId = 1;
export function boardItem(column: Column, patch: Partial<BoardItem> & { key: string; module?: string }): BoardItem {
  const { key, module = 'AAA', ...rest } = patch;
  const id = nextId++;
  return {
    id,
    person_key: key,
    column,
    priority: null,
    source: 'system',
    reasons: [R.model_flag],
    pinned: false,
    position: id,
    snoozed_until: null,
    dismiss_reason: null,
    done_kind: null,
    labels: [],
    age_days: 2,
    note: null,
    modules: [{ code_module: module, code_presentation: '2014J', student_key: `${key}-${module}`, level: 'Cao', flagged: true }],
    ...rest,
  };
}

export function mockBoard(): Board {
  nextId = 1;
  const columns: Board['columns'] = {
    today: [
      boardItem('today', { key: '1021', priority: 'P1', reasons: [R.idle14_missed], labels: ['worsened'], age_days: 1, pinned: true }),
      boardItem('today', { key: '1187', priority: 'P1', reasons: [R.low_score, R.idle14], module: 'BBB', age_days: 3 }),
      boardItem('today', { key: '2040', priority: 'P2', reasons: [R.follow_up_due], age_days: 6 }),
      boardItem('today', { key: '2315', priority: 'P2', reasons: [R.missed_deadline], module: 'CCC', labels: ['recovered'], age_days: 0 }),
    ],
    week: [
      boardItem('week', { key: '3302', reasons: [R.idle14], module: 'DDD', age_days: 4 }),
      boardItem('week', {
        key: '3377',
        reasons: [R.manual],
        source: 'advisor',
        note: 'Em nhắn mệt vì đi làm thêm, hỏi lại thứ ba.',
        age_days: 2,
      }),
    ],
    backlog: [
      boardItem('backlog', { key: '4410', reasons: [R.model_flag], age_days: 16, labels: ['stale'] }),
      boardItem('backlog', { key: '4421', reasons: [R.low_score], module: 'BBB', age_days: 9 }),
      boardItem('backlog', { key: '4533', reasons: [R.missed_deadline], module: 'EEE', age_days: 3 }),
    ],
    snoozed: [boardItem('snoozed', { key: '5001', reasons: [R.follow_up_due], snoozed_until: '2026-12-14', age_days: 8 })],
    done: [
      boardItem('done', { key: '6001', done_kind: 'contacted', age_days: 5 }),
      boardItem('done', { key: '6002', done_kind: 'dismissed', dismiss_reason: 'not_enrolled', age_days: 7 }),
    ],
  };
  return {
    today: '2026-12-10',
    demo_clock: false,
    course_day: 27,
    columns,
    totals: { today: 4, week: 2, backlog: 3, snoozed: 1, done: 2 },
  };
}

export const mockMetrics = (): BoardMetrics => ({
  new_7d: 42,
  handled_7d: 31,
  open_backlog: 18,
  median_days_to_first_contact: 2,
  dismissed_by_reason: { already_contacted: 12, not_enrolled: null, not_a_concern: 10, other: null },
  suppressed_reasons: { 'dismissed_by_reason.not_enrolled': 'small', 'dismissed_by_reason.other': 'small' },
});
