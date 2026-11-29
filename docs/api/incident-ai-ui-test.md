# Bước 6 — Giao diện AI, chỉ kiểm thử trên clone 3308

## Đã thay đổi

Trang tạo yêu cầu dùng IncidentAnalysisPanel thay cho IncidentAnalysisDemo.
Không gọi provider minh họa và không có fallback kết quả giả. Panel tra khả dụng
qua GET /incident-ai/status; khi runtime AI/persistence chưa bật, trả enabled=false
mà không truy vấn bảng AI mới. Khi Admin tắt settings, panel ẩn khi tải mới, còn
yêu cầu gửi từ trang cũ bị backend chặn.

Khách chọn tối đa hai ảnh 2 MB từ ảnh đã chọn cho yêu cầu (giới hạn ảnh gốc của
yêu cầu vẫn là 5 ảnh/5 MB). Xác nhận gửi ảnh/mô tả đến Google trước khi phân tích.
Hiển thị quota, quan sát, gợi ý danh mục và câu hỏi. Dùng gợi ý cần khách bấm chọn,
có xác nhận nếu đang chọn sự cố khác; không sửa mô tả/phí/Matching. Thay ảnh, mô tả
hoặc thiết bị loại bỏ kết quả cũ. Không tự phân tích theo mỗi ký tự.

Mỗi lượt giữ một Idempotency-Key. Mất kết nối/kiểm tra lại dùng cùng key; nếu đang
RUNNING, chỉ polling GET kết quả. Phân tích mới là thao tác riêng, cần quota còn.
Kết quả thật đã lưu tiếp tục xem lại được; không có giá trị xác suất chẩn đoán.

Trang /admin/ai có form cấu hình, xác nhận Free Tier, lý do thay đổi, quota, thống
kê, phân trang/lọc và Drawer chi tiết. Model chỉ đọc, không có ô API key. Cập nhật
kèm expectedVersion; server bảo vệ xung đột. Link quản lý chỉ hiện trên dashboard
khi API quản lý AI khả dụng. RoleRoute và backend cùng kiểm tra ADMIN.

## Chạy riêng

1. Giữ MariaDB test 3308 đang hoạt động.
2. Chạy .cache/gemini-step6/run-ai-ui-backend.ps1; nhập FREE và mật khẩu test ẩn.
   Helper giải mã key DPAPI trong bộ nhớ, không sửa .env chính. Backend 3002
   xác minh đúng clone fixlink_ai_storage_20261124075805602_25e47cf2.
3. Frontend: cd D:\DATN\frontend, rồi
   npm run dev -- --config vite.ai-test.config.ts
4. Mở http://127.0.0.1:5175. Đăng nhập tài khoản có trong snapshot clone.
   Tài khoản mới tạo trên 3306 sau lúc snapshot sẽ không tự có trong clone.
5. Admin mở /admin/ai, tăng quota test đang là 1 lên mức phù hợp, xác nhận Free
   Tier, bật AI và ghi lý do. Sau đó dùng tài khoản khách để phân tích ảnh tại bước
   mô tả sự cố. Không cần gửi yêu cầu sửa chữa để thử AI.

Không chạy assignment worker, email, PayPal/voucher Sandbox hoặc bank receiver
trong backend thử này. Database URL chỉ trong bộ nhớ, cookie refresh có tên riêng
fixlink_ai_ui_refresh để không đụng cookie bản chính. Upload mới nếu có chỉ nằm
trong .cache/gemini-step6/runtime/uploads. Các thao tác đăng nhập, cấu hình và
phân tích ghi vào clone; không cam kết clone còn nguyên dữ liệu sau khi dùng UI.
Không ngrok hoặc đổi proxy của frontend chính. Cổng 3000/5173 không bị đổi.

Sau khi restart backend test, JWT secret tạm thay đổi nên cần đăng nhập lại.
Quota/kết quả trong DB không mất. Khi xong có thể tắt AI qua Admin; Ctrl+C đóng
backend test. Không chạy lại script kiểm thử cũ đòi AI tables trống để tránh nhầm.

## Kiểm chứng

Backend build/typecheck và 204 unit/fixture HTTP tests đạt (25 AI + 179 payment/
review). Frontend TypeScript và production build đạt. Lint phần AI mới không có
cảnh báo; lint toàn frontend còn cảnh báo có sẵn ở các phần khác.
Chưa xác nhận kiểm thử thao tác/hiển thị bằng trình duyệt hoặc tài khoản thực
ở 5175; cần thực hiện trước khi báo hoàn thiện UI hoặc chuyển main.

Checklist: Admin OFF/ON, quota + audit; khách consent, ảnh hợp lệ/không hợp lệ,
gợi ý đúng danh mục, giữ mô tả/phí; đổi đầu vào không áp kết quả cũ; kiểm tra lại
không tăng lượt; hết quota/lỗi AI vẫn tự chọn sự cố; quyền CUSTOMER không vào
Admin; kiểm tra mobile không tràn ngang; xem kết quả ở Admin sau phân tích.
