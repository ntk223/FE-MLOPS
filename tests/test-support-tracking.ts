import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MockApiClient, createMonotonicClock } from '../src/mocks/mock-client';
import { LearnGuardApiClient } from '../src/api/client';
import { ProfileHistoryFeed } from '../src/components/support/ProfileSupportPanel';

export async function runSupportTrackingTests() {
  const mock = new MockApiClient();
  const students = (await mock.listPredictions({ limit: 2 })).items;
  const profile = students[0];
  assert.equal((await mock.getSupport(profile)).version, 0);
  const body = {
    status: 'contacted' as const,
    actions: ['one_to_one' as const],
    note: 'Đã trao đổi về tiến độ bài tập.',
    expectedVersion: 0,
    requestId: crypto.randomUUID(),
  };
  const saved = await mock.saveSupport(profile, body);
  assert.equal(saved.version, 1);
  assert.equal((await mock.saveSupport(profile, body)).replayed, true);
  await assert.rejects(mock.saveSupport(profile, { ...body, requestId: crypto.randomUUID() }), (e: { message: string }) =>
    /support_version_conflict/.test(e.message),
  );
  await assert.rejects(mock.saveSupport(profile, { ...body, note: 'Different request' }), (e: { message: string }) =>
    /support_request_reused/.test(e.message),
  );
  assert.equal((await mock.getSupport(students[1])).version, 0);
  assert.ok(!(await mock.getProfileHistory(students[1])).items.some((e) => e.note === body.note));
  const history = await mock.getProfileHistory(profile);
  assert.equal(history.items.filter((e) => e.kind === 'support_update').length, 1);
  assert.equal(history.items.find((e) => e.kind === 'support_update')?.note, body.note);
  const outcomes = await Promise.allSettled([
    mock.saveSupport(profile, { ...body, expectedVersion: 1, requestId: crypto.randomUUID(), note: 'Cố vấn A cập nhật' }),
    mock.saveSupport(profile, { ...body, expectedVersion: 1, requestId: crypto.randomUUID(), note: 'Cố vấn B cập nhật' }),
  ]);
  assert.equal(outcomes.filter((o) => o.status === 'fulfilled').length, 1);
  assert.equal((await mock.getSupport(profile)).version, 2);
  const brief = await mock.generateBrief(profile);
  await mock.editBrief(brief.briefId, { summary: 'Nội dung đã được cố vấn xem lại.' });
  await mock.saveBriefDecision(brief.briefId, 'accepted', 'Đã xác minh thông tin.');
  const fullHistory = await mock.getProfileHistory(profile);
  for (const kind of ['brief_created', 'brief_edited', 'brief_decision']) assert.ok(fullHistory.items.some((e) => e.kind === kind));
  // The system clock steps back after events were written: fake BOTH Date.now() and new Date().
  const RealDate = Date;
  const restoreClock = (() => {
    const base = RealDate.now();
    let offset = 0;
    const fakeNow = () => base + offset;
    class FakeDate extends RealDate {
      constructor(...args: unknown[]) {
        super(...((args.length ? args : [fakeNow()]) as [number]));
      }
      static now() {
        return fakeNow();
      }
    }
    return {
      install: () => {
        globalThis.Date = FakeDate as unknown as DateConstructor;
      },
      step: (ms: number) => {
        offset = ms;
      },
      restore: () => {
        globalThis.Date = RealDate;
      },
    };
  })();
  try {
    restoreClock.install();
    restoreClock.step(-60_000);
    assert.ok(new Date().getTime() < RealDate.now() - 30_000, 'the fake clock is installed');
    const afterStep = await mock.getProfileHistory(profile);
    for (const kind of ['brief_created', 'brief_edited', 'brief_decision']) assert.ok(afterStep.items.some((e) => e.kind === kind));

    // Pagination under a backward step: a new event must not enter an old snapshot or repeat a row.
    restoreClock.step(0);
    const pageOne = await mock.getProfileHistory(profile, { limit: 2 });
    assert.equal(pageOne.items.length, 2);
    restoreClock.step(-120_000);
    const written = await mock.saveSupport(profile, {
      ...body,
      expectedVersion: 2,
      requestId: crypto.randomUUID(),
      note: 'Ghi chú sau khi tải trang đầu',
    });
    assert.equal(written.version, 3);
    const pageTwo = await mock.getProfileHistory(profile, { limit: 2, offset: 2, snapshotAt: pageOne.snapshotAt });
    const seen = new Set(pageOne.items.map((e) => e.eventId));
    for (const e of pageTwo.items) assert.ok(!seen.has(e.eventId), `page two repeats ${e.eventId}`);
    assert.ok(!pageTwo.items.some((e) => e.note === 'Ghi chú sau khi tải trang đầu'), 'new event leaked into the old snapshot');
    assert.equal(pageTwo.snapshotAt, pageOne.snapshotAt);
    const fresh = await mock.getProfileHistory(profile, { limit: 1 });
    assert.equal(fresh.items[0].note, 'Ghi chú sau khi tải trang đầu', 'a new snapshot lists the new event first');
  } finally {
    restoreClock.restore();
  }
  assert.equal(globalThis.Date, RealDate);
  let tick = 1_000;
  const clock = createMonotonicClock(() => tick);
  const first = clock();
  tick = 500;
  const second = clock();
  assert.ok(second > first, 'a backward step never repeats or moves the clock back');
  tick = 2_000;
  assert.ok(clock() > second);
  tick = 2_000;
  assert.ok(clock() > second, 'equal readings still advance');
  const html = renderToStaticMarkup(
    createElement(ProfileHistoryFeed, { items: [{ ...history.items[0], note: '<script>alert(1)</script>' }] }),
  );
  assert.match(html, /&lt;script&gt;/);
  assert.doesNotMatch(html, /<script>/);

  const original = globalThis.fetch;
  try {
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    const state = { status: 'contacted', actions: ['one_to_one'], version: 1, updated_at: '2026-12-10T00:00:00Z', updated_by: 'Advisor' };
    globalThis.fetch = async (url, init) => {
      calls.push({ url: String(url), init });
      if (String(url).includes('/history'))
        return new Response(
          JSON.stringify({
            items: [
              {
                event_id: 'e',
                kind: 'support_update',
                occurred_at: state.updated_at,
                title: 'Ghi nhận hỗ trợ',
                actor_name: 'Advisor',
                note: body.note,
                status: 'contacted',
                previous_status: 'not_contacted',
                actions: ['one_to_one'],
                brief_id: null,
                brief_version: null,
              },
            ],
            limit: 20,
            offset: 20,
            has_more: false,
            snapshot_at: state.updated_at,
          }),
        );
      return new Response(JSON.stringify(init?.method === 'POST' ? { ...state, saved_entry_id: body.requestId, replayed: false } : state));
    };
    const client = new LearnGuardApiClient('http://api.test');
    assert.equal((await client.getSupport(profile)).updatedBy, 'Advisor');
    assert.equal((await client.saveSupport(profile, body)).savedEntryId, body.requestId);
    const sent = JSON.parse(String(calls[1].init?.body));
    assert.equal(sent.expected_version, 0);
    assert.equal(sent.request_id, body.requestId);
    const page = await client.getProfileHistory(profile, { offset: 20, snapshotAt: state.updated_at });
    assert.equal(page.items[0].previousStatus, 'not_contacted');
    assert.equal(new URL(calls[2].url).searchParams.get('snapshot_at'), state.updated_at);
    assert.equal(page.hasMore, false);
  } finally {
    globalThis.fetch = original;
  }
  console.log('Support tracking: scoped notes, replay, concurrent edits, history, API mapping and safe text display pass.');
}
