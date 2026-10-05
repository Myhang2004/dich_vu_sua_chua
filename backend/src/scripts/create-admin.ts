import { createInterface } from "node:readline/promises";
import { stdin, stdout } from "node:process";

import { prisma } from "../config/database.js";
import { passwordSchema } from "../modules/auth/auth.schema.js";
import { hashPassword } from "../shared/security/password.js";

function readHidden(prompt: string): Promise<string> {
  if (!stdin.isTTY || !stdout.isTTY || typeof stdin.setRawMode !== "function") {
    throw new Error("Lệnh tạo Admin phải được chạy trực tiếp trong terminal tương tác");
  }

  return new Promise((resolve, reject) => {
    let value = "";
    stdout.write(prompt);
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding("utf8");

    const finish = () => {
      stdin.off("data", onData);
      stdin.setRawMode(false);
      stdin.pause();
      stdout.write("\n");
    };

    const onData = (chunk: string) => {
      for (const character of chunk) {
        if (character === "\u0003") {
          finish();
          reject(new Error("Đã hủy tạo tài khoản Admin"));
          return;
        }
        if (character === "\r" || character === "\n") {
          finish();
          resolve(value);
          return;
        }
        if (character === "\u007f" || character === "\b") {
          if (value.length > 0) {
            value = value.slice(0, -1);
            stdout.write("\b \b");
          }
          continue;
        }
        if (character >= " ") {
          value += character;
          stdout.write("*");
        }
      }
    };

    stdin.on("data", onData);
  });
}

const terminal = createInterface({ input: stdin, output: stdout });

try {
  console.log("\nTẠO TÀI KHOẢN QUẢN TRỊ FIXLINK\n");
  const fullName = (await terminal.question("Họ và tên Admin: ")).trim();
  const email = (await terminal.question("Email Admin: ")).trim().toLowerCase();
  terminal.close();

  if (fullName.length < 2 || fullName.length > 150) throw new Error("Họ tên phải có từ 2 đến 150 ký tự");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) throw new Error("Email không hợp lệ");

  const existing = await prisma.user.findUnique({ where: { email }, select: { id: true, role: true } });
  if (existing) throw new Error(`Email đã được sử dụng bởi tài khoản ${existing.role}; hệ thống không tự ghi đè tài khoản`);

  const password = await readHidden("Mật khẩu (tối thiểu 12 ký tự): ");
  const passwordResult = passwordSchema.safeParse(password);
  if (!passwordResult.success) throw new Error(passwordResult.error.issues[0]?.message ?? "Mật khẩu không hợp lệ");
  const confirmation = await readHidden("Nhập lại mật khẩu: ");
  if (password !== confirmation) throw new Error("Xác nhận mật khẩu không khớp");

  const passwordHash = await hashPassword(password);
  const admin = await prisma.$transaction(async (tx) => {
    const created = await tx.user.create({
      data: {
        fullName,
        email,
        passwordHash,
        role: "ADMIN",
        status: "ACTIVE",
        emailVerifiedAt: new Date(),
        passwordChangedAt: new Date(),
      },
      select: { id: true, fullName: true, email: true, role: true, status: true },
    });
    await tx.securityAuditLog.create({
      data: {
        userId: created.id,
        eventType: "ADMIN_ACTION",
        success: true,
        metadata: { action: "ADMIN_ACCOUNT_CREATED_BY_INTERNAL_SCRIPT" },
      },
    });
    return created;
  });

  console.log("\nTạo tài khoản Admin thành công:");
  console.log(`- ID: ${admin.id}`);
  console.log(`- Họ tên: ${admin.fullName}`);
  console.log(`- Email: ${admin.email}`);
  console.log(`- Vai trò: ${admin.role}`);
  console.log(`- Trạng thái: ${admin.status}`);
  console.log("\nMật khẩu không được ghi ra màn hình hoặc lưu trong source code.");
} catch (error) {
  terminal.close();
  console.error(`\nKhông thể tạo Admin: ${error instanceof Error ? error.message : "Lỗi không xác định"}`);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
