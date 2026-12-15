import type { SupportAction, SupportStatus } from '../../contracts/support';
export const SUPPORT_STATUSES: Record<SupportStatus, string> = {
  not_contacted: 'Chưa liên hệ',
  contacted: 'Đã trao đổi',
  following_up: 'Đang theo dõi',
  closed: 'Kết thúc hỗ trợ',
};
export const SUPPORT_ACTIONS: Record<SupportAction, string> = {
  contact_student: 'Liên hệ sinh viên',
  one_to_one: 'Trao đổi riêng',
  study_plan: 'Cùng lập kế hoạch học tập',
  learning_resources: 'Hướng dẫn học liệu',
  refer_support: 'Kết nối dịch vụ hỗ trợ',
  monitor_progress: 'Theo dõi tiến triển',
  other: 'Hành động khác',
};
export function supportError(cause: unknown): string {
  const message = typeof cause === 'object' && cause !== null && 'message' in cause ? String(cause.message) : '';
  if (/support_version_conflict/.test(message))
    return 'Hồ sơ vừa được một cố vấn khác cập nhật. Hãy tải trạng thái mới; ghi chú bạn đang viết sẽ được giữ lại.';
  if (/support_request_reused/.test(message)) return 'Yêu cầu lưu không còn khớp. Hãy tải trạng thái mới rồi lưu lại.';
  if (/support_no_changes/.test(message)) return 'Hãy thêm ghi chú hoặc thay đổi trạng thái, hành động hỗ trợ trước khi lưu.';
  if (/prediction_not_found/.test(message)) return 'Không tìm thấy hồ sơ sinh viên này.';
  return 'Chưa lưu được ghi nhận. Nội dung bạn đang viết vẫn được giữ lại; bạn có thể thử lưu lại.';
}
