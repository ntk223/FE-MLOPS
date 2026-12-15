/** Logic behind SCR-04 (assessment), SCR-04b (deferral) and SCR-04c (manual flag). */
import { workApi } from './work-api';
import type { Assessment, Deferral, Ref } from './work-api';
import { displayLevel, isForbidden } from './work';

export const DISAGREE_REASONS: Record<string, string> = {
  not_at_risk: 'SV không gặp nguy cơ',
  valid_circumstance: 'Có hoàn cảnh chính đáng',
  data_incomplete: 'Dữ liệu chưa đầy đủ',
  already_supported: 'Đã được hỗ trợ ở nơi khác',
  other: 'Khác',
};
export const DEFER_REASONS: Record<string, string> = {
  overloaded: 'Đang quá tải',
  already_supported: 'Đã được hỗ trợ',
  not_needed: 'Không cần liên hệ',
};
export const NO_ACCESS = 'Bạn không có quyền xem nội dung này.';

export interface ActionError {
  message: string;
  forbidden: boolean;
}

export function errorCode(error: unknown): string {
  return typeof error === 'object' && error !== null && 'code' in error ? String((error as { code: unknown }).code) : '';
}

const CODE_MESSAGES: Record<string, string> = {
  STUDENT_ALREADY_FLAGGED: 'Mô hình đã đưa sinh viên này vào danh sách.',
  MANUAL_FLAG_EXISTS: 'Bạn đã thêm sinh viên này.',
  PREDICTION_NOT_FOUND: 'Không tìm thấy dự đoán của sinh viên.',
};

/** Never shows a server's English text: known codes and 403 are translated, the rest use the fallback. */
export function actionError(error: unknown, fallback: string): ActionError {
  if (isForbidden(error)) return { message: NO_ACCESS, forbidden: true };
  return { message: CODE_MESSAGES[errorCode(error)] ?? fallback, forbidden: false };
}

/** Body of a disagreement, or null while it is incomplete. */
export function disagreeInput(reason: string, note: string): { verdict: 'disagree'; reason_code: string; reason?: string } | null {
  if (!(reason in DISAGREE_REASONS)) return null;
  if (reason !== 'other') return { verdict: 'disagree', reason_code: reason };
  const text = note.trim();
  return text && text.length <= 2000 ? { verdict: 'disagree', reason_code: reason, reason: text } : null;
}

export type ManualResult = { state: 'done' } | { state: 'half' } | { state: 'error'; error: unknown };

/** Flag first, then the planned case. `flagged` retries only the case after a half failure. */
export async function submitManualFlag(student: Ref, date: string, flagged: boolean): Promise<ManualResult> {
  if (!flagged) {
    try {
      await workApi.flag(student);
    } catch (error) {
      return { state: 'error', error };
    }
  }
  try {
    await workApi.save(student, { channel: 'other', status: 'planned', note: '', outcome: '', follow_up_date: date, source: 'manual' });
  } catch {
    return { state: 'half' };
  }
  return { state: 'done' };
}

/** The server refuses a manual flag when the score reaches the threshold, i.e. level "Cao". */
export function modelFlagged(student: {
  status: string;
  risk_level?: string | null;
  risk_score?: number | null;
  threshold?: number | null;
}): boolean {
  return displayLevel(student.status, student.risk_level, student.risk_score ?? null, student.threshold ?? null) === 'Cao';
}

/** dd/MM in Vietnam time. */
export function shortDate(value: string): string {
  const day =
    value.length === 10
      ? value
      : new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' }).format(
          new Date(value),
        );
  return `${day.slice(8, 10)}/${day.slice(5, 7)}`;
}

export interface HistoryLine {
  key: string;
  at: string;
  text: string;
  by: string;
}

export function feedbackHistory(assessments: Assessment[], deferrals: Deferral[]): HistoryLine[] {
  const lines: HistoryLine[] = [
    ...assessments.map((a) => ({
      key: `a${a.assessment_id}`,
      at: a.created_at,
      by: a.advisor_name,
      text:
        a.verdict === 'agree'
          ? 'Đánh giá: đồng ý'
          : `Đánh giá: không đồng ý${a.reason_code ? ` (${DISAGREE_REASONS[a.reason_code] ?? a.reason_code})` : ''}${a.reason ? ` · ${a.reason}` : ''}`,
    })),
    ...deferrals.map((d) => ({
      key: `d${d.deferral_id}`,
      at: d.created_at,
      by: d.advisor_name,
      text: `Chưa xử lý: ${(DEFER_REASONS[d.reason_code] ?? d.reason_code).toLowerCase()}`,
    })),
  ];
  return lines.sort((x, y) => Date.parse(y.at) - Date.parse(x.at));
}
