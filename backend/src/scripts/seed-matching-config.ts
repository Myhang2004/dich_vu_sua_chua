import { randomBytes } from "node:crypto";

import { prisma } from "../config/database.js";
import { hashPassword } from "../shared/security/password.js";

// Principal hệ thống bị INACTIVE, không thể đăng nhập; mật khẩu ngẫu nhiên bị hủy
// sau tiến trình seed. Nó chỉ đáp ứng quan hệ audit createdBy của cấu hình mặc định.
const systemEmail = "system-matching-config@local.invalid";
const systemUser = await prisma.user.upsert({
  where: { email: systemEmail },
  update: { status: "INACTIVE" },
  create: {
    email: systemEmail,
    fullName: "System Matching Configuration",
    passwordHash: await hashPassword(randomBytes(48).toString("base64url")),
    role: "ADMIN",
    status: "INACTIVE",
  },
});

await prisma.$transaction(async (tx) => {
  await tx.matchingConfig.updateMany({ where: { isActive: true }, data: { isActive: false, activeKey: null } });
  await tx.matchingConfig.upsert({
    where: { version: 1 },
    update: {
      skillWeight: 0.4, distanceWeight: 0.25, availabilityWeight: 0.2,
      ratingWeight: 0.1, workloadWeight: 0.05, maxDistanceKm: 15,
      minimumReviewCount: 10, defaultGlobalRating: 4.5, resultLimit: 5,
      isActive: true, activeKey: true,
    },
    create: {
      version: 1, skillWeight: 0.4, distanceWeight: 0.25,
      availabilityWeight: 0.2, ratingWeight: 0.1, workloadWeight: 0.05,
      maxDistanceKm: 15, minimumReviewCount: 10, defaultGlobalRating: 4.5,
      resultLimit: 5, isActive: true, activeKey: true, createdByUserId: systemUser.id,
    },
  });
}, { isolationLevel: "Serializable" });

console.log("Đã kích hoạt Matching Config v1: 40% / 25% / 20% / 10% / 5%.");
await prisma.$disconnect();
