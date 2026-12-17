/** Advisor work board: rules, columns, dialogs and the manager metrics. Static markup, no browser. */
import { LearnGuardApiClient } from '../src/api/client';
import { buildApiFilters, filtersFromSearch, waitsForPresentations } from '../src/pages/AdvisorDashboardPage';
import { overviewTarget } from '../src/pages/AdvisorOverviewPage';
import assert from 'node:assert/strict';
import { AddDialog, BoardView, BulkBar, DismissDialog, SnoozeDialog } from '../src/pages/BoardPage';
import { BoardMetricsView, CoverageTotals, CoverageView, LOW } from '../src/pages/CoveragePage';
import { DemoClockView } from '../src/components/DemoClockBar';
import { mockBoard, mockMetrics } from '../src/mocks/board-data';
import {
  NO_FILTER,
  addDays,
  boardApi,
  boardError,
  checkDismiss,
  filterItems,
  mainModule,
  moduleOptions,
  moveLocal,
  moveTargets,
  nextMonday,
  reasonOptions,
  snoozeDate,
  sortItems,
  validSnooze,
} from '../src/features/advisor/board-api';
import { html, noop, route, withBrowser } from './ui-helpers';

function rules(): void {
  const board = mockBoard();
  // snooze presets
  assert.equal(addDays('2026-12-30', 3), '2027-01-02');
  assert.equal(snoozeDate('day', '2026-12-10'), '2026-12-11');
  assert.equal(snoozeDate('three', '2026-12-10'), '2026-12-13');
  assert.equal(nextMonday('2026-12-10'), '2026-12-14', 'Thursday goes to the next Monday');
  assert.equal(nextMonday('2026-12-14'), '2026-12-21', 'Monday goes to the Monday after');
  assert.equal(snoozeDate('nextWeek', '2026-12-13'), '2026-12-14');
  assert.equal(snoozeDate('custom', '2026-12-10'), null);
  assert.equal(validSnooze('2026-12-10', '2026-12-10'), false, 'today is not a future date');
  assert.equal(validSnooze('2026-12-11', '2026-12-10'), true);
  assert.equal(validSnooze('', '2026-12-10'), false);

  // dismiss needs a reason; "other" needs a note
  assert.equal(checkDismiss('', '').ok, false);
  assert.equal(checkDismiss('nonsense', '').ok, false);
  assert.deepEqual(checkDismiss('not_enrolled', ''), { ok: true, reason: 'not_enrolled' });
  assert.equal(checkDismiss('other', '   ').ok, false);
  assert.deepEqual(checkDismiss('other', ' đã chuyển trường '), { ok: true, reason: 'other', note: 'đã chuyển trường' });

  // moves: done is final, snoozed and done need a dialog (still listed as targets)
  assert.deepEqual(moveTargets('done'), []);
  assert.deepEqual(moveTargets('week'), ['today', 'backlog', 'snoozed', 'done']);

  // backlog filters
  const backlog = board.columns.backlog;
  assert.deepEqual(moduleOptions(backlog), ['AAA', 'BBB', 'EEE']);
  assert.deepEqual(
    reasonOptions(backlog).map((r) => r.code),
    ['model_flag', 'low_score', 'missed_deadline'],
  );
  assert.equal(filterItems(backlog, { ...NO_FILTER, module: 'BBB' }).length, 1);
  assert.equal(filterItems(backlog, { ...NO_FILTER, reason: 'missed_deadline' }).length, 1);
  assert.equal(filterItems(backlog, { ...NO_FILTER, age: '7' }).length, 2);
  assert.equal(filterItems(backlog, { ...NO_FILTER, age: '14' }).length, 1);
  assert.equal(filterItems(backlog, { module: 'AAA', reason: 'low_score', age: '' }).length, 0);

  // pinned cards first, then the server position
  assert.equal(sortItems(board.columns.today)[0].person_key, '1021');
  assert.equal(mainModule(board.columns.today[1])?.code_module, 'BBB');

  // a local move keeps totals right and leaves the input alone
  const moved = moveLocal(board, board.columns.week[0].id, 'today');
  assert.equal(moved.totals.today, 5);
  assert.equal(moved.totals.week, 1);
  assert.equal(moved.columns.today.at(-1)?.column, 'today');
  assert.equal(board.columns.week.length, 2, 'original board is not changed');
  assert.equal(moveLocal(board, 9999, 'today'), board);

  // errors never show server text
  assert.match(boardError({ code: 'HTTP_409', message: 'open item exists' }, 'x'), /đã có trên bảng/);
  assert.match(boardError({ code: 'HTTP_403', message: 'Forbidden' }, 'x'), /không có quyền/i);
  assert.match(boardError({ status: 403 }, 'x', 'add'), /không thuộc danh sách/);
  assert.equal(boardError({ status: 422 }, 'x', 'add'), 'Mã sinh viên gồm 16 ký tự');
  assert.equal(boardError({ status: 422 }, 'x', 'snooze'), 'Ngày hoãn tối đa 1 năm');
  assert.equal(boardError({ code: 'HTTP_500', message: 'Internal error' }, 'Không thể thêm.'), 'Không thể thêm.');
}

