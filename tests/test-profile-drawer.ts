/** FE-2/FE-3: week states, follow-up table, student profile and the docked side panels. */
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { AdvisorChatDrawer } from '../src/components/chat';
import { ContactDrawer, contactSubmission, saveError, clampSplit, splitAt } from '../src/components/ContactDrawer';
import type { ContactValues } from '../src/components/ContactDrawer';
import { LoadError } from '../src/components/ui/LoadError';
import { workApi } from '../src/features/advisor/work-api';
import type { Contact, Detail, Item } from '../src/features/advisor/work-api';
import { daysOverdue, FollowUpTable, loadWeek, NOTICE_TEXT, WeekSections } from '../src/pages/AdvisorWorkPage';
import type { Week } from '../src/pages/AdvisorWorkPage';
import { drawerFromSearch, HistoryTable, PanelButtons, ProfileSummary, TalkingPoints } from '../src/pages/SupportProfilePage';
import { html, noop, withBrowser } from './ui-helpers';

const student = { code_module: 'AAA', code_presentation: '2014J', student_key: 'SV-1' };
const contact: Contact = {
  ...student,
  intervention_id: 7,
  advisor_id: 3,
  advisor_name: 'Cố vấn B',
  channel: 'phone',
  status: 'no_response',
  note: null,
  outcome: null,
  follow_up_date: '2026-11-30',
  created_at: '2026-11-29T03:00:00Z',
  contacted_at: null,
};
const me = { user_id: 3, role: 'advisor' };
const item: Item = {
  ...student,
  category: 'not_recently_contacted',
  status: 'scored',
  risk_level: 'Cao',
  risk_score: null,
  threshold: null,
  trend: 'rising',
  reasons: [],
  last_contact: null,
};

const week = (over: Partial<Week> & { items?: Item[] } = {}): Week => ({
  priority: { items: over.items ?? [], follow_up_total: 0, needs_review: { total: 0, items: [] }, today: '2026-12-08' },
  followups: [],
  assigned: 4,
  modules: ['AAA'],
  predictions: null,
  ...over,
});

function weekStateTests(): void {
  const body = (state: Week, limit = 15): string => html(createElement(WeekSections, { week: state, limit, onDone: noop, onMore: noop }));
  assert.ok(body(week({ assigned: 0 })).includes(NOTICE_TEXT.unassigned));
  const unscored = body(week({ predictions: 0 }));
  assert.ok(unscored.includes('Chưa có dữ liệu mốc tuần — danh sách có sau ngày 13 của học phần.'));
  assert.doesNotMatch(unscored, /xử lý hết|Cần liên hệ|Xem thêm/);
  const done = body(week({ predictions: 9 }));
  assert.match(done, /Bạn đã xử lý hết việc tuần này\./);
  assert.doesNotMatch(done, /Xem thêm/);
  const full = body(week({ followups: [contact] }), 1);
  assert.ok(full.includes(NOTICE_TEXT.full));
  assert.match(full, /Đến hạn theo dõi \(1\)[\s\S]*Lần trước 29\/11: điện thoại, không phản hồi[\s\S]*Xem hồ sơ/);
  assert.doesNotMatch(full, />Xem thêm</);
  assert.match(body(week({ followups: [contact, { ...contact, intervention_id: 8, student_key: 'SV-2' }] }), 1), />Xem thêm</);
  assert.match(body(week({ items: [item] })), /Cần liên hệ \(1\)[\s\S]*Cao[\s\S]*Tăng ↑/);
}

function followUpTableTests(): void {
  assert.equal(daysOverdue('2026-12-11', '2026-12-08'), -3);
  const table = html(
    createElement(FollowUpTable, {
      today: '2026-12-08',
      followups: [contact, { ...contact, intervention_id: 8, follow_up_date: '2026-12-11' }],
    }),
  );
  for (const text of ['Lần trước', 'Điện thoại · Không phản hồi', '30/11', 'Quá hạn 8 ngày (trên 7 ngày)', 'Sắp tới', '?case=7'])
    assert.ok(table.includes(text), text);
  assert.match(
    html(createElement(FollowUpTable, { today: '2026-12-08', followups: [] })),
    /Không có ca nào đến hạn theo dõi\.[\s\S]*Về việc tuần này/,
  );
}

