/** Plain-language help for the technical terms on the admin model screens. */
export const glossary = {
  rocAuc:
    'ROC-AUC: xác suất mô hình xếp một sinh viên thực sự gặp khó cao hơn một sinh viên không gặp khó. 0,5 là ngẫu nhiên, 1 là hoàn hảo.',
  prAuc: 'PR-AUC: tóm tắt đánh đổi giữa precision và recall. Đáng tin hơn ROC-AUC khi số sinh viên gặp khó ít.',
  brier: 'Brier: sai số bình phương trung bình giữa điểm dự đoán và kết quả thật. Càng thấp càng tốt.',
  ece: 'ECE: độ lệch trung bình giữa điểm dự đoán và tỷ lệ quan sát được. Càng thấp thì điểm càng đáng tin như một xác suất.',
  psi: 'PSI: mức thay đổi phân bố của một đặc trưng so với dữ liệu huấn luyện. Dưới 0,10 là ổn định; sai lệch dữ liệu không tự chứng minh mô hình sai.',
  gate: 'Cổng: kiểm tra tự động phải đạt trước khi phát hành. Có ba lớp: dữ liệu, chất lượng mô hình và hành vi; công bằng được đọc từ bảng FNR.',
  champion: 'Champion là mô hình đang chạy.',
  baseline:
    'Quy tắc đơn giản là mốc so sánh không dùng học máy (ví dụ: số lượt nhấp thấp hơn trung vị lớp). Mô hình phải tốt hơn mốc này mới đáng dùng.',
  release: 'Màn hình tổng hợp tín hiệu từ các cổng phát hành.',
} as const;
