# Đánh giá và cải thiện UI/UX LearnGuard — 04/12/2026

## Phạm vi và kết luận

Đánh giá heuristic kết hợp thao tác trực tiếp trên bản frontend local, dùng `VITE_USE_MOCK=true` và `VITE_USE_MOCK_AUTH=true`. Đã xem đăng nhập, tổng quan, hàng đợi, hồ sơ, chat, đánh giá và nhật ký với hai vai advisor/admin. Kiểm tra responsive tại 1280×900 và 390×844; viewport ban đầu khoảng 630 px cũng bộc lộ lỗi điều hướng.

Nền tảng thị giác đã tương đối nhất quán: có design tokens, trạng thái bằng chữ, phân quyền điều hướng, phần kỹ thuật thu gọn và thông báo giới hạn của dự báo. Cần ưu tiên độ đúng của thao tác và cách diễn giải dữ liệu hơn thay toàn bộ phong cách. Những vấn đề dưới đây đã được chỉnh trong mã frontend.

## Phát hiện và thay đổi

| Ưu tiên | Vấn đề quan sát | Cải thiện đã triển khai |
|---|---|---|
| Cao | Nút đăng nhập thành nút HTML xám: className từ caller ghi đè toàn bộ class nền/variant. | Ghép className trong Button, TextField, Select; giữ styling, native attributes và trạng thái loading. |
| Cao | Điều hướng mobile co thành cột rất hẹp; có hai mục vô hiệu không dẫn đến chức năng. | Nav có hàng riêng, cuộn ngang khi cần, identity/logout xuống hàng trên màn nhỏ; bỏ mục vô hiệu; thêm skip link. |
| Cao | Bảng desktop cắt nút xem hồ sơ, lặp uncertainty; rank 1/2/3 dựa risk nhưng cột “mức ưu tiên” lại là risk×uncertainty. | Giảm bảng từ 7 xuống 5 cột; bỏ thứ hạng/công thức gây hiểu sai; công bố sort thực tế, bổ sung lựa chọn sort. Không đổi risk score/model. |
| Vừa | Thiếu bộ lọc FFF/GGG và 2014J; không có đường thoát rõ khi không có kết quả. | Bổ sung bộ lọc OULAD; Đặt lại, Tải lại, số kết quả và empty state có hành động. |
| Cao | Mock không thực hiện orderBy, làm label sắp xếp mới sai với dữ liệu. | Mock thực hiện risk-tier/uncertainty/date descending, null last, tie-break ổn định, phân trang sau sort; test hồi quy. |
| Cao | Chat tự đổi phiên finalized về active ở client, không mở lại phiên trên server. | Bỏ “Mở lại phiên” giả; thay bằng quay về hồ sơ; phiên đã chốt giữ read-only. |
| Vừa | Dialog chat chưa giữ/hoàn trả focus, modal xác nhận thiếu semantics; nội dung “Zero-PII” khẳng định quá mức. | Focus trap/restore, khóa cuộn nền, Escape và dialog/modal labels; mô tả mã giả danh đúng mức; làm rõ chốt brief chỉ lưu bản nháp cho cố vấn. |
| Vừa | Không có giới hạn nhập chat dù có bộ đếm 4.000 ký tự. | maxLength cho input chat/ghi chú, accessible label; chưa có session/đang tải thì không cho gửi. |
| Cao | Lưu quyết định làm nút tái sinh báo “Đang tạo lại…”; lỗi lưu không có vị trí hiển thị khi brief đã tồn tại. | Tách trạng thái generate/accept/reject; đúng nút hiện “Đang lưu…”; lỗi lưu xuất hiện dưới form với role=alert. |
| Vừa | Phản hồi cố vấn là textarea mặc định; nhiều nút chính cạnh tranh; demo có mô tả backend chưa triển khai đã lỗi thời. | Textarea theo style chung, bộ đếm/hướng dẫn, giảm nút chính; phân biệt brief minh họa và LLM thật, không khẳng định bản nháp đã được duyệt. |
| Vừa | Login chưa hiện mật khẩu hoặc focus ô sai sau validate. | Checkbox hiện mật khẩu; focus ô đầu tiên lỗi; không áp quy tắc độ dài giả ở client thay cho backend. |

## Kiểm chứng

