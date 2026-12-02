# Nền tảng trải nghiệm cố vấn học tập

Tài liệu tham chiếu cho nhóm triển khai giao diện. Giữ màu sắc, phông chữ,
thành phần và CSS hiện có; thay đổi thứ tự, câu chữ và gợi ý hành động.

## Người dùng và câu hỏi

Cố vấn học tập cần ưu tiên sinh viên, hiểu tín hiệu và quyết định cách hỗ trợ;
họ không cần kiến thức khoa học dữ liệu để sử dụng sản phẩm. Mỗi trang phải
trả lời, trực tiếp hoặc qua liên kết tới hồ sơ liên quan:

1. Ai cần liên hệ trước?
2. Vì sao?
3. Nên làm gì tiếp?

Trang quản trị và đăng nhập hỗ trợ các câu hỏi này bằng cách cho biết thông tin
có sẵn, đáng dùng hay cần kiểm tra, và chỉ đường đến hàng đợi sau đăng nhập.

## Nguyên tắc

- Dùng tiếng Việt thông thường; mỗi thẻ có một kết luận rõ ràng.
- Cho thấy kết luận và hành động trước, mở thêm chi tiết khi cần.
- Màu luôn đi cùng chữ hoặc biểu tượng có nhãn; hỗ trợ bàn phím và nhãn đọc màn hình.
- Dùng cùng cách gọi mức nguy cơ, trạng thái và bước tiếp theo trên các trang.
- Ghi đơn vị cho số liệu; không suy diễn dữ liệu thiếu thành điểm bằng không.
- Giữ các chỉ số và ý nghĩa của chúng; kết quả là thông tin tham khảo cho cố vấn.
- Dùng `src/content/advisor-copy.ts` cho nhãn dùng chung. Mức cao bắt đầu từ
  ngưỡng của mô hình; mức trung bình từ một nửa ngưỡng đến dưới ngưỡng, chỉ là
  quy ước trình bày. Độ tin cậy là quy ước hiển thị, không phải xác suất đã hiệu chuẩn.

## Bản thiết kế theo màn hình

### Hàng đợi — `AdvisorDashboardPage`, `DataTable`, `RiskBar`

- Đầu tiên: tổng số và danh sách ưu tiên, mã sinh viên, học phần, mức nguy cơ
  bằng chữ và bước nên làm; giữ bộ lọc học phần, khóa và trạng thái.
- Mở thêm: điểm chi tiết, độ tin cậy, thời gian cập nhật; giữ phân trang và làm mới.
- Bỏ: thuật ngữ định danh kỹ thuật và giải thích dài. Với trạng thái chưa có
  điểm, giữ lý do rõ ràng, không vẽ thanh điểm mặc định.

### Hồ sơ sinh viên — `StudentDetailPage`, `SignalObservedValue`, `RiskBar`

- Đầu tiên: mã sinh viên, học phần, mức nguy cơ hoặc lý do chưa có điểm, một
  câu giải thích và hành động tiếp theo; liên kết trở lại hàng đợi.
- Tiếp theo: vài tín hiệu quan trọng cùng giá trị và chiều tác động; thống kê
  học tập, biểu đồ tương tác và tiến trình nộp bài có đơn vị và chú giải.
- Mở thêm: toàn bộ tín hiệu, thông tin kỹ thuật và chi tiết hoạt động; phân biệt
  dữ liệu không có với số 0. Giữ sửa, duyệt hoặc từ chối bản tóm tắt.
- Bỏ: thời điểm cắt khỏi nhãn, mã đặc trưng thô và hộp cảnh báo dài; nếu cần,
  chỉ giữ một câu trung tính: “Kết quả chỉ hỗ trợ cố vấn xem xét.”
- Hai hành động có mô tả: trò chuyện để tìm hiểu và chốt nội dung; tạo nhanh
  để nhận bản nháp ngay. Không biến bản dự phòng thành nội dung do AI tạo.

### Tổng quan — `OverviewPage`, `StatCard`, `RiskBarRow`

- Đầu tiên: số sinh viên cần chú ý và đường dẫn đến hàng đợi; nêu dữ liệu cập nhật lúc nào.
- Tiếp theo: phân bố theo học phần với số sinh viên và mẫu số, đánh giá gần nhất.
- Mở thêm: hoạt động gần đây và chi tiết đánh giá; giữ trạng thái lỗi và rỗng.
- Bỏ: thuật ngữ kỹ thuật không giúp chọn bước tiếp theo.