function screens(): void {
  const board = mockBoard();
  const view = html(<BoardView board={board} />);
  assert.ok(!view.includes('Dưới ngưỡng tuần này'), 'no alert badges without weekly data');
  const [first, second] = board.columns.today;
  const weekly = html(
    <BoardView
      board={{
        ...board,
        columns: {
          ...board.columns,
          today: [
            { ...first, alert_state: 'escalated', weeks_open: 1 },
            { ...second, alert_state: 'carried', weeks_open: 2 },
          ],
        },
      }}
    />,
  );
  for (const text of ['Tăng mức: 1', 'Tồn từ tuần trước: 1', 'Tồn 2 tuần']) assert.ok(weekly.includes(text), text);
  const many = Array.from({ length: 120 }, (_, id) => ({ ...board.columns.week[0], id: id + 100, person_key: String(id) }));
  const limited = html(<BoardView board={{ ...board, columns: { ...board.columns, week: many } }} />);
  assert.match(limited, /Xem thêm/);
  assert.match(limited, /SV 19/);
  assert.doesNotMatch(limited, />SV 20</);
  for (const title of ['Hôm nay', 'Tuần này', 'Backlog', 'Đã hoãn', 'Xong']) assert.ok(view.includes(`${title} <span`), title);
  for (const text of ['Xấu đi', 'Đã học lại', 'Tồn lâu', 'Tự thêm', 'Đã liên hệ', 'Không còn học', 'Quay lại ngày 14/12'])
    assert.ok(view.includes(text), text);
  assert.match(view, /Cập nhật tình trạng sinh viên/);
  assert.match(view, /<button[^>]*aria-label="Chuyển thẻ sang cột khác"/, 'keyboard and touch move menu');
  assert.match(view, /aria-pressed="true"[^>]*aria-label="Bỏ ghim SV 1021"/);
  assert.match(view, /draggable="true"/);
  assert.match(view, /href="\/predictions\/AAA\/2014B\/1021-AAA\?person=1021"/, 'card opens the student page');
  assert.match(view, /href="\/predictions\/AAA\/2014B\/1021-AAA\?person=1021">Xem hồ sơ<\/a>/);
  assert.match(view, /aria-label="Lọc backlog"/);
  assert.match(view, /Từ 14 ngày/);
  // done cards cannot be dragged, moved or selected
  const done = view.slice(view.indexOf('aria-labelledby="col-done"'));
  assert.doesNotMatch(done, /draggable="true"/);
  assert.doesNotMatch(done, /Chuyển SV/);
  // no model score or English wording reaches the advisor
  assert.doesNotMatch(view, /\bAUC\b|\bscore\b|risk_score|threshold|Snooze|Dismiss/);
  assert.match(view, /aria-expanded="true"[^>]*aria-controls="column-today"/, 'collapsible phone columns');

  const empty = html(
    <BoardView board={{ ...board, columns: { ...board.columns, backlog: [] }, totals: { ...board.totals, backlog: 0 } }} />,
  );
  assert.match(empty, /Chưa có sinh viên\./);
  assert.doesNotMatch(empty, /Lọc backlog/);
  const none = html(<BoardView board={board} filter={{ module: 'ZZZ', reason: '', age: '' }} />);
  assert.match(none, /Không có sinh viên khớp bộ lọc\./);

  const snooze = html(<SnoozeDialog today="2026-12-10" count={1} busy={false} error="" onSubmit={noop} onClose={noop} />);
  for (const text of ['1 ngày', '3 ngày', 'Tuần sau', 'Chọn ngày']) assert.ok(snooze.includes(text), text);
  assert.match(snooze, /min="2026-12-11"/);
  assert.match(
    html(<SnoozeDialog today="2026-12-10" count={3} busy={false} error="" onSubmit={noop} onClose={noop} />),
    /Hoãn 3 sinh viên/,
  );

  const dismiss = html(<DismissDialog count={1} busy={false} error="Không thể bỏ qua." onSubmit={noop} onClose={noop} />);
  for (const text of ['Đã liên hệ rồi', 'Không còn học', 'Không đáng lo', 'Lý do khác', 'Lý do *']) assert.ok(dismiss.includes(text), text);
  assert.match(dismiss, /role="alert"[^>]*>Không thể bỏ qua\./);

  const add = html(<AddDialog busy={false} error="Sinh viên này đã có trên bảng." onSubmit={noop} onClose={noop} />);
  for (const text of ['Thêm sinh viên', 'Mã sinh viên *', 'Ghi chú', 'đã có trên bảng']) assert.ok(add.includes(text), text);

  assert.equal(html(<BulkBar count={0} busy={false} onMove={noop} onSnooze={noop} onDismiss={noop} onClear={noop} />), '');
  const bulk = html(<BulkBar count={3} busy={false} onMove={noop} onSnooze={noop} onDismiss={noop} onClear={noop} />);
  for (const text of ['Đã chọn 3', 'Chuyển sang Hôm nay', 'Hoãn', 'Bỏ qua']) assert.ok(bulk.includes(text), text);

  // demo clock: only when the server turns it on
  assert.equal(html(<DemoClockView clock={{ enabled: false, today: '2026-12-10', course_day: 27 }} />), '');
  const clock = html(<DemoClockView clock={{ enabled: true, today: '2026-12-10', course_day: 27 }} />);
  assert.match(clock, /Sang ngày tiếp theo/);
  assert.match(clock, /ngày học thứ 27/);
}