- `npm test`: 12 ca chat, 10 ca auth, real-client regression và hai suite UI-control/sort mới đều pass.
- `npm run build`: TypeScript và Vite production build pass.
- UI-control regression xác nhận custom class không xóa variant/base class; loading vẫn disabled, lỗi input vẫn liên kết aria-describedby/aria-invalid.
- Queue regression kiểm uncertainty/date order và phân trang; thực nghiệm trình duyệt kiểm GGG/2014J không có kết quả, đặt lại và đổi sort.
- Desktop: bảng hàng đợi rộng vừa vùng chứa; toàn bộ nút Xem hồ sơ nhìn thấy.
- Mobile: không tràn ngang toàn trang; bảng cuộn trong vùng riêng, cột định danh cố định, nav nhìn thấy; input/select có chữ 16 px trên màn nhỏ.
- Chat: mở đưa focus đến Đóng; Shift+Tab giữ focus trong dialog; modal chốt focus ô ghi chú; Escape đóng và hoàn trả focus về nút mở. Chốt demo không còn nút mở lại giả.
- Brief: đã thao tác tạo và lưu quyết định với ghi chú demo; nhãn loading đúng hành động. Không gọi provider LLM thật hoặc ghi DB vận hành.

Ảnh và logs: `evaluation-2026-12-04/uiux/` trong workspace cha. Các kết quả trên là kiểm tra kỹ thuật và quan sát chuyên gia, không phải user study hoặc chứng nhận accessibility đầy đủ.

## Việc nên kiểm chứng tiếp

1. Cho cố vấn thực hiện tác vụ thật có đo thời gian/lỗi: tìm hồ sơ, đọc evidence, sửa và lưu quyết định; kiểm cách hiểu score/uncertainty.
2. Giữ bộ lọc và trang trong URL khi quay lại từ hồ sơ; cân nhắc card riêng cho điện thoại nếu đây là thiết bị sử dụng thường xuyên.
3. Kiểm tra screen reader, zoom 200%, thiết bị cảm ứng thật và các trường hợp API chậm/lỗi trên môi trường staging với auth thật. Review các mã feature chưa có nhãn dễ hiểu bằng dữ liệu backend thực tế.

Thay đổi hiện ở working tree frontend; chưa triển khai lên OCI trong đợt UI/UX này.

## Bổ sung: phong cách phù hợp giáo dục

Theo yêu cầu tiếp theo, giao diện chuyển sang nhận diện cổng cố vấn học tập: xanh lá trầm, nền giấy ấm, tiêu đề serif và biểu tượng sách dùng chung. Điều hướng dùng “Hồ sơ học tập”; tổng quan trình bày công việc hỗ trợ thay cho ngôn ngữ xử lý sinh viên. Danh sách có ba bước quan sát – thấu hiểu – đồng hành, hình đại diện SV trung tính và mã giả danh. Đăng nhập giới thiệu tác vụ học vụ, giảm thuật ngữ hạ tầng/ML trong nội dung dành cho cố vấn. Bỏ dòng kỳ/model hardcoded không phản ánh đầy đủ dữ liệu tổng quan. Các màu cảnh báo, score và luồng phê duyệt tiếp tục giữ ý nghĩa nghiệp vụ.

## Luồng cập nhật dự đoán trong hồ sơ (04/12/2026)

Thẻ cập nhật nằm trước phần điểm nguy cơ: nút tính lại, trạng thái đang tính,
vùng so sánh cũ/mới, xác nhận lưu hoặc bỏ bản xem trước. Vùng so sánh nhận focus
khi xuất hiện, có nhãn truy cập; hành động chính bị khóa khi đang xử lý. Điểm
thiếu dữ liệu được ẩn theo cùng quy tắc hồ sơ, điểm cần xem xét có nhãn tham khảo.
Khi điểm không đổi, giao diện giải thích cùng dữ liệu/mô hình có thể cho cùng kết quả.

Sau lưu, thông báo trạng thái và lịch sử thể hiện thời gian, người lưu, mô hình.
Tóm tắt cũ có nhắc tạo lại, khóa chấp nhận/từ chối. Không tự gọi LLM hoặc tự thay
mô hình. Khi chưa cấu hình artifact, UI hướng dẫn liên hệ quản trị thay vì tự
chuyển mock. Mock gắn nhãn chưa gọi ML thật và không tạo điểm ngẫu nhiên.

Đã thử luồng demo xem trước/xác nhận/lịch sử/tóm tắt cũ trên desktop và mobile
390 px; mobile không tràn ngang (clientWidth = scrollWidth = 375 px). Bảng tín
hiệu học tập có vùng cuộn riêng bằng bàn phím. Ảnh và log lưu tại workspace
`evaluation-2026-12-04/rescoring/`. Đây là kiểm tra chức năng/bố cục nội bộ,
chưa phải nghiên cứu người dùng hoặc kiểm toán screen reader đầy đủ.
