/** Advisor work board: API, types and the rules the screen needs. Contract: board-contract.md (design 06-work-queue-design). */
import { LearnGuardApiClient } from '../../api/client';
import type { PersonModule } from './work-api';
import type { SuppressedReasons } from '../reports/api';

const client = new LearnGuardApiClient((import.meta.env.VITE_BACKEND_API_URL ?? '').trim());

export type Column = 'today' | 'week' | 'backlog' | 'snoozed' | 'done';
export type DismissReason = 'already_contacted' | 'not_enrolled' | 'not_a_concern' | 'other';
export type BoardLabel = 'worsened' | 'recovered' | 'stale';

/** Open-alert state after a weekly re-score; absent while only baseline data exists. */
export type AlertState = 'escalated' | 'new' | 'carried' | 'below_threshold';

export interface BoardItem {
  id: number;
  person_key: string;
  column: Column;
  priority: 'P1' | 'P2' | null;
  source: 'system' | 'advisor';
  reasons: { code: string; label: string }[];
  pinned: boolean;
  position: number;
  snoozed_until: string | null;
  dismiss_reason: DismissReason | null;
  done_kind: 'contacted' | 'closed' | 'dismissed' | 'recovered' | null;
  labels: BoardLabel[];
  age_days: number;
  note: string | null;
  modules: PersonModule[];
  alert_state?: AlertState | null;
  weeks_open?: number | null;
}
export interface Board {
  today: string;
  demo_clock: boolean;
  course_day: number;
  columns: Record<Column, BoardItem[]>;
  totals: Record<Column, number>;
}
export interface ItemPatch {
  column?: Column;
  position?: number;
  pinned?: boolean;
  snoozed_until?: string;
  dismiss_reason?: DismissReason;
  dismiss_note?: string;
}
export interface BulkBody {
  ids: number[];
  action: 'move' | 'snooze' | 'dismiss';
  column?: Column;
  snoozed_until?: string;
  dismiss_reason?: DismissReason;
  dismiss_note?: string;
}
export interface DemoClock {
  enabled: boolean;
  today: string;
  course_day: number;
}
export interface BoardMetrics {
  new_7d: number | null;
  handled_7d: number | null;
  open_backlog: number | null;
  median_days_to_first_contact: number | null;
  dismissed_by_reason: Record<string, number | null>;
  suppressed_reasons?: SuppressedReasons;
  code_presentation?: string | null;
}

export const boardApi = {
  board: () => client.request<Board>('/me/board'),
  patch: (id: number, body: ItemPatch) => client.request<BoardItem>(`/me/board/items/${id}`, { method: 'PATCH', body }),
  add: (body: { person_key: string; column?: 'today' | 'week' | 'backlog'; note?: string }) =>
    client.request<BoardItem>('/me/board/items', { method: 'POST', body }),
  bulk: (body: BulkBody) => client.request<{ updated: number }>('/me/board/bulk', { method: 'POST', body }),
  exportCsv: () => client.request<Blob>('/me/board/export.csv', { blob: true }),
  demoClock: () => client.request<DemoClock>('/admin/demo-clock'),
  advance: (days: number) => client.request<DemoClock>('/admin/demo-clock/advance', { method: 'POST', body: { days } }),
  /** `presentation` is for admins; a manager always gets the current term. */
  metrics: (presentation = '') =>
    client.request<BoardMetrics>(`/manager/board-metrics${presentation ? `?presentation=${encodeURIComponent(presentation)}` : ''}`),
};

export const COLUMNS: { id: Column; title: string; hint: string }[] = [
  { id: 'today', title: 'Hôm nay', hint: 'Tối đa 8 sinh viên hệ thống gợi ý' },
  { id: 'week', title: 'Tuần này', hint: 'Làm trong tuần' },
  { id: 'backlog', title: 'Backlog', hint: 'Chưa xếp lịch' },
  { id: 'snoozed', title: 'Đã hoãn', hint: 'Tự quay lại khi đến ngày' },
  { id: 'done', title: 'Xong', hint: '14 ngày gần nhất' },
];
export const columnTitle = (id: Column): string => COLUMNS.find((c) => c.id === id)?.title ?? id;