### Trợ lý và chốt bản tóm tắt — `AdvisorChatDrawer`, `FormattedContent`

- Đầu tiên: sinh viên đang trao đổi, mục đích hỏi đáp, câu hỏi gợi ý và ô nhập.
- Tiếp theo: câu trả lời cùng bằng chứng dễ hiểu; cho phép xem lịch sử phiên.
- Mở thêm: bằng chứng chi tiết, ghi chú cố vấn và hộp xác nhận chốt; giữ lỗi,
  trạng thái đang tải, đóng bằng Escape và phản hồi sau khi chốt.
- Bỏ: nhãn mã đặc trưng thô và thông số kỹ thuật không cần cho quyết định.

### Đánh giá tự động — `EvaluationsPage`

- Đầu tiên: kết quả lần chạy mới nhất, thời gian, ý nghĩa và hành động cần làm.
- Tiếp theo: các mục đạt, cần chú ý hoặc lỗi, và thao tác chạy lại khi được phép.
- Mở thêm: lịch sử lần chạy và chi tiết từng kiểm tra; giữ trạng thái đang chạy,
  lỗi và dữ liệu chưa có. Bỏ chữ viết tắt không giải thích.

### Nhật ký — `AuditPage`

- Đầu tiên: hoạt động gần đây, thời gian, người thực hiện và đối tượng; có bộ lọc.
- Mở thêm: chi tiết từng sự kiện và mã kỹ thuật cần truy vết; giữ làm mới, lỗi và
  trạng thái rỗng. Bỏ nhãn hành động khó hiểu khỏi phần tóm tắt.

### Đăng nhập — `LoginPage`, `TextField`

- Đầu tiên: mục đích sản phẩm, email, mật khẩu và nút đăng nhập.
- Tiếp theo: lỗi cụ thể gần trường hoặc thông báo lỗi chung có thể đọc được.
- Bỏ: lời giới thiệu dài và thuật ngữ mô hình; sau đăng nhập đưa đúng vai đến
  hàng đợi hoặc tổng quan, giữ kiểm tra dữ liệu và trạng thái đang gửi.

### Thanh bên — `AppShell`

- Đầu tiên: điều hướng thực sự dùng được theo vai, trang hiện tại, tên và vai.
- Mở thêm: không cần thêm tầng điều hướng; giữ đăng xuất dễ tìm.
- Bỏ: mục bị vô hiệu hóa không có hành động; giữ quyền truy cập quản trị hiện có.

## Bảng từ ngữ

| Trước | Sau |
| --- | --- |
| Mã giả danh (student key) | Mã sinh viên |
| Điểm / Không chắc | Nguy cơ / Độ tin cậy |
| Độ không chắc chắn | Độ tin cậy |
| Tổng lượt tương tác trên hệ thống (VLE) | Lượt tương tác học tập |
| Mức đóng góp (SHAP) | Tín hiệu ảnh hưởng đến nguy cơ |
| Chiều tác động | Làm nguy cơ cao hơn / thấp hơn |
| Thống kê tại thời điểm cắt | Thống kê học tập |
| Hỏi đáp Trợ lý AI & Chốt Brief | Trao đổi với trợ lý và chốt bản tóm tắt |
| Tạo bản tóm tắt nhanh | Tạo bản nháp nhanh |

## Phân quyền chỉnh sửa

Các nhóm có thể chỉnh tệp cùng tên và CSS module của màn hình mình, cùng kiểm
thử riêng. Không sửa tệp của nhóm khác khi làm song song.

| Nhóm | Tệp sở hữu |
| --- | --- |
| Hàng đợi | `src/pages/AdvisorDashboardPage*` |
| Hồ sơ | `src/pages/StudentDetailPage*` |
| Tổng quan | `src/pages/OverviewPage*` |
| Trợ lý | `src/components/chat/*` |
| Quản trị | `src/pages/EvaluationsPage*`, `src/pages/AuditPage*`, `src/pages/LoginPage*`, `src/components/layout/AppShell*` |

Chỉ nhóm nền tảng chỉnh `src/content/*` và `src/components/ui/*`. Các nhóm đề
xuất thay đổi dùng chung cho nhóm nền tảng; mở rộng kiểm tra từ cấm tại
`tests/test-copy-forbidden.ts` khi nội dung từng trang được chuyển sang nguồn tĩnh.
