import type { PredictionStatus, StudentPrediction } from '../../contracts/api';

/** Use the saved prediction label, never invent an extra risk tier. */
export function predictionDisplay(status: PredictionStatus, predictedLabel: StudentPrediction['predictedLabel']) {
  if (status === 'insufficient_data')
    return {
      label: 'Chưa đủ dữ liệu',
      tone: 'neutral',
      note: 'Cần bổ sung dữ liệu học tập trước khi đánh giá.',
    };
  if (status === 'no_prediction')
    return {
      label: 'Chưa có đánh giá',
      tone: 'neutral',
      note: 'Hồ sơ này chưa có kết quả đánh giá học tập.',
    };
  if (status === 'manual_review')
    return {
      label: 'Cần cố vấn xem xét',
      tone: 'review',
      note: 'Kết quả chưa đủ rõ ràng. Hãy đối chiếu hoạt động và trao đổi với sinh viên trước khi kết luận.',
    };
  if (predictedLabel === null)
    return {
      label: 'Chưa xác định mức nguy cơ',
      tone: 'neutral',
      note: 'Đã có kết quả xử lý nhưng chưa xác định được mức nguy cơ.',
    };
  return predictedLabel === 1
    ? {
        label: 'Nguy cơ cao',
        tone: 'high',
        note: 'Ưu tiên xem xét các thay đổi trong học tập và trao đổi để tìm hướng hỗ trợ phù hợp.',
      }
    : {
        label: 'Nguy cơ thấp',
        tone: 'low',
        note: 'Tiếp tục theo dõi việc học và hỗ trợ khi sinh viên cần.',
      };
}
