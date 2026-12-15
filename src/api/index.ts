import { LearnGuardApiClient } from './client';
import type { ILearnGuardApiClient } from './client';

export interface ApiClientConfig {
  useMock?: boolean;
  useMockAuth?: boolean;
  backendUrl?: string;
}

/** Mock modules are loaded only when an explicit mock flag is enabled. */
export function createApiClient(config?: ApiClientConfig): ILearnGuardApiClient {
  const useMock = config?.useMock ?? import.meta.env.VITE_USE_MOCK === 'true';
  const useMockAuth = config?.useMockAuth ?? import.meta.env.VITE_USE_MOCK_AUTH === 'true';
  const backendUrl = config && 'backendUrl' in config ? config.backendUrl : import.meta.env.VITE_BACKEND_API_URL;
  const trimmedUrl = typeof backendUrl === 'string' ? backendUrl.trim() : '';
  const real = new LearnGuardApiClient(trimmedUrl);
  let mockPromise: Promise<ILearnGuardApiClient> | undefined;
  const getMock = () => (mockPromise ??= import('../mocks/mock-client').then(({ MockApiClient }) => new MockApiClient()));
  const mock = new Proxy({} as ILearnGuardApiClient, {
    get(_target, property: keyof ILearnGuardApiClient) {
      return async (...args: unknown[]) => {
        const client = await getMock();
        const method = client[property] as (...values: unknown[]) => unknown;
        return method.apply(client, args);
      };
    },
  });
  const login: ILearnGuardApiClient['login'] = async (credentials) => {
    if (!trimmedUrl && useMockAuth) return mock.login(credentials);
    try {
      return await real.login(credentials);
    } catch (error) {
      if (useMockAuth && typeof error === 'object' && error !== null && 'code' in error && error.code === 'NETWORK_ERROR')
        return mock.login(credentials);
      throw error;
    }
  };
  const getMe: ILearnGuardApiClient['getMe'] = async () => {
    if (!trimmedUrl && useMockAuth) return mock.getMe();
    try {
      return await real.getMe();
    } catch (error) {
      if (useMockAuth && typeof error === 'object' && error !== null && 'code' in error && error.code === 'NETWORK_ERROR')
        return mock.getMe();
      throw error;
    }
  };
  const data = useMock ? mock : real;
  return new Proxy(data, {
    get(target, property: keyof ILearnGuardApiClient) {
      if (property === 'login') return login;
      if (property === 'getMe') return getMe;
      const method = target[property];
      return typeof method === 'function' ? method.bind(target) : method;
    },
  });
}

export const apiClient: ILearnGuardApiClient = createApiClient();
