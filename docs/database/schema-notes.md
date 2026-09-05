# Ghi chú ràng buộc cơ sở dữ liệu

Prisma Schema mô tả cấu trúc và các quan hệ chính. Một số quy tắc nghiệp vụ
không thể biểu diễn đầy đủ bằng Prisma/MySQL constraint và bắt buộc phải kiểm
tra trong service layer, bên trong transaction.

## Quy tắc bắt buộc

- Tổng trọng số của một `MatchingConfig` phải bằng `1`.
- Chỉ có một `MatchingConfig` ở trạng thái active.
- `preferredStartAt < preferredEndAt`.
- `scheduledStartAt < scheduledEndAt`.
- `startAt < endAt` đối với thời gian nghỉ.
- `startTime < endTime` đối với ca làm việc.
- `dayOfWeek` nằm trong khoảng `1..7`.
- Điểm đánh giá nằm trong khoảng `1..5`.
- Các điểm matching nằm trong khoảng `0..100`.
- Giá tiền, số lượng và thời gian bảo hành không được âm.
- `ProblemType` phải thuộc `DeviceType` của yêu cầu.
- Một yêu cầu chỉ có tối đa một booking `ACCEPTED`.
- Một yêu cầu chỉ có tối đa một quotation `ACCEPTED`.
- Một KTV không được có hai booking `ACCEPTED` giao nhau.
- Chỉ KTV được phân công mới được cập nhật tiến trình, chẩn đoán và báo giá.
- Chỉ khách sở hữu yêu cầu mới được chấp nhận báo giá, xác nhận hoàn thành và
  đánh giá.
- Chỉ được chuyển sang `REPAIRING` từ `QUOTE_APPROVED`, sau khi tồn tại báo giá
  `ACCEPTED`.
- Chỉ được đánh giá yêu cầu `COMPLETED`; mỗi yêu cầu tối đa một đánh giá.

## Dữ liệu tổng hợp

Các trường `averageRating`, `reviewCount` và `completedJobCount` trong hồ sơ KTV
là dữ liệu tổng hợp để truy vấn matching nhanh. Chúng phải được cập nhật cùng
transaction với review hoặc thao tác hoàn thành công việc.

## Tiền và tọa độ

- Tiền sử dụng `Decimal(12,2)`, không sử dụng kiểu `Float`.
- Tọa độ sử dụng `Decimal(10,7)`.
- Khoảng cách MVP được tính bằng Haversine trong application layer.

## Xóa dữ liệu

Các quan hệ lịch sử dùng `Restrict` để tránh xóa dây chuyền. Với tài khoản,
danh mục, báo giá, yêu cầu và đánh giá đã phát sinh nghiệp vụ, hệ thống ưu tiên
khóa hoặc ẩn thay vì xóa vật lý.
