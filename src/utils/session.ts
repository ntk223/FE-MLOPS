import type { AdvisorSession } from '../contracts/api';

const SESSION_KEY = 'learnguard_session';
const AUTH_NOTICE_KEY = 'learnguard_auth_notice';

function getSessionStorage(): Storage | null {
  return typeof sessionStorage !== 'undefined' ? sessionStorage : null;
}

function isAdvisorSession(value: unknown): value is AdvisorSession {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const record = value as Record<string, unknown>;
  return (
    typeof record.accessToken === 'string' &&
    record.accessToken.length > 0 &&
    typeof record.expiresAt === 'number' &&
    Number.isFinite(record.expiresAt) &&
    record.expiresAt > Date.now() &&
    (record.role === 'advisor' || record.role === 'admin' || record.role === 'manager') &&
    typeof record.displayName === 'string'
  );
}

export function readSession(): AdvisorSession | null {
  const storage = getSessionStorage();
  const raw = storage?.getItem(SESSION_KEY);
  if (!raw) {
    return null;
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isAdvisorSession(parsed) || (parsed.expiresAt !== undefined && parsed.expiresAt <= Date.now())) {
      clearSession();
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function saveSession(session: AdvisorSession): void {
  getSessionStorage()?.setItem(SESSION_KEY, JSON.stringify(session));
}

export function clearSession(): void {
  getSessionStorage()?.removeItem(SESSION_KEY);
}

export function saveAuthNotice(message: string): void {
  if (message.trim().length === 0) {
    return;
  }
  getSessionStorage()?.setItem(AUTH_NOTICE_KEY, message);
}

export function consumeAuthNotice(): string | null {
  const storage = getSessionStorage();
  if (!storage) {
    return null;
  }
  const notice = storage.getItem(AUTH_NOTICE_KEY);
  if (notice !== null) {
    storage.removeItem(AUTH_NOTICE_KEY);
  }
  return notice;
}
