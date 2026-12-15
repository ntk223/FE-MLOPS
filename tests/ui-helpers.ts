/** Shared helpers for the static-markup UI suites. */
import { createElement } from 'react';
import type { ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { StaticRouter } from 'react-router-dom/server';
import { AppRoutes } from '../src/App';
import { clearSession, saveSession } from '../src/utils/session';
import type { UserRole } from '../src/contracts/api';

export const noop = (): void => undefined;

export function html(element: ReactElement): string {
  return renderToStaticMarkup(createElement(StaticRouter, { location: '/' }, element));
}

/** Installs a Map-backed sessionStorage when the runtime has none; returns a function that removes it again. */
function installFakeSessionStorage(): () => void {
  if (typeof sessionStorage !== 'undefined') return noop;
  const values = new Map<string, string>();
  const original = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage');
  Object.defineProperty(globalThis, 'sessionStorage', {
    configurable: true,
    value: {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => void values.set(key, value),
      removeItem: (key: string) => void values.delete(key),
    },
  });
  return () => {
    if (original) Object.defineProperty(globalThis, 'sessionStorage', original);
    else Reflect.deleteProperty(globalThis, 'sessionStorage');
  };
}

export function route(path: string, role: UserRole): string {
  const restoreStorage = installFakeSessionStorage();
  try {
    saveSession({ accessToken: 't', expiresAt: Date.now() + 60_000, role, displayName: 'Người dùng thử' });
    return renderToStaticMarkup(createElement(StaticRouter, { location: path }, createElement(AppRoutes)));
  } finally {
    clearSession();
    restoreStorage();
  }
}

/** The opening tag of the <button> whose text is exactly `label`. */
export function button(markup: string, label: string): string {
  const match = markup.match(new RegExp(`<button([^>]*)>${label}</button>`));
  if (!match) throw new Error(`no button "${label}" in ${markup}`);
  return match[1];
}

export interface Sent {
  url: string;
  method: string;
  body: unknown;
}

/** Runs `test` with a fake sessionStorage and a recording fetch, then restores both. */
export async function withBrowser(test: (reply: (handler: (sent: Sent) => [number, unknown]) => Sent[]) => Promise<void>): Promise<void> {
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
  try {
    await test((handler) => {
      const log: Sent[] = [];
      globalThis.fetch = (async (input: unknown, init?: RequestInit) => {
        const sent = { url: String(input), method: init?.method ?? 'GET', body: init?.body ? JSON.parse(String(init.body)) : undefined };
        log.push(sent);
        const [status, body] = handler(sent);
        return new Response(JSON.stringify(body), { status });
      }) as typeof fetch;
      return log;
    });
  } finally {
    clearSession();
    globalThis.fetch = originalFetch;
    if (originalStorage) Object.defineProperty(globalThis, 'sessionStorage', originalStorage);
    else Reflect.deleteProperty(globalThis, 'sessionStorage');
  }
}
