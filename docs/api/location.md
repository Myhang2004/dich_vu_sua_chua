# Đồng bộ địa chỉ và bản đồ

API yêu cầu đăng nhập CUSTOMER:
- `GET /locations/search?q=...`: tìm địa chỉ, trả các kết quả trong phạm vi hỗ trợ Đà Nẵng.
- `GET /locations/reverse?latitude=...&longitude=...`: gợi ý địa chỉ gần marker.

Backend proxy Photon, timeout 8 giây, cache tối đa 300 truy vấn trong 10 phút, giới hạn đầu ra dịch vụ 1 truy vấn/giây mỗi tiến trình và 20 yêu cầu/phút mỗi IP. Không tra cứu theo từng phím gõ hay tự polling. URL thay được bằng `GEOCODER_URL` để dùng instance riêng. Chỉ gửi địa chỉ hoặc tọa độ, không gửi tên, điện thoại hay ghi chú khách hàng.

Form giữ bố cục địa chỉ và bản đồ. Khi nhập đủ địa chỉ, chờ 1,2 giây sau thay đổi cuối để tra tọa độ. Một kết quả thì đặt ghim; nhiều kết quả thì cho khách chọn, không đoán tùy ý. GPS, bấm bản đồ hoặc kéo ghim kích hoạt tra ngược sau 1,2 giây. Chỉ áp dụng quận/phường khớp danh mục; không xác định được thì yêu cầu khách chọn lại. Có tên đường và số nhà thì điền địa chỉ; nếu chỉ có đường, giữ nguyên số nhà/tên đường đã nhập (chỉ điền đường khi ô trống).

Mỗi thao tác mới vô hiệu hóa callback GPS và kết quả tra cứu cũ; cập nhật form từ tra ngược không kích hoạt tra xuôi để tránh vòng lặp. Sửa địa chỉ đánh dấu tọa độ cần cập nhật, không cho tiếp tục khi còn chờ hoặc chưa tìm được vị trí. Nếu tra cứu không được, khách có thể đặt ghim thủ công rồi kiểm tra lại địa chỉ. Không còn khối nút tra cứu riêng và checkbox xác nhận vị trí; bước kiểm tra yêu cầu vẫn hiển thị địa chỉ trước khi gửi.

Ngoại lệ khi đã chọn GPS/đặt hoặc kéo ghim: sửa/bổ sung địa chỉ giữ nguyên tọa độ đã chọn, không gọi tra xuôi tự động. Có liên kết nhỏ “Tìm lại trên bản đồ” để chủ động chuyển lại sang chế độ tìm theo địa chỉ mới. Tên khu vực được chuẩn hóa dấu, chữ hoa/thường, tiền tố tiếng Việt/Anh và hậu tố `District`/`Ward`; chỉ đối chiếu chính xác với danh mục, không suy ra quận từ tên đường chứa tên quận. Quận có tên trùng phường không bị tự coi là phường khi nhà cung cấp đã trả rõ tên quận. Kết quả quận/phường mâu thuẫn sẽ để trống phường thay vì điền sai quận cha.

Đây là đồng bộ gợi ý trên giao diện, không phải chứng minh tọa độ thuộc địa chỉ ở backend. Dữ liệu địa giới của nhà cung cấp có thể khác danh mục hiện tại. Khách cần kiểm tra số nhà và điểm thực tế; backend tiếp tục kiểm tra phạm vi tọa độ như trước.

Nguồn dữ liệu: OpenStreetMap qua [Photon](https://github.com/komoot/photon#demo-server). Máy chủ demo chỉ dành cho lưu lượng vừa phải, không bảo đảm khả dụng; cần instance riêng khi triển khai quy mô lớn.

Kiểm thử: `node node_modules/tsx/dist/cli.mjs src/scripts/location.test.ts`. Bao gồm lọc tọa độ ngoài vùng, dữ liệu sai cấu trúc, cache và giới hạn truy vấn; không gửi địa chỉ cá nhân ra ngoài. Đã kiểm tra kết nối thực tế bằng địa danh công cộng Cầu Rồng Đà Nẵng.
