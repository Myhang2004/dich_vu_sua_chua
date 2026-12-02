# OTP – Bước 4: cơ chế kích hoạt bản chính, mặc định tắt

Ngày kiểm tra: 02/12/2026. Đã chuẩn bị code và chạy kiểm thử offline. Không kết nối hoặc ghi database, không chạy migration, không sửa `.env` chính, không khởi động lại backend.

## Cấu hình và giới hạn

`PASSWORD_RESET_OTP_MAIN_ENABLED` mặc định false, độc lập với `PASSWORD_RESET_OTP_TEST_ENABLED` mặc định false. Không được bật cả hai. Cờ test giữ nguyên allowlist backend 3001 / fixlink_payment_test ở 3308. Cờ main chỉ chấp nhận development, backend 3000, APP_HOST=127.0.0.1, database dich_vu_sua_chua ở localhost hoặc 127.0.0.1:3306; không cho query/hash trong URL, không chấp nhận production hoặc database test.

Backend chỉ đăng ký route OTP khi cờ tương ứng được bật và cấu hình hợp lệ. Cả hai cờ tắt thì giữ các route khôi phục bằng liên kết hiện có. Chưa bật cờ frontend VITE_PASSWORD_RESET_OTP_ENABLED. Giao diện và backend phải được kích hoạt đồng bộ ở bước triển khai riêng.

## Kiểm tra trước khi mở cổng backend

Khi cờ main tắt, `assertOtpDatabaseReady` trả về ngay và không truy vấn SQL. Khi bật, chỉ dùng SELECT để xác minh:

1. Database thực tế, cổng, MariaDB 10.4.32 và datadir C:/xampp/mysql/data; session SQL phải ở strict mode.
2. Đúng một bản ghi migration 20261202090000_password_reset_otp, checksum đúng file đã diễn tập, hoàn tất, chưa rollback, applied_steps_count=1.
3. Bảng InnoDB, utf8mb4_unicode_ci; đủ 16 cột với kiểu dữ liệu và nullable dự kiến; digest/ID dùng ASCII binary.
4. Khóa chính, hai unique index, index hạn dùng, khóa ngoại users cùng quy tắc RESTRICT/CASCADE và hai CHECK constraint.

Nếu thiếu hoặc sai bất kỳ điều kiện nào, server dừng trước app.listen và worker. Không tự chạy migration, sửa bảng hoặc thử lại. Log chỉ chứa mã lỗi an toàn. Luồng khởi động PayPal, webhook, AI và phân công vẫn giữ các bước kiểm tra hiện có.

SQL metadata của main chưa được chạy trong bước này. Các kiểu MariaDB và CHECK serialization cần được kiểm chứng qua kiểm tra chỉ đọc sau khi migration main được áp dụng; nếu khác, dừng và đối chiếu, không nới điều kiện tùy ý.

## File đã thay đổi

- backend/src/modules/auth/otp-test-policy.ts: thêm chính sách riêng cho main và lựa chọn chế độ OTP; giữ kiểm tra test.
- backend/src/modules/auth/otp-readiness.ts: kiểm tra sẵn sàng chỉ đọc, checksum của migration đã diễn tập.
- backend/src/modules/auth/otp-readiness.test.ts: tám kiểm thử mới cho cờ và readiness.
- backend/src/config/env.ts, backend/src/modules/auth/auth.routes.ts, backend/src/server.ts: khai báo cờ, chọn route và chặn khởi động nếu OTP main chưa sẵn sàng.
- backend/.env.example: thêm cờ mẫu false; không phải file cấu hình đang chạy.
- backend/package.json: đưa kiểm thử readiness vào test:otp-recovery.
- backend/src/scripts/otp-test-runner.ts và helper rehearsal dưới .cache: ép cờ main=false trong tiến trình test để không kế thừa nhầm cấu hình shell.

## Kết quả kiểm thử

Backend build thành công. `npm run test:otp-recovery` đạt 18/18, gồm 10 kiểm thử OTP cũ và 8 kiểm thử chính sách/readiness mới. `npm run test:password-recovery` đạt 14/14. Tổng 32/32 bài đạt; không gửi email, không gọi PayPal/Gemini và không kết nối database.

Các trường hợp mới gồm cờ tắt không SQL; cờ test không bị mở rộng sang main; từ chối sai identity/datadir/SQL mode; thiếu/sai checksum/migration chưa hoàn tất; thiếu bảng/cột/index/khóa ngoại hoặc CHECK bị nới lỏng. Có kiểm tra hash migration hiện tại vẫn khớp artifact đã diễn tập.

Frontend không đổi trong bước này. Không triển khai giao diện, không đổi hạn mức hoặc nghiệp vụ hiện tại.

## Bước tiếp theo, cần xác nhận triển khai riêng

Giữ cờ main tắt. Dừng backend/SQL client có thể ghi vào main, tạo backup mới nhất và kiểm tra baseline. Sau xác nhận, helper giới hạn đúng 3306 mới áp dụng một migration OTP đã diễn tập, ghi lịch sử checksum và đối chiếu dữ liệu cũ. Dừng nếu có lỗi; không reset, không tự chạy lại và không sửa MariaDB hệ thống.

Sau khi schema main và readiness thực tế đạt, mới bật backend main và frontend tương ứng, giữ nguyên cấu hình AI/PayPal. Tiếp đó kiểm thử email OTP thật bằng tài khoản người dùng đồng ý. Bước 4 chưa áp dụng hoặc bật OTP main.
