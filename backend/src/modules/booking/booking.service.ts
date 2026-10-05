import { Prisma, type BookingStatus } from "../../generated/prisma/client.js";
import { prisma } from "../../config/database.js";
import { env } from "../../config/env.js";
import { AppError } from "../../shared/errors/app-error.js";
import type { AuthRole } from "../../shared/security/token.js";
import type { ListBookingsQuery } from "./booking.schema.js";

interface Identity { userId: string; role: AuthRole }
function api(value: unknown): any {
  if (typeof value === "bigint") return value.toString(); if (value instanceof Date) return value.toISOString();
  if (value && typeof value === "object" && "toFixed" in value && typeof value.toFixed === "function") return value.toString();
  if (Array.isArray(value)) return value.map(api);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, api(item)]));
  return value;
}
const include = { serviceRequest: { select: { id: true, code: true, customerId: true, title: true, status: true, contactName: true, contactPhone: true, addressLine: true, addressNote: true, ward: true, district: true, city: true } }, technician: { include: { user: { select: { id: true, fullName: true, avatarUrl: true } } } } } satisfies Prisma.BookingInclude;
function scope(identity: Identity): Prisma.BookingWhereInput {
  if (identity.role === "ADMIN") return {};
  if (identity.role === "CUSTOMER") return { serviceRequest: { customerId: BigInt(identity.userId) } };
  return { technician: { userId: BigInt(identity.userId) } };
}

export async function createBooking(serviceRequestId: string, technicianMatchId: string, identity: Identity) {
  const requestId = BigInt(serviceRequestId); const now = new Date();
  try {
    const booking = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw(Prisma.sql`SELECT id FROM service_requests WHERE id = ${requestId} FOR UPDATE`);
      const request = await tx.serviceRequest.findFirst({ where: { id: requestId, customerId: BigInt(identity.userId) } });
      if (!request) throw new AppError(404, "SERVICE_REQUEST_NOT_FOUND", "Không tìm thấy yêu cầu sửa chữa");
      if (request.status !== "AWAITING_BOOKING_CONFIRMATION") throw new AppError(409, "BOOKING_NOT_ALLOWED", "Trạng thái yêu cầu hiện tại không cho phép đặt lịch");
      const current = await tx.booking.findFirst({ where: { activeRequestKey: serviceRequestId } });
      if (current?.status === "PENDING" && current.responseDeadlineAt <= now) await tx.booking.update({ where: { id: current.id }, data: { status: "EXPIRED", activeRequestKey: null, respondedAt: now } });
      else if (current) throw new AppError(409, "ACTIVE_BOOKING_EXISTS", "Yêu cầu đã có lịch đặt đang hoạt động");
      const latestRun = await tx.matchingRun.findFirst({ where: { serviceRequestId: requestId, status: "COMPLETED" }, orderBy: { createdAt: "desc" }, select: { id: true } });
      const match = latestRun ? await tx.technicianMatch.findFirst({ where: { id: BigInt(technicianMatchId), matchingRunId: latestRun.id, serviceRequestId: requestId }, include: { technician: { include: { user: true } } } }) : null;
      if (!match) throw new AppError(422, "INVALID_TECHNICIAN_MATCH", "Kỹ thuật viên không thuộc kết quả matching mới nhất");
      if (match.technician.approvalStatus !== "APPROVED" || match.technician.workingStatus === "OFFLINE" || match.technician.user.status !== "ACTIVE") throw new AppError(409, "TECHNICIAN_UNAVAILABLE", "Kỹ thuật viên hiện không sẵn sàng");
      const deadline = new Date(Math.min(request.preferredStartAt.getTime(), now.getTime() + env.BOOKING_RESPONSE_MINUTES * 60_000));
      if (deadline <= now) throw new AppError(409, "BOOKING_TIME_PASSED", "Thời gian đặt lịch đã qua");
      const created = await tx.booking.create({ data: { serviceRequestId: requestId, technicianId: match.technicianId, technicianMatchId: match.id, activeRequestKey: serviceRequestId, scheduledStartAt: request.preferredStartAt, scheduledEndAt: request.preferredEndAt, responseDeadlineAt: deadline }, include });
      await tx.serviceRequestStatusHistory.create({ data: { serviceRequestId: requestId, fromStatus: request.status, toStatus: request.status, action: "BOOKING_CREATED", changedByUserId: BigInt(identity.userId), metadata: { bookingId: created.id.toString(), technicianUserId: match.technician.userId.toString() } } });
      return created;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    return api(booking);
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && ["P2002", "P2010", "P2034"].includes(error.code)) throw new AppError(409, "ACTIVE_BOOKING_EXISTS", "Yêu cầu đã có lịch đặt đang hoạt động");
    throw error;
  }
}

