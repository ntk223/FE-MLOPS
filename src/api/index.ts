import { LearnGuardApiClient } from './client';
import type { ILearnGuardApiClient } from './client';
import { MockApiClient } from '../mocks/mock-client';

export interface ApiClientConfig {
  /** Use mock data endpoints (default: import.meta.env.VITE_USE_MOCK !== 'false'). */
  useMock?: boolean;
  /**
   * Allow mock auth accounts (default: import.meta.env.VITE_USE_MOCK_AUTH === 'true',
   * i.e. false unless explicitly enabled). Decoupled from VITE_USE_MOCK.
   */
  useMockAuth?: boolean;
  /** Backend base URL (default: import.meta.env.VITE_BACKEND_API_URL). */
  backendUrl?: string;
}

const AUTH_ERROR_CODES = new Set([
  'AUTH_REQUIRED',
  'TOKEN_EXPIRED',
  'TOKEN_INVALID',
  'FORBIDDEN',
  'HTTP_401',
  'HTTP_403',
]);

function getErrorCode(error: unknown): string | null {
  if (typeof error !== 'object' || error === null) {
    return null;
  }
  const code = (error as Record<string, unknown>)['code'];
  return typeof code === 'string' ? code : null;
}

function isNetworkError(error: unknown): boolean {
  return getErrorCode(error) === 'NETWORK_ERROR';
}

function isAuthError(error: unknown): boolean {
  const code = getErrorCode(error);
  return code !== null && AUTH_ERROR_CODES.has(code);
}

/**
 * API implementation chooser (docs/API_CONTRACT.md):
 *
 * - Auth (`login`, `getMe`) is controlled by `VITE_USE_MOCK_AUTH` (default `false`),
 *   decoupled from `VITE_USE_MOCK`:
 *   - Real backend configured: always calls `POST /auth/login`; NEVER falls back
 *     to mock on 401/429 (only when backend is unreachable AND `VITE_USE_MOCK_AUTH=true`).
 *   - No backend URL configured: mock login works ONLY when `VITE_USE_MOCK_AUTH=true`.
 * - Data endpoints follow `VITE_USE_MOCK !== 'false'` (or missing backend URL).
 */
