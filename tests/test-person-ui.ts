/** PROD-02-fe: one person per row, "Sinh viên của tôi", module tabs and the advisor cap. */
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { StatCards } from '../src/components/ActivityInsight';
import { ContactDrawer } from '../src/components/ContactDrawer';
import { workApi } from '../src/features/advisor/work-api';
import type { Contact, Item, MyStudent, PersonModule } from '../src/features/advisor/work-api';
import { weekRows } from '../src/features/advisor/work';
import { parseCap, SettingsView } from '../src/features/assignments/AssignmentSettings';
import { DueList, FollowUpTable, personUrl, Rows, WeekSections } from '../src/pages/AdvisorWorkPage';
import { addStudentToBoard, Pages, StudentsTable, studentsQuery, SummaryCards, worstModule } from '../src/pages/MyStudentsPage';
import { drawerFromSearch, ModuleTabs, TalkingPoints } from '../src/pages/SupportProfilePage';
import { button, html, noop, route, withBrowser } from './ui-helpers';

const module = (code_module: string, level: string, flagged: boolean): PersonModule => ({
  code_module,
  code_presentation: '2014J',
  student_key: `sv-${code_module}`,
  level,
  flagged,
});
const modules = [module('AAA', 'Thấp', false), module('BBB', 'Cao', true), module('CCC', 'Trung bình', true)];
const item: Item = {
  ...modules[1],
  person_key: 'person-1',
  modules,
  flagged_modules: 2,
  total_modules: 3,
  category: 'not_recently_contacted',
  status: 'scored',
  risk_level: 'Cao',
  risk_score: null,
  threshold: null,
  trend: 'flat',
  reasons: [],
  last_contact: null,
};
const followUp = (code_module: string, intervention_id: number): Contact => ({
  code_module,
  code_presentation: '2014J',
  student_key: `sv-${code_module}`,
  intervention_id,
  advisor_id: 7,
  advisor_name: 'Cố vấn',
  channel: 'email',
  status: 'contacted',
  note: null,
  outcome: null,
  follow_up_date: '2026-12-09',
  created_at: '2026-12-01T00:00:00Z',
  contacted_at: null,
});