function profileTests(): void {
  const detail: Detail = {
    ...item,
    status: 'insufficient_data',
    cutoff_day: 27,
    facts: [],
    last_contact: { at: '2026-12-05T03:00:00Z', status: 'no_response', channel: 'phone', advisor_name: 'B' },
  };
  const summary = html(createElement(ProfileSummary, { detail }));
  assert.match(
    summary,
    /Cần xem xét thủ công[\s\S]*Thiếu dữ liệu để đánh giá\. Không hiển thị mức nguy cơ\.[\s\S]*05\/12 \(điện thoại, không phản hồi\)/,
  );
  assert.match(html(createElement(ProfileSummary, { detail: { ...detail, action_data_available: false } })), /chưa khả dụng/);

  const fact = { unit: 'lượt', value: 20, class_median: 80, class_size: 30 };
  const talking = html(
    createElement(TalkingPoints, {
      facts: [
        { ...fact, name: 'click_trend_w3_w4', label: 'Lượt nhấp tuần 3–4 so với tuần 1–2' },
        { ...fact, name: 'n_clicks_before_cutoff', label: 'Lượt nhấp học trực tuyến' },
      ],
    }),
  );
  assert.match(talking, /lượt nhấp học trực tuyến/);
  assert.doesNotMatch(talking, /so với tuần/);

  const history = html(
    createElement(HistoryTable, {
      user: me,
      onEdit: noop,
      contacts: [
        contact,
        { ...contact, intervention_id: 8, advisor_id: 9, status: 'closed', outcome_code: 'resolved', main_barrier: 'work' },
      ],
    }),
  );
  assert.match(
    history,
    /Tôi[\s\S]*aria-label="Sửa ca ngày 29\/11">Sửa<[\s\S]*Cố vấn B[\s\S]*Đã đóng · Đã ổn[\s\S]*Rào cản: Công việc[\s\S]*Ca của người khác/,
  );

  const denied = html(
    createElement(LoadError, { error: { status: 403 }, message: 'x', forbidden: 'Bạn không có quyền xem sinh viên này.', onRetry: noop }),
  );
  assert.match(denied, /Bạn không có quyền xem sinh viên này\./);
}

/** AC-10.1: a case the API marks as manual is labelled wherever cases are listed. */
function manualSourceTests(): void {
  const render = (c: Contact): string[] => [
    html(createElement(WeekSections, { week: week({ followups: [c] }), limit: 15, onDone: noop, onMore: noop })),
    html(createElement(FollowUpTable, { today: '2026-12-08', followups: [c] })),
    html(createElement(HistoryTable, { user: me, onEdit: noop, contacts: [c] })),
  ];
  // Matched as a whole element: "Cần xem xét thủ công" is a different label.
  for (const markup of render({ ...contact, source: 'manual' })) assert.match(markup, />Thủ công<\/span>/);
  for (const markup of render(contact)) assert.doesNotMatch(markup, />Thủ công</);
}

function drawerTests(): void {
  const search = (query: string) => new URLSearchParams(query);
  assert.deepEqual(drawerFromSearch(search('contact=1'), null, null), { editing: 'new' });
  assert.equal(drawerFromSearch(search('case=7'), null, null), null); // waits for the history
  assert.deepEqual(drawerFromSearch(search('case=7'), [contact], me), { editing: contact });
  assert.deepEqual(drawerFromSearch(search('case=7'), [contact], { user_id: 9, role: 'advisor' }), { editing: null });
  assert.equal(drawerFromSearch(search(''), [contact], me), null);

  const drawer = html(createElement(ContactDrawer, { student, contact: null, onSaved: noop, onClose: noop }));
  assert.match(drawer, /^<aside[^>]*role="dialog"[\s\S]*Cập nhật tình trạng sinh viên[\s\S]*aria-label="Đóng"[\s\S]*SV-1 · AAA · 2014J/);
  for (const text of ['Kênh *', 'Trạng thái *', 'type="radio"', 'Trực tuyến', 'Quan sát của cố vấn', 'Hủy', 'Lưu'])
    assert.ok(drawer.includes(text), text);
  // "Bỏ chọn" is only offered once an observation has a value.
  assert.ok(!drawer.includes('Bỏ chọn'));
  assert.ok(
    html(createElement(ContactDrawer, { student, contact: { ...contact, main_barrier: 'work' }, onSaved: noop, onClose: noop })).includes(
      'Bỏ chọn',
    ),
  );
  const closed = html(
    createElement(ContactDrawer, {
      student,
      contact: { ...contact, status: 'closed', outcome_code: 'other' },
      onSaved: noop,
      onClose: noop,
    }),
  );
  assert.match(
    closed,
    /Cập nhật tình trạng sinh viên[\s\S]*ca ngày 29\/11[\s\S]*Kết quả \*[\s\S]*SV đã rút học[\s\S]*Mô tả \(bắt buộc khi chọn Khác\)/,
  );
}

