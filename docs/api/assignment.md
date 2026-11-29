# Phân công KTV kết hợp dựa trên Matching

## Trạng thái và tương thích

`assignmentStatus` điều khiển phân công: SELECTING_PREFERRED → WAITING_PREFERRED → OPEN_FOR_CLAIM / AUTO_ASSIGNING → ASSIGNED hoặc NEEDS_ADMIN. CANCELLED vô hiệu hóa quy trình. `serviceStatus` chỉ mô tả tiến trình sửa chữa, bắt đầu từ WAITING_SERVICE rồi TRAVELING, INSPECTING, báo giá, sửa chữa, hoàn thành/hủy. `status` cũ được giữ làm trường tương thích cho các client hiện có; phần mở rộng Prisma đồng bộ tiến trình sửa chữa khi các module cũ ghi `status`.

Matching, gửi lời mời, tự nhận và tự phân công dùng chung `rankEligible`: hồ sơ được duyệt, tài khoản hoạt động, AVAILABLE, kỹ năng đã xác minh, lịch làm việc theo giờ Việt Nam, không nghỉ, không trùng lịch, không vượt số việc, trong bán kính và đủ thời gian di chuyển trước/sau các lịch lân cận. Ước lượng bảo thủ: 25 km/h cộng 15 phút chuẩn bị; không thay thế API giao thông thực tế. Chỉ xếp hạng sau khi lọc.

## Thời hạn

Admin cấu hình 12 hoặc 24 giờ (`GET/PUT /assignment/policy`), mặc định 12. Mỗi yêu cầu lưu snapshot từ lúc tạo. Gửi lời mời trước lịch trên 24h → 30 phút, từ 2–24h → 15 phút, dưới 2h → 5 phút. Nếu mốc tự gán còn ở tương lai thì hạn được chặn tại mốc đó; nếu đã qua thì vẫn cho đủ thời hạn ngắn, không dùng thời điểm quá khứ. Hạn không vượt giờ hẹn.

Sau khi khách chọn KTV ưu tiên, từ chối/hết hạn sẽ mở việc nếu chưa đến mốc; nếu đến mốc sẽ tự gán. KTV từ chối hoặc hết hạn được loại khỏi fallback cho phiên bản lịch đó. Khi đã mở, người nhận thắng đầu tiên sẽ được phân công. Tự phân công tạo booking ACCEPTED và chuyển thẳng ASSIGNED, không chờ xác nhận nữa.

## Tác vụ nền và an toàn đồng thời

`server.ts` chạy worker mỗi 30 giây, quét dữ liệu bền vững trong database. Không phụ thuộc trình duyệt, khởi động lại vẫn tiếp tục. Lời mời gửi sau mốc tự gán được tôn trọng cho đến hạn. Yêu cầu còn SELECTING_PREFERRED (khách chưa gửi lời mời đầu tiên) chưa tự kích hoạt fallback. Các lời mời cũ được backfill khi migration.

Mọi thao tác chốt phân công khóa yêu cầu trước rồi khóa hồ sơ KTV, kiểm tra lại điều kiện trong transaction Serializable, thử lại xung đột tối đa 3 lần. Worker kiểm tra scheduleVersion và serviceStatus; yêu cầu đã có người/hủy/lịch mới sẽ bỏ qua tác vụ cũ. Nguồn PREFERRED, CLAIM, AUTO hoặc ADMIN lưu trên request và booking. Giao dịch cũng ghi sự kiện và thông báo trong ứng dụng cho khách/KTV; email lời mời hiện có tiếp tục dùng SMTP nếu được cấu hình.

## Đổi lịch / hủy / bất khả kháng

Chỉ đổi lịch trước di chuyển. Tăng scheduleVersion, hủy lời mời và kết quả matching đang chạy. Kiểm tra KTV hiện tại với lịch mới, loại booking của chính request khỏi kiểm tra xung đột. Nếu phù hợp, cập nhật booking và giữ KTV; nếu không, thu hồi và tìm người thay bằng Matching. Không có người thì NEEDS_ADMIN. Snapshot 12/24h không đổi khi Admin thay chính sách.

