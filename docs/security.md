# Nguyên tắc bảo mật

## Bí mật và cấu hình

- Chỉ `.env.example` được commit; `.env` thật luôn bị Git bỏ qua.
- Không hard-code hostname, database name, credential, JWT secret hoặc URL triển khai.
- Access secret và refresh secret phải khác nhau, dài tối thiểu 64 ký tự.
- Production bắt buộc HTTPS origin và cookie `Secure`.

## Xác thực

- Không có API đăng ký tài khoản `ADMIN` công khai.
- Mật khẩu được băm bằng bcrypt với work factor cấu hình qua env, tối thiểu 10.
- Mật khẩu bcrypt bị giới hạn 72 byte, không bị âm thầm cắt ngắn.
- Access token ngắn hạn; access token Admin ngắn hơn tài khoản thông thường.
- Refresh token chỉ truyền bằng cookie `HttpOnly`, `Secure` ở production và
  `SameSite=Strict` mặc định.
- Frontend không lưu access token hoặc refresh token trong `localStorage` hay
  `sessionStorage`.
- Refresh token lưu trong database dưới dạng SHA-256 hash, được rotation theo
  token family và có khả năng thu hồi.
- JWT cố định thuật toán, issuer, audience, token type, `jti` và token version.

## Chống tấn công đăng nhập

- Rate limit độc lập cho API chung và endpoint xác thực.
- Theo dõi số lần đăng nhập sai và khóa tài khoản tạm thời.
- Phản hồi đăng nhập dùng thông báo chung, không tiết lộ email có tồn tại.
- Ghi security audit log cho đăng nhập, khóa tài khoản, refresh-token reuse,
  thay đổi mật khẩu, truy cập bị từ chối và thao tác Admin.
- Admin phải bật MFA trước khi hệ thống được triển khai thật; MVP không được
  công bố Internet khi MFA Admin chưa hoàn thiện.

## API

- Helmet cung cấp security headers và Express không phát lộ `X-Powered-By`.
- CORS sử dụng allowlist từ env, không dùng wildcard khi gửi credential.
- Giới hạn kích thước JSON/form, số tham số, request timeout và connection pool.
- Response lỗi không trả stack trace, database name, filesystem path hoặc chi
  tiết exception nội bộ.
- Mỗi response có request ID ngẫu nhiên để đối chiếu log nội bộ.

## Database

- Ứng dụng production dùng tài khoản database riêng, quyền tối thiểu; không dùng
  `root`.
- Migration credential tách khỏi runtime credential khi triển khai thật.
- Security audit log và lịch sử trạng thái chỉ được thêm mới qua service layer.
