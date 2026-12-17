/** FE-6 (SCR-07). */
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { workApi } from '../src/features/advisor/work-api';
import type { Advisor, AdvisorLoad, Assignment, Page, Ref } from '../src/features/advisor/work-api';
import {
  advisorOption,
  collectAll,
  failureText,
  progressText,
  runBatches,
  successText,
  togglePage,
  toggleRef,
} from '../src/features/assignments/assignments';
import { AdvisorLoadPanel, AssignedPanel, BatchStatus, ConfirmDialog, UnassignedPanel } from '../src/features/assignments/AssignmentViews';
import { button, html, noop, route, withBrowser } from './ui-helpers';

const refs = (n: number): Ref[] =>
  Array.from({ length: n }, (_, i) => ({ code_module: 'AAA', code_presentation: '2014B', student_key: `SV-${i}` }));
const advisors: Advisor[] = [{ user_id: 7, full_name: 'Cố vấn B', email: 'b@example.test' }];
const loads: AdvisorLoad[] = [
  { advisor_id: 7, advisor_name: 'Cố vấn B', students: 185, follow_ups_overdue: 2 },
  { advisor_id: null, advisor_name: '', students: 25, follow_ups_overdue: null },
];
const page = <T>(items: T[], total = items.length): Page<T> => ({ items, total, limit: 50, offset: 0 });
const denied = Object.assign(new Error('x'), { status: 403 });

