import type { PredictionStatus, StudentPrediction } from '../../contracts/api';

export function predictionDisplay(status: PredictionStatus, predictedLabel: StudentPrediction['predictedLabel']) {
  if (status === 'insufficient_data' || status === 'no_prediction') {
    return {
      showScore: false, showUncertainty: false, scoreLabel: 'Điểm', label: '—',
      note: status === 'insufficient_data'
        ? 'Không hiển thị điểm vì thiếu dữ liệu.'
        : 'Không hiển thị điểm vì chưa có dữ liệu dự đoán.',
    };
  }
  const label = predictedLabel === null ? '— (chưa gán nhãn)' : predictedLabel === 1 ? 'Nguy cơ (1)' : 'Bình thường (0)';
  return {
    showScore: true, showUncertainty: true,
    scoreLabel: status === 'manual_review' ? 'Điểm tham khảo' : 'Điểm',
    label: status === 'manual_review' && predictedLabel !== null
      ? `Tạm thời: ${label}, cần cố vấn xem xét` : label,
    note: null,
  };
}