export const LABEL_TEXT: Record<BoardLabel, string> = { worsened: 'Xấu đi', recovered: 'Đã học lại', stale: 'Tồn lâu' };
export const ALERT_TEXT: Record<AlertState, string> = {
  escalated: 'Tăng mức',
  new: 'Mới',
  carried: 'Tồn từ tuần trước',
  below_threshold: 'Dưới ngưỡng tuần này',
};
/** The card badge; a carried case says for how many weeks it has been open. */
export const alertText = (state: AlertState, weeks?: number | null): string =>
  state === 'carried' && weeks ? `Tồn ${weeks} tuần` : ALERT_TEXT[state];
/** Open items per state, in the order advisors should work them; states with none are left out. */
export function alertCounts(board: Board): [AlertState, number][] {
  const open = Object.values(board.columns)
    .flat()
    .filter((item) => item.column !== 'done');
  return (Object.keys(ALERT_TEXT) as AlertState[])
    .map((state): [AlertState, number] => [state, open.filter((item) => item.alert_state === state).length])
    .filter(([, count]) => count > 0);
}
export const DONE_TEXT: Record<string, string> = {
  contacted: 'Đã liên hệ',
  closed: 'Đã đóng ca',
  dismissed: 'Đã bỏ qua',
  recovered: 'Đã học lại',
};
export const DISMISS_REASONS: Record<DismissReason, string> = {
  already_contacted: 'Đã liên hệ rồi',
  not_enrolled: 'Không còn học',
  not_a_concern: 'Không đáng lo',
  other: 'Lý do khác',
};

/** Columns an item can be moved to by hand. "Đã hoãn" and "Xong" need a date or a reason, so they open a dialog. */
export const MOVE_TARGETS: Column[] = ['today', 'week', 'backlog', 'snoozed', 'done'];
export const moveTargets = (from: Column): Column[] => (from === 'done' ? [] : MOVE_TARGETS.filter((c) => c !== from));

export type SnoozePreset = 'day' | 'three' | 'nextWeek' | 'custom';
export const SNOOZE_TEXT: Record<SnoozePreset, string> = { day: '1 ngày', three: '3 ngày', nextWeek: 'Tuần sau', custom: 'Chọn ngày' };

/** Adds days to a YYYY-MM-DD date without time zones. */
export function addDays(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}
/** Next Monday after `date`. */
export function nextMonday(date: string): string {
  const [y, m, d] = date.split('-').map(Number);
  const weekday = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return addDays(date, (8 - weekday) % 7 || 7);
}
/** The wake-up date of a preset, or null for "custom" (the user picks it). */
export function snoozeDate(preset: SnoozePreset, today: string): string | null {
  if (preset === 'day') return addDays(today, 1);
  if (preset === 'three') return addDays(today, 3);
  if (preset === 'nextWeek') return nextMonday(today);
  return null;
}
/** A custom date has to be in the future. */
export const validSnooze = (date: string, today: string): boolean => /^\d{4}-\d{2}-\d{2}$/.test(date) && date > today;

export type DismissCheck = { ok: true; reason: DismissReason; note?: string } | { ok: false; message: string };
export function checkDismiss(reason: string, note: string): DismissCheck {
  if (!(reason in DISMISS_REASONS)) return { ok: false, message: 'Chọn một lý do.' };
  const text = note.trim();
  if (reason !== 'other') return { ok: true, reason: reason as DismissReason };
  if (!text) return { ok: false, message: 'Ghi lý do khi chọn "Lý do khác".' };
  return { ok: true, reason: 'other', note: text.slice(0, 500) };
}

