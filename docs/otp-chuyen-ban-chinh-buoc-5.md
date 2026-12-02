# OTP – Bước 5: áp dụng migration trên bản chính

Ngày chuẩn bị: 02/12/2026. Người dùng đã đồng ý bước backup mới nhất và áp dụng migration OTP lên 3306. Ngày xác minh kết quả: 03/12/2026. Người dùng đã chạy helper thành công; đã đọc audit và đối chiếu SHA256 của backup và migration, không chạy lại SQL.

## Kết quả đã xác minh

Audit: `.cache/otp-main-preparation/main-apply-1796230893421-d6fc8277/result.json`.

- success=true, stage=COMPLETE, đúng dich_vu_sua_chua trên cổng 3306.
- Backup mới đã phục hồi và đối chiếu thành công trên clone 3308 `fixlink_otp_final_restore_1796230893421_d6fc8277` trước khi áp dụng main.
- Migration 20261202090000_password_reset_otp đã áp dụng; bảng OTP được tạo và còn rỗng. Kiểm tra readiness main thực tế đạt.
- 37 bảng nghiệp vụ cũ và các dòng lịch sử migration cũ giữ nguyên; chỉ thêm bảng OTP và một dòng lịch sử đã dự kiến.
- Database demo 3308, .env chính và SQL mode toàn server không thay đổi.
- mainOtpEnabled=false, realEmailSent=false: chưa bật OTP hoặc gửi email thật trong bước áp dụng schema.

Backup: `.cache/otp-main-preparation/main-apply-1796230893421-d6fc8277/dich_vu_sua_chua-before-otp.sql`. Hash artifact đã đối chiếu lại với audit. Source trước triển khai đã được sao lưu và kiểm chứng 382 file tại `.cache/otp-main-preparation/source-1796229646617-a2b1274a`.

Bước tiếp theo là kích hoạt đồng bộ backend/frontend bản chính và kiểm thử OTP email thật; chưa thực hiện trong lần xác minh audit này. Không chạy lại helper migration đã thành công.

## Phạm vi được thực hiện

Main: dich_vu_sua_chua, 127.0.0.1:3306, MariaDB 10.4.32, datadir C:/xampp/mysql/data. Chỉ tạo bảng password_reset_challenges và thêm một bản ghi migration 20261202090000_password_reset_otp. Không thay đổi mật khẩu, dữ liệu người dùng, phiên đăng nhập hoặc nghiệp vụ cũ. Không bật OTP, gửi email hoặc sửa .env.

Test: instance 3308 độc lập. Chỉ đọc clone đã diễn tập và fixlink_payment_test; tạo một clone phục hồi mới tên fixlink_otp_final_restore_<timestamp>_<random> để kiểm chứng backup main mới nhất. Không ghi đè database test đang có, không sao chép bảng hệ thống mysql, không truy cập 3307.

## Helper và thứ tự xử lý

Helper nội bộ `.cache/otp-main-preparation/apply-main-otp.mts`, wrapper `.cache/otp-main-preparation/run-apply-main.ps1`. Cần switch -ApplyReviewedOtpMigration để chạy. Mật khẩu root test nhập ẩn qua stdin; kết nối main lấy từ cấu hình hiện tại trong bộ nhớ, không in hoặc ghi giá trị bí mật.

1. Kiểm tra backend 3000/3001 đã dừng, 3306/3308 đúng danh tính/datadir, không có SQL client khác trên database main, cờ OTP vẫn tắt, đủ dung lượng backup. Kiểm tra artifact migration khớp checksum đã diễn tập và bằng chứng diễn tập đạt 5 kiểm tra ràng buộc + 9 integration test.
2. Dùng chính phần kiểm tra schema của backend để đọc schema OTP trên clone diễn tập. Nếu metadata MariaDB không đáp ứng thì dừng trước khi ghi main. Phần kiểm tra này được tách thành hàm dùng chung; kiểm tra identity main của server vẫn giữ nguyên.
3. Đọc baseline mới nhất 38 bảng, lịch sử migration và SQL mode toàn server. Không chấp nhận OTP đã tồn tại, migration lỗi/chưa hoàn tất hoặc stored object cần review riêng. Session main đặt READ ONLY trong giai đoạn sao lưu.
4. Tạo SQL backup mới, không ghi đè; kiểm tra dump hoàn tất, danh sách đủ 38 bảng và SHA256. Phục hồi vào clone mới trên 3308; phải khớp cấu trúc, số dòng và checksum của tất cả bảng nguồn.
5. Kiểm tra lại main không đổi và các backend vẫn dừng. Chỉ sau khi backup phục hồi khớp mới chuyển session main sang READ WRITE, xác minh đích và thực thi một CREATE TABLE đã review, rồi thêm một bản ghi lịch sử migration với checksum chính thức.
6. Trở lại READ ONLY, bật strict mode cho riêng session kiểm tra và gọi readiness main thực tế. Không SET GLOBAL, sửa my.ini hoặc bảng quyền.
7. Xác minh bảng mới rỗng, tổng 39 bảng; 37 bảng nghiệp vụ cũ giữ nguyên cấu trúc/số dòng/checksum. Bảng _prisma_migrations giữ nguyên cấu trúc và các dòng cũ, chỉ thêm đúng một dòng. Kiểm tra .env, SQL mode toàn server và database demo 3308 không đổi.

Audit và backup được lưu dưới .cache/otp-main-preparation/main-apply-<timestamp>-<random>, Git bỏ qua. Không ghi dữ liệu cá nhân từ backup vào báo cáo.

## Kiểm tra chuẩn bị

Backend build thành công; 18 bài OTP/readiness và 14 bài khôi phục bằng liên kết đều đạt. TypeScript helper và PowerShell wrapper phân tích cú pháp thành công. Không chạy helper bằng thông tin xác thực giả, không chạy kiểm thử ghi trên main. Cổng TCP đã kiểm tra: 3000/3001 trống, 3306/3308 đang lắng nghe tại thời điểm chuẩn bị.

## Lệnh người dùng chạy

Đóng các phiên SQL dùng database main, giữ MariaDB 3306/3308 hoạt động và backend 3000/3001 dừng:

```powershell
& "D:\DATN\.cache\otp-main-preparation\run-apply-main.ps1" -ApplyReviewedOtpMigration
```

Nhập mật khẩu root TEST 3308 tại lời nhắc ẩn. Không gửi mật khẩu, OTP hoặc nội dung SQL backup vào chat. Gửi kết quả cuối. Nếu STOPPED, dừng và báo cáo; không chạy lại, reset, repair hoặc tự áp dụng migration khác. DDL MariaDB không được coi là có thể rollback bằng transaction. Nếu tạo bảng thành công nhưng bước sau lỗi, phải kiểm tra trạng thái thực tế trước khi quyết định tiếp theo.

Bước này chỉ chuẩn bị schema main. Chỉ sau khi audit thành công được xác minh mới hướng dẫn bật đồng bộ backend/frontend và kiểm thử OTP thật.