Hủy request tăng version, assignmentStatus=CANCELLED, xóa autoAssignAt, hủy mọi booking đang hoạt động và matching run đang chạy. Worker không thể gán tiếp.

`POST /assignment/requests/:id/unable` cho KTV được phân công, body `{scheduleVersion,reason}` (ít nhất 10 ký tự), chỉ trước kiểm tra (WAITING_SERVICE hoặc TRAVELING). Lưu lý do, thu hồi booking, loại KTV cũ và thử tự gán ngay. Sau khi kiểm tra/báo giá không cho tự thu hồi; cần Admin hỗ trợ.

## API bổ sung

- KTV `GET /assignment/jobs`: tối đa 100 yêu cầu đang mở, lọc theo khả năng thực tế. Không trả số điện thoại/địa chỉ chi tiết của khách trước khi nhận.
- KTV `POST /assignment/requests/:id/claim` body `{scheduleVersion}`.
- Admin `GET /assignment/admin/needs-help`, `GET /assignment/requests/:id/candidates`.
- Admin `POST /assignment/requests/:id/retry` body `{scheduleVersion,technicianId?}`. Bỏ technicianId để Matching tự chọn; chỉ xử lý NEEDS_ADMIN và vẫn kiểm tra điều kiện.
- `GET /assignment/notifications`, `PATCH /assignment/notifications/:id/read`: chỉ thông báo của tài khoản đăng nhập.
- `GET /assignment/requests/:id/history`: khách sở hữu, KTV đang được giao hoặc Admin.

Kiểm thử: `npm run test:assignment`. Chạy worker thật bằng `npm run dev` hoặc `npm start`; import `app.ts` trong integration không tự chạy worker.

## Thông báo và email khi tự phân công

Khi `AUTO` phân công thành công, transaction lưu thông báo riêng và đánh dấu chờ email cho khách hàng, KTV. KTV nhận thêm địa chỉ và hướng dẫn báo sự cố; không phải xác nhận nhận việc lần nữa. Dashboard tự tải thông báo mỗi 15 giây khi tab đang hiển thị và hiện popup cho thông báo chưa đọc mới phát hiện.

Worker kiểm tra email mỗi 30 giây, độc lập với xử lý phân công. Chỉ gửi sau khi transaction đã commit. Lỗi SMTP được thử lại với thời gian chờ tăng dần đến 1 giờ; hàng đợi tồn tại qua lần khởi động lại. Lease 5 phút tránh nhiều worker gửi đồng thời; nếu tiến trình dừng sau khi SMTP nhận thư nhưng trước khi lưu kết quả, có thể gửi lại (at-least-once).

Cấu hình `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `MAIL_FROM` và `DISABLE_EMAIL=false` trong backend. Nếu chưa cấu hình hoặc tắt email, thông báo web vẫn hoạt động và email giữ trong hàng đợi. Không gửi bù cho các lần phân công trước migration.

Phân công lại được nhận diện từ lịch sử `ASSIGNED`, kể cả khi lần thay thế phải chờ Admin. Khách nhận “KTV phụ trách đã thay đổi”, KTV mới nhận “Bạn được phân công công việc thay thế”. Khi báo không thể thực hiện hoặc đổi lịch làm mất KTV hiện tại, KTV cũ nhận “Công việc đã được thu hồi” kèm lý do; email phân công cũ còn chờ gửi được vô hiệu hóa. Nếu giữ nguyên KTV khi đổi lịch thì không có thông báo thu hồi. Email/thông báo tự gán ghi rõ KTV không cần xác nhận nhận việc; lịch hiển thị cả giờ bắt đầu và kết thúc theo Việt Nam.

Integration dùng SMTP giả lập cho từng notification của fixture: lỗi gửi giữ nguyên `ASSIGNED` và KTV, lưu backoff, hai worker thử lại chỉ một worker gửi, gửi thành công không gửi lại, không tạo thêm booking/thông báo. Không gửi email thật trong kiểm thử.
