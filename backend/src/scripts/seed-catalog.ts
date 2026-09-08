import { prisma } from "../config/database.js";

const catalog = [
  { name: "Máy lạnh", description: "Dịch vụ kiểm tra, bảo trì và sửa chữa máy lạnh", problems: [
    ["Không làm lạnh", "Máy hoạt động nhưng không tạo khí lạnh", 90],
    ["Chảy nước", "Nước rò rỉ từ dàn lạnh hoặc đường ống", 60],
    ["Có tiếng kêu", "Máy phát ra âm thanh bất thường khi hoạt động", 60],
    ["Không hoạt động", "Máy không khởi động hoặc mất nguồn", 90],
  ] },
  { name: "Máy giặt", description: "Dịch vụ kiểm tra và sửa chữa máy giặt", problems: [
    ["Không vắt", "Máy giặt không thực hiện chu trình vắt", 90],
    ["Không cấp nước", "Nước không vào lồng giặt", 60],
    ["Rung lắc mạnh", "Máy rung hoặc di chuyển bất thường", 60],
    ["Không hoạt động", "Máy không khởi động hoặc mất nguồn", 90],
  ] },
  { name: "Tủ lạnh", description: "Dịch vụ kiểm tra và sửa chữa tủ lạnh", problems: [
    ["Không lạnh", "Ngăn mát hoặc ngăn đông không đạt nhiệt độ", 120],
    ["Đóng tuyết", "Tủ lạnh đóng tuyết bất thường", 90],
    ["Rò rỉ nước", "Nước chảy ra ngoài hoặc đọng trong tủ", 60],
    ["Có tiếng kêu", "Tủ phát ra âm thanh bất thường", 90],
  ] },
  { name: "Bình nóng lạnh", description: "Dịch vụ kiểm tra và sửa chữa bình nóng lạnh", problems: [
    ["Không nóng", "Nước không nóng hoặc nóng không ổn định", 60],
    ["Rò rỉ nước", "Bình hoặc đường cấp nước bị rò rỉ", 90],
    ["Nhảy aptomat", "Thiết bị bảo vệ ngắt khi bật bình", 90],
  ] },
] as const;

for (const item of catalog) {
  const device = await prisma.deviceType.upsert({
    where: { name: item.name },
    update: { description: item.description, isActive: true },
    create: { name: item.name, description: item.description },
  });
  for (const [name, description, estimatedDurationMinutes] of item.problems) {
    await prisma.problemType.upsert({
      where: { deviceTypeId_name: { deviceTypeId: device.id, name } },
      update: { description, estimatedDurationMinutes, isActive: true },
      create: { deviceTypeId: device.id, name, description, estimatedDurationMinutes },
    });
  }
}

console.log(`Đã đồng bộ ${catalog.length} loại thiết bị và ${catalog.reduce((sum, item) => sum + item.problems.length, 0)} loại sự cố.`);
await prisma.$disconnect();
