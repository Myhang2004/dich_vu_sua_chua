# API danh mục thiết bị và sự cố

Base URL: `/api/v1`

## API đọc cho giao diện

### Danh sách loại thiết bị

```http
GET /catalog/device-types
```

Chỉ trả các loại thiết bị có `isActive = true`.

### Danh sách sự cố theo thiết bị

```http
GET /catalog/device-types/:id/problem-types
```

Chỉ trả sự cố active thuộc đúng loại thiết bị active.

## API quản trị

Các API dưới đây bắt buộc access token có role `ADMIN`. Mọi thay đổi thành công đều
được ghi vào `security_audit_logs`.

```http
POST  /admin/catalog/device-types
PATCH /admin/catalog/device-types/:id
POST  /admin/catalog/problem-types
PATCH /admin/catalog/problem-types/:id
```

Ví dụ tạo loại thiết bị:

```json
{
  "name": "Máy lạnh",
  "description": "Dịch vụ sửa chữa máy lạnh"
}
```

Ví dụ tạo loại sự cố:

```json
{
  "deviceTypeId": "1",
  "name": "Không làm lạnh",
  "description": "Máy hoạt động nhưng không tạo khí lạnh",
  "estimatedDurationMinutes": 90
}
```

Không xóa cứng danh mục đã được tham chiếu. Admin dùng PATCH để đặt
`isActive: false`; API public sẽ tự ẩn mục đó.

## Dữ liệu demo và kiểm thử

```powershell
npm run seed:catalog
npm run test:catalog
```

Seed có tính idempotent: chạy lại sẽ cập nhật dữ liệu mẫu, không tạo bản ghi trùng.
