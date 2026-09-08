import { prisma } from "../config/database.js";

const mappings = [
  ["Máy lạnh", "Sửa chữa máy lạnh"],
  ["Máy giặt", "Sửa chữa máy giặt"],
  ["Tủ lạnh", "Sửa chữa tủ lạnh"],
  ["Bình nóng lạnh", "Sửa chữa bình nóng lạnh"],
] as const;

for (const [deviceName, skillName] of mappings) {
  const skill = await prisma.skill.upsert({
    where: { name: skillName },
    update: { isActive: true, description: `Kiểm tra, chẩn đoán và ${skillName.toLowerCase()}` },
    create: { name: skillName, description: `Kiểm tra, chẩn đoán và ${skillName.toLowerCase()}` },
  });
  const device = await prisma.deviceType.findUnique({ where: { name: deviceName }, select: { id: true } });
  if (!device) continue;
  const problems = await prisma.problemType.findMany({ where: { deviceTypeId: device.id }, select: { id: true } });
  for (const problem of problems) {
    await prisma.problemRequiredSkill.upsert({
      where: { problemTypeId_skillId: { problemTypeId: problem.id, skillId: skill.id } },
      update: { isRequired: true, importanceWeight: 1 },
      create: { problemTypeId: problem.id, skillId: skill.id, isRequired: true, importanceWeight: 1 },
    });
  }
}

console.log(`Đã đồng bộ ${mappings.length} kỹ năng và ánh xạ với các loại sự cố.`);
await prisma.$disconnect();
