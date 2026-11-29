# Không tiếp tục sửa chữa và phí kiểm tra

Khách có hai lựa chọn riêng trên báo giá:

- Yêu cầu điều chỉnh: `PATCH /quotations/:id/respond`, decision `REJECTED` và `rejectionReason`. Yêu cầu quay về `INSPECTING`; KTV lập phiên bản báo giá mới.
- Không tiếp tục sửa chữa: `POST /service-requests/:id/quotations/decline-repair`, body `{ "reason": "Không còn nhu cầu sửa chữa", "confirmed": true }`.

API dừng sửa chữa chỉ dành cho khách sở hữu yêu cầu, sau khi đã có báo giá và trước khi đồng ý sửa chữa. Phí kiểm tra lấy từ `ServiceRequest.inspectionFee` đã chốt, không lấy từ giá thiết bị hiện tại hoặc dữ liệu khách gửi.

Nếu có phí, yêu cầu chuyển sang `REPAIR_DECLINED`, `inspectionPaymentStatus=UNPAID`, `inspectionAmountDue` là phí phải thu. Nếu phí bằng 0, chuyển ngay sang `CLOSED`, thanh toán `NOT_REQUIRED`. Báo giá cũ và lịch sử được giữ, ngừng thao tác sửa chữa và giải phóng lịch KTV.

KTV được phân công xác nhận **sau khi thực nhận tiền mặt** qua `POST /service-requests/:id/quotations/inspection-payment/cash`, body `{ "receiptNote": "Đã nhận đủ tiền mặt từ khách", "confirmed": true }`. Hệ thống chuyển sang `CLOSED` / `PAID`, lưu người thu, thời điểm và ghi chú biên nhận. Đây là xác nhận của KTV, không phải xác minh tự động từ ngân hàng.

Hai API xử lý trong transaction, khóa yêu cầu trước khi cập nhật, cho phép gửi lại mà không ghi trùng khoản thu/lịch sử. Khách hoặc KTV khác không thể xác nhận thu tiền. Luồng này chưa tích hợp cổng thanh toán/chuyển khoản.

Chạy kiểm tra tích hợp: `npm run test:inspection-payment` trong `backend`. Script tạo dữ liệu riêng và dọn sau khi chạy.

## Chuyển khoản mô phỏng giữa hai tài khoản

`GET /service-requests/:id/quotations/transfer-demo` đọc trạng thái mô phỏng chung của một yêu cầu. Khách sở hữu và Admin được truy cập. `POST` cùng đường dẫn nhận `action`: khách dùng `REPORT` với ghi chú tùy chọn; Admin dùng `CONFIRM` (ghi chú tối thiểu 5 ký tự và mã giao dịch mẫu), `REJECT` (ghi chú tối thiểu 5 ký tự), hoặc `RESET`.

Dữ liệu nằm riêng trong `inspection_transfer_demos`. Đóng cửa sổ hoặc đổi tài khoản không xóa trạng thái. Giao diện tải lại khi mở và kiểm tra cập nhật mỗi 15 giây; có nút cập nhật thủ công. Chỉ Admin có thể xác nhận thử. Không cập nhật phí, trạng thái yêu cầu hoặc thanh toán thật. QR vẫn là chuỗi minh họa không thể chuyển tiền.

## Điều chỉnh và giữ nguyên báo giá

- Form điều chỉnh tải `GET /service-requests/:id/quotations/latest`, giữ chẩn đoán, phương án, ghi chú và các dòng cũ. Dòng `isInspectionFee=true` không đưa lại vào dữ liệu gửi; backend tự thêm phí đúng một lần.
- Gửi bản điều chỉnh qua API tạo báo giá với `baseQuotationId` của bản đang điều chỉnh. API kiểm tra bản nguồn vẫn là phiên bản mới nhất đã bị yêu cầu điều chỉnh, rồi tăng số phiên bản trên cùng yêu cầu. Các client cũ chưa gửi `baseQuotationId` vẫn được hỗ trợ.
- `POST /quotations/:id/retain-price`, body `{ "explanation": "Giá linh kiện đã ở mức thấp nhất từ nhà cung cấp" }`: chỉ KTV được phân công, báo giá mới nhất đang `REJECTED` và yêu cầu `INSPECTING`. Giữ nguyên ID, phiên bản và số tiền, lưu giải thích, gia hạn thời gian xem xét 24 giờ, chuyển về chờ khách xác nhận. Không tạo một báo giá mới.
- `GET /service-requests/:id/quotations/history`: khách sở hữu, KTV được phân công và Admin xem được các phiên bản cùng các sự kiện gửi/đề nghị điều chỉnh/giữ nguyên giá/đồng ý.
- Mỗi báo giá mới lưu bản chụp chẩn đoán và phương án để thay đổi bản sau không làm thay đổi nội dung bản cũ. Dữ liệu trước migration được khởi tạo từ chẩn đoán hiện đang lưu; không thể khôi phục nội dung từng bản cũ đã bị ghi đè trước đó.
- “Chờ điều chỉnh báo giá” là nhãn giao diện khi yêu cầu `INSPECTING` và báo giá mới nhất `REJECTED`. Không thu phí kiểm tra trong giai đoạn trao đổi này.
