import { Prisma, ProficiencyLevel } from "../../generated/prisma/client.js";
import { prisma } from "../../config/database.js";
import { AppError } from "../../shared/errors/app-error.js";
import type { CreateTimeOffInput, ReplaceTechnicianSchedulesInput, ReplaceTechnicianSkillsInput, UpdateTechnicianProfileInput } from "./technician.schema.js";

function api(value: unknown): any {
  if (typeof value === "bigint") return value.toString();
  if (value instanceof Date) return value.toISOString();
  if (value && typeof value === "object" && "toFixed" in value && typeof value.toFixed === "function") return value.toString();
  if (Array.isArray(value)) return value.map(api);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, api(item)]));
  return value;
}

async function serializable<T>(operation: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      return await prisma.$transaction(operation, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    } catch (error) {
      const retryable = error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034";
      if (!retryable || attempt === 3) throw error;
    }
  }
  throw new Error("Unreachable transaction state");
}

const profileSelect = {
  id: true, userId: true, bio: true, experienceYears: true, approvalStatus: true,
  workingStatus: true, serviceRadiusKm: true, baseLatitude: true, baseLongitude: true,
  averageRating: true, reviewCount: true, completedJobCount: true, maxConcurrentJobs: true,
  approvedAt: true, createdAt: true, updatedAt: true,
} satisfies Prisma.TechnicianProfileSelect;

async function profileByUser(userId: string) {
  const profile = await prisma.technicianProfile.findUnique({ where: { userId: BigInt(userId) }, select: profileSelect });
  if (!profile) throw new AppError(404, "TECHNICIAN_PROFILE_NOT_FOUND", "Hồ sơ kỹ thuật viên chưa được tạo");
  return profile;
}

export async function getMyProfile(userId: string) { return api(await profileByUser(userId)); }

export async function updateMyProfile(userId: string, input: UpdateTechnicianProfileInput) {
  const existing = await prisma.technicianProfile.findUnique({ where: { userId: BigInt(userId) } });
  if (!existing && (input.baseLatitude === undefined || input.baseLongitude === undefined)) {
    throw new AppError(422, "PROFILE_LOCATION_REQUIRED", "Cần cung cấp đầy đủ vị trí khi tạo hồ sơ");
  }
  if (input.workingStatus && input.workingStatus !== "OFFLINE" && existing?.approvalStatus !== "APPROVED") {
    throw new AppError(409, "TECHNICIAN_NOT_APPROVED", "Hồ sơ phải được duyệt trước khi nhận việc");
  }
  const data = { bio: input.bio, experienceYears: input.experienceYears, serviceRadiusKm: input.serviceRadiusKm, baseLatitude: input.baseLatitude, baseLongitude: input.baseLongitude, workingStatus: input.workingStatus };
  const profile = existing
    ? await prisma.technicianProfile.update({ where: { id: existing.id }, data, select: profileSelect })
    : await prisma.technicianProfile.create({ data: { userId: BigInt(userId), baseLatitude: input.baseLatitude!, baseLongitude: input.baseLongitude!, bio: input.bio, experienceYears: input.experienceYears, serviceRadiusKm: input.serviceRadiusKm }, select: profileSelect });
  return api(profile);
}

export async function listActiveSkills() { return api(await prisma.skill.findMany({ where: { isActive: true }, select: { id: true, name: true, description: true }, orderBy: { name: "asc" } })); }

export async function getMySkills(userId: string) {
  const profile = await profileByUser(userId);
  return api(await prisma.technicianSkill.findMany({ where: { technicianId: profile.id }, select: { id: true, skillId: true, proficiencyLevel: true, experienceYears: true, isVerified: true, skill: { select: { name: true } } }, orderBy: { skill: { name: "asc" } } }));
}