function routes(): void {
  const advisor = route('/priority-list', 'advisor');
  assert.match(advisor, /<h1>Bảng việc<\/h1>/);
  assert.doesNotMatch(advisor, /Việc tuần này/);
  assert.match(route('/', 'advisor'), /<h1>Bảng việc<\/h1>/);
  const overview = route('/overview', 'advisor');
  assert.match(overview, /<h1>Tổng quan học tập<\/h1>/);
  assert.match(overview, /href="\/priority-list"[^>]*>Mở bảng việc/);
  assert.ok(overview.indexOf('>Tổng quan học tập</') < overview.indexOf('>Bảng việc</'), 'overview comes first in the menu');
  assert.match(route('/profiles?status=scored', 'advisor'), /<h1>Hồ sơ học tập<\/h1>/);
  assert.match(route('/profiles', 'manager'), /Không có quyền truy cập/);
  assert.match(route('/priority-list', 'manager'), /Không có quyền truy cập/);
}

/** An overview link goes through the queue filters to the API request; unknown values never reach it. */
async function drillDownRequest(): Promise<void> {
  assert.equal(overviewTarget({ status: 'manual_review' }), '/profiles?status=manual_review');
  assert.equal(overviewTarget({ module: 'DDD' }), '/profiles?module=DDD');
  assert.equal(waitsForPresentations(new URLSearchParams('presentation=2014B'), false), true);
  assert.equal(waitsForPresentations(new URLSearchParams('status=scored'), false), false);
  assert.equal(waitsForPresentations(new URLSearchParams('presentation=2014B'), true), false);
  await withBrowser(async (reply) => {
    const sent = reply(() => [200, { items: [], total: 0, limit: 50, offset: 0 }]);
    const client = new LearnGuardApiClient('https://api.example.test');
    const ask = async (url: string) =>
      client.listPredictions(buildApiFilters(filtersFromSearch(new URLSearchParams(url.split('?')[1]), ['2014B'])));
    await ask(overviewTarget({ status: 'manual_review', module: 'DDD' }));
    await ask('/profiles?presentation=2014B');
    await ask('/profiles?presentation=evil%26x%3D1&status=bogus&module=ZZZ');
    const query = (index: number) => new URL(sent[index].url).searchParams;
    assert.equal(query(0).get('status'), 'manual_review');
    assert.equal(query(0).get('code_module'), 'DDD');
    assert.equal(query(1).get('code_presentation'), '2014B');
    for (const key of ['code_presentation', 'status', 'code_module']) assert.equal(query(2).get(key), null, key);
  });
}

