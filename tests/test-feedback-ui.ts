/** FE-4 (SCR-04, 04b) and FE-5 (student search, SCR-04c). */
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { DeferDialog, DisagreeDialog, FeedbackHistory, ManualFlagDialog } from '../src/components/StudentActions';
import { nextFocusIndex } from '../src/components/ui/Dialog';
import { actionError, disagreeInput, feedbackHistory, modelFlagged, shortDate, submitManualFlag } from '../src/features/advisor/feedback';
import type { ActionError } from '../src/features/advisor/feedback';
import { dateAfter, displayLevel } from '../src/features/advisor/work';
import { workApi } from '../src/features/advisor/work-api';
import type { Item, StudentMatch } from '../src/features/advisor/work-api';
import { Rows } from '../src/pages/AdvisorWorkPage';
import { SearchOutcome } from '../src/pages/StudentSearchPage';
import { ProfileActions } from '../src/pages/SupportProfilePage';
import { button, html, noop, route, withBrowser } from './ui-helpers';

const student = { code_module: 'AAA', code_presentation: '2014J', student_key: 'SV-1' };
const forbidden: ActionError = { message: 'Bạn không có quyền xem nội dung này.', forbidden: true };
const failed: ActionError = { message: 'Không thể gửi. Lựa chọn vẫn được giữ.', forbidden: false };
const caught = (promise: Promise<unknown>): Promise<unknown> =>
  promise.then(
    () => null,
    (e: unknown) => e,
  );

