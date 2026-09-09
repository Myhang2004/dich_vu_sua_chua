import { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../../config/database.js";
import { AppError } from "../../shared/errors/app-error.js";
import type { AuthRole } from "../../shared/security/token.js";
import type { CreateMatchingConfigInput } from "./matching.schema.js";

interface Identity { userId: string; role: AuthRole }

function api(value: unknown): any {
  if (typeof value === "bigint") return value.toString();
  if (value instanceof Date) return value.toISOString();
  if (value && typeof value === "object" && "toFixed" in value && typeof value.toFixed === "function") return value.toString();
  if (Array.isArray(value)) return value.map(api);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, api(item)]));
  return value;
}

function ownership(identity: Identity): Prisma.ServiceRequestWhereInput {
  if (identity.role === "ADMIN") return {};
  if (identity.role !== "CUSTOMER") return { id: -1n };
  return { customerId: BigInt(identity.userId) };
}

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const radians = (degrees: number) => degrees * Math.PI / 180;
  const dLat = radians(lat2 - lat1); const dLon = radians(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(radians(lat1)) * Math.cos(radians(lat2)) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function scheduleCovers(schedules: { dayOfWeek: number; startTime: Date; endTime: Date }[], start: Date, end: Date): boolean {
  if (start.toISOString().slice(0, 10) !== end.toISOString().slice(0, 10)) return false;
  const minutes = (date: Date) => date.getUTCHours() * 60 + date.getUTCMinutes();
  const startMinutes = minutes(start); const endMinutes = minutes(end);
  return schedules.some((schedule) => schedule.dayOfWeek === start.getUTCDay() && minutes(schedule.startTime) <= startMinutes && minutes(schedule.endTime) >= endMinutes);
}

export async function createMatchingConfig(input: CreateMatchingConfigInput, identity: Identity, ipAddress: string | null) {
  try {
    const config = await prisma.$transaction(async (tx) => {
      await tx.matchingConfig.updateMany({ where: { isActive: true }, data: { isActive: false, activeKey: null } });
      const created = await tx.matchingConfig.create({ data: { ...input, isActive: true, activeKey: true, createdByUserId: BigInt(identity.userId) } });
      await tx.securityAuditLog.create({ data: { userId: BigInt(identity.userId), eventType: "ADMIN_ACTION", success: true, ipAddress, metadata: { action: "MATCHING_CONFIG_ACTIVATED", version: input.version } } });
      return created;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    return api(config);
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") throw new AppError(409, "MATCHING_CONFIG_CONFLICT", "Phiên bản cấu hình đã tồn tại hoặc có cấu hình đang được kích hoạt");
    throw error;
  }
}

export async function getActiveMatchingConfig() {
  const config = await prisma.matchingConfig.findFirst({ where: { activeKey: true, isActive: true } });
  if (!config) throw new AppError(503, "MATCHING_NOT_CONFIGURED", "Thuật toán matching chưa được cấu hình");
  return api(config);
}

export async function runMatching(serviceRequestId: string, identity: Identity) {
  const requestId = BigInt(serviceRequestId);
  const request = await prisma.serviceRequest.findFirst({
    where: { id: requestId, ...ownership(identity) },
    include: { problemType: { include: { requiredSkills: true } } },
  });
  if (!request) throw new AppError(404, "SERVICE_REQUEST_NOT_FOUND", "Không tìm thấy yêu cầu sửa chữa");
  if (!["PENDING", "NO_TECHNICIAN_FOUND"].includes(request.status)) throw new AppError(409, "MATCHING_NOT_ALLOWED", "Trạng thái yêu cầu hiện tại không cho phép chạy matching");
  const config = await prisma.matchingConfig.findFirst({ where: { activeKey: true, isActive: true } });
  if (!config) throw new AppError(503, "MATCHING_NOT_CONFIGURED", "Thuật toán matching chưa được cấu hình");

  const staleBefore = new Date(Date.now() - 5 * 60_000);
  await prisma.matchingRun.updateMany({ where: { serviceRequestId: requestId, status: "RUNNING", startedAt: { lt: staleBefore } }, data: { status: "FAILED", activeKey: null, failureReason: "Matching run timed out", completedAt: new Date() } });

  let run: { id: bigint };
  try {
    run = await prisma.$transaction(async (tx) => {
      const created = await tx.matchingRun.create({ data: { serviceRequestId: requestId, matchingConfigId: config.id, activeKey: serviceRequestId }, select: { id: true } });
      await tx.serviceRequest.update({ where: { id: requestId }, data: { status: "MATCHING" } });
      await tx.serviceRequestStatusHistory.create({ data: { serviceRequestId: requestId, fromStatus: request.status, toStatus: "MATCHING", action: "MATCHING_STARTED", changedByUserId: BigInt(identity.userId) } });
      return created;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && ["P2002", "P2034"].includes(error.code)) throw new AppError(409, "MATCHING_ALREADY_RUNNING", "Yêu cầu này đang được matching");
    throw error;
  }

  try {
    const required = request.problemType.requiredSkills;
    const requiredIds = required.filter((item) => item.isRequired).map((item) => item.skillId);
    const candidates = await prisma.technicianProfile.findMany({
      where: {
        approvalStatus: "APPROVED", workingStatus: "AVAILABLE", user: { status: "ACTIVE" },
        ...(requiredIds.length ? { skills: { some: { skillId: { in: requiredIds }, isVerified: true } } } : {}),
        timeOffs: { none: { startAt: { lt: request.preferredEndAt }, endAt: { gt: request.preferredStartAt } } },
        bookings: { none: { status: { in: ["PENDING", "ACCEPTED"] }, scheduledStartAt: { lt: request.preferredEndAt }, scheduledEndAt: { gt: request.preferredStartAt } } },
      },
      include: {
        user: { select: { id: true, fullName: true, avatarUrl: true } },
        skills: { where: { skillId: { in: required.map((item) => item.skillId) }, isVerified: true }, select: { skillId: true } },
        schedules: { where: { isActive: true }, select: { dayOfWeek: true, startTime: true, endTime: true } },
        _count: { select: { bookings: { where: { status: { in: ["PENDING", "ACCEPTED"] } } } } },
      },
    });

    const weights = { skill: Number(config.skillWeight), distance: Number(config.distanceWeight), availability: Number(config.availabilityWeight), rating: Number(config.ratingWeight), workload: Number(config.workloadWeight) };
    const totalImportance = required.reduce((sum, item) => sum + Number(item.importanceWeight), 0) || 1;
    const scored = candidates.flatMap((candidate) => {
      const matchedIds = new Set(candidate.skills.map((item) => item.skillId.toString()));
      if (requiredIds.some((id) => !matchedIds.has(id.toString()))) return [];
      if (!scheduleCovers(candidate.schedules, request.preferredStartAt, request.preferredEndAt)) return [];
      const distanceKm = haversineKm(Number(request.latitude), Number(request.longitude), Number(candidate.baseLatitude), Number(candidate.baseLongitude));
      const eligibleDistance = Math.min(Number(config.maxDistanceKm), Number(candidate.serviceRadiusKm));
      if (distanceKm > eligibleDistance) return [];
      const matchedImportance = required.filter((item) => matchedIds.has(item.skillId.toString())).reduce((sum, item) => sum + Number(item.importanceWeight), 0);
      const skill = matchedImportance / totalImportance * weights.skill * 100;
      const distance = Math.max(0, 1 - distanceKm / eligibleDistance) * weights.distance * 100;
      const availability = weights.availability * 100;
      const reviewCount = candidate.reviewCount; const minimumReviews = config.minimumReviewCount;
      const adjustedRating = reviewCount >= minimumReviews ? Number(candidate.averageRating) : (Number(candidate.averageRating) * reviewCount + Number(config.defaultGlobalRating) * (minimumReviews - reviewCount)) / minimumReviews;
      const rating = adjustedRating / 5 * weights.rating * 100;
      const activeJobCount = candidate._count.bookings;
      const workload = Math.max(0, 1 - activeJobCount / candidate.maxConcurrentJobs) * weights.workload * 100;
      const total = skill + distance + availability + rating + workload;
      return [{ candidate, distanceKm, activeJobCount, scores: { skill, distance, availability, rating, workload, total }, adjustedRating }];
    }).sort((a, b) => b.scores.total - a.scores.total || a.distanceKm - b.distanceKm);

    const selected = scored.slice(0, config.resultLimit);
    await prisma.$transaction(async (tx) => {
      for (let index = 0; index < selected.length; index += 1) {
        const item = selected[index]!;
        await tx.technicianMatch.create({ data: {
          matchingRunId: run.id, serviceRequestId: requestId, technicianId: item.candidate.id,
          skillScore: item.scores.skill, distanceScore: item.scores.distance, availabilityScore: item.scores.availability,
          ratingScore: item.scores.rating, workloadScore: item.scores.workload, totalScore: item.scores.total,
          distanceKm: item.distanceKm, earliestAvailableStart: request.preferredStartAt, activeJobCount: item.activeJobCount,
          rankPosition: index + 1, explanation: { weights, adjustedRating: Number(item.adjustedRating.toFixed(2)), requiredSkillCount: requiredIds.length, matchedSkillCount: item.candidate.skills.length },
        } });
      }
      const nextStatus = selected.length ? "AWAITING_BOOKING_CONFIRMATION" : "NO_TECHNICIAN_FOUND";
      await tx.matchingRun.update({ where: { id: run.id }, data: { status: "COMPLETED", activeKey: null, candidateCount: scored.length, completedAt: new Date(), summary: { selectedCount: selected.length, eligibleCandidateCount: scored.length } } });
      await tx.serviceRequest.update({ where: { id: requestId }, data: { status: nextStatus } });
      await tx.serviceRequestStatusHistory.create({ data: { serviceRequestId: requestId, fromStatus: "MATCHING", toStatus: nextStatus, action: "MATCHING_COMPLETED", changedByUserId: BigInt(identity.userId), metadata: { matchingRunId: run.id.toString(), selectedCount: selected.length } } });
    });
    return getLatestMatches(serviceRequestId, identity);
  } catch (error) {
    await prisma.$transaction([
      prisma.matchingRun.update({ where: { id: run.id }, data: { status: "FAILED", activeKey: null, completedAt: new Date(), failureReason: "Matching calculation failed" } }),
      prisma.serviceRequest.update({ where: { id: requestId }, data: { status: request.status } }),
    ]);
    throw error;
  }
}

export async function getLatestMatches(serviceRequestId: string, identity: Identity) {
  const request = await prisma.serviceRequest.findFirst({ where: { id: BigInt(serviceRequestId), ...ownership(identity) }, select: { id: true } });
  if (!request) throw new AppError(404, "SERVICE_REQUEST_NOT_FOUND", "Không tìm thấy yêu cầu sửa chữa");
  const run = await prisma.matchingRun.findFirst({
    where: { serviceRequestId: request.id, status: "COMPLETED" }, orderBy: { createdAt: "desc" },
    include: { matchingConfig: { select: { version: true } }, matches: { orderBy: { rankPosition: "asc" }, include: { technician: { include: { user: { select: { id: true, fullName: true, avatarUrl: true } } } } } } },
  });
  if (!run) throw new AppError(404, "MATCHING_RESULT_NOT_FOUND", "Chưa có kết quả matching");
  return api(run);
}
