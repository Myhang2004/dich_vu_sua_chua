# Minh họa hỗ trợ nhận diện sự cố từ ảnh

Giao diện nằm dưới phần tải ảnh tại bước mô tả sự cố. Chọn thiết bị, thêm ít nhất một ảnh rồi bấm “Phân tích ảnh · Minh họa”. Hiệu ứng chờ chỉ minh họa tương tác; provider không đọc nội dung ảnh, không gọi AI hay API bên ngoài, không phát sinh phí AI.

Kết quả là tối đa ba ví dụ trong danh mục sự cố của thiết bị, không suy luận từ ảnh/mô tả, không đưa độ tin cậy hoặc kết luận chẩn đoán. Khách chủ động dùng gợi ý; nếu đang chọn sự cố khác phải xác nhận thay đổi. Mô tả đã nhập, phí kiểm tra và quy trình Matching giữ nguyên. Có thể bỏ qua hoàn toàn phần minh họa.

Đổi thiết bị, ảnh hoặc mô tả sẽ hủy lượt đang chạy và xóa kết quả cũ. Không lưu kết quả mẫu vào backend; chỉ gửi problemTypeId khách đã xác nhận như form cũ.

`IncidentAnalysisProvider` định nghĩa ranh giới cung cấp kết quả. Khi có AI thật, bổ sung provider gọi backend với xác thực, kiểm soát dữ liệu ảnh, giới hạn sử dụng và kiểm định đầu ra theo danh mục. Không đặt API key trong frontend. Nội dung báo cáo hiện tại cần ghi đây là nguyên mẫu giao diện, chưa tích hợp AI phân tích ảnh thật.