export async function runAssignmentUiTests(): Promise<void> {
  await withBrowser(async (reply) => {
    // AC-07.5: 1,200 students go in 3 batches with progress
    const sent = reply((s) => [200, { advisor_id: 7, assigned: (s.body as { students: Ref[] }).students.length }]);
    const progress: string[] = [];
    const all = await runBatches(
      refs(1200),
      async (batch) => (await workApi.assign(7, batch)).assigned,
      (done, total) => progress.push(progressText('assign', done, total)),
    );
    assert.deepEqual(
      sent.map((s) => (s.body as { students: Ref[] }).students.length),
      [500, 500, 200],
    );
    assert.ok(
      sent.every((s) => s.method === 'PUT' && s.url.endsWith('/assignments') && (s.body as { advisor_id: number }).advisor_id === 7),
    );
    assert.deepEqual(progress, ['Đang phân công 0/1.200…', 'Đang phân công 500/1.200…', 'Đang phân công 1.000/1.200…']);
    assert.deepEqual([all.done, all.remaining.length, all.error], [1200, 0, null]);
    assert.equal(successText('assign', all.done), 'Đã phân công 1.200 sinh viên.');

    // AC-07.5: a failed batch keeps the earlier ones and reports how many were saved
    let calls = 0;
    reply(() => (++calls === 2 ? [409, { detail: { code: 'ASSIGNMENT_CONFLICT', message: 'x' } }] : [200, { assigned: 500 }]));
    const partial = await runBatches(refs(1200), async (batch) => (await workApi.assign(7, batch)).assigned);
    assert.deepEqual([partial.done, partial.remaining.length, partial.remaining[0].student_key, calls], [500, 700, 'SV-500', 2]);
    const conflict = 'Dữ liệu phân công vừa thay đổi (ASSIGNMENT_CONFLICT). Đã gán được 500/1.200.';
    assert.equal(failureText('assign', partial), conflict);
    const status = html(createElement(BatchStatus, { progress: null, failure: { action: 'assign', result: partial }, onRetry: noop }));
    assert.ok(status.includes(conflict));
    assert.match(status, /role="alert"[\s\S]*Tải lại và thử lại/);
    reply(() => [404, { detail: { code: 'ADVISOR_NOT_FOUND', message: 'x' } }]);
    assert.match(
      failureText('assign', await runBatches(refs(1), async (batch) => (await workApi.assign(7, batch)).assigned)),
      /ADVISOR_NOT_FOUND.*0\/1/,
    );
    const refused = html(
      createElement(BatchStatus, {
        progress: null,
        failure: { action: 'remove', result: { done: 0, total: 1, remaining: refs(1), error: denied } },
        onRetry: noop,
      }),
    );
    assert.match(refused, /Bạn không có quyền xem nội dung này[\s\S]*Về trang chủ/);
    assert.doesNotMatch(refused, /Tải lại/);
    assert.match(
      html(createElement(BatchStatus, { progress: { action: 'assign', done: 500, total: 1200 }, failure: null, onRetry: noop })),
      /role="status">Đang phân công 500\/1\.200…/,
    );

    // "select all filtered" walks every page
    const offsets: number[] = [];
    const collected = await collectAll(async (offset) => {
      offsets.push(offset);
      return page(refs(1200).slice(offset, offset + 500), 1200);
    });
    assert.deepEqual([collected.length, offsets], [1200, [0, 500, 1000]]);
    assert.equal(togglePage([], refs(3)).length, 3);
    assert.equal(togglePage(refs(3), refs(3)).length, 0);
    assert.equal(toggleRef(refs(2), refs(1)[0]).length, 1);

    // AC-07.4: unassigned list shows the total; filters are sent to the API
    const queries = reply(() => [200, page([])]);
    await workApi.unassigned('limit=50&offset=0&code_module=AAA');
    assert.match(queries[0].url, /\/assignments\/unassigned\?limit=50&offset=0&code_module=AAA$/);
    const unassigned = (extra: object = {}): string =>
      html(
        createElement(UnassignedPanel, {
          page: page(refs(2), 25),
          error: null,
          selected: [],
          busy: false,
          advisors,
          advisorError: null,
          loads,
          advisor: '',
          offset: 0,
          onRetry: noop,
          onToggle: noop,
          onTogglePage: noop,
          onSelectAll: noop,
          onAdvisor: noop,
          onAssign: noop,
          onOffset: noop,
          ...extra,
        }),
      );
    const open = unassigned();
    for (const text of [
      'SV chưa phân công (25)',
      'Chọn tất cả 25 kết quả lọc',
      'aria-label="Chọn tất cả trang"',
      'aria-label="Chọn SV-0"',
      'AAA · 2014B',
      'Cố vấn B (185 SV)',
    ])
      assert.ok(open.includes(text), text);
    assert.doesNotMatch(open, /Mức|Cao|Thấp|Trung bình/);
    assert.match(button(open, 'Phân công 0 sinh viên'), /disabled/);
    assert.doesNotMatch(button(unassigned({ selected: refs(2), advisor: '7' }), 'Phân công 2 sinh viên'), /disabled/);
    assert.match(unassigned({ page: null }), /role="status">Đang tải phân công…/);
    assert.match(unassigned({ page: page([]) }), /Mọi sinh viên đã có cố vấn\./);
    assert.match(unassigned({ advisors: [] }), /Chưa có tài khoản cố vấn đang hoạt động\./);
    assert.match(unassigned({ page: null, error: new Error('x') }), /Thử lại/);
    assert.doesNotMatch(unassigned({ page: null, error: denied, advisors: [] }), /Thử lại/);
    assert.equal(advisorOption({ ...advisors[0], user_id: 8 }, loads), 'Cố vấn B (0 SV)');
    assert.equal(advisorOption(advisors[0], null), 'Cố vấn B');

    const load = html(createElement(AdvisorLoadPanel, { loads, error: null, onRetry: noop }));
    assert.match(load, /Cố vấn.*SV.*Ca mở.*Quá hạn.*<td>Cố vấn B<\/td><td>185<\/td><td>—<\/td><td>2<\/td>/);
    assert.doesNotMatch(load, /<td>25<\/td>/);

    // AC-07.1: each assigned row shows its advisor and can be moved or removed
    const row: Assignment = { ...refs(1)[0], advisor_id: 3, advisor_name: 'Cố vấn A', assigned_at: '2026-12-01T02:00:00+00:00' };
    const assigned = html(
      createElement(AssignedPanel, {
        page: page([row]),
        error: null,
        advisors,
        selected: [],
        busy: false,
        student: '',
        advisorFilter: '',
        offset: 0,
        onRetry: noop,
        onStudent: noop,
        onAdvisorFilter: noop,
        onSearch: noop,
        onToggle: noop,
        onTogglePage: noop,
        onReassign: noop,
        onRemove: noop,
        onOffset: noop,
      }),
    );
    assert.match(assigned, /Ngày gán.*<td>Cố vấn A<\/td><td>01\/12<\/td>.*Đổi cố vấn.*Bỏ phân công/);

    // AC-07.3: reassigning warns that open cases move to the new advisor
    const confirm = (kind: 'assign' | 'reassign' | 'remove', students: number, advisor: string): string =>
      html(createElement(ConfirmDialog, { kind, students, advisors, loads, advisor, onAdvisor: noop, onClose: noop, onConfirm: noop }));
    const move = confirm('reassign', 12, '7');
    assert.match(
      move,
      /role="dialog" aria-modal="true"[\s\S]*Đổi cố vấn[\s\S]*12 SV đang có cố vấn; ca đang mở sẽ chuyển sang Cố vấn B\. Tiếp tục\?/,
    );
    assert.match(button(confirm('reassign', 1, ''), 'Tiếp tục'), /disabled/);
    assert.match(confirm('assign', 1200, '7'), /Xác nhận phân công[\s\S]*Phân công 1\.200 sinh viên cho Cố vấn B\?/);
    assert.match(confirm('remove', 1, ''), /Cố vấn sẽ không còn xem được sinh viên này\. Lịch sử hỗ trợ vẫn được giữ\./);

    // AC-07.2: only admins reach the screen (the API also answers 403)
    assert.match(route('/assignments', 'advisor'), /Không có quyền truy cập/);
    assert.match(route('/assignments', 'manager'), /Không có quyền truy cập/);
    assert.match(
      route('/assignments', 'admin'),
      /Phân công<\/h1>[\s\S]*Mỗi sinh viên có tối đa một cố vấn\. Màn hình này không hiển thị mức nguy cơ\./,
    );
    console.log('FE-6: assignment states, batches of 500, partial failure and confirmations.');
  });
}
