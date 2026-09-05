import { prisma } from "../config/database.js";

async function testDatabaseConnection(): Promise<void> {
  try {
    const userCount = await prisma.user.count();

    console.log("Kết nối MySQL thành công.");
    console.log(`Số người dùng hiện tại: ${userCount}`);
  } catch (error) {
    console.error("Không thể kết nối MySQL:", error);
    process.exitCode = 1;
  } finally {
    await prisma.$disconnect();
  }
}

await testDatabaseConnection();