import { randomBytes } from "node:crypto";

import { Prisma, type ServiceRequestStatus } from "../../generated/prisma/client.js";
import { prisma } from "../../config/database.js";
import { AppError } from "../../shared/errors/app-error.js";
import type { AuthRole } from "../../shared/security/token.js";
import type { CreateServiceRequestInput, ListServiceRequestsQuery } from "./service-request.schema.js";

interface Identity { userId: string; role: AuthRole }

const publicSelect = {
  id: true, code: true, customerId: true, deviceTypeId: true, problemTypeId: true,
  title: true, description: true, priority: true, status: true,
  preferredStartAt: true, preferredEndAt: true, estimatedDurationMinutes: true,
  contactName: true, contactPhone: true, addressLine: true, ward: true,
  district: true, city: true, latitude: true, longitude: true,
  assignedTechnicianUserId: true, createdAt: true, updatedAt: true,
} satisfies Prisma.ServiceRequestSelect;

function ownershipWhere(identity: Identity): Prisma.ServiceRequestWhereInput {
  if (identity.role === "ADMIN") return {};
  if (identity.role === "TECHNICIAN") return { assignedTechnicianUserId: BigInt(identity.userId) };
  return { customerId: BigInt(identity.userId) };
}

function serialize(request: Record<string, unknown>) {
  return Object.fromEntries(Object.entries(request).map(([key, value]) => {
    if (typeof value === "bigint") return [key, value.toString()];
    if (value && typeof value === "object" && "toFixed" in value && typeof value.toFixed === "function") return [key, value.toString()];
    return [key, value];
  }));
}

function createCode(): string {
  const date = new Date().toISOString().slice(0, 10).replaceAll("-", "");
  return `SR-${date}-${randomBytes(5).toString("hex").toUpperCase()}`;
}

export async function createServiceRequest(input: CreateServiceRequestInput, identity: Identity) {
  const customerId = BigInt(identity.userId);
  const problem = await prisma.problemType.findFirst({
    where: { id: BigInt(input.problemTypeId), deviceTypeId: BigInt(input.deviceTypeId), isActive: true, deviceType: { isActive: true } },
    select: { estimatedDurationMinutes: true },
  });
  if (!problem) throw new AppError(422, "INVALID_SERVICE_SELECTION", "Loại thiết bị hoặc sự cố không hợp lệ");

  const request = await prisma.$transaction(async (tx) => {
    const created = await tx.serviceRequest.create({
      data: {
        code: createCode(), customerId, deviceTypeId: BigInt(input.deviceTypeId), problemTypeId: BigInt(input.problemTypeId),
        title: input.title, description: input.description, priority: input.priority,
        preferredStartAt: input.preferredStartAt, preferredEndAt: input.preferredEndAt,
        estimatedDurationMinutes: problem.estimatedDurationMinutes,
        contactName: input.contactName, contactPhone: input.contactPhone, addressLine: input.addressLine,
        ward: input.ward, district: input.district, city: input.city,
        latitude: input.latitude, longitude: input.longitude,
      },
      select: publicSelect,
    });
    await tx.serviceRequestStatusHistory.create({ data: { serviceRequestId: created.id, toStatus: "PENDING", action: "CREATED", changedByUserId: customerId } });
    return created;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
  return serialize(request);
}

export async function listServiceRequests(query: ListServiceRequestsQuery, identity: Identity) {
  const where: Prisma.ServiceRequestWhereInput = { ...ownershipWhere(identity), ...(query.status ? { status: query.status as ServiceRequestStatus } : {}) };
  const skip = (query.page - 1) * query.pageSize;
  const [items, total] = await prisma.$transaction([
    prisma.serviceRequest.findMany({ where, select: publicSelect, orderBy: { createdAt: "desc" }, skip, take: query.pageSize }),
    prisma.serviceRequest.count({ where }),
  ]);
  return { items: items.map((item) => serialize(item)), pagination: { page: query.page, pageSize: query.pageSize, total, totalPages: Math.ceil(total / query.pageSize) } };
}

export async function getServiceRequest(id: string, identity: Identity) {
  const request = await prisma.serviceRequest.findFirst({ where: { id: BigInt(id), ...ownershipWhere(identity) }, select: publicSelect });
  if (!request) throw new AppError(404, "SERVICE_REQUEST_NOT_FOUND", "Không tìm thấy yêu cầu sửa chữa");
  return serialize(request);
}