export async function replaceMySkills(userId: string, input: ReplaceTechnicianSkillsInput) {
  const profile = await profileByUser(userId);
  const ids = input.skills.map((item) => BigInt(item.skillId));
  const validCount = await prisma.skill.count({ where: { id: { in: ids }, isActive: true } });
  if (validCount !== ids.length) throw new AppError(422, "INVALID_SKILL", "Có kỹ năng không tồn tại hoặc đã bị vô hiệu hóa");
  await serializable(async (tx) => {
    await tx.technicianSkill.deleteMany({ where: { technicianId: profile.id } });
    if (input.skills.length) await tx.technicianSkill.createMany({ data: input.skills.map((item) => ({ technicianId: profile.id, skillId: BigInt(item.skillId), proficiencyLevel: item.proficiencyLevel as ProficiencyLevel, experienceYears: item.experienceYears, isVerified: false })) });
  });
  return getMySkills(userId);
}

function time(value: string): Date { return new Date(`1970-01-01T${value}:00.000Z`); }
export async function getMySchedules(userId: string) { const profile = await profileByUser(userId); return api(await prisma.technicianSchedule.findMany({ where: { technicianId: profile.id }, orderBy: [{ dayOfWeek: "asc" }, { startTime: "asc" }] })); }
export async function replaceMySchedules(userId: string, input: ReplaceTechnicianSchedulesInput) {
  const profile = await profileByUser(userId);
  await serializable(async (tx) => {
    await tx.technicianSchedule.deleteMany({ where: { technicianId: profile.id } });
    if (input.schedules.length) await tx.technicianSchedule.createMany({ data: input.schedules.map((item) => ({ technicianId: profile.id, dayOfWeek: item.dayOfWeek, startTime: time(item.startTime), endTime: time(item.endTime) })) });
  });
  return getMySchedules(userId);
}

export async function getMyTimeOffs(userId: string) { const profile = await profileByUser(userId); return api(await prisma.technicianTimeOff.findMany({ where: { technicianId: profile.id, endAt: { gte: new Date() } }, orderBy: { startAt: "asc" } })); }
export async function createMyTimeOff(userId: string, input: CreateTimeOffInput) {
  const profile = await profileByUser(userId);
  const created = await serializable(async (tx) => {
    const overlap = await tx.technicianTimeOff.findFirst({ where: { technicianId: profile.id, startAt: { lt: input.endAt }, endAt: { gt: input.startAt } }, select: { id: true } });
    if (overlap) throw new AppError(409, "TIME_OFF_OVERLAP", "Khoảng nghỉ bị chồng chéo với lịch đã có");
    return tx.technicianTimeOff.create({ data: { technicianId: profile.id, startAt: input.startAt, endAt: input.endAt, reason: input.reason } });
  });
  return api(created);
}
export async function deleteMyTimeOff(userId: string, id: string) {
  const profile = await profileByUser(userId);
  const deleted = await prisma.technicianTimeOff.deleteMany({ where: { id: BigInt(id), technicianId: profile.id, startAt: { gt: new Date() } } });
  if (deleted.count !== 1) throw new AppError(404, "TIME_OFF_NOT_FOUND", "Không tìm thấy lịch nghỉ");
}

export async function setTechnicianApproval(technicianUserId: string, status: "APPROVED" | "REJECTED", adminUserId: string, ipAddress: string | null) {
  const result = await prisma.$transaction(async (tx) => {
    const profile = await tx.technicianProfile.findUnique({ where: { userId: BigInt(technicianUserId) }, select: { id: true } });
    if (!profile) throw new AppError(404, "TECHNICIAN_PROFILE_NOT_FOUND", "Không tìm thấy hồ sơ kỹ thuật viên");
    const updated = await tx.technicianProfile.update({ where: { id: profile.id }, data: { approvalStatus: status, approvedByUserId: BigInt(adminUserId), approvedAt: status === "APPROVED" ? new Date() : null, workingStatus: status === "APPROVED" ? undefined : "OFFLINE" }, select: profileSelect });
    await tx.securityAuditLog.create({ data: { userId: BigInt(adminUserId), eventType: "ADMIN_ACTION", success: true, ipAddress, metadata: { action: "TECHNICIAN_APPROVAL_CHANGED", technicianUserId, status } } });
    return updated;
  });
  return api(result);
}
