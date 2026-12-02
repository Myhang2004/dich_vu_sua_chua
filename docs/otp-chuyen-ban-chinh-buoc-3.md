# OTP – Bước 3: diễn tập migration trên clone 3308

Trạng thái ngày 02/12/2026: diễn tập hoàn tất thành công. Đã đọc audit và đối chiếu lại hash file backup cùng migration với bằng chứng của lần chạy; không chạy lại migration.

## Kết quả đã xác minh

Audit: `.cache/otp-main-preparation/rehearsal-1796199420444-015a355d/result.json`.

- success=true, stage=COMPLETE, đúng clone trên cổng 3308.
- Migration chính thức đã áp dụng, bảng OTP đã tạo và ràng buộc được xác minh.
- Đạt 5/5 trường hợp kiểm tra ràng buộc và xác minh rollback.
- Đạt 9/9 bài integration OTP, gồm chống dùng lại, đồng thời, rollback và đăng nhập/phân quyền.
- 37 bảng nghiệp vụ cũ nguyên vẹn; lịch sử migration chỉ thêm bản ghi đã dự kiến. Sau khi dọn dữ liệu thử, các dòng cũ trên clone không thay đổi; bộ đếm AUTO_INCREMENT trên clone có thể tăng.
- Database demo fixlink_payment_test và file .env chính không thay đổi.
- main3306Connected=false: helper không kết nối bản chính. Không gửi email thật; SMTP chỉ giả lập.

Đây là kết quả diễn tập trên clone, chưa phải kết quả triển khai OTP lên 3306. Bước tiếp theo là chuẩn bị cờ kích hoạt main và kiểm tra sẵn sàng mặc định tắt; áp dụng SQL lên 3306 vẫn cần xác nhận riêng.

## Phạm vi cố định

Chỉ áp dụng `20261202090000_password_reset_otp` lên `fixlink_otp_backup_1796198401452_1fd95e3d` ở 127.0.0.1:3308, datadir D:/DATN/.cache/mariadb-payment-3308/data. Helper không kết nối 3306/3307 và không tải cấu hình `.env` làm runtime; chỉ hash file `.env` để phát hiện thay đổi. Database `fixlink_payment_test` được đọc đối chiếu trước/sau, không ghi.

Helper nội bộ: `.cache/otp-main-preparation/rehearse-otp.mts`, chạy qua `.cache/otp-main-preparation/run-rehearsal.ps1`. Các file này và backup SQL được Git bỏ qua. Mật khẩu nhập ẩn trong PowerShell, truyền qua stdin, không đặt trong argv, báo cáo hoặc file. Công cụ mysqldump dùng biến môi trường tạm của tiến trình con.

## Những kiểm tra sẽ chạy

1. Kiểm tra danh tính instance, cổng backend 3001 trống, không có SQL client đang sử dụng clone/test; giữ named lock chống hai lần diễn tập đồng thời.
2. Đối chiếu đủ baseline 38 bảng đã phục hồi ở Bước 1 và hash backup nguồn. Nếu bảng OTP hoặc migration đã tồn tại, hoặc baseline thay đổi, dừng; không tự xóa/reset.
3. Sao lưu clone ra file mới, xác minh dump hoàn tất, đủ bảng, lưu SHA256 và snapshot metadata/dữ liệu cũ.
4. Chỉ thực thi đúng một CREATE TABLE từ migration đã review. Kiểm tra 16 cột, collation ASCII binary, các constraint/index; sau đó ghi đúng một bản ghi lịch sử migration với checksum file chính thức. Không chạy migrate deploy/dev/db push. DDL MariaDB không được giả định có rollback.
5. Kiểm tra thực tế năm trường hợp bị từ chối: khóa ngoại mồ côi, số lần sai >5, grant thiếu hạn dùng, trùng tài khoản và trùng grant. Toàn bộ dữ liệu thử của nhóm này phải rollback.
6. Chạy lại chín bài integration OTP với Prisma/MariaDB thật và SMTP giả lập: đúng/sai/hết hạn/gửi lại/dùng lại, đồng thời, rollback và đăng nhập/phân quyền. Dùng lại service trực tiếp; không nới allowlist route OTP test để cho phép clone. HTTP đăng nhập/phân quyền chỉ mở tạm cổng 3001, không chạy worker.
7. Chỉ dọn tài khoản tổng hợp do bài test mới tạo; so sánh số dòng/checksum và cấu trúc sau khi dọn. AUTO_INCREMENT trên clone có thể tăng do insert/rollback; ghi rõ và bỏ riêng giá trị bộ đếm này khi so cấu trúc sau integration. Khi áp dụng migration thì 37 bảng nghiệp vụ phải nguyên vẹn; bảng thứ 38 `_prisma_migrations` chỉ được thêm đúng bản ghi mới, các bản ghi cũ giữ nguyên.

## Thao tác người dùng

Giữ MariaDB 3308 hoạt động, đóng riêng backend 3001 và các phiên SQL dùng clone hoặc fixlink_payment_test. Chạy:

```powershell
& "D:\DATN\.cache\otp-main-preparation\run-rehearsal.ps1"
```

Nhập mật khẩu root TEST 3308 tại lời nhắc ẩn; không gửi vào chat. Gửi kết quả cuối. Nếu STOPPED thì dừng, không chạy lại hoặc reset. Chỉ sau khi kiểm tra audit thành công mới chuẩn bị kích hoạt OTP main; chưa có sự cho phép áp dụng lên 3306 ở bước này.
