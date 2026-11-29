# Thanh toán sửa chữa sau hoàn tất

Khách xác nhận hoàn tất → yêu cầu giữ lifecycle COMPLETED và chốt repairAmountDue bằng tổng báo giá ACCEPTED mới nhất → UNPAID hoặc NOT_REQUIRED nếu tổng 0 → thu tiền mặt/chuyển khoản → PAID → cho đánh giá. Không cộng phí kiểm tra lần nữa. Hoàn thành công việc và thanh toán là hai trạng thái độc lập.

Các yêu cầu COMPLETED cũ có báo giá đã duyệt được migration bổ sung khoản phải thu. Không tự coi lịch sử hoàn thành là đã thanh toán. Đánh giá đã tồn tại vẫn giữ nguyên; đánh giá mới phải qua điều kiện thanh toán.

GET `/service-requests/:id/completion/payment` cho khách sở hữu/KTV phụ trách/Admin.
POST cùng URL:
- TECH `CASH {note,confirmed:true}`: thực nhận đủ tiền, lưu biên nhận; khóa request trong transaction. Chặn khi chuyển khoản PENDING hoặc đã trả bằng phương thức khác.
- Chức năng tạo bản thử ngoài giờ và các thao tác DEMO của thanh toán sửa chữa đã được gỡ. Dữ liệu lịch sử `isTestRequest=true` giữ riêng, không hiện trong danh sách khách/KTV/Admin và không được tiếp tục thao tác. Các cột đánh dấu cũ chỉ để phân biệt lịch sử, không còn cho bỏ qua thời gian.

Chuyển khoản sửa chữa dùng chung dịch vụ đối chiếu ngân hàng hiện tại (`/quotations/inspection-payment/bank`, đường dẫn được giữ tương thích). Backend suy ra purpose REPAIR từ yêu cầu COMPLETED, dùng repairAmountDue/repairPaymentStatus và reference FLSC<id>. Khoản kiểm tra khi không sửa vẫn purpose INSPECTION, reference FLKT<id>; hai nhánh nghiệp vụ loại trừ nhau. Mã giao dịch unique chung, phiên đối chiếu chặn duyệt cũ, xác nhận lặp không thu hai lần. Thanh toán sửa chữa không đổi COMPLETED thành CLOSED và không ghi đè phí kiểm tra.

Giao diện khách có thẻ Thanh toán sửa chữa sau phần kết quả; sau PAID/NOT_REQUIRED mới mở đánh giá. KTV vào Lịch của tôi → Thanh toán sửa chữa/Biên nhận. Modal KTV chỉ tải khi mở để tránh polling từng công việc đã hoàn tất. Admin xem thanh toán ở chi tiết yêu cầu, khoản chuyển thật PENDING cũng xuất hiện trong danh sách đối chiếu hiện tại.

Kiểm thử `npm run test:repair-payment` và `npm run test:workflow`; fixture chỉ ghi nhận dữ liệu giả, không gửi tiền hay gọi QR bên ngoài.
