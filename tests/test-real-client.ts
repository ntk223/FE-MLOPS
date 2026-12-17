import assert from 'node:assert/strict';
import { LearnGuardApiClient } from '../src/api/client';
import { saveSession, readSession } from '../src/utils/session';

const values = new Map<string, string>();
Object.defineProperty(globalThis, 'sessionStorage', {
  configurable: true,
  value: {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  },
});

const originalFetch = globalThis.fetch;
try {
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), init });
    return new Response(
      JSON.stringify({ access_token: 'signed-token', token_type: 'bearer', role: 'advisor', display_name: 'Advisor', expires_in: 60 }),
    );
  };
  const client = new LearnGuardApiClient('https://api.example.test');
  saveSession(await client.login({ email: 'advisor@example.test', password: 'test-password' }));
  assert.equal(readSession()?.accessToken, 'signed-token');
  assert.equal((calls[0].init?.headers as Record<string, string>).Authorization, undefined);
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), init });
    return new Response(JSON.stringify({ brief_id: 1, decision: 'accepted', decided_at: '2026-11-30', feedback: 'Checked sources' }));
  };
  const decision = await client.saveBriefDecision(1, 'accepted', 'Checked sources');
  assert.equal(decision.feedback, 'Checked sources');
  assert.equal((calls[1].init?.headers as Record<string, string>).Authorization, 'Bearer signed-token');
  assert.equal(JSON.parse(String(calls[1].init?.body)).feedback, 'Checked sources');
  globalThis.fetch = async () => new Response(JSON.stringify({ detail: 'expired' }), { status: 401 });
  await assert.rejects(() => client.getQuickPrompts());
  assert.equal(readSession(), null);
  globalThis.fetch = async () => {
    throw new Error('offline');
  };
  await assert.rejects(() => client.getQuickPrompts());
  saveSession({ accessToken: 'expired', displayName: 'Advisor', role: 'advisor', expiresAt: Date.now() - 1 });
  assert.equal(readSession(), null);
  // Audit log ids arrive as numbers; every row needs its own React key.
  globalThis.fetch = async () =>
    new Response(JSON.stringify({ logs: [{ log_id: 11, user_id: 1 }, { log_id: 10, user_id: 1 }, {}, {}], total: 4, limit: 4 }));
  const audit = await client.listAuditLogs({ limit: 4 });
  assert.deepEqual(
    audit.logs.slice(0, 2).map((log) => [log.logId, log.userId]),
    [
      ['11', '1'],
      ['10', '1'],
    ],
  );
  assert.equal(new Set(audit.logs.map((log) => log.logId)).size, 4);
  globalThis.fetch = async () =>
    new Response(
      JSON.stringify({
        cutoff_day: 27,
        daily: [
          { day: 0, clicks: 12 },
          { day: 1, clicks: 0 },
          { day: 'bad', clicks: 8 },
        ],
        weeks: [],
      }),
    );
  const activity = await client.getStudentActivity({ codeModule: 'AAA', codePresentation: '2014B', studentKey: 'synthetic' });
  assert.deepEqual(activity.daily, [
    { day: 0, clicks: 12 },
    { day: 1, clicks: 0 },
  ]);
  globalThis.fetch = async () => new Response(JSON.stringify({ cutoff_day: 27, weeks: [] }));
  assert.deepEqual((await client.getStudentActivity({ codeModule: 'AAA', codePresentation: '2014B', studentKey: 'synthetic' })).daily, []);
  console.log('Real client: login, bearer, feedback, expiry and network errors pass.');
} finally {
  globalThis.fetch = originalFetch;
}
