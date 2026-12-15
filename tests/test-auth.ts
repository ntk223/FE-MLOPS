import assert from 'node:assert';
import { LearnGuardApiClient, formatUnauthorizedMessage } from '../src/api/client';
import { createApiClient } from '../src/api';
import { AuthService } from '../src/features/auth/auth-service';
import { mapLoginError } from '../src/features/auth/login-error';
import { clearSession, consumeAuthNotice, readSession, saveAuthNotice, saveSession } from '../src/utils/session';

class MemoryStorage implements Storage {
  private store = new Map<string, string>();
  get length(): number {
    return this.store.size;
  }
  clear(): void {
    this.store.clear();
  }
  getItem(key: string): string | null {
    return this.store.has(key) ? (this.store.get(key) as string) : null;
  }
  key(index: number): string | null {
    return Array.from(this.store.keys())[index] ?? null;
  }
  removeItem(key: string): void {
    this.store.delete(key);
  }
  setItem(key: string, value: string): void {
    this.store.set(key, String(value));
  }
}

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

async function withMockFetch(handler: (url: string, init?: RequestInit) => Promise<Response>, fn: () => Promise<void>): Promise<void> {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input.toString();
    return handler(url, init);
  }) as typeof fetch;
  try {
    await fn();
  } finally {
    globalThis.fetch = originalFetch;
  }
}

