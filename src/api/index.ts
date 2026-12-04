import { LearnGuardApiClient } from './client';
import type { ILearnGuardApiClient } from './client';
import { MockApiClient } from '../mocks/mock-client';

/** Mock mode is explicit. Real requests always surface backend errors. */
export function createApiClient(): ILearnGuardApiClient {
  if (import.meta.env.VITE_USE_MOCK === 'true') return new MockApiClient();
  const backendUrl = import.meta.env.VITE_BACKEND_API_URL || 'http://127.0.0.1:8000';
  return new LearnGuardApiClient(backendUrl);
}
export const apiClient: ILearnGuardApiClient = createApiClient();
