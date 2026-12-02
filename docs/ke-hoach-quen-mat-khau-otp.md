# Chuyển chức năng quên mật khẩu sang OTP email

Trạng thái ngày 02/12/2026: hoàn thành triển khai và kiểm thử OTP riêng trên fixlink_payment_test, cổng 3308, backend 3001 và frontend 5174. Đã đọc audit xác nhận bảng OTP đủ ràng buộc và 35 bảng cũ không thay đổi khi thêm bảng. 9/9 kiểm thử integration đạt trên MariaDB thật; dữ liệu có sẵn không thay đổi sau integration và tài khoản tổng hợp đã dọn. SMTP trong integration là giả lập. Ở bước kiểm thử thủ công SMTP thật, người dùng đã cung cấp ảnh đặt lại mật khẩu thành công và xác nhận đăng nhập được bằng mật khẩu mới. Luồng liên kết trên bản chính giữ nguyên; OTP chưa được áp dụng lên 3306.

## Cấu hình email

Các tên biến SMTP_HOST, SMTP_PORT, SMTP_SECURE, SMTP_USER, SMTP_PASSWORD và MAIL_FROM đã tồn tại và có nội dung trong cấu hình hiện tại. Đây chỉ là kiểm tra sự hiện diện, chưa chứng minh SMTP đăng nhập hoặc gửi thư thành công. Không sao chép giá trị vào tài liệu.

Email nhận kiểm thử phải thuộc tài khoản FixLink do người dùng sở hữu và đã xác nhận. Địa chỉ nhận không bắt buộc có đuôi gmail.com; không lưu địa chỉ cụ thể trong source. Không yêu cầu người dùng cung cấp mật khẩu hộp thư hoặc OTP trong chat.

## Thay đổi database đề xuất

Chỉ thêm một bảng password_reset_challenges, SQL ở backend/prisma/drafts/password-reset-otp.sql đã được thực hiện trên database test 3308. Chưa đưa SQL vào thư mục migration tự động; schema database chính không thay đổi.

Store OTP sử dụng SQL tham số hóa qua Prisma transaction, không cần thay đổi Prisma client/schema đang phục vụ 3306. SQL test không cập nhật _prisma_migrations; khi triển khai chính sẽ cần chốt migration Prisma tương ứng để tránh lệch lịch sử schema.

Bảng liên kết users qua user_id duy nhất: một tài khoản có một lượt khôi phục hiện hành. Lưu HMAC của OTP và mã cấp quyền đặt lại, thời hạn, thời điểm gửi, số lần nhập sai, thời gian tạm chặn, dấu xác minh và sử dụng. Không lưu OTP, mật khẩu hoặc mã cấp quyền dạng rõ.

credential_version và email_fingerprint ràng buộc lượt khôi phục với thông tin tài khoản tại lúc cấp mã. Nếu mật khẩu/phiên bản bảo mật hoặc email thay đổi, lượt cũ không còn hợp lệ.

## Luồng xử lý

1. Nhập email: phản hồi chung và mã lượt ngẫu nhiên, không tiết lộ tài khoản có tồn tại. Gửi email bất đồng bộ nếu tài khoản hợp lệ và SMTP khả dụng. Tạo OTP bằng bộ sinh số ngẫu nhiên bảo mật, giữ đủ sáu chữ số kể cả số 0 đầu.
2. OTP hết hạn sau 5 phút. Gửi lại sớm nhất sau 60 giây; vô hiệu hóa cả OTP và quyền đặt lại cũ. Việc gửi lại không xóa bộ đếm nhập sai trong cửa sổ kiểm soát hiện hành.
3. Sai tối đa 5 lần: khóa riêng luồng khôi phục 15 phút, không khóa đăng nhập thông thường. Kết hợp giới hạn theo email và IP; kiểm tra, tăng bộ đếm bằng transaction/khóa hàng để các yêu cầu đồng thời không vượt giới hạn.
4. OTP đúng: tiêu thụ OTP, phát mã cấp quyền ngẫu nhiên dùng một lần, hiệu lực 5 phút. Backend chỉ chấp nhận mã này để đặt mật khẩu, không tin cờ đã xác minh từ frontend. Mã không được lưu ở localStorage hoặc log.
5. Đặt lại: giữ chính sách mật khẩu hiện tại, băm bằng bcrypt ngoài transaction. Trong transaction ngắn, kiểm tra lại quyền, trạng thái và phiên bản tài khoản, tiêu thụ quyền, cập nhật mật khẩu, tăng tokenVersion, thu hồi refresh token và ghi PASSWORD_CHANGED cùng lúc. Rollback tất cả nếu lỗi. Không giữ transaction khi gửi email.
6. Gửi thông báo mật khẩu đã đổi, không chứa mật khẩu. Yêu cầu đăng nhập lại.

