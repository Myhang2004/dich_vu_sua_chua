# Bước 3 — Đề xuất lưu phân tích AI và quota bền vững

Đây là bản thiết kế ban đầu. Sau khi được duyệt, SQL nháp đã kiểm thử thành công
chỉ trên clone 3308; model/service đã được bổ sung tại bước kế tiếp. Xem
incident-ai-step4-storage.md để biết trạng thái mới nhất. Chưa áp dụng lên 3306.

## Kết quả bước trước

Phép thử độc lập ngày 24/11/2026 đã gọi API HTTP thật, Gemini 3.5 Flash-Lite thật,
dùng danh mục của fixlink_payment_test trên 3308. Gợi ý “Chảy nước” khớp danh mục;
lượt thứ hai bị quota chặn. Báo cáo đối chiếu xác nhận DB test và .env chính không
đổi, không kết nối 3306. Kết quả vẫn persisted=false.

## Phạm vi đề xuất

Thêm đúng ba bảng, không đổi cột dữ liệu nghiệp vụ cũ:

| Model | Bảng | Mục đích |
|---|---|---|
| IncidentAiSettings | incident_ai_settings | Cấu hình singleton, tắt mặc định, hạn mức, phiên bản cấu hình |
| IncidentAiAnalysis | incident_ai_analyses | Yêu cầu phân tích, trạng thái, kết quả hợp lệ, lịch sử lượt gọi |
| IncidentAiDailyUsage | incident_ai_daily_usage | Bộ đếm ngày UTC cho từng khách và toàn hệ thống |

Migration nháp ở docs/proposals/incident-ai-persistence.sql. Không đặt trong thư
mục Prisma migrations để tránh prisma migrate deploy áp dụng nhầm.

## Dữ liệu phân tích

Mỗi bản ghi có UUID, chủ sở hữu, thiết bị, mã idempotency từ client, fingerprint
đầu vào, model yêu cầu/thực tế, phiên bản prompt và cấu hình, mô tả, metadata ảnh,
trạng thái, kết quả JSON, lỗi an toàn và các mốc thời gian. Metadata ảnh chỉ gồm
SHA-256, MIME, kích thước; không lưu byte/base64/đường dẫn ảnh gốc, API key, token
hoặc phản hồi thô của provider. Lưu description theo nhu cầu kiểm tra lại, do đó
cần thông báo người dùng không nhập thông tin cá nhân; không tuyên bố tự loại PII.

Có thể liên kết analysis với ServiceRequest sau khi khách tạo yêu cầu, nhưng phải
kiểm tra cùng chủ sở hữu và dữ liệu thiết bị phù hợp; không tự tạo yêu cầu hay đổi
phí. Bảng mới có FK nullable đến yêu cầu cũ, không thay đổi bảng service_requests.

Trạng thái: RESERVED → RUNNING → SUCCEEDED/FAILED; RESERVED hoặc RUNNING có thể
chuyển EXPIRED khi lease hết hạn. Không tái gọi provider tự động cho lượt EXPIRED
hoặc FAILED. Khách chủ động gửi lượt mới bằng idempotency key mới, còn quota.

## Admission và giao dịch ngắn

1. Xác thực CUSTOMER; kiểm tra ảnh, thiết bị và danh mục trước khi giữ quota.
2. Bắt đầu transaction; khóa settings singleton trước để thống nhất thứ tự khóa.
3. Kiểm tra lại tính năng bật, model duyệt, Free Tier attestation và cấu hình.
4. Tra idempotency (customer_id, idempotency_key). Cùng key nhưng khác input hash
   trả 409. Cùng đầu vào trả trạng thái/kết quả cũ, không giữ thêm quota/gọi AI.
5. Dọn lease đã hết bằng cập nhật có điều kiện; không hoàn lại quota tự động.
6. Khóa/tạo bucket ngày GLOBAL trước, USER:<id> sau. Kiểm tra trần ngày; đếm các
   phân tích đã nhận của khách trong 60 giây gần nhất bằng index để giới hạn phút.
7. Kiểm tra tối đa một phân tích còn lease mỗi khách và hai toàn hệ thống. Khóa
   settings giúp hai process không cùng vượt trần; active_user_key UNIQUE bảo vệ
   bổ sung. Tạo RESERVED, ghi lease và tăng bộ đếm cùng transaction.
8. Commit. Chuyển RUNNING có điều kiện; gọi Gemini ngoài transaction, không retry
   hoặc fallback. Timeout provider 30 giây, lease dự kiến 90 giây.
9. Validate model, JSON và IDs theo danh mục đang phù hợp. Transaction ngắn ghi
   SUCCEEDED/result hoặc FAILED/error, giải phóng active_user_key. Chỉ worker giữ
   lease_token, trạng thái còn RUNNING và chưa hết lease mới được ghi kết quả.

