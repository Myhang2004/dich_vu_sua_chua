# OTP – Bước 6: khởi chạy bản chính và kiểm thử email thật

Ngày chuẩn bị và xác nhận kiểm thử: 03/12/2026. Schema main đã được xác minh hoàn tất ở Bước 5. Cấu hình khởi chạy backend/frontend đã được chuẩn bị và người dùng xác nhận đổi mật khẩu qua OTP, đăng nhập lại thành công trên main. Không chạy lại migration, không sửa .env chính.

Cập nhật kiểm thử thủ công: người dùng đã khởi chạy backend main bằng helper, đổi mật khẩu qua OTP và xác nhận đăng nhập lại thành công bằng mật khẩu mới trên bản chính 3306. Đây là kết quả người dùng xác nhận; không thu thập OTP hoặc mật khẩu trong chat. Các bước hướng dẫn bên dưới được giữ để chạy lại hệ thống sau này, không cần áp dụng lại migration.

Kiểm tra chuẩn bị đã đạt: frontend TypeScript/build mặc định và build profile OTP main thành công; cấu hình được kiểm tra đúng cổng 5173, proxy 3000 và các cờ OTP/PayPal test; helper TypeScript và hai script PowerShell kiểm tra cú pháp đạt. Còn cảnh báo bundle lớn đã có trước. Chưa khởi động server, giải mã khóa, gửi email hoặc ghi database trong lần chuẩn bị này. Tại thời điểm kiểm tra, 3000/5173 trống và 3306 đang chạy.

## Cách khởi chạy

Giữ MariaDB XAMPP 3306 hoạt động. Backend chính chỉ chạy một tiến trình trên cổng 3000; dừng đúng backend cũ bằng Ctrl+C nếu cổng đã được dùng.

Backend trong PowerShell:

```powershell
& "D:\DATN\.cache\otp-main-preparation\run-main-otp-backend.ps1"
```

Helper gọi lại helper AI hiện có với tùy chọn EnablePasswordResetOtp. Cờ OTP main=true và OTP test=false chỉ đặt trên tiến trình con, không ghi vào .env và không giữ trong shell cha. Khóa Gemini vẫn được lấy bằng cơ chế DPAPI hiện có; không hiển thị hoặc lưu lại khóa. Nhập FREE tại câu hỏi Free Tier như cách chạy trước đây nếu project vẫn chưa liên kết billing.

Khi thành công phải thấy `Main OTP startup verified` và `Home Repair API đã khởi động` tại cổng 3000. Backend kiểm tra migration/schema/datadir thực tế và sự hiện diện cấu hình SMTP trước khi chạy. Kiểm tra SMTP ở đây chỉ là cấu hình đủ, chưa phải kiểm chứng gửi email thành công. Không tự gửi OTP hoặc gọi Gemini khi khởi động. Worker phân công và PayPal/webhook dùng đường khởi động bình thường hiện có.

Frontend trong terminal khác:

```powershell
Set-Location "D:\DATN\frontend"
npm run dev:main-otp
```

Profile `vite.otp-main.config.ts` kế thừa cấu hình chính, bật giao diện OTP, cố định cổng 5173 với strictPort và proxy /api, /uploads sang 3000. Không gọi backend test 3001, không bật chế độ PayPal webhook-only test, không sửa cấu hình frontend test. Nếu 5173 đang chạy frontend cũ thì dừng đúng terminal đó trước, không tự đổi sang cổng khác.

Truy cập `http://localhost:5173/forgot-password` hoặc cùng hostname mà khách vẫn dùng ở bản chính. Ngrok không cần cho OTP email; khi kiểm thử PayPal webhook vẫn giữ ngrok trỏ backend 3000 như trước.

## Kiểm thử thủ công trên main

1. Mở Quên mật khẩu, nhập email tài khoản chính mà người dùng sở hữu và đồng ý kiểm thử.
2. Kiểm tra hộp thư và thư rác, nhập OTP 6 số trong 5 phút; không gửi OTP vào chat. Không yêu cầu gửi lại trước 60 giây.
3. Đặt mật khẩu mới và nhập xác nhận theo chính sách hiện có. Chỉ thao tác cuối này mới đổi mật khẩu tài khoản chính và vô hiệu hóa phiên đăng nhập cũ.
4. Đăng nhập bằng mật khẩu mới, kiểm tra đúng vai trò và giao diện. Mật khẩu đã đổi trên test 3308 không tự áp dụng vào main 3306.
5. Báo kết quả thành công hoặc mã lỗi an toàn; không gửi mật khẩu, OTP, reset grant, token hoặc cấu hình SMTP.

Các kiểm thử sai/hết hạn/dùng lại/đồng thời đã đạt trên 3308. Không chạy integration tạo tài khoản hoặc cố nhập sai nhiều lần trên tài khoản thật ở main.

## File liên quan và giới hạn

- frontend/vite.otp-main.config.ts: profile frontend main riêng.
- frontend/package.json: lệnh dev:main-otp.
- frontend/tsconfig.node.json: kiểm tra kiểu cho cấu hình mới.
- .cache/otp-main-preparation/run-main-otp-backend.ps1: wrapper kiểm tra audit migration rồi khởi chạy AI+OTP.
- .cache/gemini-main-preparation/run-main-ai-backend.ps1: thêm hai tùy chọn EnablePasswordResetOtp và CheckOnly; cách gọi cũ vẫn được giữ.
- .cache/gemini-main-preparation/main-ai-backend.mts: kiểm tra readiness OTP và cấu hình SMTP khi cờ OTP bật.

Helper nằm dưới .cache được Git bỏ qua; cần giữ thư mục này trên máy đang demo. Nếu sau này triển khai sang máy khác phải có quy trình cấu hình tương đương, không sao chép khóa hoặc mật khẩu vào Git.

Profile main riêng phải được dùng mỗi lần muốn chạy OTP. `npm run dev` frontend vẫn là profile mặc định; không tự bật OTP nếu không có cờ. Tắt tiến trình OTP không hoàn tác mật khẩu đã được đổi thành công.
