# Home Repair Platform

Hệ thống web kết nối và điều phối dịch vụ sửa chữa tại nhà.

## MVP

1. Tạo yêu cầu sửa chữa.
2. Matching kỹ thuật viên.
3. Đặt lịch.
4. Báo giá và xác nhận.
5. Hoàn thành và đánh giá.

## Công nghệ

- Frontend: React, TypeScript, Vite.
- Backend: Node.js, Express, TypeScript.
- Database: MySQL.
- ORM: Prisma.

## Prisma Schema

Schema nguồn nằm tại `backend/prisma/schema.prisma`.

Schema sử dụng cấu hình Prisma 7: kết nối MySQL nằm trong
`backend/prisma.config.ts`, còn Prisma Client được sinh vào
`backend/src/generated/prisma`.

Sau khi backend được khởi tạo và MySQL đang chạy:

```bash
cd backend
npx prisma format
npx prisma validate
npx prisma migrate dev --name init
npx prisma generate
```

Tạo tệp `.env` từ `.env.example` trước khi chạy lệnh. Không commit tệp
`.env` thật lên GitHub.
