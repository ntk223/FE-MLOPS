/** GET /admin/stream and the commands an admin can send to the data stream. */
export interface StreamDay {
  sim_day: number;
  sim_week: number;
  events: number;
  clicks: number;
  active_students: number;
  updated_at: string | null;
}
export interface StreamRun {
  cutoff_day: number;
  sim_week: number;
  status: 'ok' | 'quarantined' | 'failed';
  scored: number;
  risk_up: number;
  risk_down: number;
  drift_decision: string | null;
  max_psi: number | null;
  finished_at: string | null;
}
export type StreamAction = 'next_week' | 'rescore' | 'restore';
export interface StreamCommand {
  id: number | string;
  action: string;
  status: string;
  requested_at: string | null;
  finished_at: string | null;
  message: string | null;
}
export interface StreamState {
  service_online: boolean;
  current_day: number | null;
  days: StreamDay[];
  runs: StreamRun[];
  commands: StreamCommand[];
}

export const STREAM_POLL_MS = 3_000;

export const ACTION_LABELS: Record<StreamAction, string> = {
  next_week: 'Stream tuần tiếp theo',
  rescore: 'Chấm điểm lại',
  restore: 'Khôi phục về tuần 4',
};
const COMMAND_STATUS: Record<string, string> = {
  pending: 'Đang chờ',
  running: 'Đang chạy',
  done: 'Hoàn tất',
  succeeded: 'Hoàn tất',
  failed: 'Thất bại',
};
const RUN_STATUS: Record<StreamRun['status'], string> = { ok: 'Thành công', quarantined: 'Bị cách ly', failed: 'Thất bại' };
const DRIFT: Record<string, string> = {
  NO_DRIFT: 'Không lệch dữ liệu',
  WARN_MONITOR: 'Cần theo dõi',
  DRIFT_RETRAIN_RECOMMENDED: 'Lệch dữ liệu, nên huấn luyện lại',
  DATA_QUALITY_OR_SEMANTIC_FAILURE: 'Lỗi chất lượng dữ liệu',
};

export const actionLabel = (action: string): string => ACTION_LABELS[action as StreamAction] ?? action;
export const commandStatusLabel = (status: string): string => COMMAND_STATUS[status] ?? status;
export const runStatusLabel = (status: StreamRun['status']): string => RUN_STATUS[status] ?? status;
export const driftLabel = (decision: string | null): string => (decision ? (DRIFT[decision.toUpperCase()] ?? decision) : '—');

export const activeCommand = (state: StreamState): StreamCommand | undefined =>
  state.commands.find((c) => c.status === 'pending' || c.status === 'running');

export function commandError(error: unknown): string {
  const { status, message } = (error ?? {}) as { status?: number; message?: string };
  if (status === 409) return 'Chưa gửi được lệnh: đang có lệnh khác chạy hoặc dịch vụ chưa sẵn sàng.';
  return `Không gửi được lệnh. ${message ?? ''}`.trim();
}