export async function runFeedbackUiTests(): Promise<void> {
  await withBrowser(async (reply) => {
    /* ---- FE-4: SCR-04 ---- */
    // AC-05.1: no reason, or "other" without text, cannot be sent
    assert.equal(disagreeInput('', ''), null);
    assert.equal(disagreeInput('other', '   '), null);
    assert.equal(disagreeInput('other', 'x'.repeat(2001)), null);
    assert.deepEqual(disagreeInput('other', ' Ốm '), { verdict: 'disagree', reason_code: 'other', reason: 'Ốm' });
    assert.deepEqual(disagreeInput('not_at_risk', 'bỏ qua'), { verdict: 'disagree', reason_code: 'not_at_risk' });

    const disagree = (reason: string, extra: Partial<{ note: string; busy: boolean; error: ActionError }> = {}): string =>
      html(
        createElement(DisagreeDialog, {
          reason,
          note: '',
          busy: false,
          error: null,
          onReason: noop,
          onNote: noop,
          onClose: noop,
          onSubmit: noop,
          ...extra,
        }),
      );
    const empty = disagree('');
    assert.match(
      empty,
      /role="dialog" aria-modal="true" aria-labelledby="([^"]+)"[\s\S]*<h2 id="\1">Bạn không đồng ý với cảnh báo vì:<\/h2>/,
    );
    assert.match(empty, /aria-label="Đóng"/);
    for (const label of ['SV không gặp nguy cơ', 'Có hoàn cảnh chính đáng', 'Dữ liệu chưa đầy đủ', 'Đã được hỗ trợ ở nơi khác', 'Khác'])
      assert.ok(empty.includes(label), label);
    assert.match(button(empty, 'Gửi'), /disabled/);
    assert.doesNotMatch(empty, /<textarea/);
    assert.match(disagree('other'), /<textarea[^>]*maxLength="2000"/);
    assert.match(button(disagree('other'), 'Gửi'), /disabled/);
    assert.doesNotMatch(button(disagree('other', { note: 'Ốm' }), 'Gửi'), /disabled/);
    const sending = disagree('not_at_risk', { busy: true });
    assert.match(button(sending, 'Đang gửi…'), /disabled/);
    assert.match(button(sending, 'Hủy'), /disabled/);
    assert.match(sending, /<fieldset disabled/);
    const retry = disagree('data_incomplete', { error: failed });
    assert.match(retry, /role="alert"[^>]*><p>Không thể gửi\. Lựa chọn vẫn được giữ\./);
    assert.match(retry, /checked="" value="data_incomplete"|value="data_incomplete"[^>]*checked=""/);
    assert.doesNotMatch(button(retry, 'Gửi'), /disabled/);
    const denied = disagree('not_at_risk', { error: forbidden });
    assert.match(denied, /Bạn không có quyền xem nội dung này[\s\S]*Về trang chủ/);
    assert.match(button(denied, 'Gửi'), /disabled/);

    /* ---- FE-4: SCR-04b ---- */
    const defer = (reason: string, error: ActionError | null = null): string =>
      html(createElement(DeferDialog, { reason, busy: false, error, onReason: noop, onClose: noop, onSubmit: noop }));
    for (const text of [
      'Chưa xử lý sinh viên này vì:',
      'Đang quá tải',
      'Đã được hỗ trợ',
      'Không cần liên hệ',
      'sinh viên vẫn ở trong danh sách',
    ])
      assert.ok(defer('').includes(text), text);
    // AC-15.1: cannot be saved without a reason
    assert.match(button(defer(''), 'Ghi nhận'), /disabled/);
    assert.doesNotMatch(button(defer('overloaded'), 'Ghi nhận'), /disabled/);
    assert.match(defer('overloaded', forbidden), /Về trang chủ/);

    // raw English server text never reaches the screen
    reply(() => [422, { detail: [{ msg: 'Value error, boom' }] }]);
    assert.equal(actionError(await caught(workApi.defer(student, 'overloaded')), 'Không thể ghi nhận.').message, 'Không thể ghi nhận.');
    reply(() => [403, { detail: { code: 'FORBIDDEN', message: 'You do not have access.' } }]);
    assert.deepEqual(actionError(await caught(workApi.assess(student, { verdict: 'agree' })), 'x'), forbidden);

    // AC-05.2 / AC-15.1: appended records all stay visible, newest first, with person and time
    const reads = reply(() => [200, { items: [], total: 0 }]);
    await workApi.assessments(student);
    await workApi.deferrals(student);
    assert.match(reads[0].url, /\/predictions\/AAA\/2014J\/SV-1\/assessments$/);
    assert.match(reads[1].url, /\/predictions\/AAA\/2014J\/SV-1\/deferrals$/);
    const lines = feedbackHistory(
      [
        {
          assessment_id: 2,
          advisor_name: 'Cố vấn B',
          verdict: 'disagree',
          reason_code: 'not_at_risk',
          reason: null,
          created_at: '2026-12-02T03:00:00+00:00',
        },
        {
          assessment_id: 1,
          advisor_name: 'Cố vấn A',
          verdict: 'agree',
          reason_code: null,
          reason: null,
          created_at: '2026-11-30T20:00:00+00:00',
        },
      ],
      [{ deferral_id: 1, advisor_name: 'Cố vấn A', reason_code: 'overloaded', created_at: '2026-12-01T04:00:00+00:00' }],
    );
    const history = html(createElement(FeedbackHistory, { lines, error: null, onRetry: noop }));
    assert.match(
      history,
      /02\/12 · Đánh giá: không đồng ý \(SV không gặp nguy cơ\) · Cố vấn B[\s\S]*01\/12 · Chưa xử lý: đang quá tải · Cố vấn A[\s\S]*01\/12 · Đánh giá: đồng ý · Cố vấn A/,
    );
    assert.equal(shortDate('2026-12-15'), '15/12');
    assert.match(html(createElement(FeedbackHistory, { lines: null, error: null, onRetry: noop })), /role="status"/);
    assert.match(html(createElement(FeedbackHistory, { lines: [], error: null, onRetry: noop })), /Chưa có đánh giá/);
    assert.match(html(createElement(FeedbackHistory, { lines: null, error: new Error('x'), onRetry: noop })), /Thử lại/);

    // advisors receive the level itself, without score or threshold
    for (const level of ['Cao', 'Trung bình', 'Thấp'])
      assert.equal(displayLevel('scored', level, undefined as never, undefined as never), level);

    // SCR-02: agree/disagree needs a level; "add" only when the model did not flag
    const profile = (status: string, risk_level: string): string =>
      html(
        createElement(ProfileActions, {
          student,
          detail: { status, risk_level, risk_score: undefined as never, threshold: undefined as never },
          onDone: noop,
        }),
      );
    assert.match(profile('scored', 'Cao'), /Cảnh báo này:[\s\S]*Đồng ý[\s\S]*Không đồng ý[\s\S]*Chưa xử lý/);
    assert.doesNotMatch(profile('scored', 'Cao'), /Thêm vào theo dõi/);
    assert.match(profile('scored', 'Thấp'), /Thêm vào theo dõi/);
    assert.doesNotMatch(profile('insufficient_data', 'Cần xem xét thủ công'), /Đồng ý|Không đồng ý/);

    // SCR-01: contact rows offer "Chưa xử lý" only; review rows only the profile
    const row: Item = {
      ...student,
      status: 'scored',
      risk_level: 'Cao',
      risk_score: null,
      threshold: null,
      trend: 'flat',
      reasons: [],
      last_contact: null,
      last_deferral: { reason_code: 'overloaded', created_at: '2026-12-01T00:00:00Z' },
    };
    const contactRow = html(createElement(Rows, { items: [row], contact: true }));
    assert.match(contactRow, /Cập nhật tình trạng sinh viên[\s\S]*Xem hồ sơ[\s\S]*Chưa xử lý/);
    assert.match(contactRow, /Đã hoãn: quá tải/);
    assert.doesNotMatch(contactRow, /Đồng ý|Không đồng ý|Thêm vào theo dõi/);
    const reviewRow = html(createElement(Rows, { items: [row] }));
    assert.match(reviewRow, /Xem hồ sơ/);
    assert.doesNotMatch(reviewRow, /<button|Cập nhật tình trạng sinh viên/);

    // modal keyboard behaviour
    assert.equal(nextFocusIndex(2, 3, false), 0);
    assert.equal(nextFocusIndex(0, 3, true), 2);
    assert.equal(nextFocusIndex(-1, 3, false), 0);
    assert.equal(nextFocusIndex(-1, 0, false), -1);

    /* ---- FE-5: search ---- */
    const match = (student_key: string, risk_level: string): StudentMatch => ({
      ...student,
      student_key,
      status: 'scored',
      risk_level,
      last_contact: null,
    });
    const outcome = (busy: boolean, error: unknown, items: StudentMatch[] | null): string =>
      html(createElement(SearchOutcome, { busy, error, items, onRetry: noop, onDone: noop }));
    assert.match(outcome(true, null, null), /role="status">Đang tìm…/);
    assert.match(outcome(false, null, []), /Không tìm thấy sinh viên trong danh sách được phân công\./);
    assert.match(outcome(false, new Error('x'), null), /Không thể tìm kiếm\.[\s\S]*Thử lại/);
    // AC-10.3: outside the assignment the API answers 403, shown as not found
    reply(() => [403, { detail: { code: 'FORBIDDEN', message: 'x' } }]);
    const outside = outcome(false, await caught(workApi.byStudent('SV-9')), null);
    assert.match(outside, /Không tìm thấy sinh viên trong danh sách được phân công\./);
    assert.doesNotMatch(outside, /Thử lại|Thêm vào theo dõi/);
    const lookups = reply(() => [200, { items: [], total: 0 }]);
    await workApi.byStudent('a/b');
    assert.match(lookups[0].url, /\/predictions\/by-student\/a%2Fb$/);
    const low = outcome(false, null, [match('SV-LOW', 'Thấp')]);
    for (const text of [
      'Sinh viên',
      'Học phần',
      'Mức',
      'Liên hệ gần nhất',
      'Việc',
      'SV-LOW',
      'AAA · 2014J',
      'Thấp',
      'chưa ghi nhận',
      'Xem hồ sơ',
      'Thêm vào theo dõi',
    ])
      assert.ok(low.includes(text), text);
    assert.doesNotMatch(outcome(false, null, [match('SV-HIGH', 'Cao')]), /Thêm vào theo dõi/);
    assert.equal(modelFlagged({ status: 'scored', risk_level: 'Trung bình' }), false);
    assert.match(route('/students', 'advisor'), /<h1>Tất cả sinh viên<\/h1>/);

    /* ---- FE-5: SCR-04c ---- */
    const manual = (half: boolean, error: ActionError | null = null): string =>
      html(
        createElement(ManualFlagDialog, {
          student,
          date: dateAfter(7),
          busy: false,
          half,
          error,
          onDate: noop,
          onClose: noop,
          onSubmit: noop,
        }),
      );
    assert.match(manual(false), /SV-1<\/strong> · AAA · 2014J[\s\S]*Mô hình chưa đưa sinh viên này vào danh sách\. Bạn muốn theo dõi\?/);
    assert.match(manual(false), new RegExp(`type="date"[^>]*value="${dateAfter(7)}"`));
    assert.doesNotMatch(button(manual(false), 'Thêm'), /disabled/);
    assert.match(manual(true), /Đã ghi nhận; chưa tạo được lịch hẹn\.[\s\S]*Tạo lại lịch hẹn/);

    // AC-10.1: flag, then a planned case on the chosen date
    const added = reply(() => [201, {}]);
    assert.deepEqual(await submitManualFlag(student, '2030-01-08', false), { state: 'done' });
    assert.deepEqual(
      added.map((s) => [s.method, s.url.split('/').pop()]),
      [
        ['POST', 'manual-flags'],
        ['POST', 'interventions'],
      ],
    );
    assert.deepEqual(added[1].body, {
      channel: 'other',
      status: 'planned',
      note: '',
      outcome: '',
      follow_up_date: '2030-01-08',
      source: 'manual',
    });
    // AC-10.2: 409 creates no case and names the cause
    for (const [code, message] of [
      ['STUDENT_ALREADY_FLAGGED', 'Mô hình đã đưa sinh viên này vào danh sách.'],
      ['MANUAL_FLAG_EXISTS', 'Bạn đã thêm sinh viên này.'],
    ]) {
      const log = reply(() => [409, { detail: { code, message: 'x' } }]);
      const result = await submitManualFlag(student, '2030-01-08', false);
      assert.equal(result.state, 'error');
      assert.equal(log.length, 1);
      const shown = actionError(result.state === 'error' ? result.error : null, 'khác');
      assert.equal(shown.message, message);
      assert.ok(manual(false, shown).includes(message));
    }
    // half failure, then only the appointment is recreated
    reply((sent) => (sent.url.endsWith('manual-flags') ? [201, {}] : [500, { detail: 'boom' }]));
    assert.deepEqual(await submitManualFlag(student, '2030-01-08', false), { state: 'half' });
    const retried = reply(() => [201, {}]);
    assert.deepEqual(await submitManualFlag(student, '2030-01-08', true), { state: 'done' });
    assert.deepEqual(
      retried.map((s) => s.url.split('/').pop()),
      ['interventions'],
    );
    console.log('FE-4/FE-5: assessment, deferral, history, search and manual-flag states.');
  });
}
