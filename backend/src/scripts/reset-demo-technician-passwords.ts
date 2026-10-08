import { prisma } from "../config/database.js";
import { hashPassword } from "../shared/security/password.js";

const password = process.env.DEMO_TECHNICIAN_PASSWORD;
if (!password) throw new Error("Thiếu biến DEMO_TECHNICIAN_PASSWORD");

const users = await prisma.user.findMany({
  where: { role: "TECHNICIAN", email: { endsWith: "@fixlink.demo" } },
  select: { id: true, email: true },
});
if (!users.length) throw new Error("Không tìm thấy tài khoản kỹ thuật viên demo");

const userIds = users.map((user) => user.id);
const passwordHash = await hashPassword(password);
await prisma.$transaction(async (tx) => {
  await tx.user.updateMany({
    where: { id: { in: userIds } },
    data: {
      passwordHash,
      passwordChangedAt: new Date(),
      tokenVersion: { increment: 1 },
      failedLoginAttempts: 0,
      lockedUntil: null,
    },
  });
  await tx.refreshToken.updateMany({
    where: { userId: { in: userIds }, revokedAt: null },
    data: { revokedAt: new Date(), revokedReason: "DEMO_PASSWORD_RESET" },
  });
});

console.log(JSON.stringify({ updated: users.length, accounts: users.map((user) => user.email) }, null, 2));
await prisma.$disconnect();