export async function runAuthTests(): Promise<void> {
  console.log('=== RUNNING AUTHENTICATION (FE-09) TESTS ===\n');

  const sessionStore = new MemoryStorage();
  const localStore = new MemoryStorage();
  Object.defineProperty(globalThis, 'sessionStorage', {
    value: sessionStore,
    configurable: true,
    writable: true,
  });
  Object.defineProperty(globalThis, 'localStorage', {
    value: localStore,
    configurable: true,
    writable: true,
  });

  // Regression: real mode must surface chat errors and must be the default.
  for (const status of [429, 500]) {
    await withMockFetch(
      async () => jsonResponse(status, { detail: { code: `HTTP_${status}`, message: 'failure' } }),
      async () => {
        const client = createApiClient({ backendUrl: 'http://api.test' });
        await assert.rejects(client.getQuickPrompts(), (error: { code: string }) => error.code === `HTTP_${status}`);
      },
    );
  }
  saveSession({ accessToken: 'expired', role: 'admin', displayName: 'Old', expiresAt: Date.now() - 1 });
  assert.strictEqual(readSession(), null, 'Expired sessions must be rejected');
  sessionStore.clear();

  assert.match(mapLoginError({ code: 'FORBIDDEN' }), /không có quyền/i);
  await withMockFetch(
    async (url) => {
      assert.ok(url.endsWith('/auth/me'));
      return jsonResponse(200, { user_id: 1, email: 'a@example.com', role: 'advisor', display_name: 'Server' });
    },
    async () => {
      saveSession({ accessToken: 'valid', role: 'admin', displayName: 'Stored', expiresAt: Date.now() + 60000 });
      await new AuthService(createApiClient({ useMock: false, backendUrl: 'http://api.test' })).restoreSession();
      assert.strictEqual(readSession()?.role, 'advisor');
      assert.strictEqual(readSession()?.displayName, 'Server');
    },
  );
  sessionStore.clear();

  // 1. Real login 200 OK maps to AdvisorSession and sends no Bearer header
  console.log('[Auth 1] POST /auth/login maps 200 response to AdvisorSession');
  await withMockFetch(
    async (url, init) => {
      assert.strictEqual(url, 'http://api.test/auth/login');
      assert.strictEqual(init?.method, 'POST');
      const headers = new Headers(init?.headers);
      assert.strictEqual(headers.get('Authorization'), null);
      const body = JSON.parse(String(init?.body));
      assert.strictEqual(body.email, 'advisor@school.edu');
      assert.strictEqual(body.password, 'correct-horse-battery');
      return jsonResponse(200, {
        access_token: 'jwt-advisor-token',
        token_type: 'bearer',
        expires_in: 28800,
        role: 'advisor',
        display_name: 'Advisor Real',
      });
    },
    async () => {
      let unauthorizedCalled = false;
      const client = new LearnGuardApiClient('http://api.test', 5000, {
        getAccessToken: () => 'stale-token',
        onUnauthorized: () => {
          unauthorizedCalled = true;
        },
      });
      const session = await client.login({
        email: 'advisor@school.edu',
        password: 'correct-horse-battery',
      });
      assert.deepStrictEqual(session, {
        accessToken: 'jwt-advisor-token',
        expiresAt: session.expiresAt,
        role: 'advisor',
        displayName: 'Advisor Real',
      });
      assert.ok(session.expiresAt > Date.now() + 28700000);
      assert.strictEqual(unauthorizedCalled, false);
    },
  );
  console.log('  ✓ 200 login mapped to AdvisorSession without Authorization header');

  // 2. Real login 401 INVALID_CREDENTIALS does NOT trigger onUnauthorized
  console.log('[Auth 2] POST /auth/login 401 INVALID_CREDENTIALS');
  await withMockFetch(
    async () =>
      jsonResponse(401, {
        detail: {
          code: 'INVALID_CREDENTIALS',
          message: 'Invalid email or password',
        },
      }),
    async () => {
      let unauthorizedCalled = false;
      const client = new LearnGuardApiClient('http://api.test', 5000, {
        onUnauthorized: () => {
          unauthorizedCalled = true;
        },
      });
      await assert.rejects(
        () =>
          client.login({
            email: 'advisor@school.edu',
            password: 'wrong-password-123',
          }),
        (err: { code?: string; message?: string }) => {
          assert.strictEqual(err.code, 'INVALID_CREDENTIALS');
          assert.strictEqual(err.message, 'Invalid email or password');
          return true;
        },
      );
      assert.strictEqual(unauthorizedCalled, false);
    },
  );
  console.log('  ✓ 401 login preserves INVALID_CREDENTIALS without redirect');

  // 3. Real login 429 TOO_MANY_ATTEMPTS
  console.log('[Auth 3] POST /auth/login 429 TOO_MANY_ATTEMPTS');
  await withMockFetch(
    async () =>
      jsonResponse(429, {
        detail: {
          code: 'TOO_MANY_ATTEMPTS',
          message: 'Too many failed login attempts',
        },
      }),
    async () => {
      const client = new LearnGuardApiClient('http://api.test', 5000);
      await assert.rejects(
        () =>
          client.login({
            email: 'advisor@school.edu',
            password: 'wrong-password-123',
          }),
        (err: { code?: string; message?: string }) => {
          assert.strictEqual(err.code, 'TOO_MANY_ATTEMPTS');
          return true;
        },
      );
    },
  );
  console.log('  ✓ 429 login preserves TOO_MANY_ATTEMPTS');

  // 4. Bearer token attached on authenticated requests + GET /auth/me
  console.log('[Auth 4] Bearer token attached on GET /auth/me and GET /predictions');
  await withMockFetch(
    async (url, init) => {
      const headers = new Headers(init?.headers);
      assert.strictEqual(headers.get('Authorization'), 'Bearer jwt-admin-token');
      if (url.endsWith('/auth/me')) {
        return jsonResponse(200, {
          user_id: 42,
          email: 'admin@school.edu',
          role: 'admin',
          display_name: 'Admin User',
        });
      }
      return jsonResponse(200, { items: [], total: 0, limit: 20, offset: 0 });
    },
    async () => {
      saveSession({
        accessToken: 'jwt-admin-token',
        expiresAt: Date.now() + 3600000,
        role: 'admin',
        displayName: 'Admin User',
      });
      const client = new LearnGuardApiClient('http://api.test', 5000);
      const me = await client.getMe();
      assert.deepStrictEqual(me, {
        userId: 42,
        email: 'admin@school.edu',
        role: 'admin',
        displayName: 'Admin User',
      });
      const page = await client.listPredictions({});
      assert.strictEqual(page.total, 0);
    },
  );
  console.log('  ✓ Authorization: Bearer attached on authenticated requests');

  // 5. 401 on authenticated route clears session, stores notice, invokes onUnauthorized
  console.log('[Auth 5] 401 on authenticated route clears session and stores notice');
  await withMockFetch(
    async () =>
      jsonResponse(401, {
        detail: {
          code: 'TOKEN_EXPIRED',
          message: 'Token has expired',
        },
      }),
    async () => {
      saveSession({
        accessToken: 'expired-jwt',
        expiresAt: Date.now() + 3600000,
        role: 'advisor',
        displayName: 'Advisor User',
      });
      assert.notStrictEqual(readSession(), null);
      const client = new LearnGuardApiClient('http://api.test', 5000);
      await assert.rejects(
        () => client.listPredictions({}),
        (err: { code?: string; message?: string }) => {
          assert.strictEqual(err.code, 'TOKEN_EXPIRED');
          return true;
        },
      );
      assert.strictEqual(readSession(), null, 'Session must be cleared on 401');
      const notice = consumeAuthNotice();
      assert.strictEqual(notice, formatUnauthorizedMessage('TOKEN_EXPIRED'));
      assert.strictEqual(consumeAuthNotice(), null, 'Auth notice must be consumed once');
    },
  );
  console.log('  ✓ 401 clears session and records one-shot notice for /login');

  // 6. 403 FORBIDDEN does NOT clear session
  console.log('[Auth 6] 403 FORBIDDEN preserves session and surfaces FORBIDDEN code');
  await withMockFetch(
    async () =>
      jsonResponse(403, {
        detail: {
          code: 'FORBIDDEN',
          message: 'Admin role required',
        },
      }),
    async () => {
      saveSession({
        accessToken: 'advisor-jwt',
        expiresAt: Date.now() + 3600000,
        role: 'advisor',
        displayName: 'Advisor User',
      });
      const client = new LearnGuardApiClient('http://api.test', 5000);
      await assert.rejects(
        () => client.listAuditLogs(),
        (err: { code?: string; message?: string }) => {
          assert.strictEqual(err.code, 'FORBIDDEN');
          assert.strictEqual(err.message, 'Admin role required');
          return true;
        },
      );
      assert.notStrictEqual(readSession(), null, 'Session must remain intact on 403');
      clearSession();
    },
  );
  console.log('  ✓ 403 preserves session and returns FORBIDDEN error');

  // 7. VITE_USE_MOCK_AUTH decoupled from VITE_USE_MOCK (default false)
  console.log('[Auth 7] Mock auth disabled by default even when useMock=true');
  {
    const client = createApiClient({
      useMock: true,
      useMockAuth: false,
      backendUrl: undefined,
    });
    await assert.rejects(
      () =>
        client.login({
          email: 'advisor@learnguard.vn',
          password: 'advisor123',
        }),
      (err: { code?: string; message?: string }) => {
        assert.strictEqual(err.code, 'NETWORK_ERROR');
        return true;
      },
    );
  }
  console.log('  ✓ Mock accounts rejected when VITE_USE_MOCK_AUTH=false');

  // 8. When VITE_USE_MOCK_AUTH=true and backend returns 401 or 429, NEVER fall back to mock
  console.log('[Auth 8] No mock fallback on 401/429 even when VITE_USE_MOCK_AUTH=true');
  await withMockFetch(
    async () =>
      jsonResponse(401, {
        detail: { code: 'INVALID_CREDENTIALS', message: 'Invalid credentials' },
      }),
    async () => {
      const client = createApiClient({
        useMock: false,
        useMockAuth: true,
        backendUrl: 'http://api.test',
      });
      await assert.rejects(
        () =>
          client.login({
            email: 'advisor@learnguard.vn',
            password: 'advisor123',
          }),
        (err: { code?: string; message?: string }) => {
          assert.strictEqual(err.code, 'INVALID_CREDENTIALS');
          return true;
        },
      );
    },
  );
  await withMockFetch(
    async () =>
      jsonResponse(429, {
        detail: { code: 'TOO_MANY_ATTEMPTS', message: 'Rate limited' },
      }),
    async () => {
      const client = createApiClient({
        useMock: false,
        useMockAuth: true,
        backendUrl: 'http://api.test',
      });
      await assert.rejects(
        () =>
          client.login({
            email: 'admin@learnguard.vn',
            password: 'admin123',
          }),
        (err: { code?: string; message?: string }) => {
          assert.strictEqual(err.code, 'TOO_MANY_ATTEMPTS');
          return true;
        },
      );
    },
  );
  console.log('  ✓ 401/429 never fall back to mock login');

  // 9. When VITE_USE_MOCK_AUTH=true and backend is unreachable (network error), fallback works
  console.log('[Auth 9] Mock fallback works ONLY when backend unreachable AND VITE_USE_MOCK_AUTH=true');
  await withMockFetch(
    async () => {
      throw new TypeError('fetch failed');
    },
    async () => {
      const clientWithMockAuth = createApiClient({
        useMock: false,
        useMockAuth: true,
        backendUrl: 'http://api.test',
      });
      const session = await clientWithMockAuth.login({
        email: 'admin@learnguard.vn',
        password: 'admin123',
      });
      assert.strictEqual(session.role, 'admin');
      assert.strictEqual(session.accessToken, 'mock-token-admin');

      const clientWithoutMockAuth = createApiClient({
        useMock: false,
        useMockAuth: false,
        backendUrl: 'http://api.test',
      });
      await assert.rejects(
        () =>
          clientWithoutMockAuth.login({
            email: 'admin@learnguard.vn',
            password: 'admin123',
          }),
        (err: { code?: string; message?: string }) => {
          assert.strictEqual(err.code, 'NETWORK_ERROR');
          return true;
        },
      );
    },
  );
  console.log('  ✓ Unreachable backend falls back ONLY when VITE_USE_MOCK_AUTH=true');

  // 10. AuthService persists session in sessionStorage only (never localStorage)
  console.log('[Auth 10] AuthService uses sessionStorage, never localStorage');
  await withMockFetch(
    async () =>
      jsonResponse(200, {
        access_token: 'jwt-real-session',
        token_type: 'bearer',
        expires_in: 3600,
        role: 'admin',
        display_name: 'Admin Persisted',
      }),
    async () => {
      sessionStore.clear();
      localStore.clear();
      const client = createApiClient({
        useMock: false,
        useMockAuth: false,
        backendUrl: 'http://api.test',
      });
      const authService = new AuthService(client);
      await authService.login({
        email: 'admin@school.edu',
        password: 'strong-password-123',
      });
      assert.strictEqual(localStore.length, 0, 'Must not store token in localStorage');
      assert.strictEqual(authService.getCurrentSession()?.accessToken, 'jwt-real-session');
      assert.strictEqual(authService.getCurrentSession()?.role, 'admin');

      saveAuthNotice('Test notice');
      assert.strictEqual(consumeAuthNotice(), 'Test notice');

      authService.logout();
      assert.strictEqual(authService.getCurrentSession(), null);
    },
  );
  console.log('  ✓ Session persisted exclusively in sessionStorage');

  console.log('\n======================================================');
  console.log('ALL 10/10 AUTHENTICATION (FE-09) TESTS PASSED!');
  console.log('======================================================\n');
}
