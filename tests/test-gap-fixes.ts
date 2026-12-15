import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { StaticRouter } from 'react-router-dom/server';
import { AppRoutes } from '../src/App';
import { LearnGuardApiClient } from '../src/api/client';
import { contactBody, formatNumber, initialFollowUpDate, isForbidden, validateContact } from '../src/features/advisor/work';
import { CoverageTotals } from '../src/pages/CoveragePage';
import { ContactForm } from '../src/pages/SupportProfilePage';
import { LoadError } from '../src/components/ui/LoadError';
import { AuthService } from '../src/features/auth/auth-service';
import { clearSession, readSession, saveSession } from '../src/utils/session';
import type { UserRole } from '../src/contracts/api';
import type { Contact } from '../src/features/advisor/work-api';

const noop = (): void => undefined;

function signIn(role: UserRole): void {
  saveSession({ accessToken: 't', expiresAt: Date.now() + 60_000, role, displayName: 'Người dùng thử' });
}

function page(path: string): string {
  return renderToStaticMarkup(createElement(StaticRouter, { location: path }, createElement(AppRoutes)));
}

export async function runGapFixTests(): Promise<void> {
  const values = new Map<string, string>();
  const originalStorage = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage');
  const originalFetch = globalThis.fetch;
  Object.defineProperty(globalThis, 'sessionStorage', {
    configurable: true,
    value: {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => void values.set(key, value),
      removeItem: (key: string) => void values.delete(key),
    },
  });
  const reply = (status: number, body: unknown): void => {
    globalThis.fetch = (async () => new Response(JSON.stringify(body), { status })) as typeof fetch;
  };
  try {
    // (1) manager can log in and keeps the session
    const client = new LearnGuardApiClient('http://backend.test');
    reply(200, { access_token: 't', token_type: 'bearer', expires_in: 3600, role: 'manager', display_name: 'Quản lý' });
    await new AuthService(client).login({ email: 'manager@example.test', password: 'x' });
    assert.equal(readSession()?.role, 'manager');
    reply(200, { user_id: 1, email: 'manager@example.test', role: 'manager', display_name: 'Quản lý' });
    await new AuthService(client).restoreSession();
    assert.equal(readSession()?.role, 'manager');

    // (1) manager sees aggregates only
    const coverage = page('/coverage');
    assert.match(coverage, /Độ phủ hỗ trợ/);
    assert.doesNotMatch(coverage, /Việc tuần này|Không có quyền truy cập/);
    const totals = renderToStaticMarkup(
      createElement(CoverageTotals, {
        totals: {
          students: 40,
          needing_contact: 12,
          contacted_last_7d: 6,
          not_yet_contacted: 5,
          needs_review: 3,
          follow_ups_overdue: 2,
          student_key: 'SV-SECRET',
        } as never,
      }),
    );
    for (const text of ['SV theo dõi', '>40<', 'Cần liên hệ', '>12<', '>50%<', '6 / 12', '>5<', 'Ca quá hạn', '>2<'])
      assert.ok(totals.includes(text), text);
    assert.doesNotMatch(totals, /SV-SECRET/);
    for (const path of ['/priority-list', '/follow-ups', '/overview', '/audit', '/predictions/AAA/2014J/1']) {
      assert.match(page(path), /Không có quyền truy cập/, path);
    }

    // route guards for the other roles
    signIn('admin');
    assert.match(page('/priority-list'), /Không có quyền truy cập/);
    assert.match(page('/follow-ups'), /Không có quyền truy cập/);
    assert.match(page('/coverage'), /Độ phủ hỗ trợ/);
    signIn('advisor');
    assert.match(page('/coverage'), /Không có quyền truy cập/);
    assert.match(page('/priority-list'), /<h1>Bảng việc<\/h1>/);

    // The route table is built once, before login: the profile screen must still follow the signed-in role
    clearSession();
    const routes = AppRoutes();
    signIn('advisor');
    const profile = renderToStaticMarkup(createElement(StaticRouter, { location: '/predictions/AAA/2014J/1' }, routes));
    assert.match(profile, /Đang tải hồ sơ…/, 'advisor gets the support profile');
    assert.doesNotMatch(profile, /Đang tải hồ sơ dự đoán/, 'advisor never gets the admin detail screen, which calls /rescores');

    // "Theo dõi đến hạn" shows only due follow-ups
    const due = page('/follow-ups');
    assert.match(due, /<h1>Theo dõi đến hạn<\/h1>/);
    assert.doesNotMatch(due, /Cần liên hệ|Cần xem xét thủ công|Năng lực tuần/);

    // (2) overdue follow-up stays editable while its date is unchanged
    assert.equal(validateContact('closed', 'Đã hỗ trợ', '2026-01-01', '2026-02-01', '2026-01-01'), '');
    assert.equal(validateContact('contacted', '', '2026-01-01', '2026-02-01', '2026-01-01'), '');
    assert.ok(validateContact('contacted', '', '2026-01-02', '2026-02-01', '2026-01-01'));
    assert.ok(validateContact('contacted', '', '2026-01-01', '2026-02-01', null));

    const record: Contact = {
      code_module: 'AAA',
      code_presentation: '2014J',
      student_key: '1',
      intervention_id: 7,
      advisor_name: 'A',
      channel: 'email',
      status: 'contacted',
      note: null,
      outcome: null,
      follow_up_date: '2020-01-01',
      created_at: '2020-01-01T00:00:00Z',
      contacted_at: null,
    };
    const form = (contact: Contact | null): string =>
      renderToStaticMarkup(createElement(ContactForm, { student: record, contact, onSaved: noop, onCancel: noop }));
    assert.match(form(record), /type="date" value="2020-01-01"/);
    assert.doesNotMatch(form(record), /min="/);
    const fields = { channel: 'email', status: 'closed', note: '', outcome: 'Xong' };
    assert.ok(!('follow_up_date' in contactBody(fields, '2020-01-01', record)));
    assert.equal(contactBody(fields, '2030-01-01', record).follow_up_date, '2030-01-01');
    assert.equal(contactBody(fields, '', record).follow_up_date, null);
    assert.equal(contactBody(fields, '', null).follow_up_date, null);

    // (3) no invented date when editing a record that has none
    assert.equal(initialFollowUpDate({ ...record, follow_up_date: null }), '');
    assert.equal(initialFollowUpDate(null), '');
    assert.match(form({ ...record, follow_up_date: null }), /type="date" min="[\d-]+" value=""/);
    assert.ok(!('follow_up_date' in contactBody(fields, '', { ...record, follow_up_date: null })));

    // (4) rounded for display
    assert.equal(formatNumber(66.666666), '66,7');
    assert.equal(formatNumber(12), '12');

    // (5) 403: no-access message, no retry
    for (const body of [{ detail: { code: 'FORBIDDEN', message: 'x' } }, { detail: 'Forbidden' }]) {
      reply(403, body);
      const error = await client.request('/coverage/summary').then(
        () => null,
        (e: unknown) => e,
      );
      assert.ok(isForbidden(error));
      const html = renderToStaticMarkup(createElement(LoadError, { error, message: 'Không thể tải.', onRetry: noop }));
      assert.match(html, /Bạn không có quyền xem nội dung này/);
      assert.doesNotMatch(html, /Thử lại|<button/);
    }
    reply(500, { detail: 'boom' });
    const failure = await client.request('/coverage/summary').then(
      () => null,
      (e: unknown) => e,
    );
    assert.equal(isForbidden(failure), false);
    assert.match(renderToStaticMarkup(createElement(LoadError, { error: failure, message: 'Không thể tải.', onRetry: noop })), /Thử lại/);
    console.log('GAP fixes: manager coverage, route guards, follow-up dates, rounding and 403 states.');
  } finally {
    clearSession();
    globalThis.fetch = originalFetch;
    if (originalStorage) Object.defineProperty(globalThis, 'sessionStorage', originalStorage);
    else Reflect.deleteProperty(globalThis, 'sessionStorage');
  }
}
