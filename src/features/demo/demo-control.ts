import { readSession } from '../../utils/session';

export type LlmFault = 'off' | 'timeout' | 'invalid' | 'uncited';
export interface DemoState {
  enabled: boolean;
  llm_mode: LlmFault;
  api_outage: boolean;
  expires_at: string | null;
  remaining_seconds: number;
  revision: number;
  scope: string;
}
export interface DemoChange {
  llm_mode?: LlmFault;
  api_outage?: boolean;
  duration_seconds?: number;
}

export function demoBackendUrl(configured = (import.meta.env.VITE_BACKEND_API_URL ?? '').trim(), origin = window.location.origin): string {
  const url = new URL(configured || '/', origin);
  if (!['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) {
    throw new Error('Trang điều khiển chỉ kết nối backend local.');
  }
  return url.href.replace(/\/$/, '');
}

export async function requestDemoState(change?: DemoChange | 'reset'): Promise<DemoState> {
  const token = readSession()?.accessToken;
  if (!token) throw new Error('Hãy đăng nhập tài khoản quản trị ở tab điều khiển.');
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), 5000);
  try {
    const response = await fetch(`${demoBackendUrl()}/demo-control${change === 'reset' ? '/reset' : ''}`, {
      method: change ? 'POST' : 'GET',
      headers: { Authorization: `Bearer ${token}`, ...(change && change !== 'reset' ? { 'Content-Type': 'application/json' } : {}) },
      body: change && change !== 'reset' ? JSON.stringify(change) : undefined,
      signal: abort.signal,
      cache: 'no-store',
    });
    if (!response.ok) {
      if (response.status === 404)
        throw new Error('Backend chưa bật DEMO_CONTROL_ENABLED=true, hoặc yêu cầu không đến trực tiếp từ localhost.');
      if (response.status === 401) throw new Error('Phiên đã hết hạn. Đăng nhập lại bằng tài khoản quản trị.');
      if (response.status === 403) throw new Error('Chỉ tài khoản quản trị được điều khiển demo.');
      throw new Error(`Không cập nhật được trạng thái (HTTP ${response.status}).`);
    }
    return (await response.json()) as DemoState;
  } catch (cause) {
    if (cause instanceof TypeError || (cause instanceof Error && cause.name === 'AbortError')) {
      throw new Error('Không kết nối được backend. Kiểm tra server và địa chỉ API; nút khôi phục cần backend còn chạy.');
    }
    throw cause;
  } finally {
    clearTimeout(timer);
  }
}
