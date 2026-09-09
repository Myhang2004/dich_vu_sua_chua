# API đặt lịch và phân công kỹ thuật viên

Base URL: `/api/v1`

## Quy trình

```text
Customer chọn kết quả matching
→ Booking PENDING
→ Technician ACCEPTED hoặc REJECTED
→ ACCEPTED: ServiceRequest chuyển ASSIGNED
→ REJECTED: Customer có thể chọn KTV khác
```

## Tạo booking

```http
POST /service-requests/:id/bookings
```

Chỉ Customer sở hữu yêu cầu được gọi. Body:

```json
{
  "technicianMatchId": "123"
}
```

Backend chỉ chấp nhận KTV thuộc kết quả matching hoàn tất mới nhất. Thời gian bắt
đầu/kết thúc được lấy từ ServiceRequest; client không được tự thay đổi. Thời hạn
phản hồi mặc định được cấu hình bằng `BOOKING_RESPONSE_MINUTES`.

## Xem booking

```http
GET /bookings?page=1&pageSize=10&status=PENDING
GET /bookings/:id
```

Customer chỉ thấy booking của yêu cầu mình sở hữu. Technician chỉ thấy booking gửi
cho hồ sơ của mình. Admin được xem theo policy quản trị.

## Kỹ thuật viên phản hồi

```http
PATCH /bookings/:id/respond
```

Chấp nhận:

```json
{ "decision": "ACCEPTED" }
```

Từ chối:

```json
{
  "decision": "REJECTED",
  "rejectionReason": "Đã có công việc cùng giờ"
}
```

Chỉ đúng Technician nhận booking được phản hồi. Khi chấp nhận, backend khóa hàng
Technician bằng `SELECT ... FOR UPDATE`, kiểm tra booking ACCEPTED bị trùng giờ và
cập nhật Booking + ServiceRequest + status history trong cùng transaction.

## Hủy booking

```http
PATCH /bookings/:id/cancel
```

```json
{ "reason": "Khách hàng thay đổi kế hoạch" }
```

Booking PENDING hoặc ACCEPTED khi công việc chưa bắt đầu có thể hủy. Nếu booking đã
ACCEPTED, ServiceRequest quay về `AWAITING_BOOKING_CONFIRMATION` và bỏ KTV đã gán.

## Bảo vệ đồng thời

- `bookings.active_request_key` là nullable unique key: mỗi ServiceRequest chỉ có
  một booking hoạt động.
- Hai request tạo booking đồng thời cho kết quả `201 + 409`.
- Hai phản hồi ACCEPT đồng thời cho kết quả `200 + 409`.
- Một Technician không thể ACCEPT hai công việc có thời gian chồng chéo.

## Kiểm thử

```powershell
npm run test:bookings
```
