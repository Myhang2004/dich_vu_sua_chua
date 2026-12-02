# Chuyển OTP sang bản chính — kết quả bước 1

Ngày kiểm tra: 02/12/2026. Phạm vi được thực hiện: kiểm tra Git, sao lưu source và database chính, diễn tập phục hồi trên một clone mới thuộc instance test 3308. Chưa triển khai OTP trên bản chính.

## Source và Git

Đã sao lưu, đối chiếu SHA-256 của 374 file, gồm các thay đổi chưa commit, module OTP backend/frontend và 22 file SQL migration hiện có.

Bản sao: `.cache/otp-main-preparation/source-1796197898948-a2eb6e3b/source/`.

Manifest, kết quả xác minh, Git HEAD và Git status được lưu cùng thư mục cha. Không commit, push, reset Git hoặc xóa file. Bản source không chứa `.env` thật, dependency, dữ liệu upload hoặc thư mục cache; `.env` hiện có được giữ nguyên tại chỗ. Đây là bản sao source, không phải bản sao toàn bộ ổ đĩa hoặc media upload.

## Database

Nguồn đã xác minh: `dich_vu_sua_chua` trên MariaDB 10.4.32, cổng 3306, datadir XAMPP riêng. Backend 3000/3001 đã dừng trước khi thực hiện. Kết nối kiểm tra nguồn đặt chế độ transaction chỉ đọc.

Backup SQL mới, không ghi đè backup cũ:

`.cache/otp-main-preparation/database-1796198401452-1fd95e3d/dich_vu_sua_chua-before-otp.sql`

SHA-256:

`a8fa46f9a1761b79db7ee2bb82010995cfe9ab0e775fe0a7fbf887d22886dc57`

Đã phục hồi vào database mới `fixlink_otp_backup_1796198401452_1fd95e3d` trên instance 3308 độc lập. Clone này chỉ phục vụ kiểm chứng backup; không phải database đang chạy demo OTP. Không sao chép các bảng quyền hệ thống mysql và không sửa cấu hình MariaDB.

Đã đối chiếu đủ 38 bảng: cấu trúc, số dòng và checksum khớp nguồn. Đã kiểm tra nguồn trước/sau và xác nhận không thay đổi. Database `fixlink_payment_test` đang dùng để kiểm thử OTP cũng không thay đổi. Các thông tin cá nhân trong SQL backup chỉ nằm dưới `.cache` được Git bỏ qua, không sao chép vào báo cáo này.

Audit: `.cache/otp-main-preparation/database-1796198401452-1fd95e3d/result.json`.

Các kết quả: `success=true`, `restoreVerified=true`, `mainDataUnchanged=true`, `existingOtpTestUnchanged=true`, `mainEnvUnchanged=true`, `mainOtpTableAbsent=true`, `migrationsRun=false`, `otpEnabledOnMain=false`.

## SQL và thao tác đã thực hiện

Trên 3306: truy vấn đọc để kiểm tra danh tính, metadata, bảng và checksum; đặt chế độ chỉ đọc cho session kiểm tra; dùng mysqldump để xuất database. Không thực hiện CREATE/ALTER/INSERT/UPDATE/DELETE trên database nguồn.

Trên 3308: tạo đúng một database clone mới có tên riêng, phục hồi SQL backup vào clone và đối chiếu kết quả. Không ghi đè hoặc khôi phục lên `fixlink_payment_test`.

Lần chạy đầu đã dừng ở preflight vì backend test 3001 còn chạy. Lần đó chưa kết nối database hoặc tạo clone. Sau khi xác định và dừng đúng backend test, lần chạy mới hoàn thành. Không chạy reset, migration hoặc sửa bảng quyền MariaDB.

## Giới hạn và bước kế tiếp

Các thay đổi source OTP vẫn chưa commit và đã có bản sao được kiểm chứng. Bước 1 không áp dụng bảng OTP hoặc bật cờ OTP trên 3306, không thay đổi PayPal, webhook, voucher, AI hoặc Matching.

Bước kế tiếp là chuẩn bị và rà soát migration chính thức cùng cấu hình kích hoạt cho bản chính. Việc áp dụng lên 3306 phải là một bước riêng, được người dùng xác nhận sau khi xem thay đổi cụ thể. Các backend đang dừng sau bước backup; nếu cần sử dụng lại ứng dụng trước bước tiếp theo thì khởi động lại bằng helper hiện có, giữ nguyên cấu hình hiện tại.
