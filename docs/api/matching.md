# Technician Matching Score

## Công thức

```text
Total Score =
  40% kỹ năng phù hợp
+ 25% khoảng cách
+ 20% lịch trống
+ 10% đánh giá
+  5% khối lượng công việc
```

Mỗi thành phần được quy đổi thành số điểm đóng góp trên thang 100 và lưu trong
`technician_matches`. Tổng điểm có thể giải thích, không phải kết quả hộp đen.

- Kỹ năng: chỉ dùng kỹ năng đã được xác minh và bắt buộc đủ kỹ năng required.
- Khoảng cách: Haversine từ vị trí KTV tới địa chỉ yêu cầu; áp dụng đồng thời bán
  kính phục vụ của KTV và khoảng cách tối đa của cấu hình.
- Lịch trống: lịch tuần phải bao phủ toàn bộ khung giờ; loại KTV có time-off hoặc
  booking PENDING/ACCEPTED bị trùng.
- Đánh giá: dùng Bayesian adjustment với rating mặc định khi số review còn ít.
- Khối lượng: giảm theo số booking đang nhận so với `maxConcurrentJobs`.

Tất cả ngày giờ trong matching hiện được so sánh theo UTC. Frontend phải chuyển
thời gian địa phương sang ISO 8601 UTC trước khi gửi.

## API cho Customer/Admin

```http
POST   /service-requests/:id/matches
GET    /service-requests/:id/matches
```

`POST` chạy matching. `GET` lấy lần matching hoàn tất mới nhất. Customer chỉ thao
tác trên yêu cầu của chính mình; truy cập chéo trả 404.

Matching thành công chuyển request sang `AWAITING_BOOKING_CONFIRMATION`. Không có
ứng viên chuyển sang `NO_TECHNICIAN_FOUND`.

## API cấu hình cho Admin

```http
GET  /admin/matching-configs/active
POST /admin/matching-configs
```

Ví dụ:

```json
{
  "version": 2,
  "skillWeight": 0.4,
  "distanceWeight": 0.25,
  "availabilityWeight": 0.2,
  "ratingWeight": 0.1,
  "workloadWeight": 0.05,
  "maxDistanceKm": 15,
  "minimumReviewCount": 10,
  "defaultGlobalRating": 4.5,
  "resultLimit": 5
}
```

Tổng năm trọng số bắt buộc bằng 1. Khi cấu hình mới được kích hoạt, cấu hình cũ
được vô hiệu hóa trong cùng transaction và hành động được audit.

## Chống chạy đồng thời

`matching_runs.active_key` là nullable unique key. Một service request chỉ có thể
có một run ở trạng thái RUNNING. Hai request đồng thời cho kết quả `201 + 409`,
không tạo hai bộ kết quả.

## Khởi tạo và kiểm thử

```powershell
npm run seed:matching
npm run test:matching
```

Seed cấu hình tạo một principal hệ thống `INACTIVE` với mật khẩu ngẫu nhiên bị hủy
sau khi chạy. Principal này không thể đăng nhập và không dùng secret hard-code.
