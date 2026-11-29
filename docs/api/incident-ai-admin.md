# API quản lý AI cho Admin — chỉ database test 3308

Đã bổ sung backend, chưa có Admin UI và chưa bật trên 3306. Không thêm migration.
Gate yêu cầu INCIDENT_AI_PERSISTENCE_ENABLED và đúng target test; từng transaction
xác minh lại port, database, datadir. JWT và role ADMIN được kiểm tra trên mọi route.

| Endpoint | Nội dung |
|---|---|
| GET /api/v1/admin/incident-ai/settings | Cấu hình an toàn, phiên bản; không có API key |
| PATCH /api/v1/admin/incident-ai/settings | Bật/tắt, chỉnh quota có expectedVersion và reason |
| GET /api/v1/admin/incident-ai/analyses | Phân trang, lọc status/customerId, tối đa 50 dòng |
| GET /api/v1/admin/incident-ai/analyses/:id | Chi tiết kết quả còn hạn, không lease/key/ảnh gốc |
| GET /api/v1/admin/incident-ai/overview | Lượt ngày UTC, trạng thái và số lượt còn lease |

PATCH chỉ nhận enabled, freeTierConfirmed, userDailyLimit (1–100), userMinuteLimit
(1–10), globalDailyLimit (1–1000), globalConcurrency (1–2), expectedVersion và reason
(5–300 ký tự). Model/API key/fallback không phải trường được chỉnh. Model vẫn
gemini-3.5-flash-lite, fallback=false. Không có endpoint kích hoạt billing.

Khởi tạo cấu hình lần đầu phải OFF. Bật cần cả xác nhận Free Tier trong DB lẫn
cờ runtime/key backend. Đây là operator attestation, không kiểm chứng billing
qua Google API. Tắt settings chặn admission mới, không thu hồi hoặc gọi lại
provider của lượt đang chạy. Quota đã tiêu dùng không reset khi đổi hạn mức.

Update khóa singleton cùng thứ tự với service admission, kiểm tra expectedVersion
và tăng version. Lưu trước/sau và lý do vào SecurityAuditLog ADMIN_ACTION trong
cùng transaction. Xung đột phiên bản hoặc validation failure không tạo audit thành
công. Kết quả/snapshot của lượt trước không bị sửa khi cấu hình thay đổi.

Danh sách không chứa description, result, metadata ảnh hay lease_token. Chi tiết
cho Admin xem description và kết quả còn hạn theo quyền quản lý, không trả API key,
lease hoặc ảnh. Nội dung quá 30 ngày bị ẩn; chưa có job xóa vật lý. Quyền chủ sở
hữu ở API khách hàng vẫn giữ nguyên.

## Kiểm tra

25 unit/HTTP fixture tests AI đạt; TypeScript/build và 179 regression tests
thanh toán/đánh giá đạt. Chưa xác nhận integration test Admin trên database thật.

Helper .cache/gemini-step5/run-admin-api-test.ps1 chỉ dùng clone
fixlink_ai_storage_20261124075805602_25e47cf2 tại 3308. Không gọi Gemini, không
đọc .env chính, không mount route nghiệp vụ khác và chỉ mở cổng loopback tạm.
Test cần kết quả AI thật đã lưu từ bước trước. Kiểm tra JWT/role, list/detail,
overview, version conflict, từ chối model tùy ý và bật/tắt/khôi phục hạn mức.

Khi đạt, ba thay đổi cấu hình và ba audit mới được giữ trong clone làm bằng chứng;
cấu hình cuối OFF, hạn mức cũ được khôi phục, version tăng ba. Những bảng khác và
audit cũ được đối chiếu checksum/nội dung. Không tạo hoặc sửa dữ liệu ở 3306.
Nếu test lỗi, dừng để review, không tự rerun/reset hoặc xóa audit.