## Phạm vi triển khai và kiểm thử

- Xác minh đúng host/port/tên database/datadir 3308, sao lưu test và kiểm tra phục hồi trước khi áp dụng bản migration được duyệt.
- Bổ sung model Prisma chính thức và migration sau khi chốt thiết kế; không tự áp dụng trên 3306.
- Bổ sung API yêu cầu/gửi lại OTP, xác minh OTP và đặt mật khẩu bằng quyền đã xác minh; chuyển giao diện thành ba bước email, OTP, mật khẩu mới.
- Kiểm thử cô lập: hết hạn, gửi lại, đủ sáu số, sai 5 lần, spam nhiều IP/email, dùng lại, OTP cũ sau gửi lại, hai xác minh/đặt lại đồng thời, rollback, tài khoản không tồn tại hoặc bị ngừng hoạt động, SMTP lỗi.
- Chỉ gửi OTP thật đến email kiểm thử đã được người dùng chỉ định. Không sửa mật khẩu của tài khoản chính để thử tự động. Lần đặt lại thực tế do người dùng thực hiện trên tài khoản của mình.
- Sau khi đạt trên 3308, báo cáo bằng chứng rồi mới xin áp dụng thay đổi trên 3306. PayPal, Matching, voucher và AI không nằm trong phạm vi thay đổi.

## Chạy bản test riêng

Giữ MariaDB 3308 chạy. Đóng backend test 3001 và các phiên SQL đang dùng database test trước bước thêm bảng. Không dừng bản chính.

PowerShell, nhập mật khẩu root 3308 tại lời nhắc ẩn:

```powershell
& "D:\DATN\scripts\run-otp-test.ps1" -Mode migrate
```

Helper xác minh port, database, datadir và phiên bản; sao lưu SQL có tên riêng dưới .cache/otp-recovery, kiểm tra bảng trong dump và SHA-256, thêm đúng một bảng rồi đối chiếu checksum/số dòng/cấu trúc các bảng cũ. Không tự tạo database hoặc áp dụng lại bảng đã tồn tại. Nếu STOPPED, dừng và kiểm tra audit trước khi thao tác tiếp. Bản sao lưu chưa được diễn tập phục hồi ở bước này.

Sau khi bước trên được xác nhận đạt:

```powershell
& "D:\DATN\scripts\run-otp-test.ps1" -Mode integration
```

Kiểm thử dùng tài khoản tổng hợp mới và SMTP giả lập; chỉ dọn các bản ghi do bài test tạo. Không đổi mật khẩu tài khoản đã tồn tại. Báo cáo kiểm thử chỉ xuất số lượng và kết quả, không xuất OTP, email người dùng hoặc token.

Sau khi integration đạt, chạy backend test sử dụng SMTP thật hiện có:

```powershell
& "D:\DATN\scripts\run-otp-test.ps1" -Mode backend
```

Backend này chỉ khởi động app, không khởi động assignment worker. Cờ PASSWORD_RESET_OTP_TEST_ENABLED bị từ chối nếu kết nối không đúng môi trường test, kể cả khi vô tình bật trên cổng 3000/3306.

Frontend, terminal riêng:

```powershell
Set-Location "D:\DATN\frontend"
npm run dev -- --config vite.otp-test.config.ts
```