/** Side panels sit beside the data: no backdrop, not modal. The form and the assistant share one. */
function panelTests(): void {
  const open = html(createElement(ContactDrawer, { student, contact: null, onSaved: noop, onClose: noop }));
  const chat = html(
    createElement(AdvisorChatDrawer, {
      open: true,
      onClose: noop,
      predictionRef: { codeModule: 'AAA', codePresentation: '2014J', studentKey: 'SV-1' },
    }),
  );
  assert.match(chat, /^<aside[^>]*role="dialog"[\s\S]*Trợ lý AI[\s\S]*SV-1/);
  for (const markup of [open, chat]) assert.doesNotMatch(markup, /aria-modal|[Oo]verlay|Chốt Brief/);
  assert.equal(open.match(/<aside/g)?.length, 1);
  assert.match(
    open,
    /<form[\s\S]*>Lưu<\/button>[\s\S]*<\/form>[\s\S]*aria-label="Trợ lý AI"[\s\S]*Mở đầu cuộc gọi[\s\S]*Soạn tin nhắn[\s\S]*Điền phiếu từ ghi chú[\s\S]*aria-label="Tin nhắn gửi Trợ lý AI"/,
  );
  // Compact by default: quick actions and input, no conversation and no split handle.
  assert.match(open, /<form[\s\S]*aria-expanded="false"[\s\S]*Mở rộng[\s\S]*role="log"[^>]*hidden=""/);
  assert.ok(!open.includes('role="separator"'));
  const expanded = html(createElement(ContactDrawer, { student, contact: null, assistantOpen: true, onSaved: noop, onClose: noop }));
  assert.match(expanded, /role="separator"[^>]*aria-valuenow="45"[\s\S]*aria-expanded="true"[\s\S]*Thu gọn/);
  assert.doesNotMatch(expanded, /role="log"[^>]*hidden/);
  // Dragging the handle stays within limits, so neither part disappears.
  assert.deepEqual([splitAt(500, 900, 900), splitAt(0, 900, 900), splitAt(890, 900, 900), clampSplit(47.6)], [44, 70, 30, 48]);

  const buttons = html(createElement(PanelButtons, { open: true, assistant: false, onUpdate: noop, onChat: noop }));
  assert.match(buttons, /aria-expanded="false"[\s\S]*Hỏi trợ lý AI[\s\S]*aria-expanded="true">Cập nhật tình trạng sinh viên</);

  // The work lists use the same words and never the old ones.
  const lists =
    html(
      createElement(WeekSections, {
        week: week({ items: [{ ...item, student_key: 'SV-2' }], followups: [contact] }),
        limit: 15,
        onDone: noop,
        onMore: noop,
      }),
    ) + html(createElement(FollowUpTable, { today: '2026-12-08', followups: [contact] }));
  assert.equal(lists.match(/>Cập nhật tình trạng sinh viên</g)?.length, 3);
  assert.doesNotMatch(lists + open, /Ghi nhận liên hệ|Cập nhật ca/);
}

async function submitTests(): Promise<void> {
  const values: ContactValues = {
    channel: 'phone',
    status: 'closed',
    note: '',
    outcome: '',
    outcomeCode: '',
    date: '',
    needsSupport: '',
    barrier: 'work',
    support: '',
  };
  assert.ok('error' in contactSubmission(values, null, '2026-12-08'));
  assert.ok('error' in contactSubmission({ ...values, outcomeCode: 'other' }, null, '2026-12-08'));
  const result = contactSubmission({ ...values, outcomeCode: 'resolved' }, contact, '2026-12-08');
  assert.ok('body' in result);

  await withBrowser(async (reply) => {
    const sent = reply(() => [200, {}]);
    await workApi.save(student, result.body, 7);
    assert.equal(sent[0].method, 'PUT');
    assert.match(sent[0].url, /\/predictions\/AAA\/2014J\/SV-1\/interventions\/7$/);
    assert.deepEqual(sent[0].body, {
      channel: 'phone',
      status: 'closed',
      note: '',
      outcome: '',
      follow_up_date: null,
      outcome_code: 'resolved',
      needs_support: null,
      main_barrier: 'work',
      support_given: null,
    });

    reply(() => [403, { detail: { code: 'INTERVENTION_OWNER_REQUIRED', message: 'x' } }]);
    assert.match(saveError(await workApi.save(student, result.body, 7).catch((e: unknown) => e)), /Chỉ người ghi ca/);

    // "Not scored" is only asked about when the week is empty.
    const handler =
      (items: Item[], total: number) =>
      (request: { url: string }): [number, unknown] => {
        if (request.url.includes('/priority-list'))
          return [200, { items, follow_up_total: 0, needs_review: { total: 0, items: [] }, today: '2026-12-08' }];
        if (request.url.includes('/assignments')) return [200, { items: [{ ...student, code_module: 'BBB' }, student], total: 2 }];
        if (request.url.includes('/follow-ups')) return [200, { items: [], total: 0, today: '2026-12-08' }];
        return [200, { items: [], total }];
      };
    const empty = reply(handler([], 0));
    const loaded = await loadWeek('AAA');
    assert.equal(loaded.predictions, 0);
    assert.deepEqual(loaded.modules, ['AAA', 'BBB']);
    assert.ok(empty.some((r) => r.url.endsWith('/predictions?assigned=me&limit=1&code_module=AAA')));
    assert.ok(empty.some((r) => r.url.endsWith('/priority-list?assigned=me&code_module=AAA')));
    const busy = reply(handler([item], 1));
    assert.equal((await loadWeek('')).predictions, null);
    assert.ok(!busy.some((r) => r.url.includes('/predictions?')));
  });
}

export async function runProfileDrawerTests(): Promise<void> {
  weekStateTests();
  followUpTableTests();
  profileTests();
  manualSourceTests();
  drawerTests();
  panelTests();
  await submitTests();
  console.log('profile and drawer tests passed');
}
