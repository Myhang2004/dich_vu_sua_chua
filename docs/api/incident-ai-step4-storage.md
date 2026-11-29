# Bước 4 — Backend lưu trữ AI, chưa kích hoạt

## Trạng thái

Đã bổ sung ba model vào schema.prisma và generate Prisma bằng cấu hình offline
prisma.phase1.config.ts (URL giả cổng 1, không đọc .env chính). File migration
20261124100000_incident_ai_storage có DDL khớp bản SQL nháp đã đạt 13 kiểm tra
trên clone 3308. Chưa chạy Prisma migration hoặc áp dụng SQL lên database mới.

Clone đã có bảng từ bước kiểm thử SQL, nhưng chưa có lịch sử migration AI trong
_prisma_migrations; không tự migrate resolve/deploy hoặc chạy lại CREATE TABLE.
Lịch sử này cần được xử lý bằng quy trình duyệt riêng khi triển khai thật.

## Backend

Thêm INCIDENT_AI_PERSISTENCE_ENABLED=false. Khi tắt, không truy vấn bảng lưu trữ
mới. Khi bật, cần cờ AI, Free Tier attestation và key, sau đó policy chỉ cho
127.0.0.1:3308/fixlink_payment_test hoặc tên clone AI đúng mẫu. Mọi transaction
storage kiểm tra lại database thực tế, port, datadir. 3306/production bị từ chối.

POST /incident-ai/analyses yêu cầu Idempotency-Key UUID khi persistence bật.
Fingerprint gồm thiết bị, mô tả chuẩn hóa và hash/MIME/kích thước các ảnh. Ảnh
không được lưu. Kết quả được validate theo catalog trước khi ghi SUCCEEDED.
Tên sự cố lấy từ catalog server. Mỗi lượt giữ snapshot catalog, model, prompt
version, settings version và thời hạn nội dung 30 ngày.

Replay cùng key/input trả cùng ID/trạng thái/kết quả, không gọi provider hay tính
thêm quota. Khác input trả 409. Lượt đang chạy trả 202; FAILED/EXPIRED không tự
gọi lại. GET /analyses/:id chỉ cho chủ sở hữu; GET /usage trả lượt ngày UTC.
Kết quả hết hạn bị ẩn trên response; chưa có tác vụ xóa dữ liệu vật lý.

Settings singleton phải được khởi tạo riêng với enabled=false; backend không tự
tạo hoặc bật nó. Admission khóa settings rồi bucket GLOBAL/USER trong transaction
ngắn. Quota bền vững gồm ngày/phút, lease tối đa 90 giây, một lượt/khách, trần
global theo cấu hình (tối đa 2). Gemini chạy ngoài transaction, timeout 30 giây,
không fallback/retry. Failure vẫn tính lượt; lease_token ngăn ghi kết quả đến muộn.

## Kiểm tra đã chạy

- Prisma validate/generate offline, TypeScript và backend build đạt.
- 19 kiểm thử AI đạt (gồm policy, idempotency orchestration, lỗi provider, HTTP
  upload/auth bằng fixtures, nội dung hết hạn và gate không đụng DB khi bị chặn).
- 179 kiểm thử thanh toán/đánh giá đạt.
- Migration DDL được so sánh byte sau bỏ comment với SQL nháp đã kiểm thử.

## Kiểm thử thực tế còn chờ

.cache/gemini-step4/run-storage-integration.ps1 chạy store/service Prisma thật trên
fixlink_ai_storage_20261124075805602_25e47cf2, không chạy migration. Mật khẩu nhận
qua stdin từ lời nhắc ẩn. Provider là STUB dùng riêng kiểm thử rollback/quota;
không xuất kết quả giả lên ứng dụng. Script yêu cầu ba bảng AI trống, tạo dữ liệu
kiểm thử chỉ trong bảng AI của clone rồi xóa các hàng đó nếu mọi kiểm tra đạt.
Nếu lỗi thì dừng, giữ bằng chứng để kiểm tra, không tự reset hoặc rerun.

Các kiểm tra gồm ghi kết quả thật vào DB, replay sau tạo store mới, conflict không
tăng quota, quyền sở hữu, failure, concurrent replay, lease hết hạn/late result,
global slot, minute quota và checksum bảng nghiệp vụ cũ. Chưa báo các kiểm tra DB
này đạt cho đến khi có kết quả từ tài khoản test. Sau đó mới kiểm thử HTTP với
Gemini thật và persisted=true, rồi thiết kế Admin/API/UI. Chưa bật AI bản chính.
