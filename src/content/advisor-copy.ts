import type { PredictionSignal, PredictionStatus } from '../contracts/api';

export type RiskLevel = 'cao' | 'trung_binh' | 'thap';
export interface FeatureCopy { label: string; explanation: string }

export const FEATURE_COPY: Readonly<Record<string, FeatureCopy>> = {
  avg_score_submitted: { label: 'Điểm trung bình các bài đã nộp', explanation: 'Điểm trung bình trên thang 100 của các bài đã nộp.' },
  n_clicks_before_cutoff: { label: 'Lượt tương tác học tập', explanation: 'Tổng số lượt tương tác với nội dung học tập.' },
  click_trend_w3_w4: { label: 'Thay đổi lượt tương tác', explanation: 'Chênh lệch lượt tương tác giữa tuần 3–4 và tuần 1–2.' },
  n_submitted_before_cutoff: { label: 'Số bài đã nộp', explanation: 'Số bài đánh giá sinh viên đã nộp.' },
  num_of_prev_attempts: { label: 'Số lần học trước đây', explanation: 'Số lần sinh viên đã học học phần này trước đây.' },
  studied_credits: { label: 'Số tín chỉ đăng ký', explanation: 'Tổng số tín chỉ sinh viên đang đăng ký.' },
  missingindicator_avg_score_submitted: { label: 'Thiếu điểm bài đã nộp', explanation: 'Cho biết điểm trung bình bài đã nộp có sẵn hay không.' },
  highest_education: { label: 'Trình độ học vấn', explanation: 'Trình độ học vấn đã khai báo của sinh viên.' },
  imd_band: { label: 'Nhóm điều kiện khu vực', explanation: 'Nhóm chỉ số điều kiện kinh tế xã hội của khu vực.' },
  age_band: { label: 'Nhóm tuổi', explanation: 'Nhóm tuổi đã khai báo của sinh viên.' },
  gender: { label: 'Giới tính', explanation: 'Giới tính đã khai báo của sinh viên.' },
  region: { label: 'Khu vực', explanation: 'Khu vực sinh viên đã khai báo.' },
  disability: { label: 'Tình trạng khuyết tật', explanation: 'Thông tin khuyết tật đã khai báo.' },
};

export const FORBIDDEN_UI_TERMS = ['giả danh', 'ẩn danh', 'pseudonym', 'shap', 'cutoff', 'vle', 'uncertainty', 'student key', 'train-background'] as const;
export function findForbiddenUiTerms(text: string): string[] {
  const normalized = text.toLocaleLowerCase('vi-VN');
  return FORBIDDEN_UI_TERMS.filter((term) => normalized.includes(term));
}

export function featureLabel(id: string): FeatureCopy {
  const name = id.split('__').pop() ?? '';
  if (name.startsWith('module_presentation_')) {
    const course = name.slice('module_presentation_'.length).replace(/_/g, ' ');
    return { label: `Học phần và khóa ${course}`, explanation: 'Học phần và khóa học của sinh viên.' };
  }
  if (FEATURE_COPY[name]) return FEATURE_COPY[name];
  // Unknown identifiers may contain technical words or arbitrary input; avoid exposing them.
  return { label: 'Chỉ số học tập khác', explanation: 'Thông tin bổ sung trong hồ sơ học tập.' };
}

/** Scores at or above the supplied threshold are high; half the threshold starts the middle band. */
export interface RiskBandInfo { level: RiskLevel; label: string; tone: 'danger' | 'warning' | 'success'; sentence: string }
/** Returns null when the score or threshold is missing or out of range (e.g. insufficient_data), so a page can simply omit the band. */
export function riskBand(riskScore: number | null | undefined, threshold: number | null | undefined): RiskBandInfo | null {
  if (riskScore == null || threshold == null || !Number.isFinite(riskScore) || !Number.isFinite(threshold) || riskScore < 0 || riskScore > 1 || threshold <= 0 || threshold > 1) return null;
  if (riskScore >= threshold) return { level: 'cao', label: 'Nguy cơ cao', tone: 'danger', sentence: 'Sinh viên có nguy cơ cao và cần được ưu tiên hỗ trợ.' };
  if (riskScore >= threshold / 2) return { level: 'trung_binh', label: 'Nguy cơ trung bình', tone: 'warning', sentence: 'Sinh viên cần được theo dõi thêm.' };
  return { level: 'thap', label: 'Nguy cơ thấp', tone: 'success', sentence: 'Sinh viên có nguy cơ thấp; tiếp tục theo dõi.' };
}

/** These display bands are guidance, not a model-calibrated probability. */
export function confidenceLabel(uncertainty: number | null | undefined): 'Cao' | 'Trung bình' | 'Thấp' | null {
  if (uncertainty == null || !Number.isFinite(uncertainty) || uncertainty < 0 || uncertainty > 1) return null;
  return uncertainty < 0.3 ? 'Cao' : uncertainty < 0.6 ? 'Trung bình' : 'Thấp';
}
export function nextStepFor(status: PredictionStatus, band: RiskLevel): string {
  if (status === 'manual_review') return 'Xem xét hồ sơ thủ công trước khi quyết định hỗ trợ.';
  if (status === 'insufficient_data') return 'Chưa đủ dữ liệu; kiểm tra lại khi có thêm thông tin.';
  if (status === 'no_prediction') return 'Chưa có dự đoán; kiểm tra lại sau.';
  if (band === 'cao') return 'Liên hệ sinh viên trong tuần này để trao đổi và đề xuất hỗ trợ.';
  if (band === 'trung_binh') return 'Xem các tín hiệu và theo dõi tiến độ học tập.';
  return 'Tiếp tục theo dõi tiến độ học tập.';
}
export function signalSentence(feature: string, direction: PredictionSignal['direction'], value: number | string | null): string {
  const shown = value === null ? 'Chưa có dữ liệu' : typeof value === 'number' ? value.toLocaleString('vi-VN') : value;
  return `${featureLabel(feature).label}: ${shown} — đang ${direction === 'increases_risk' ? 'làm nguy cơ cao hơn' : 'làm nguy cơ thấp hơn'}.`;
}
export function studentIdLabel(studentKey: string): string { return `Mã sinh viên ${studentKey}`; }
export function moduleLabel(code: string, presentation: string): string { return `Học phần ${code} · Khóa ${presentation}`; }
export function formatPercent(value: number | null): string { return value === null || !Number.isFinite(value) ? '—' : new Intl.NumberFormat('vi-VN', { style: 'percent', maximumFractionDigits: 0 }).format(value); }
export function formatDateTime(value: string | null): string {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short' }).format(date);
}
