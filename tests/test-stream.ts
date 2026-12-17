/** FE-19: admin data stream page. */
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { commandError } from '../src/features/admin/stream';
import type { StreamState } from '../src/features/admin/stream';
import { workApi } from '../src/features/advisor/work-api';
import { StreamView } from '../src/pages/StreamPage';
import { button, html, noop, route, withBrowser } from './ui-helpers';

const base: StreamState = {
  service_online: true,
  current_day: 34,
  days: [{ sim_day: 34, sim_week: 5, events: 120, clicks: 900, active_students: 42, updated_at: null }],
  runs: [
    {
      cutoff_day: 34,
      sim_week: 5,
      status: 'quarantined',
      scored: 300,
      risk_up: 12,
      risk_down: 7,
      drift_decision: 'DRIFT_RETRAIN_RECOMMENDED',
      max_psi: 0.312,
      finished_at: null,
    },
  ],
  commands: [],
};
const view = (data: StreamState, blocked = false): string => html(createElement(StreamView, { data, blocked, onCommand: noop }));
const LABELS = ['Stream tuần tiếp theo', 'Chấm điểm lại', 'Khôi phục về tuần 4'];
const disabled = (markup: string): boolean[] => LABELS.map((label) => button(markup, label).includes('disabled'));

export async function runStreamTests(): Promise<void> {
  const ready = view(base);
  assert.match(ready, /Đang hoạt động.*Ngày hiện tại: 34/);
  assert.match(ready, /Số sự kiện.*Lượt nhấp.*Sinh viên hoạt động/);
  assert.match(ready, /Kết quả bị cách ly: tuần 5.*Lệch dữ liệu, nên huấn luyện lại.*0\.312/);
  assert.deepEqual(disabled(ready), [false, false, false]);

  const running = view({
    ...base,
    commands: [{ id: 1, action: 'rescore', status: 'running', requested_at: null, finished_at: null, message: '40%' }],
  });
  assert.match(running, /Chấm điểm lại: đang chạy · 40%/);
  assert.deepEqual(disabled(running), [true, true, true]);
  assert.deepEqual(disabled(view({ ...base, service_online: false })), [true, true, true]);
  assert.deepEqual(disabled(view(base, true)), [true, true, true]);
  assert.match(view({ ...base, days: [], runs: [] }), /Chưa có dữ liệu theo ngày.*Chưa có lần chấm điểm nào/);

  assert.match(route('/stream', 'admin'), /Luồng dữ liệu/);
  assert.doesNotMatch(route('/stream', 'advisor'), /Đang tải luồng dữ liệu/);

  await withBrowser(async (reply) => {
    const log = reply((sent) => (sent.method === 'POST' ? [409, { detail: { code: 'command_busy', message: 'busy' } }] : [200, base]));
    await workApi.stream();
    const refused = await workApi.streamCommand('next_week').then(
      () => null,
      (cause: unknown) => cause,
    );
    assert.match(log[0].url, /\/admin\/stream$/);
    assert.deepEqual([log[1].url.endsWith('/admin/stream/commands'), log[1].body], [true, { action: 'next_week' }]);
    assert.match(commandError(refused), /đang có lệnh khác chạy/);
  });
}
