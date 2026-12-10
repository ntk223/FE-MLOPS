/**
 * Presentation rules for the backend AI failure controls (BE
 * docs/ai-failure-handling.md). LLM failures are NOT HTTP errors: briefs come
 * back 200 with `fallback_review` and name the reason in `limitations`; chat
 * replies only carry fixed server texts. Matching is on those texts, so an
 * unknown or edited text falls back to a generic "needs review" wording.
 */
import type { AdvisorBrief } from '../../contracts/api';

export const PROMPT_INJECTION_CODE = 'PROMPT_INJECTION_REFUSED';
export const REQUEST_TIMEOUT_CODE = 'REQUEST_TIMEOUT';

export const PROMPT_INJECTION_MESSAGE =
  'Nội dung bị từ chối vì có dấu hiệu chèn lệnh vào trợ lý AI (prompt injection) ' +
  `và không được lưu. Hãy diễn đạt lại rồi gửi lại. (${PROMPT_INJECTION_CODE})`;

export const REQUEST_TIMEOUT_MESSAGE =
  'Hết thời gian chờ phản hồi (timeout). Máy chủ có thể vẫn đang xử lý; ' +
  'hãy kiểm tra lại trước khi gửi lại.';

function stringField(value: unknown, key: string): string | null {
  if (typeof value !== 'object' || value === null) {
    return null;
  }
  const field = (value as Record<string, unknown>)[key];
  return typeof field === 'string' && field.length > 0 ? field : null;
}

export function isPromptInjectionRefusal(cause: unknown): boolean {
  return stringField(cause, 'code') === PROMPT_INJECTION_CODE;
}

/** The API client throws plain `{code, message}` objects, not `Error`s. */
export function describeAiError(cause: unknown, fallback: string): string {
  const code = stringField(cause, 'code');
  if (code === PROMPT_INJECTION_CODE) {
    return PROMPT_INJECTION_MESSAGE;
  }
  if (code === REQUEST_TIMEOUT_CODE) {
    return `${fallback} ${REQUEST_TIMEOUT_MESSAGE}`;
  }
  const message = stringField(cause, 'message');
  return message === null ? fallback : `${fallback} Chi tiết: ${message}`;
}

export interface ReviewNotice {
  title: string;
  details: string[];
}

const NOT_A_VERDICT = 'Đây không phải là phán quyết của mô hình — cố vấn cần tự xem xét.';

const NO_INFERENCE = 'Nội dung được sinh theo mẫu, không có suy luận từ mô hình.';

function llmUnavailableDetail(errorType: string): string {
  return /timeout/i.test(errorType)
    ? `Mô hình AI quá thời gian chờ (LLM timeout: ${errorType}).`
    : `Mô hình AI không khả dụng (lỗi: ${errorType}).`;
}

function fallbackCause(brief: AdvisorBrief): string {
  for (const limitation of brief.limitations) {
    const failed = /\(lý do: ([a-z_]+)(?: \(([^()]*)\))?\)/.exec(limitation);
    if (failed !== null) {
      const [, reason, errorType] = failed;
      if (reason === 'llm_error') {
        return `${llmUnavailableDetail(errorType ?? 'không rõ')} ${NO_INFERENCE}`;
      }
      if (reason === 'llm_not_configured') {
        return `Mô hình AI chưa được cấu hình nên không khả dụng. ${NO_INFERENCE}`;
      }
      if (reason === 'llm_response_not_parseable') {
        return `Phản hồi của mô hình AI không hợp lệ nên đã bị loại bỏ. ${NO_INFERENCE}`;
      }
      if (reason === 'manual_review') {
        return 'Mô hình chưa đủ chắc chắn: không gọi LLM, không tạo lời khuyên can thiệp tự động. Hãy xác minh và bổ sung dữ liệu.';
      }
      if (reason === 'insufficient_data') {
        return 'Không gọi mô hình AI: dự đoán thiếu dữ liệu đầu vào (insufficient_data).';
      }
    }
    if (/^Đã gỡ \d+ reason không trích dẫn/.test(limitation)) {
      return (
        'Hệ thống đã gỡ lý do không có trích dẫn hợp lệ; phần còn lại do mô hình AI ' +
        'sinh và cần được kiểm chứng.'
      );
    }
  }
  return brief.status === 'unavailable'
    ? 'Không có nội dung dùng được từ mô hình AI.'
    : 'Backend đánh dấu brief này cần được xem xét (xem mục Hạn chế).';
}

/** null when the brief is a normal, non-provisional result. */
export function describeBriefReview(brief: AdvisorBrief): ReviewNotice | null {
  const degraded = brief.status === 'fallback_review' || brief.status === 'unavailable';
  const provisional = brief.provisional === true;
  if (!degraded && !provisional) {
    return null;
  }
  const details: string[] = [];
  if (provisional) {
    details.push('Kết quả TẠM THỜI: dự đoán ở trạng thái cần xem xét thủ công (manual_review).');
  }
  if (degraded) {
    details.push(fallbackCause(brief));
  }
  details.push(NOT_A_VERDICT);
  let title = 'TẠM THỜI — cần cố vấn xem xét';
  if (brief.status === 'unavailable') {
    title = 'Brief không khả dụng — cần cố vấn xem xét';
  } else if (brief.status === 'fallback_review') {
    title = provisional
      ? 'Brief dự phòng, TẠM THỜI — cần cố vấn xem xét'
      : 'Brief dự phòng — cần cố vấn xem xét';
  }
  return { title, details };
}

/** null when the assistant reply carries none of the documented markers. */
export function describeChatReply(content: string): ReviewNotice | null {
  const provisional = content.startsWith('[TẠM THỜI]');
  const body = provisional ? content.slice('[TẠM THỜI]'.length).trimStart() : content;
  const details: string[] = [];
  if (provisional) {
    details.push('Câu trả lời TẠM THỜI: dự đoán cần được xem xét thủ công (manual_review).');
  }
  const unreachable = /^Trợ lý tạm thời không thể kết nối tới mô hình AI \(([^()]*)\)/.exec(body);
  if (unreachable !== null) {
    details.push(llmUnavailableDetail(unreachable[1]));
  } else if (body.startsWith('Phản hồi của mô hình AI không hợp lệ nên đã bị loại bỏ')) {
    details.push('Phản hồi của mô hình AI không hợp lệ nên đã bị loại bỏ.');
  } else if (body.startsWith('Không gọi mô hình AI:')) {
    details.push('Không gọi mô hình AI: thiếu dữ liệu đầu vào (insufficient_data).');
  }
  if (body.includes('Trích dẫn của trợ lý không khớp dữ liệu đầu vào')) {
    details.push('Trích dẫn chưa được kiểm chứng với dữ liệu đầu vào.');
  }
  if (details.length === 0) {
    return null;
  }
  details.push(NOT_A_VERDICT);
  return { title: 'Cần cố vấn xem xét', details };
}

export interface SendFailure {
  message: string;
  /** Refused text is not stored by the backend: drop the optimistic bubble. */
  discardMessage: boolean;
}

export function resolveSendFailure(cause: unknown): SendFailure {
  return {
    message: describeAiError(cause, 'Lỗi khi gửi tin nhắn tới Trợ lý AI.'),
    discardMessage: isPromptInjectionRefusal(cause),
  };
}
