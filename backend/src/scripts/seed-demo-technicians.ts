import { randomBytes } from "node:crypto";

import { prisma } from "../config/database.js";
import { hashPassword } from "../shared/security/password.js";

const temporaryPassword = `Demo-${randomBytes(12).toString("base64url")}!`;
const passwordHash = await hashPassword(temporaryPassword);
const skills = await prisma.skill.findMany({ where: { isActive: true }, select: { id: true } });
if (!skills.length) throw new Error("Chưa có kỹ năng. Hãy chạy npm run seed:skills trước.");

const technicians = [
  { email: "minh.technician@fixlink.demo", fullName: "Nguyễn Văn Minh", phone: "0901000001", latitude: 16.0479, longitude: 108.2140, rating: 4.8, reviews: 312, jobs: 286, experience: 7 },
  { email: "lan.technician@fixlink.demo", fullName: "Trần Ngọc Lan", phone: "0901000002", latitude: 16.0612, longitude: 108.2108, rating: 4.9, reviews: 184, jobs: 165, experience: 6 },
  { email: "huy.technician@fixlink.demo", fullName: "Lê Quốc Huy", phone: "0901000003", latitude: 16.0338, longitude: 108.2203, rating: 4.7, reviews: 96, jobs: 83, experience: 4 },
] as const;

const time = (value: string) => new Date(`1970-01-01T${value}:00.000Z`);

for (const item of technicians) {
  const user = await prisma.user.upsert({
    where: { email: item.email },
    update: { fullName: item.fullName, phone: item.phone, role: "TECHNICIAN", status: "ACTIVE", passwordHash, passwordChangedAt: new Date() },
    create: { email: item.email, fullName: item.fullName, phone: item.phone, role: "TECHNICIAN", status: "ACTIVE", passwordHash, passwordChangedAt: new Date(), emailVerifiedAt: new Date() },
  });
  const profile = await prisma.technicianProfile.upsert({
    where: { userId: user.id },
    update: { approvalStatus: "APPROVED", workingStatus: "AVAILABLE", baseLatitude: item.latitude, baseLongitude: item.longitude, serviceRadiusKm: 20, averageRating: item.rating, reviewCount: item.reviews, completedJobCount: item.jobs, experienceYears: item.experience, approvedAt: new Date() },
    create: { userId: user.id, bio: "Kỹ thuật viên demo phục vụ kiểm thử Matching Engine", experienceYears: item.experience, approvalStatus: "APPROVED", workingStatus: "AVAILABLE", serviceRadiusKm: 20, baseLatitude: item.latitude, baseLongitude: item.longitude, averageRating: item.rating, reviewCount: item.reviews, completedJobCount: item.jobs, maxConcurrentJobs: 3, approvedAt: new Date() },
  });

  for (const skill of skills) {
    await prisma.technicianSkill.upsert({
      where: { technicianId_skillId: { technicianId: profile.id, skillId: skill.id } },
      update: { proficiencyLevel: "EXPERT", experienceYears: item.experience, isVerified: true },
      create: { technicianId: profile.id, skillId: skill.id, proficiencyLevel: "EXPERT", experienceYears: item.experience, isVerified: true },
    });
  }
  await prisma.technicianSchedule.deleteMany({ where: { technicianId: profile.id } });
  await prisma.technicianSchedule.createMany({ data: Array.from({ length: 7 }, (_, dayOfWeek) => ({ technicianId: profile.id, dayOfWeek, startTime: time("00:00"), endTime: time("23:59"), isActive: true })) });
}

console.log(`Đã tạo ${technicians.length} kỹ thuật viên demo tại Đà Nẵng.`);
console.log("Tài khoản demo:");
for (const item of technicians) console.log(`- ${item.email}`);
console.log(`Mật khẩu tạm thời dùng chung: ${temporaryPassword}`);
console.log("Mật khẩu này chỉ hiển thị lần này và sẽ đổi nếu chạy lại seed.");
await prisma.$disconnect();