Mọi đường đi admission đều khóa settings trước rồi GLOBAL → USER → analysis,
kể cả xử lý expired; retry có giới hạn chỉ cho xung đột DB trước network. Không
retry cả callback transaction nếu bên trong đã có API call. Admin chỉnh config
không khóa quota theo thứ tự ngược. Config thay đổi áp dụng cho lượt mới, mỗi lượt
đã nhận giữ snapshot; lần tắt khẩn cấp không hủy capture/tiền/voucher.

## Quy tắc quota

Mặc định 10 lượt/ngày/khách, 3 lượt/phút/khách, 100 lượt/ngày toàn hệ thống,
1 lượt đang xử lý/khách và 2 toàn hệ thống. Ngày tính UTC, lưu rõ trên giao diện.
Bộ đếm bền vững không reset khi restart và dùng chung giữa các process.

Đầu vào sai hoặc thiếu danh mục không tính lượt. Khi đã RESERVED thì tính một
lượt, kể cả provider thất bại hoặc process chết; đây là lựa chọn bảo thủ để không
bị gọi lặp vượt Free Tier. Replay cùng idempotency không tính lượt thứ hai.
Không tự reset bucket cũ; tạo bucket ngày mới. Không khẳng định quota ứng dụng
đúng bằng quota Google; Gemini vẫn có thể trả 429 dù ứng dụng còn lượt.

## Khóa và ràng buộc

- UNIQUE(customer_id,idempotency_key) chống tạo trùng lượt.
- UNIQUE(active_user_key) bảo vệ một lease hoạt động/khách; NULL khi đã kết thúc.
- UNIQUE(scope_key,quota_day) bảo vệ bucket ngày. GLOBAL có customer_id NULL;
  USER:<id> phải khớp customer_id trong service, CHECK chỉ bảo vệ loại scope.
- FK mới trỏ users/device_types/service_requests, RESTRICT delete, kiểu BIGINT
  UNSIGNED khớp schema hiện tại. Không cascade xóa kết quả từ dữ liệu nghiệp vụ.
- CHECK hạn mức, trạng thái lease và kết quả thành công ở migration nháp MariaDB.
  Prisma không biểu diễn CHECK đầy đủ; code vẫn kiểm tra, cần test trên 3308.
- SQL chỉ CREATE TABLE; không DROP/TRUNCATE/ALTER bảng cũ, không backfill hoặc
  sửa các ServiceRequest đang có. Bản này chưa được thực thi để xác nhận tương thích.

## Bảo vệ khóa và chi phí

Settings không chứa API key. API key vẫn ở backend qua cấu hình bí mật, không đưa
vào database/browser/Admin response. Model chính chỉ gemini-3.5-flash-lite;
fallback luôn false. Model khác cần review riêng, không cho Admin nhập model tùy ý.
Free Tier attestation không phải xác minh billing API; không link billing và
không tự nâng tier. Cần xem lại giá/quyền model nếu Google thay đổi.

## API dự kiến (chưa triển khai)

- POST /incident-ai/analyses: thêm Idempotency-Key dạng UUID; trả ID bền vững.
- GET /incident-ai/analyses/:id: khách chỉ đọc của mình; Admin đọc theo quyền quản lý.
- GET /incident-ai/usage: quota còn lại và thời điểm reset.
- GET/PATCH /admin/incident-ai/settings: xem/bật tắt, chỉnh quota trong giới hạn.
- GET /admin/incident-ai/analyses: danh sách trạng thái, model, lỗi an toàn;
  không trả ảnh/khóa hoặc dữ liệu thô mặc định. Mọi thay đổi Admin được audit bằng
  SecurityAuditLog ADMIN_ACTION hiện có, không sửa enum audit.

Frontend và Admin UI không thuộc bước schema này. Không tự tích hợp giao diện
minh họa thành AI nếu endpoint chưa được kiểm thử cùng storage.

## Giữ dữ liệu và kiểm thử trước khi duyệt migration

Đề xuất giữ mô tả/kết quả 30 ngày; expires_at ghi từ lúc tạo. Hết hạn ẩn nội dung
và có tác vụ xóa/redact riêng được duyệt; giữ metadata tối thiểu và bucket đủ thời
gian chống trùng. Không có job xóa được tạo/chạy trong bản đề xuất.

Trước áp dụng: sao lưu test, xác minh đúng 3308 và DB test; review SQL và validate
Prisma proposal bằng cấu hình riêng. Sau áp dụng trên test: kiểm tra FK/UNIQUE/
CHECK/index, idempotency, hai process đồng thời, trần global/user, reset UTC,
restart, provider 429/timeout, crash/lease hết hạn, late result bị từ chối, rollback,
quyền sở hữu, Admin audit và cấu hình OFF không truy vấn bảng mới. Đối chiếu bảng
nghiệp vụ cũ trước/sau. Chỉ xét 3306 sau khi báo cáo test và được xác nhận riêng.
