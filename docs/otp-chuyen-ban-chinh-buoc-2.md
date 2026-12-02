# OTP – Bước 2: chuẩn bị migration và rà soát kích hoạt

Ngày kiểm tra: 02/12/2026. Bước này chỉ chuẩn bị source và kiểm tra offline, không kết nối hoặc thay đổi database, không sửa `.env` chính.

## Thay đổi đã chuẩn bị

- `backend/prisma/migrations/20261202090000_password_reset_otp/migration.sql`: một câu CREATE TABLE cho `password_reset_challenges`. DDL khớp bản draft đã kiểm thử trên 3308, chỉ khác phần chú thích.
- `backend/prisma/schema.prisma`: bổ sung model `PasswordResetChallenge` và quan hệ một-một tùy chọn với `User`. Quan hệ trong schema không thêm cột vào bảng users.
- Hai file `.env.example`: ghi rõ cờ backend test và cờ giao diện mặc định tắt. Đây là file mẫu, không phải cấu hình đang chạy.

Migration không sửa tài khoản, mật khẩu, phiên đăng nhập hoặc dữ liệu nghiệp vụ cũ. Có 16 cột, một khóa chính, hai unique index, một index hạn dùng, một khóa ngoại và hai CHECK constraint. Unique user_id giới hạn một challenge hiện hành cho mỗi tài khoản; unique reset_grant_digest chống trùng grant. Cột grant nullable cho phép các challenge chưa xác minh cùng có NULL. Digest và ID dùng ASCII binary để so sánh chính xác; toàn bảng dùng InnoDB, utf8mb4_unicode_ci.

Prisma không biểu diễn đầy đủ collation từng cột và CHECK constraint. SQL migration là nguồn xác định hai phần này; không dùng db push để thay thế. updated_at được adapter OTP cập nhật rõ ràng trong SQL, model giữ mặc định CURRENT_TIMESTAMP tương ứng, không tự thêm ON UPDATE.

## Kết quả kiểm tra

- Prisma validate và generate thành công bằng `prisma.phase1.config.ts`, cấu hình offline không tải `.env`, trỏ cổng giả 1; không truy vấn database.
- Backend build đạt; 10 test OTP và 14 test khôi phục bằng liên kết đạt.
- Frontend build đạt; còn cảnh báo bundle lớn hơn 500 kB đã có trước, không phải lỗi build.
- Các bài trên không gửi email, không gọi Gemini/PayPal, không chạy integration ghi database hoặc migration.

## Rà soát cơ chế bật/tắt

Backend hiện chỉ bật các route OTP khi PASSWORD_RESET_OTP_TEST_ENABLED=true và đồng thời đúng môi trường test, backend 3001, host 127.0.0.1, database fixlink_payment_test trên 3308. Cờ này mặc định false và tiếp tục từ chối bản chính 3306.

Khi cờ tắt, authRouter giữ luồng khôi phục bằng liên kết; khởi tạo OTP service không tự truy vấn bảng challenge. Frontend chọn giao diện OTP bằng VITE_PASSWORD_RESET_OTP_ENABLED; không bật cờ frontend riêng khi backend chưa hỗ trợ.

Chưa thêm hoặc bật cờ OTP main trong bước này. Không thể chỉ đổi cờ test thành true để chạy OTP trên 3306. Đường khởi động AI, PayPal, webhook và worker phân công được giữ nguyên.

## Bước tiếp theo, chưa thực hiện

1. Diễn tập đúng migration chính thức trên clone `fixlink_otp_backup_1796198401452_1fd95e3d` tại 3308 đã phục hồi ở Bước 1. Kiểm tra lại danh tính và baseline, sao lưu clone, kiểm tra lịch sử migration trước khi ghi. Không áp dụng lại lên fixlink_payment_test vì bảng OTP đã được thêm thủ công ở đó.
2. Sau diễn tập, đối chiếu 38 bảng cũ, kiểm tra đầy đủ ràng buộc và các test giao dịch. Nếu bất kỳ bước nào lỗi thì dừng, không reset hoặc tự chạy lại.
3. Chuẩn bị cờ main riêng mặc định false và kiểm tra chỉ đọc trước khi server mở cổng: đúng database/port/datadir, migration hoàn tất, bảng và ràng buộc sẵn sàng. Kiểm thử cờ tắt không truy vấn bảng mới; không nới lỏng cờ test hiện tại.
4. Chỉ sau xác nhận riêng mới backup mới nhất và áp dụng migration lên 3306. MariaDB DDL không được giả định có thể rollback bằng transaction; nếu lỗi phải dừng và kiểm tra trạng thái thực tế.
5. Cuối cùng mới bật route backend và giao diện main đồng bộ, kiểm thử email thật. Mật khẩu đã đổi ở 3308 không tự chuyển sang 3306. Việc tắt OTP không hoàn tác mật khẩu đã được khách đổi thành công.

Không chạy migrate deploy/dev/db push trên bản chính trong lúc chuẩn bị. File migration mới nằm trong repository có thể được Prisma phát hiện ở lần triển khai sau; cần review và xác nhận đích trước mọi lệnh áp dụng migration.