Mở http://127.0.0.1:5174/forgot-password. Nhập email đã đăng ký trong database test. Người dùng tự nhận OTP và thực hiện đặt lại mật khẩu; không gửi OTP/mật khẩu vào chat. Chưa thể kết luận gửi thư thành công chỉ vì cấu hình SMTP tồn tại.

## Kiểm chứng tại mã nguồn

- 14 bài kiểm thử luồng liên kết hiện tại đạt.
- 10 bài OTP cô lập đạt: chốt bảo vệ database chính, OTP sáu số và HMAC, đúng/sai/hết hạn, gửi lại, dùng lại, đồng thời, rollback và chuyển kiểu INT UNSIGNED của adapter MariaDB.
- Backend build/TypeScript và frontend build đạt. Kết quả này không thay thế kiểm thử database thật hoặc gửi email thật.
- Audit áp dụng SQL: .cache/otp-recovery/1796195592152-c38fc0c5/result.json. Sao lưu đủ 35 bảng trước thay đổi, có SHA-256; constraintsVerified=true, existingTablesUnchanged=true, main3306Connected=false, mainEnvChanged=false, prismaMigrationHistoryChanged=false. Không tuyên bố đã diễn tập phục hồi bản sao lưu mới.
- Audit integration đạt: .cache/otp-recovery/1796196042811-d28734c1/result.json. testsPassed=9, existingDataUnchanged=true, syntheticFixturesRemoved=true, smtp=STUB_ONLY, realEmailSent=false. Không kết nối database chính và không sửa .env chính.
- Kiểm thử thủ công email thật: người dùng cung cấp ảnh màn hình "Đặt lại mật khẩu thành công" và xác nhận đăng nhập được bằng mật khẩu mới trên bản test. Đây là bằng chứng từ giao diện và xác nhận của người dùng, tách biệt với integration SMTP giả lập; không thu thập OTP/mật khẩu hoặc tự truy vấn tài khoản thật để kiểm tra. Việc đổi mật khẩu này chỉ diễn ra ở tài khoản trong database test, không đồng bộ mật khẩu sang database chính 3306.

## Các file của bước OTP

- backend/src/modules/auth/otp-recovery.ts: quy tắc cấp OTP, xác minh và tiêu thụ quyền đặt lại.
- backend/src/modules/auth/otp-recovery.store.ts: lưu HMAC, khóa tài khoản theo thứ tự cố định, transaction và chuẩn hóa số nguyên từ SQL thô.
- backend/src/modules/auth/otp-recovery.service.ts: kết nối store với SMTP và bcrypt hiện có.
- backend/src/modules/auth/otp-test-policy.ts: chốt chỉ cho phép đúng môi trường test được duyệt.
- backend/src/modules/auth/otp-recovery.test.ts: kiểm thử cô lập và hồi quy.
- backend/src/modules/auth/auth.routes.ts, auth.schema.ts, config/env.ts: route, validation và cờ test mặc định tắt.
- backend/src/shared/email/booking-email.ts: bổ sung email OTP, không gửi mật khẩu.
- backend/src/scripts/otp-recovery.integration.ts, otp-test-runner.ts và scripts/run-otp-test.ps1: kiểm thử MariaDB, sao lưu, áp dụng SQL được duyệt và khởi chạy test an toàn.
- backend/package.json: lệnh test:otp-recovery.
- frontend/src/pages/OtpRecoveryPage.tsx, App.tsx, api/http.ts và vite.otp-test.config.ts: ba bước khôi phục và cấu hình frontend 5174 riêng.
- backend/prisma/drafts/password-reset-otp.sql: SQL đã thực hiện duy nhất trên test 3308. Không ALTER/DROP bảng cũ, không chạy migration chính.

Lưu ý: các file password-recovery.* và PasswordRecoveryPage.tsx thuộc luồng liên kết đã viết trước bước OTP; thay đổi InspectionBankTransfer.tsx có sẵn từ yêu cầu bỏ chuyển khoản QR, không phải thay đổi của bước OTP.
