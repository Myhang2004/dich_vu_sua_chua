import { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../../config/database.js";
import { AppError } from "../../shared/errors/app-error.js";
import type { AuthRole } from "../../shared/security/token.js";
import type { CreateQuotationInput, RespondQuotationInput } from "./quotation.schema.js";

interface Identity { userId: string; role: AuthRole }
const include = { diagnostic: true, items: { orderBy: { id: "asc" as const } }, technician: { include: { user: { select: { id: true, fullName: true, avatarUrl: true } } } } } satisfies Prisma.QuotationInclude;
function api(value: unknown): any {
  if (typeof value === "bigint") return value.toString(); if (value instanceof Date) return value.toISOString();
  if (value && typeof value === "object" && "toFixed" in value && typeof value.toFixed === "function") return value.toString();
  if (Array.isArray(value)) return value.map(api);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, api(item)]));
  return value;
}
function requestScope(identity: Identity): Prisma.ServiceRequestWhereInput {
  if (identity.role === "ADMIN") return {};
  if (identity.role === "TECHNICIAN") return { assignedTechnicianUserId: BigInt(identity.userId) };
  return { customerId: BigInt(identity.userId) };
}

export async function createQuotation(serviceRequestId: string, input: CreateQuotationInput, identity: Identity) {
  const requestId = BigInt(serviceRequestId);
  const result = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw(Prisma.sql`SELECT id FROM service_requests WHERE id = ${requestId} FOR UPDATE`);
    const request = await tx.serviceRequest.findFirst({ where: { id: requestId, assignedTechnicianUserId: BigInt(identity.userId) } });
    if (!request) throw new AppError(404, "SERVICE_REQUEST_NOT_FOUND", "Không tìm thấy công việc được phân công");
    if (request.status !== "INSPECTING") throw new AppError(409, "QUOTATION_NOT_ALLOWED", "Chỉ được lập báo giá khi đang kiểm tra thiết bị");
    const profile = await tx.technicianProfile.findUnique({ where: { userId: BigInt(identity.userId) } });
    if (!profile) throw new AppError(404, "TECHNICIAN_PROFILE_NOT_FOUND", "Không tìm thấy hồ sơ kỹ thuật viên");
    const existing = await tx.quotation.findFirst({ where: { serviceRequestId: requestId, status: "PENDING" } });
    if (existing) throw new AppError(409, "PENDING_QUOTATION_EXISTS", "Yêu cầu đã có báo giá đang chờ khách xác nhận");

    const diagnostic = await tx.jobDiagnostic.upsert({
      where: { serviceRequestId: requestId },
      update: { technicianId: profile.id, diagnosis: input.diagnosis, recommendedSolution: input.recommendedSolution },
      create: { serviceRequestId: requestId, technicianId: profile.id, diagnosis: input.diagnosis, recommendedSolution: input.recommendedSolution },
    });
    const latest = await tx.quotation.findFirst({ where: { serviceRequestId: requestId }, orderBy: { version: "desc" }, select: { version: true } });
    const items = input.items.map((item) => ({ ...item, quantity: new Prisma.Decimal(item.quantity), unitPrice: new Prisma.Decimal(item.unitPrice), lineTotal: new Prisma.Decimal(item.quantity).mul(item.unitPrice) }));
    const itemTotal = items.reduce((sum, item) => sum.add(item.lineTotal), new Prisma.Decimal(0));
    const subtotal = itemTotal.add(input.laborCost);
    const totalAmount = subtotal.add(input.additionalCost);
    const quotation = await tx.quotation.create({
      data: { serviceRequestId: requestId, diagnosticId: diagnostic.id, technicianId: profile.id, version: (latest?.version ?? 0) + 1, status: "PENDING", laborCost: input.laborCost, additionalCost: input.additionalCost, subtotal, totalAmount, note: input.note, validUntil: new Date(Date.now() + 24 * 60 * 60_000), submittedAt: new Date(), items: { create: items } },
      include,
    });
    await tx.serviceRequest.update({ where: { id: requestId }, data: { status: "AWAITING_QUOTE_APPROVAL" } });
    await tx.serviceRequestStatusHistory.create({ data: { serviceRequestId: requestId, fromStatus: "INSPECTING", toStatus: "AWAITING_QUOTE_APPROVAL", action: "QUOTATION_SUBMITTED", changedByUserId: BigInt(identity.userId), metadata: { quotationId: quotation.id.toString(), version: quotation.version } } });
    return quotation;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  return api(result);
}

export async function getLatestQuotation(serviceRequestId: string, identity: Identity) {
  const requestId = BigInt(serviceRequestId);
  const request = await prisma.serviceRequest.findFirst({ where: { id: requestId, ...requestScope(identity) }, select: { id: true } });
  if (!request) throw new AppError(404, "SERVICE_REQUEST_NOT_FOUND", "Không tìm thấy yêu cầu sửa chữa");
  const quotation = await prisma.quotation.findFirst({ where: { serviceRequestId: requestId }, orderBy: { version: "desc" }, include });
  if (!quotation) throw new AppError(404, "QUOTATION_NOT_FOUND", "Yêu cầu chưa có báo giá");
  return api(quotation);
}

export async function respondQuotation(id: string, input: RespondQuotationInput, identity: Identity) {
  const quotationId = BigInt(id);
  const result = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw(Prisma.sql`SELECT id FROM quotations WHERE id = ${quotationId} FOR UPDATE`);
    const quotation = await tx.quotation.findFirst({ where: { id: quotationId, serviceRequest: { customerId: BigInt(identity.userId) } }, include });
    if (!quotation) throw new AppError(404, "QUOTATION_NOT_FOUND", "Không tìm thấy báo giá");
    if (quotation.status !== "PENDING") throw new AppError(409, "QUOTATION_ALREADY_RESPONDED", "Báo giá đã được xử lý");
    if (quotation.validUntil && quotation.validUntil <= new Date()) throw new AppError(409, "QUOTATION_EXPIRED", "Báo giá đã hết hiệu lực");
    const accepted = input.decision === "ACCEPTED";
    const updated = await tx.quotation.update({ where: { id: quotationId }, data: { status: input.decision, rejectionReason: input.rejectionReason, respondedAt: new Date() }, include });
    await tx.serviceRequest.update({ where: { id: quotation.serviceRequestId }, data: { status: accepted ? "QUOTE_APPROVED" : "INSPECTING" } });
    await tx.serviceRequestStatusHistory.create({ data: { serviceRequestId: quotation.serviceRequestId, fromStatus: "AWAITING_QUOTE_APPROVAL", toStatus: accepted ? "QUOTE_APPROVED" : "INSPECTING", action: accepted ? "QUOTATION_ACCEPTED" : "QUOTATION_REJECTED", changedByUserId: BigInt(identity.userId), note: input.rejectionReason, metadata: { quotationId: quotation.id.toString() } } });
    return updated;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  return api(result);
}