function coverage(): void {
  // single cells are hidden, the rest of the row stays
  const totals = html(
    <CoverageTotals
      totals={
        {
          students: 40,
          needing_contact: 12,
          contacted_last_7d: null,
          not_yet_contacted: null,
          needs_review: 3,
          follow_ups_overdue: 2,
        } as never
      }
    />,
  );
  assert.ok(totals.includes('<strong>40</strong>') && totals.includes('<strong>12</strong>') && totals.includes('<strong>2</strong>'));
  // the detail line and the not-yet-contacted card; the rate has a hidden input, so it is not a "<10"
  assert.equal((totals.match(/&lt;10/g) ?? []).length, 2);
  assert.ok(totals.includes('<strong>Ẩn để bảo vệ số nhỏ</strong>'));
  assert.doesNotMatch(totals, /NaN|—|<strong><\/strong>/);
  const allHidden = html(
    <CoverageTotals
      totals={
        {
          students: null,
          needing_contact: null,
          contacted_last_7d: null,
          not_yet_contacted: null,
          needs_review: null,
          follow_ups_overdue: null,
          suppressed: true,
        } as never
      }
    />,
  );
  assert.equal((allHidden.match(/<strong>&lt;10<\/strong>/g) ?? []).length, 4);
  assert.doesNotMatch(allHidden, /NaN|>0<|—/);
  const row = (patch: object) => ({
    code_module: 'AAA',
    students: 30,
    needing_contact: 12,
    contacted_last_7d: null,
    not_yet_contacted: 4,
    needs_review: null,
    follow_ups_overdue: 0,
    ...patch,
  });
  const view = html(
    <CoverageView
      data={
        {
          generated_at: '2026-12-10T00:00:00Z',
          totals: row({ code_module: undefined }),
          by_module: [
            row({}),
            row({
              code_module: 'BBB',
              suppressed: true,
              students: null,
              needing_contact: null,
              not_yet_contacted: null,
              follow_ups_overdue: null,
            }),
          ],
          by_advisor: [],
        } as never
      }
      error={null}
      retry={noop}
    />,
  );
  assert.match(
    view,
    /<td>30<\/td><td>12<\/td><td>&lt;10<\/td><td>Ẩn để bảo vệ số nhỏ<\/td><td>4<\/td><td>&lt;10<\/td>/,
    'cells, derived column included',
  );
  // a hidden row: hidden counts are <10, the figure derived from them says why, and its bar has the same
  assert.match(view, /<th scope="row">BBB<\/th>(<td>&lt;10<\/td>){3}<td>Ẩn để bảo vệ số nhỏ<\/td>(<td>&lt;10<\/td>){2}/);
  assert.match(view, /<strong>BBB<\/strong><span>&lt;10 \/ &lt;10 đã liên hệ<\/span>/);
  assert.doesNotMatch(view, /NaN|undefined|aria-label="BBB/);
  // derived column: one null input is enough
  const derived = html(
    <CoverageView
      data={
        {
          generated_at: '2026-12-10T00:00:00Z',
          totals: row({ code_module: undefined }),
          by_module: [row({ contacted_last_7d: 5 }), row({ code_module: 'CCC', needing_contact: null, contacted_last_7d: 5 })],
          by_advisor: [],
        } as never
      }
      error={null}
      retry={noop}
    />,
  );
  assert.match(derived, /<td>30<\/td><td>12<\/td><td>5<\/td><td>7<\/td>/);
  assert.match(derived, /<th scope="row">CCC<\/th><td>30<\/td><td>&lt;10<\/td><td>5<\/td><td>Ẩn để bảo vệ số nhỏ<\/td>/);
  assert.match(derived, /<strong>CCC<\/strong><span>5 \/ &lt;10 đã liên hệ<\/span>/);
  // advisor table and closed outcomes: null cells and a null outcome map
  const advisors = html(
    <CoverageView
      data={
        {
          generated_at: '2026-12-10T00:00:00Z',
          totals: { ...row({ code_module: undefined }), closed_by_outcome: { resolved: null, referred: 3 } },
          by_module: [row({})],
          by_advisor: [{ advisor_id: 1, advisor_name: 'A', ...row({ students: null, open_cases: null }) }],
        } as never
      }
      error={null}
      retry={noop}
    />,
  );
  assert.match(advisors, /<th scope="row">A<\/th><td>&lt;10<\/td><td>12<\/td><td>&lt;10<\/td><td>0<\/td>/);
  assert.match(advisors, /Đã ổn<\/th><td>&lt;10<\/td>/);
  assert.doesNotMatch(advisors, /NaN|undefined/);

  const metrics = html(<BoardMetricsView data={mockMetrics()} error={null} retry={noop} />);
  for (const text of ['Bảng việc của cố vấn', '>42<', '>31<', '>18<', '>2<', 'Đã liên hệ rồi', 'Không còn học'])
    assert.ok(metrics.includes(text), text);
  assert.equal((metrics.match(new RegExp(LOW.replace('<', '&lt;'), 'g')) ?? []).length, 3, 'two null cells and the help text show <10');
  assert.doesNotMatch(metrics, /advisor_id|cố vấn #/i);
  assert.match(html(<BoardMetricsView data={null} error={{ status: 500 }} retry={noop} />), /Không thể tải số liệu bảng việc/);
  assert.match(route('/coverage', 'manager'), /Bảng việc của cố vấn/);
}

async function requests(): Promise<void> {
  await withBrowser(async (reply) => {
    const sent = reply(({ url, method }) => {
      if (method === 'POST' && url.endsWith('/me/board/items'))
        return [409, { detail: { code: 'OPEN_ITEM_EXISTS', message: 'open item' } }];
      if (url.endsWith('/me/board/export.csv')) return [200, {}];
      if (url.endsWith('/me/board/bulk')) return [200, { updated: 2 }];
      if (url.includes('/me/board/items/')) return [200, mockBoard().columns.today[0]];
      return [200, mockBoard()];
    });
    const board = await boardApi.board();
    assert.equal(board.columns.today.length, 4);
    await boardApi.patch(7, { column: 'week' });
    await boardApi.patch(7, { dismiss_reason: 'other', dismiss_note: 'ghi chú' });
    await boardApi.bulk({ ids: [1, 2], action: 'snooze', snoozed_until: '2026-12-11' });
    await assert.rejects(
      boardApi.add({ person_key: '9', column: 'week', note: 'n' }),
      (error: unknown) => (error as { code?: string }).code === 'OPEN_ITEM_EXISTS',
    );
    assert.deepEqual(
      sent.map((s) => `${s.method} ${s.url.replace(/^.*\/(me|admin|manager)/, '/$1')}`),
      ['GET /me/board', 'PATCH /me/board/items/7', 'PATCH /me/board/items/7', 'POST /me/board/bulk', 'POST /me/board/items'],
    );
    assert.deepEqual(sent[1].body, { column: 'week' });
    assert.deepEqual(sent[2].body, { dismiss_reason: 'other', dismiss_note: 'ghi chú' });
    assert.deepEqual(sent[3].body, { ids: [1, 2], action: 'snooze', snoozed_until: '2026-12-11' });
    assert.deepEqual(sent[4].body, { person_key: '9', column: 'week', note: 'n' });
  });
}

export async function runBoardTests(): Promise<void> {
  rules();
  screens();
  routes();
  coverage();
  await requests();
  await drillDownRequest();
}