export interface BoardFilter {
  module: string;
  reason: string;
  age: '' | '7' | '14';
}
export const NO_FILTER: BoardFilter = { module: '', reason: '', age: '' };
export function filterItems(items: BoardItem[], f: BoardFilter): BoardItem[] {
  return items.filter(
    (item) =>
      (!f.module || item.modules.some((m) => m.code_module === f.module)) &&
      (!f.reason || item.reasons.some((r) => r.code === f.reason)) &&
      (!f.age || item.age_days >= Number(f.age)),
  );
}
export const moduleOptions = (items: BoardItem[]): string[] =>
  [...new Set(items.flatMap((i) => i.modules.map((m) => m.code_module)))].sort();
export function reasonOptions(items: BoardItem[]): { code: string; label: string }[] {
  const seen = new Map<string, string>();
  for (const item of items) for (const r of item.reasons) if (!seen.has(r.code)) seen.set(r.code, r.label);
  return [...seen].map(([code, label]) => ({ code, label }));
}

/** The first module of a person is the one a status update is saved for. */
export const mainModule = (item: BoardItem): PersonModule | undefined => item.modules.find((m) => m.flagged) ?? item.modules[0];

/** Pinned first, then the server order. */
export const sortItems = (items: BoardItem[]): BoardItem[] =>
  [...items].sort((a, b) => Number(b.pinned) - Number(a.pinned) || a.position - b.position || a.id - b.id);

/** Moves one item in a local copy of the board, so the card jumps at once and is restored if the server refuses. */
export function moveLocal(board: Board, id: number, to: Column, extra: Partial<BoardItem> = {}): Board {
  const from = (Object.keys(board.columns) as Column[]).find((c) => board.columns[c].some((i) => i.id === id));
  if (!from) return board;
  const item = board.columns[from].find((i) => i.id === id) as BoardItem;
  const columns = { ...board.columns, [from]: board.columns[from].filter((i) => i.id !== id) };
  columns[to] = [...(from === to ? columns[to] : board.columns[to]), { ...item, ...extra, column: to }];
  const totals = { ...board.totals, [from]: columns[from].length };
  totals[to] = columns[to].length;
  return { ...board, columns, totals };
}

/** The client keeps no HTTP status: a reply without its own code arrives as HTTP_<status>. */
const STATUS_MESSAGES: Record<string, string> = {
  HTTP_409: 'Sinh viên này đã có trên bảng.',
  OPEN_ITEM_EXISTS: 'Sinh viên này đã có trên bảng.',
  HTTP_403: 'Bạn không có quyền thực hiện thao tác này.',
  FORBIDDEN: 'Bạn không có quyền thực hiện thao tác này.',
  HTTP_404: 'Không tìm thấy sinh viên hoặc sinh viên không thuộc danh sách của bạn.',
  NOT_FOUND: 'Không tìm thấy sinh viên hoặc sinh viên không thuộc danh sách của bạn.',
};
/** Never shows a server's English text: known codes are translated, the rest use the fallback. */
export function boardError(error: unknown, fallback: string, operation?: 'add' | 'snooze'): string {
  const code = typeof error === 'object' && error !== null && 'code' in error ? String((error as { code: unknown }).code) : '';
  const status =
    typeof error === 'object' && error !== null && 'status' in error ? `HTTP_${String((error as { status: unknown }).status)}` : '';
  if (operation === 'add' && (code === 'HTTP_403' || code === 'FORBIDDEN' || status === 'HTTP_403'))
    return 'Không tìm thấy sinh viên hoặc sinh viên không thuộc danh sách của bạn.';
  if (code === 'HTTP_422' || status === 'HTTP_422') {
    if (operation === 'add') return 'Mã sinh viên gồm 16 ký tự';
    if (operation === 'snooze') return 'Ngày hoãn tối đa 1 năm';
  }
  return STATUS_MESSAGES[code] ?? STATUS_MESSAGES[status] ?? fallback;
}