export async function runPersonUiTests(): Promise<void> {
  // One row per person: two follow-ups of one person are one row, which then leaves "Cần liên hệ".
  const rows = weekRows([followUp('AAA', 1), followUp('CCC', 2)], [item], 15);
  assert.deepEqual([rows.due.length, rows.dueTotal, rows.contact.length], [1, 1, 0]);
  const week = (followups: Contact[]) =>
    html(
      createElement(WeekSections, {
        week: {
          priority: { items: [item], follow_up_total: 0, needs_review: { total: 0, items: [] }, today: '2026-12-09' },
          followups,
          assigned: 1,
          modules: [],
          predictions: null,
        },
        limit: 15,
        onDone: noop,
        onMore: noop,
      }),
    );
  const contact = week([]);
  assert.match(contact, /<strong>person-1<\/strong>[\s\S]*2\/3 môn cần chú ý/);
  assert.match(contact, /href="\/predictions\/BBB\/2014J\/sv-BBB\?contact=1&amp;person=person-1"/);
  const due = week([followUp('AAA', 1), followUp('CCC', 2)]);
  assert.match(due, /Đến hạn theo dõi \(1\)[\s\S]*person-1[\s\S]*2\/3 môn cần chú ý[\s\S]*\?case=1&amp;person=person-1/);
  assert.equal(personUrl(modules[0]), '/predictions/AAA/2014J/sv-AAA');

  // "Sinh viên của tôi"
  assert.equal(studentsQuery(new URLSearchParams()), 'page=1&page_size=50');
  assert.equal(
    studentsQuery(new URLSearchParams('search=ab&code_module=AAA&level=Cao&status=planned&page=3&x=1')),
    'search=ab&code_module=AAA&level=Cao&status=planned&page=3&page_size=50',
  );
  assert.equal(worstModule(modules)?.code_module, 'BBB');
  const cards = html(createElement(SummaryCards, { summary: { total: 300, needs_attention: 12, not_contacted: 5, due_follow_up: 2 } }));
  assert.match(cards, /Sinh viên.*300.*Cần chú ý.*12.*Chưa liên hệ.*5.*Đến hạn theo dõi.*2/);
  const student: MyStudent = {
    person_key: 'person-1',
    modules,
    level: 'Cao',
    flagged_modules: 2,
    total_modules: 3,
    last_contact: null,
    follow_up_date: '2026-12-12',
    status: 'not_contacted',
  };
  const table = html(createElement(StudentsTable, { items: [student], onOpen: noop }));
  assert.match(
    table,
    /href="\/predictions\/BBB\/2014J\/sv-BBB\?person=person-1"[\s\S]*AAA, BBB, CCC[\s\S]*Cao[\s\S]*2\/3 môn cần chú ý[\s\S]*12\/12[\s\S]*Chưa liên hệ/,
  );
  // The server sends last_contact as an ISO string, not an object.
  const contacted = html(
    createElement(StudentsTable, { items: [{ ...student, last_contact: '2026-12-05T09:00:00', status: 'contacted' }], onOpen: noop }),
  );
  assert.match(contacted, /<td>05\/12<\/td>/);
  // A follow-up row names the person, like every other advisor list, and keeps the module tabs.
  const dueCase = {
    ...modules[1],
    person_key: 'person-1',
    intervention_id: 7,
    advisor_id: 2,
    advisor_name: 'A',
    channel: 'email',
    status: 'planned',
    note: null,
    outcome: null,
    follow_up_date: '2026-12-08',
    created_at: '2026-12-01T00:00:00Z',
    contacted_at: null,
  };
  const dueTable = html(createElement(FollowUpTable, { followups: [dueCase], today: '2026-12-09' }));
  assert.match(
    dueTable,
    /href="\/predictions\/BBB\/2014J\/sv-BBB\?person=person-1"><strong>person-1<\/strong>[\s\S]*\?case=7&amp;person=person-1/,
  );
  const pager = html(createElement(Pages, { page: 1, pageSize: 50, total: 120, onPage: noop }));
  assert.match(pager, /120 kết quả · Trang 1\/3/);
  assert.match(button(pager, 'Trang trước'), /disabled/);
  assert.doesNotMatch(button(pager, 'Trang sau'), /disabled/);
  assert.match(
    route('/students', 'advisor'),
    /Bảng việc[\s\S]*href="\/students"[\s\S]*Tất cả sinh viên[\s\S]*Tất cả sinh viên<\/h1>[\s\S]*Học phần[\s\S]*Mức[\s\S]*Tình trạng/,
  );
  assert.match(route('/my-students', 'admin'), /Không có quyền truy cập/);
  assert.match(table, /Thêm vào Bảng việc/);
  const unsafe = html(
    createElement(StudentsTable, { items: [{ ...student, risk_score: 0.987, shap: 0.42, threshold: 0.5 } as MyStudent], onOpen: noop }),
  );
  assert.doesNotMatch(unsafe, /0\.987|0\.42|0\.5|SHAP|risk_score|threshold|%/i);
  assert.match(route('/students', 'admin'), /Không có quyền truy cập/);

  // Module tabs only for several modules
  const tabs = html(createElement(ModuleTabs, { person: { person_key: 'person-1', modules }, current: modules[1], onSelect: noop }));
  assert.equal(tabs.match(/<button/g)?.length, 3);
  assert.match(tabs, /aria-pressed="true">BBB · 2014J/);
  assert.equal(
    html(createElement(ModuleTabs, { person: { person_key: 'p', modules: [modules[0]] }, current: modules[0], onSelect: noop })),
    '',
  );

  // Advisor cap
  assert.deepEqual(['1', '300', '1000', '0', '1001', '', '2.5'].map(parseCap), [1, 300, 1000, null, null, null, null]);
  const settings = (unassigned_count: number, value: string) =>
    html(
      createElement(SettingsView, {
        settings: { max_students_per_advisor: 300, unassigned_count },
        value,
        busy: false,
        message: null,
        onValue: noop,
        onSave: noop,
      }),
    );
  assert.match(settings(1200, '300'), /role="alert"[^>]*>1\.200 sinh viên chưa có cố vấn\./);
  assert.doesNotMatch(settings(0, '300'), /chưa có cố vấn/);
  assert.match(button(settings(0, '300'), 'Lưu'), /disabled/);
  assert.doesNotMatch(button(settings(0, '250'), 'Lưu'), /disabled/);
  assert.match(settings(0, '1001'), /Nhập số từ 1 đến 1000\./);

  // One panel: the form first, the assistant below it. No second screen to come back from.
  const drawer = html(createElement(ContactDrawer, { student: modules[0], contact: null, onSaved: noop, onClose: noop }));
  assert.match(drawer, /Cập nhật tình trạng sinh viên<\/h2>[\s\S]*<form[\s\S]*<\/form>[\s\S]*Trợ lý AI/);
  assert.doesNotMatch(drawer, /Về phiếu cập nhật|Hỏi trợ lý AI/);
  // Work list rows, due list and follow-up table all link to what opens that panel (also used by history "Sửa").
  const saved = followUp('AAA', 5);
  for (const markup of [
    html(createElement(Rows, { items: [item], contact: true })),
    html(createElement(DueList, { followups: [saved], today: '2026-12-09' })),
    html(createElement(FollowUpTable, { followups: [saved], today: '2026-12-09' })),
  ]) {
    const href = markup.match(/href="([^"]*(?:contact=1|case=5)[^"]*)"/)?.[1].replace(/&amp;/g, '&');
    assert.ok(href, 'update link');
    assert.ok(drawerFromSearch(new URLSearchParams(href.split('?')[1]), [saved], { user_id: 7, role: 'advisor' })?.editing);
  }

  await withBrowser(async (reply) => {
    const addedBoard = reply(() => [201, {}]);
    assert.equal(await addStudentToBoard('person-1'), 'added');
    assert.deepEqual(addedBoard[0], { url: '/me/board/items', method: 'POST', body: { person_key: 'person-1', column: 'week' } });
    reply(() => [409, { detail: { code: 'OPEN_ITEM_EXISTS', message: 'exists' } }]);
    assert.equal(await addStudentToBoard('person-1'), 'exists');
    // A fall in activity becomes a talking point; the class medians of the two cards are optional.
    const summary = { clicks: 12, days_active: 3, submitted: 1, due: 2, clicks_w12: 1200, clicks_w34: 40 };
    const load = async (extra: object) => {
      reply(() => [200, { cutoff_day: 27, weeks: [], submissions: [], summary: { ...summary, ...extra } }]);
      return workApi.activity(modules[0]);
    };
    const withMedians = await load({ class_median_submitted: 2, class_median_days_since_active: 3 });
    const points = (activity: typeof withMedians) => html(createElement(TalkingPoints, { facts: [], activity }));
    assert.match(points(withMedians), /<li>Hoạt động giảm từ 1\.200 lượt \(tuần 1–2\) xuống 40 lượt \(tuần 3–4\)\.<\/li>/);
    assert.doesNotMatch(points(await load({ clicks_w34: 1300 })), /Hoạt động giảm/);
    const cardsText = (activity: typeof withMedians) => html(createElement(StatCards, { activity }));
    assert.match(
      cardsText(withMedians),
      /Bài đã nộp(?:(?!<\/li>).)*Sinh viên điển hình: 2<[\s\S]*Ngày từ lần hoạt động cuối(?:(?!<\/li>).)*Sinh viên điển hình: 3</,
    );
    assert.doesNotMatch(cardsText(await load({})), /Sinh viên điển hình|chưa có/);

    const sent = reply(() => [200, {}]);
    await workApi.myStudents('page=1&page_size=50');
    await workApi.myStudent('person-1');
    await workApi.assignmentSettings();
    await workApi.saveAssignmentSettings(250);
    assert.deepEqual(
      sent.map((s) => `${s.method} ${s.url}`),
      [
        'GET /me/students?page=1&page_size=50',
        'GET /me/students/person-1',
        'GET /admin/assignment-settings',
        'PUT /admin/assignment-settings',
      ],
    );
    assert.deepEqual(sent[3].body, { max_students_per_advisor: 250 });
  });
  console.log('PROD-02-fe: person rows, my students, module tabs and advisor cap.');
}