export function createApiClient(
  config?: ApiClientConfig,
): ILearnGuardApiClient {
  const useMock =
    config?.useMock !== undefined
      ? config.useMock
      : import.meta.env.VITE_USE_MOCK !== 'false';
  const useMockAuth =
    config?.useMockAuth !== undefined
      ? config.useMockAuth
      : import.meta.env.VITE_USE_MOCK_AUTH === 'true';
  const backendUrl =
    config && 'backendUrl' in config
      ? config.backendUrl
      : import.meta.env.VITE_BACKEND_API_URL;

  const trimmedBackendUrl =
    typeof backendUrl === 'string' ? backendUrl.trim() : '';
  const real =
    trimmedBackendUrl.length > 0
      ? new LearnGuardApiClient(trimmedBackendUrl)
      : null;
  const mock = new MockApiClient();

  const login: ILearnGuardApiClient['login'] = async (credentials) => {
    if (real !== null) {
      try {
        return await real.login(credentials);
      } catch (err) {
        if (useMockAuth && isNetworkError(err)) {
          return mock.login(credentials);
        }
        throw err;
      }
    }
    if (useMockAuth) {
      return mock.login(credentials);
    }
    throw {
      code: 'NETWORK_ERROR',
      message:
        'Không kết nối được backend. Kiểm tra VITE_BACKEND_API_URL và thử lại.',
    };
  };

  const getMe: ILearnGuardApiClient['getMe'] = async () => {
    if (real !== null) {
      try {
        return await real.getMe();
      } catch (err) {
        if (useMockAuth && isNetworkError(err)) {
          return mock.getMe();
        }
        throw err;
      }
    }
    if (useMockAuth) {
      return mock.getMe();
    }
    throw {
      code: 'NETWORK_ERROR',
      message:
        'Không kết nối được backend. Kiểm tra VITE_BACKEND_API_URL và thử lại.',
    };
  };

  if (useMock || real === null) {
    return {
      login,
      getMe,
      listPredictions: (filters) => mock.listPredictions(filters),
      getQueueStats: (filters) => mock.getQueueStats(filters),
      getPrediction: (ref) => mock.getPrediction(ref),
      listPredictionsForStudent: (studentKey) =>
        mock.listPredictionsForStudent(studentKey),
      generateBrief: (ref) => mock.generateBrief(ref),
      editBrief: (briefId, edits) => mock.editBrief(briefId, edits),
      saveBriefDecision: (briefId, decision) =>
        mock.saveBriefDecision(briefId, decision),
      listEvaluations: (limit) => mock.listEvaluations(limit),
      getEvaluation: (runId) => mock.getEvaluation(runId),
      triggerEvaluationRun: () => mock.triggerEvaluationRun(),
      getEvaluationRunStatus: () => mock.getEvaluationRunStatus(),
      listAuditLogs: (params) => mock.listAuditLogs(params),
      getStudentActivity: (ref) => mock.getStudentActivity(ref),
      getQuickPrompts: () => mock.getQuickPrompts(),
      createOrResumeChatSession: (params) =>
        mock.createOrResumeChatSession(params),
      getChatSession: (id) => mock.getChatSession(id),
      listChatMessages: (id, l, o) => mock.listChatMessages(id, l, o),
      sendChatMessage: (id, c) => mock.sendChatMessage(id, c),
      finalizeChatToBrief: (id, p) => mock.finalizeChatToBrief(id, p),
    };
  }

  return {
    login,
    getMe,
    listPredictions: (filters) => real.listPredictions(filters),
    getPrediction: (ref) => real.getPrediction(ref),
    listPredictionsForStudent: (studentKey) =>
      real.listPredictionsForStudent(studentKey),
    generateBrief: (ref) => real.generateBrief(ref),
    editBrief: (briefId, edits) => real.editBrief(briefId, edits),
    saveBriefDecision: (briefId, decision) =>
      real.saveBriefDecision(briefId, decision),
    listEvaluations: (limit) => real.listEvaluations(limit),
    getEvaluation: (runId) => real.getEvaluation(runId),
    triggerEvaluationRun: () => real.triggerEvaluationRun(),
    getEvaluationRunStatus: () => real.getEvaluationRunStatus(),
    listAuditLogs: (params) => real.listAuditLogs(params),
    getQueueStats: (filters) => real.getQueueStats(filters),
    getStudentActivity: (ref) => real.getStudentActivity(ref),
    getQuickPrompts: () =>
      real.getQuickPrompts().catch((err) => {
        if (isAuthError(err)) {
          throw err;
        }
        return mock.getQuickPrompts();
      }),
    createOrResumeChatSession: (params) =>
      real.createOrResumeChatSession(params).catch((err) => {
        if (isAuthError(err)) {
          throw err;
        }
        return mock.createOrResumeChatSession(params);
      }),
    getChatSession: (id) =>
      real.getChatSession(id).catch((err) => {
        if (isAuthError(err)) {
          throw err;
        }
        return mock.getChatSession(id);
      }),
    listChatMessages: (id, l, o) =>
      real.listChatMessages(id, l, o).catch((err) => {
        if (isAuthError(err)) {
          throw err;
        }
        return mock.listChatMessages(id, l, o);
      }),
    sendChatMessage: (id, c) =>
      real.sendChatMessage(id, c).catch((err) => {
        if (isAuthError(err)) {
          throw err;
        }
        return mock.sendChatMessage(id, c);
      }),
    finalizeChatToBrief: (id, p) =>
      real.finalizeChatToBrief(id, p).catch((err) => {
        if (isAuthError(err)) {
          throw err;
        }
        return mock.finalizeChatToBrief(id, p);
      }),
  };
}

/** Shared application-wide API client. */
export const apiClient: ILearnGuardApiClient = createApiClient();
