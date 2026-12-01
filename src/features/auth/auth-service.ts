import type { AdvisorSession } from '../../contracts/api';
import type { ILearnGuardApiClient, LoginCredentials } from '../../api/client';
import { clearSession, readSession, saveSession } from '../../utils/session';

/**
 * Authentication service: delegates login to the API client and persists
 * the resulting advisor session via the shared session utilities.
 */
export class AuthService {
  constructor(private readonly api: ILearnGuardApiClient) {}

  login(credentials: LoginCredentials): Promise<AdvisorSession> {
    return this.api.login(credentials).then((session) => {
      saveSession(session);
      return session;
    });
  }

  async restoreSession(): Promise<void> {
    const session = readSession();
    if (!session) return;
    try {
      const user = await this.api.getMe();
      if (readSession()?.accessToken === session.accessToken) {
        saveSession({ ...session, role: user.role, displayName: user.displayName });
      }
    } catch (error) {
      clearSession();
      throw error;
    }
  }

  logout(): void {
    clearSession();
  }

  getCurrentSession(): AdvisorSession | null {
    return readSession();
  }
}
