# Chuyển khoản thật phí kiểm tra — Admin đối chiếu

Phạm vi: phí kiểm tra khi khách không tiếp tục sửa chữa. Không xử lý tiền linh kiện hoặc toàn bộ chi phí sửa chữa. Mô phỏng trước đây vẫn nằm riêng trong phần mở rộng, không cập nhật khoản phải thu thật.

## Cấu hình

`INSPECTION_BANK_ENABLED=true`, `INSPECTION_BANK_BIN`, `INSPECTION_BANK_NAME`, `INSPECTION_BANK_ACCOUNT`, `INSPECTION_BANK_HOLDER` trong backend `.env`. Không đưa số tài khoản thật vào mã nguồn hoặc `.env.example`. Mặc định hiển thị Liobank (OCB), BIN 970448. Tên chủ tài khoản phải khớp tên người thụ hưởng trong ngân hàng; thương hiệu FixLink hiển thị riêng. Không cần tài khoản đăng nhập ngân hàng/OTP.

QR theo [VietQR Quick Link](https://www.vietqr.io/qr-dong), dựa trên số tiền và tài khoản snapshot của khoản chuyển. Tên in trên QR không phải xác minh chủ tài khoản: khách phải kiểm tra tên người nhận trong ứng dụng ngân hàng. Dịch vụ ảnh QR nhận số tài khoản, tên chủ tài khoản, số tiền, nội dung; nếu ảnh lỗi vẫn có thông tin để nhập thủ công.

## API

- GET/POST `/service-requests/:id/quotations/inspection-payment/bank`: khách sở hữu hoặc Admin. POST phân quyền theo action.
- CUSTOMER `INIT`: chốt số tiền từ backend, tài khoản nhận và nội dung duy nhất `FLKT<requestId>`, trạng thái READY.
- CUSTOMER `REPORT {note?}`: READY/REJECTED → PENDING, tăng reportVersion. Yêu cầu vẫn REPAIR_DECLINED, tiền vẫn UNPAID; báo lặp khi đang chờ là idempotent.
- ADMIN `REJECT {reportVersion,note}`: yêu cầu khách kiểm tra lại, không ghi nhận PAID.
- ADMIN `CONFIRM {reportVersion,note,transactionId,receivedAmount,confirmed:true}`: yêu cầu mã giao dịch thực, số tiền khớp khoản phí, xác nhận đã đối chiếu thực tế. Ghi PAID/BANK_TRANSFER, người xác nhận/thời điểm/biên nhận, chuyển CLOSED và lưu lịch sử.
- ADMIN GET `/admin/inspection-transfers`: tối đa 100 khoản PENDING theo thứ tự khách báo để mở chi tiết đối chiếu.

Mã giao dịch được chuẩn hóa chữ hoa và unique toàn bảng, tránh dùng một giao dịch cho nhiều yêu cầu. Mọi ghi thanh toán khóa request trước rồi xử lý trong transaction; xác nhận lặp cùng mã giao dịch không tạo lịch sử hay thông báo trùng. reportVersion chặn duyệt thông tin cũ sau khi khách báo lại. Form Admin bỏ xác nhận/ghi chú đối chiếu khi phiên báo chuyển thay đổi.

KTV không được thu tiền mặt khi khoản chuyển PENDING; Admin cần đối chiếu hoặc yêu cầu kiểm tra lại trước. Khi chưa báo chuyển (READY) hoặc đã REJECTED, có thể thu tiền mặt; đơn chuyển được CANCELLED. Sau PAID/BANK_TRANSFER không thể xác nhận thu tiền mặt. Việc khách báo chuyển không phải xác thực giao dịch, không có webhook hay tự truy cập ngân hàng.

UI thật nằm ở phần phương thức thanh toán của khách, nút Đối chiếu chuyển khoản trong chi tiết Admin và danh sách chờ đối chiếu ở tổng quan Admin. KTV thấy chờ đối chiếu/đã chuyển khoản, không ghi nhầm đã thu tiền mặt.

## Kiểm thử

`npm run test:inspection-bank`: kiểm tra quyền, cấu hình thiếu, snapshot, báo trùng, số tiền sai, phiên duyệt cũ, mã giao dịch dùng lại, hai Admin cùng xác nhận, xung đột tiền mặt và dữ liệu thanh toán khách/Admin. Fixture dùng tài khoản giả, không yêu cầu QR bên ngoài, không di chuyển tiền thật. `npm run test:inspection-payment` kiểm tra hồi quy luồng cũ.
