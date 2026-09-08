# API hồ sơ kỹ thuật viên

Base URL: `/api/v1`

## Danh mục kỹ năng

```http
GET /skills
```

Chỉ trả kỹ năng đang hoạt động.

## Hồ sơ của kỹ thuật viên đang đăng nhập

Các API sau yêu cầu access token role `TECHNICIAN`:

```http
GET   /technicians/me
PATCH /technicians/me
```

Khi tạo hồ sơ lần đầu, `baseLatitude` và `baseLongitude` là bắt buộc. Technician
không thể tự thay đổi trạng thái duyệt, điểm đánh giá, số lượt đánh giá, số công
việc hoàn thành hoặc người duyệt.

## Kỹ năng

```http
GET /technicians/me/skills
PUT /technicians/me/skills
```

`PUT` thay thế toàn bộ danh sách kỹ năng. Mỗi kỹ năng được Technician khai báo sẽ
có `isVerified = false`; chỉ quy trình quản trị sau này mới được xác minh.

## Lịch làm việc

```http
GET /technicians/me/schedules
PUT /technicians/me/schedules
```

`dayOfWeek` dùng giá trị `0..6`, trong đó `0` là Chủ nhật. Giờ có dạng `HH:mm`.
Backend từ chối các khoảng thời gian chồng chéo trong cùng một ngày.

## Lịch nghỉ

```http
GET    /technicians/me/time-offs
POST   /technicians/me/time-offs
DELETE /technicians/me/time-offs/:id
```

Kỹ thuật viên chỉ được xóa lịch nghỉ tương lai của chính mình. Backend chống lịch
nghỉ chồng chéo, kể cả khi hai request được gửi đồng thời.

## Admin duyệt kỹ thuật viên

```http
PATCH /admin/technicians/:id/approval
```

Body:

```json
{ "status": "APPROVED" }
```

Chỉ role `ADMIN` được gọi. Hành động được ghi vào security audit log. Hồ sơ chưa
được duyệt chỉ có thể ở trạng thái làm việc `OFFLINE`.

## Dữ liệu mẫu

```powershell
npm run seed:skills
```

Seed có tính idempotent và liên kết kỹ năng tương ứng với các loại sự cố đã có.
