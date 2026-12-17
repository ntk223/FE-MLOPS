/**
 * Nhãn tiếng Việt + nhóm màu badge theo action của nhật ký hệ thống (§1.12).
 * Dùng chung cho trang /audit và khối "Hoạt động gần đây" ở /overview —
 * đừng copy mapping này sang nơi khác.
 *
 * - brief/decision → indigo · evaluation → success · login_success → warn ·
 *   login_failed → đỏ · còn lại (prediction_list, …) → neutral.
 * - Action lạ từ backend → nhãn chung, badge neutral.
 */

export const ACTION_LABEL: Readonly<Record<string, string>> = {
  support_record: 'Ghi nhận hỗ trợ',
  brief_generate: 'Tạo bản tóm tắt',
  brief_edit: 'Chỉnh sửa bản tóm tắt',
  decision_accept: 'Chấp nhận khuyến nghị',
  decision_reject: 'Từ chối khuyến nghị',
  evaluation_run: 'Chạy đánh giá',
  evaluation_read: 'Xem đánh giá',
  evaluation_list: 'Xem danh sách đánh giá',
  login_success: 'Đăng nhập',
  login_failed: 'Đăng nhập thất bại',
  prediction_list: 'Xem hàng đợi',
  prediction_stats: 'Xem thống kê dự đoán',
  follow_up_list: 'Xem danh sách theo dõi',
  prediction_export: 'Xuất danh sách dự đoán',
  trajectory_read: 'Xem diễn biến rủi ro',
  priority_list: 'Xem danh sách ưu tiên',
  prediction_detail: 'Xem hồ sơ sinh viên',
  authorization_denied: 'Truy cập bị từ chối',
  coverage_summary: 'Xem độ phủ',
  coverage_export: 'Xuất độ phủ',
  observation_summary: 'Xem quan sát tổng hợp',
  outcome_replay: 'Nhập kết quả cuối kỳ',
  deferral_create: 'Hoãn liên hệ',
  manual_flag_create: 'Thêm sinh viên thủ công',
  manual_flag_list: 'Xem sinh viên thêm thủ công',
  deferral_list: 'Xem danh sách hoãn',
  unassigned_list: 'Xem sinh viên chưa phân công',
  prediction_activity: 'Xem hoạt động học tập',
  brief_read: 'Xem bản tóm tắt',
  brief_decision: 'Duyệt bản tóm tắt',
  chat_session_create: 'Mở trò chuyện AI',
  chat_message_turn: 'Hỏi trợ lý AI',
  prediction_rescore_preview: 'Xem thử điểm mới',
  prediction_rescore_confirm: 'Lưu điểm mới',
  prediction_student_lookup: 'Tra cứu sinh viên',
  assignment_list: 'Xem phân công',
  assignment_auto: 'Phân công tự động',
  assessment_export: 'Xuất đánh giá cảnh báo',
  feedback_summary: 'Xem phản hồi',
  feedback_export: 'Xuất phản hồi',
  feedback_ml_export: 'Xuất phản hồi cho ML',
  demo_seed_v2: 'Nạp dữ liệu ban đầu',
  demo_clock_advance: 'Chuyển ngày làm việc',
};

export type ActionTone = 'indigo' | 'success' | 'warn' | 'danger' | 'neutral';

export const ACTION_TONE: Readonly<Record<string, ActionTone>> = {
  support_record: 'indigo',
  brief_generate: 'indigo',
  brief_edit: 'indigo',
  decision_accept: 'indigo',
  decision_reject: 'indigo',
  evaluation_run: 'success',
  evaluation_read: 'success',
  login_success: 'warn',
  login_failed: 'danger',
  prediction_list: 'neutral',
};

/** Nhãn tiếng Việt của action — action lạ dùng nhãn chung. */
export function actionLabel(action: string): string {
  if (ACTION_LABEL[action]) return ACTION_LABEL[action];
  const groups: ReadonlyArray<[string, string]> = [
    ['assignment_', 'Phân công sinh viên'],
    ['intervention_', 'Hoạt động hỗ trợ'],
    ['assessment_', 'Đánh giá của cố vấn'],
    ['feedback_', 'Phản hồi của cố vấn'],
  ];
  return groups.find(([prefix]) => action.startsWith(prefix))?.[1] ?? 'Hoạt động hệ thống';
}

/** Nhóm màu badge — action lạ → 'neutral'. */
export function actionTone(action: string): ActionTone {
  return ACTION_TONE[action] ?? 'neutral';
}

export function entityLabel(entity: string): string {
  const labels: Record<string, string> = {
    predictions: 'Dự đoán',
    prediction: 'Dự đoán',
    student: 'Sinh viên',
    brief: 'Bản tóm tắt',
    evaluations: 'Đánh giá',
    evaluation: 'Đánh giá',
    ml_prediction: 'Dự đoán mô hình',
    assignment: 'Phân công',
    intervention: 'Liên hệ hỗ trợ',
    assessment: 'Đánh giá cảnh báo',
    deferral: 'Hoãn liên hệ',
    manual_flag: 'Thêm thủ công',
    feedback: 'Phản hồi',
    outcome: 'Kết quả cuối kỳ',
    auth: 'Đăng nhập',
    endpoint: 'Chức năng',
    chat_session: 'Trợ lý AI',
    demo_seed_v2: 'Dữ liệu ban đầu',
    demo_clock: 'Đồng hồ hệ thống',
  };
  return labels[entity] ?? 'Đối tượng hệ thống';
}
