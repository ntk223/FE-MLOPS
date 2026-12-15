import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { DemoControlPage } from '../src/pages/DemoControlPage';
import { requestDemoState, demoBackendUrl } from '../src/features/demo/demo-control';
import { saveSession } from '../src/utils/session';

const previousWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
const previousStorage = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage');
const storage = new Map<string, string>();
Object.defineProperty(globalThis, 'sessionStorage', {
  configurable: true,
  value: {
    getItem: (k: string) => storage.get(k) ?? null,
    setItem: (k: string, v: string) => storage.set(k, v),
    removeItem: (k: string) => storage.delete(k),
  },
});
Object.defineProperty(globalThis, 'window', { configurable: true, value: { location: { origin: 'http://127.0.0.1:5182' } } });
const original = globalThis.fetch;
try {
  const markup = renderToStaticMarkup(createElement(MemoryRouter, {}, createElement(DemoControlPage)));
  assert.match(markup, /Điều khiển buổi demo/);
  assert.match(markup, /Chưa xác nhận trạng thái backend/);
  assert.match(markup, /Khôi phục tất cả/);
  assert.match(markup, /không dừng tiến trình backend/);
  assert.match(demoBackendUrl(), /^http:\/\/(127\.0\.0\.1|localhost)/);
  assert.throws(() => demoBackendUrl('https://example.com/api', 'http://127.0.0.1:5182'), /chỉ kết nối backend local/);
  await assert.rejects(() => requestDemoState(), /đăng nhập/);
  saveSession({ accessToken: 'test-admin-token', displayName: 'Test', role: 'admin', expiresAt: Date.now() + 60000 });
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  const state = {
    enabled: true,
    llm_mode: 'timeout',
    api_outage: true,
    expires_at: null,
    remaining_seconds: 300,
    revision: 1,
    scope: 'local-process',
  };
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), init });
    return new Response(JSON.stringify(state));
  };
  assert.equal((await requestDemoState()).api_outage, true);
  await requestDemoState({ llm_mode: 'timeout', api_outage: true, duration_seconds: 60 });
  assert.equal(calls[1].init?.method, 'POST');
  assert.equal((calls[1].init?.headers as Record<string, string>).Authorization, 'Bearer test-admin-token');
  assert.deepEqual(JSON.parse(String(calls[1].init?.body)), { llm_mode: 'timeout', api_outage: true, duration_seconds: 60 });
  await requestDemoState('reset');
  assert.ok(calls[2].url.endsWith('/demo-control/reset'));
  globalThis.fetch = async () => new Response('{}', { status: 404 });
  await assert.rejects(() => requestDemoState(), /DEMO_CONTROL_ENABLED/);
  globalThis.fetch = async () => new Response('{}', { status: 403 });
  await assert.rejects(() => requestDemoState(), /quản trị/);
  globalThis.fetch = async () => {
    throw new TypeError('offline');
  };
  await assert.rejects(() => requestDemoState('reset'), /Không kết nối/);
  console.log('Demo controls: unknown state, admin bearer, fault updates, recovery and unavailable backend pass.');
} finally {
  globalThis.fetch = original;
  if (previousWindow) Object.defineProperty(globalThis, 'window', previousWindow);
  else Reflect.deleteProperty(globalThis, 'window');
  if (previousStorage) Object.defineProperty(globalThis, 'sessionStorage', previousStorage);
  else Reflect.deleteProperty(globalThis, 'sessionStorage');
}
