# LearnGuard Frontend

Git repository riêng cho M9 advisor dashboard, viết bằng React + TypeScript. Repo sở hữu UI, route composition, auth/session flow và typed API client; backend sở hữu authorization và business rules.

Frontend gọi backend REST API đã version hóa; không truy cập PostgreSQL, model registry, raw OULAD hay LLM API trực tiếp. Hợp đồng API frontend ↔ backend định nghĩa tại [`docs/API_CONTRACT.md`](docs/API_CONTRACT.md) — auth, predictions, briefs, chat và evaluations chạy real API. Đặt VITE_USE_MOCK=true riêng khi muốn demo mock; lỗi real API không tự chuyển sang mock.

Xem `TODO.md` để biết thứ tự triển khai.

## Cập nhật dự đoán trong hồ sơ sinh viên

Thẻ **Cập nhật dự đoán** cho phép tính lại qua ML, so sánh kết quả cũ/mới,
xác nhận lưu và xem 20 lượt cập nhật gần nhất. Chế độ thật gọi ba API trong
[API contract §1.14](docs/API_CONTRACT.md#114-cập-nhật-dự-đoán-ml); cần migration
và cấu hình artifact theo [hướng dẫn backend](../backend/docs/PREDICTION_REFRESH.md).
Backend trả `prediction_stale=true` cho tóm tắt dựa trên kết quả cũ; giao diện
hiển thị nhắc tạo lại và khóa nút chấp nhận/từ chối. Cập nhật ML không tự gọi LLM.

Ở chế độ mock, bản xem trước ghi rõ chưa gọi ML thật và giữ nguyên điểm;
lịch sử mock chỉ tồn tại trong bộ nhớ trang. `npm test` gồm thêm suite
`test-rescore.ts` cho xem trước, xác nhận lặp, xung đột và ánh xạ API.

### Màn hình điều khiển quay demo (local)

Route `/demo-control` dành cho admin, chỉ Vite development + localhost. Bật backend `DEMO_CONTROL_ENABLED=true`, chạy một worker; frontend tắt cả hai cờ mock và trỏ cùng API với màn hình chính. Có các nút lỗi LLM, API HTTP 503, khôi phục và tự hết hạn. Hướng dẫn chi tiết ở backend `docs/DEMO_CONTROL.md`. Lỗi API là chèn phản hồi 503 có kiểm soát, không dừng tiến trình.