export async function getBooking(id: string, identity: Identity) {
  const booking = await prisma.booking.findFirst({ where: { id: BigInt(id), ...scope(identity) }, include });
  if (!booking) throw new AppError(404, "BOOKING_NOT_FOUND", "Không tìm thấy lịch đặt");
  return api(booking);
}
export async function listBookings(query: ListBookingsQuery, identity: Identity) {
  const where = { ...scope(identity), ...(query.status ? { status: query.status as BookingStatus } : {}) };
  const [items, total] = await prisma.$transaction([prisma.booking.findMany({ where, include, orderBy: { createdAt: "desc" }, skip: (query.page - 1) * query.pageSize, take: query.pageSize }), prisma.booking.count({ where })]);
  return api({ items, pagination: { page: query.page, pageSize: query.pageSize, total, totalPages: Math.ceil(total / query.pageSize) } });
}

export async function respondBooking(id: string, decision: "ACCEPTED" | "REJECTED", rejectionReason: string | undefined, identity: Identity) {
  const bookingId = BigInt(id); const now = new Date();
  try {
    const result = await prisma.$transaction(async (tx) => {
      const profile = await tx.technicianProfile.findUnique({ where: { userId: BigInt(identity.userId) } });
      if (!profile) throw new AppError(404, "BOOKING_NOT_FOUND", "Không tìm thấy lịch đặt");
      await tx.$queryRaw(Prisma.sql`SELECT id FROM technician_profiles WHERE id = ${profile.id} FOR UPDATE`);
      await tx.$queryRaw(Prisma.sql`SELECT id FROM bookings WHERE id = ${bookingId} FOR UPDATE`);
      const booking = await tx.booking.findFirst({ where: { id: bookingId, technicianId: profile.id }, include });
      if (!booking) throw new AppError(404, "BOOKING_NOT_FOUND", "Không tìm thấy lịch đặt");
      if (booking.status !== "PENDING") throw new AppError(409, "BOOKING_ALREADY_RESPONDED", "Lịch đặt đã được xử lý");
      if (booking.responseDeadlineAt <= now) {
        await tx.booking.update({ where: { id: booking.id }, data: { status: "EXPIRED", activeRequestKey: null, respondedAt: now } });
        return { expired: true as const };
      }
      if (decision === "REJECTED") {
        const updated = await tx.booking.update({ where: { id: booking.id }, data: { status: "REJECTED", activeRequestKey: null, respondedAt: now, rejectionReason }, include });
        await tx.serviceRequestStatusHistory.create({ data: { serviceRequestId: booking.serviceRequestId, fromStatus: "AWAITING_BOOKING_CONFIRMATION", toStatus: "AWAITING_BOOKING_CONFIRMATION", action: "BOOKING_REJECTED", changedByUserId: BigInt(identity.userId), metadata: { bookingId: booking.id.toString() } } });
        return { expired: false as const, booking: updated };
      }
      if (profile.approvalStatus !== "APPROVED" || profile.workingStatus === "OFFLINE") throw new AppError(409, "TECHNICIAN_UNAVAILABLE", "Kỹ thuật viên hiện không sẵn sàng");
      const overlap = await tx.booking.findFirst({ where: { id: { not: booking.id }, technicianId: profile.id, status: "ACCEPTED", scheduledStartAt: { lt: booking.scheduledEndAt }, scheduledEndAt: { gt: booking.scheduledStartAt } }, select: { id: true } });
      if (overlap) throw new AppError(409, "TECHNICIAN_SCHEDULE_CONFLICT", "Kỹ thuật viên đã có công việc trong khung giờ này");
      const claimed = await tx.booking.updateMany({ where: { id: booking.id, status: "PENDING" }, data: { status: "ACCEPTED", respondedAt: now } });
      if (claimed.count !== 1) throw new AppError(409, "BOOKING_ALREADY_RESPONDED", "Lịch đặt đã được xử lý");
      const assigned = await tx.serviceRequest.updateMany({ where: { id: booking.serviceRequestId, status: "AWAITING_BOOKING_CONFIRMATION", assignedTechnicianUserId: null }, data: { status: "ASSIGNED", assignedTechnicianUserId: BigInt(identity.userId) } });
      if (assigned.count !== 1) throw new AppError(409, "SERVICE_REQUEST_ALREADY_ASSIGNED", "Yêu cầu đã được phân công");
      await tx.serviceRequestStatusHistory.create({ data: { serviceRequestId: booking.serviceRequestId, fromStatus: "AWAITING_BOOKING_CONFIRMATION", toStatus: "ASSIGNED", action: "BOOKING_ACCEPTED", changedByUserId: BigInt(identity.userId), metadata: { bookingId: booking.id.toString() } } });
      return { expired: false as const, booking: await tx.booking.findUniqueOrThrow({ where: { id: booking.id }, include }) };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    if (result.expired) throw new AppError(409, "BOOKING_EXPIRED", "Lịch đặt đã hết hạn phản hồi");
    return api(result.booking);
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && ["P2010", "P2034"].includes(error.code)) throw new AppError(409, "BOOKING_CONFLICT", "Lịch đặt vừa được xử lý bởi yêu cầu khác");
    throw error;
  }
}

export async function cancelBooking(id: string, reason: string, identity: Identity) {
  const bookingId = BigInt(id); const now = new Date();
  const result = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw(Prisma.sql`SELECT id FROM bookings WHERE id = ${bookingId} FOR UPDATE`);
    const booking = await tx.booking.findFirst({ where: { id: bookingId, ...scope(identity) }, include });
    if (!booking) throw new AppError(404, "BOOKING_NOT_FOUND", "Không tìm thấy lịch đặt");
    if (!(["PENDING", "ACCEPTED"] as BookingStatus[]).includes(booking.status)) throw new AppError(409, "BOOKING_CANNOT_BE_CANCELLED", "Lịch đặt không thể hủy ở trạng thái hiện tại");
    if (booking.status === "ACCEPTED" && booking.serviceRequest.status !== "ASSIGNED") throw new AppError(409, "BOOKING_CANNOT_BE_CANCELLED", "Công việc đã bắt đầu, không thể hủy lịch theo cách này");
    const updated = await tx.booking.update({ where: { id: booking.id }, data: { status: "CANCELLED", activeRequestKey: null, cancelledByUserId: BigInt(identity.userId), cancellationReason: reason, respondedAt: booking.respondedAt ?? now }, include });
    if (booking.status === "ACCEPTED") await tx.serviceRequest.update({ where: { id: booking.serviceRequestId }, data: { status: "AWAITING_BOOKING_CONFIRMATION", assignedTechnicianUserId: null } });
    await tx.serviceRequestStatusHistory.create({ data: { serviceRequestId: booking.serviceRequestId, fromStatus: booking.serviceRequest.status, toStatus: booking.status === "ACCEPTED" ? "AWAITING_BOOKING_CONFIRMATION" : booking.serviceRequest.status, action: "BOOKING_CANCELLED", changedByUserId: BigInt(identity.userId), note: reason, metadata: { bookingId: booking.id.toString() } } });
    return updated;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  return api(result);
}
