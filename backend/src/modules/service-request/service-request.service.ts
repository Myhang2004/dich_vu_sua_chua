import {autoAssignmentAt,changeSchedule} from '../assignment/assignment.service.js';
import { randomBytes, randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import { Prisma, type ServiceRequestStatus } from "../../generated/prisma/client.js";
import { prisma } from "../../config/database.js";
import { env } from "../../config/env.js";
import { AppError } from "../../shared/errors/app-error.js";
import type { AuthRole } from "../../shared/security/token.js";
import type { CancelServiceRequestInput, CreateServiceRequestInput, ListServiceRequestsQuery, UpdatePreferredScheduleInput, UpdateServiceLocationInput, UpdateWorkStatusInput } from "./service-request.schema.js";
import { isValidImageContent, MAX_REQUEST_IMAGES } from "./service-request-image.upload.js";

interface Identity { userId: string; role: AuthRole }

const publicSelect = {
  isTestRequest:true,
  repairPaymentStatus:true,repairAmountDue:true,repairPaymentMethod:true,repairPaidAt:true,repairCollectedBy:true,repairReceiptNote:true,repairDemoStatus:true,repairDemoVersion:true,
  serviceStatus:true,assignmentStatus:true,assignmentSource:true,scheduleVersion:true,autoAssignAt:true,autoAssignLeadHours:true,assignmentFailureReason:true,
  id: true, code: true, customerId: true, deviceTypeId: true, problemTypeId: true,
  title: true, description: true, priority: true, status: true,
  preferredStartAt: true, preferredEndAt: true, estimatedDurationMinutes: true,
  inspectionFee: true, repairDeclinedReason: true, inspectionPaymentStatus: true, inspectionPaymentMethod:true, inspectionAmountDue: true, inspectionPaidAt: true, inspectionCollectedBy: true, inspectionReceiptNote: true, closedAt: true,
  contactName: true, contactPhone: true, addressLine: true, addressNote: true, ward: true,
  district: true, city: true, latitude: true, longitude: true,
  assignedTechnicianUserId: true, createdAt: true, updatedAt: true,
  cancellationReason: true, cancelledAt: true,
  transferDemo: { select: { state: true } },
  bankTransfer:{select:{status:true}},
  images: { select: { id: true, imageUrl: true, imageType: true, createdAt: true }, orderBy: { createdAt: "asc" } },
} satisfies Prisma.ServiceRequestSelect;

function ownershipWhere(identity: Identity): Prisma.ServiceRequestWhereInput {
  if (identity.role === "ADMIN") return {isTestRequest:false};
  if (identity.role === "TECHNICIAN") return {isTestRequest:false, assignedTechnicianUserId: BigInt(identity.userId) };
  return {isTestRequest:false, customerId: BigInt(identity.userId) };
}

function serialize(value: any): any {
  if (value && typeof value === "object" && "transferDemo" in value) {
    const { transferDemo, ...rest } = value;
    return serialize({ ...rest, transferDemoStatus: rest.bankTransfer?null:transferDemo?.state?.status ?? null });
  }
  if (typeof value === "bigint") return value.toString();
  if (value instanceof Date) return value.toISOString();
  if (value && typeof value === "object" && "toFixed" in value && typeof value.toFixed === "function") return value.toString();
  if (Array.isArray(value)) return value.map(serialize);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, serialize(item)]));
  return value;
}

function createCode(): string {
  const date = new Date().toISOString().slice(0, 10).replaceAll("-", "");
  return `SR-${date}-${randomBytes(5).toString("hex").toUpperCase()}`;
}

export async function createServiceRequest(input: CreateServiceRequestInput, identity: Identity) {
  const customerId = BigInt(identity.userId);
  const problem = await prisma.problemType.findFirst({
    where: { id: BigInt(input.problemTypeId), deviceTypeId: BigInt(input.deviceTypeId), isActive: true, deviceType: { isActive: true } },
    select: { name: true, estimatedDurationMinutes: true, deviceType: { select: { name: true, inspectionFee: true } } },
  });
  if (!problem) throw new AppError(422, "INVALID_SERVICE_SELECTION", "Loại thiết bị hoặc sự cố không hợp lệ");

  const leadHours=(await prisma.assignmentPolicy.findUnique({where:{id:1}}))?.autoAssignLeadHours??12;
  const request = await prisma.$transaction(async (tx) => {
    const created = await tx.serviceRequest.create({
      data: {
        code: createCode(), customerId,autoAssignLeadHours:leadHours,autoAssignAt:autoAssignmentAt(input.preferredStartAt,leadHours), deviceTypeId: BigInt(input.deviceTypeId), problemTypeId: BigInt(input.problemTypeId),
        title: `${problem.deviceType.name} - ${problem.name}`.slice(0, 200), description: input.description, priority: input.priority,
        preferredStartAt: input.preferredStartAt, preferredEndAt: input.preferredEndAt,
        estimatedDurationMinutes: problem.estimatedDurationMinutes,
        inspectionFee: problem.deviceType.inspectionFee,
        contactName: input.contactName, contactPhone: input.contactPhone, addressLine: input.addressLine, addressNote: input.addressNote,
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

export async function addServiceRequestImages(id: string, files: Express.Multer.File[], identity: Identity) {
  if (files.length === 0) throw new AppError(422, "IMAGES_REQUIRED", "Vui lòng chọn ít nhất một ảnh");
  if (files.some((file) => !isValidImageContent(file))) {
    throw new AppError(422, "INVALID_IMAGE_CONTENT", "Nội dung tệp không phải ảnh JPG, PNG hoặc WebP hợp lệ");
  }

  const requestId = BigInt(id);
  const customerId = BigInt(identity.userId);
  const request = await prisma.serviceRequest.findFirst({
    where: { id: requestId, customerId },
    select: { id: true, status: true, _count: { select: { images: true } } },
  });
  if (!request) throw new AppError(404, "SERVICE_REQUEST_NOT_FOUND", "Không tìm thấy yêu cầu sửa chữa");
  if (request.status !== "PENDING") throw new AppError(409, "IMAGE_UPLOAD_NOT_ALLOWED", "Chỉ có thể thêm ảnh trước khi chọn kỹ thuật viên");
  if (request._count.images + files.length > MAX_REQUEST_IMAGES) {
    throw new AppError(422, "TOO_MANY_IMAGES", `Mỗi yêu cầu được tải lên tối đa ${MAX_REQUEST_IMAGES} ảnh`);
  }

  const uploadDirectory = path.resolve(process.cwd(), "uploads", "service-requests", id);
  await mkdir(uploadDirectory, { recursive: true });
  const extensionByMime: Record<string, string> = { "image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp" };
  const images = [] as Array<{ imageUrl: string }>;
  for (const file of files) {
    const fileName = `${randomUUID()}${extensionByMime[file.mimetype]}`;
    await writeFile(path.join(uploadDirectory, fileName), file.buffer, { flag: "wx" });
    images.push({ imageUrl: `/uploads/service-requests/${id}/${fileName}` });
  }

  await prisma.serviceRequestImage.createMany({
    data: images.map((image) => ({ serviceRequestId: requestId, imageUrl: image.imageUrl, imageType: "BEFORE_REPAIR", uploadedByUserId: customerId })),
  });
  const saved = await prisma.serviceRequestImage.findMany({
    where: { serviceRequestId: requestId, imageType: "BEFORE_REPAIR" },
    select: { id: true, imageUrl: true, imageType: true, createdAt: true },
    orderBy: { createdAt: "asc" },
  });
  return saved.map((image) => serialize(image));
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

export async function updatePreferredSchedule(id: string, input: UpdatePreferredScheduleInput, identity: Identity) {
  const requestId=BigInt(id);const customerId=BigInt(identity.userId);
  const result=await prisma.$transaction(async tx=>{
    await tx.$queryRaw(Prisma.sql`SELECT id FROM service_requests WHERE id = ${requestId} FOR UPDATE`);
    const request=await tx.serviceRequest.findFirst({where:{id:requestId,customerId}});
    if(!request)throw new AppError(404,'SERVICE_REQUEST_NOT_FOUND','Không tìm thấy yêu cầu');
    const next=await changeSchedule(tx,request,input.preferredStartAt,input.preferredEndAt,customerId);
    await tx.serviceRequestStatusHistory.create({data:{serviceRequestId:requestId,fromStatus:request.status,toStatus:next.status,action:'PREFERRED_SCHEDULE_UPDATED',changedByUserId:customerId,metadata:{scheduleVersion:next.scheduleVersion,preferredStartAt:input.preferredStartAt.toISOString(),preferredEndAt:input.preferredEndAt.toISOString()}}});
    return tx.serviceRequest.findUniqueOrThrow({where:{id:requestId},select:publicSelect});
  },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
  return serialize(result);
}

export async function updateServiceLocation(id: string, input: UpdateServiceLocationInput, identity: Identity) {
  const requestId = BigInt(id); const customerId = BigInt(identity.userId);
  const updated = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw(Prisma.sql`SELECT id FROM service_requests WHERE id = ${requestId} FOR UPDATE`);
    const request = await tx.serviceRequest.findFirst({ where: { id: requestId, customerId }, select: publicSelect });
    if (!request) throw new AppError(404, "SERVICE_REQUEST_NOT_FOUND", "Không tìm thấy yêu cầu sửa chữa");
    if (!(request.status === "PENDING" || request.status === "NO_TECHNICIAN_FOUND")) throw new AppError(409, "LOCATION_UPDATE_NOT_ALLOWED", "Không thể đổi địa chỉ khi yêu cầu đang có lịch hoặc đang được xử lý");
    const activeBooking = await tx.booking.count({ where: { serviceRequestId: requestId, status: { in: ["PENDING", "ACCEPTED"] } } });
    if (activeBooking > 0) throw new AppError(409, "ACTIVE_BOOKING_EXISTS", "Yêu cầu đang có lịch đặt hoạt động");
    const result = await tx.serviceRequest.update({ where: { id: requestId }, data: { ...input, status: "PENDING",scheduleVersion:{increment:1},assignmentStatus:"SELECTING_PREFERRED",assignmentExcludedTechnicianIds:[],assignmentFailureReason:null }, select: publicSelect });
    await tx.serviceRequestStatusHistory.create({ data: { serviceRequestId: requestId, fromStatus: request.status, toStatus: "PENDING", action: "SERVICE_LOCATION_UPDATED", changedByUserId: customerId, metadata: { addressLine: input.addressLine, district: input.district, city: input.city, latitude: input.latitude, longitude: input.longitude } } });
    return result;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  return serialize(updated);
}

export async function cancelServiceRequest(id: string, input: CancelServiceRequestInput, identity: Identity) {
  const requestId = BigInt(id); const customerId = BigInt(identity.userId); const now = new Date();
  const allowed = new Set<ServiceRequestStatus>(["PENDING", "MATCHING", "AWAITING_BOOKING_CONFIRMATION", "NO_TECHNICIAN_FOUND", "ASSIGNED", "TRAVELING", "INSPECTING", "AWAITING_QUOTE_APPROVAL", "QUOTE_APPROVED"]);
  const cancelled = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw(Prisma.sql`SELECT id FROM service_requests WHERE id = ${requestId} FOR UPDATE`);
    const request = await tx.serviceRequest.findFirst({ where: { id: requestId, customerId }, select: publicSelect });
    if (!request) throw new AppError(404, "SERVICE_REQUEST_NOT_FOUND", "Không tìm thấy yêu cầu sửa chữa");
    if (!allowed.has(request.status)) throw new AppError(409, "SERVICE_REQUEST_CANNOT_BE_CANCELLED", request.status === "CANCELLED" ? "Yêu cầu đã được hủy" : "Không thể tự hủy yêu cầu ở trạng thái hiện tại. Vui lòng liên hệ hỗ trợ");
    if (["INSPECTING", "AWAITING_QUOTE_APPROVAL", "QUOTE_APPROVED"].includes(request.status)) {
      throw new AppError(409, "USE_REPAIR_DECLINE_FLOW", "Sau khi kiểm tra, vui lòng chọn Không tiếp tục sửa chữa trên báo giá để xác nhận phí kiểm tra. Nếu đã đồng ý báo giá, vui lòng liên hệ hỗ trợ.");
    }
    await tx.booking.updateMany({ where: { serviceRequestId: requestId, status: { in: ["PENDING", "ACCEPTED"] } }, data: { status: "CANCELLED", activeRequestKey: null, cancelledByUserId: customerId, cancellationReason: input.reason, respondedAt: now } });
    await tx.matchingRun.updateMany({ where: { serviceRequestId: requestId, status: "RUNNING" }, data: { status: "FAILED", activeKey: null, failureReason: "Service request cancelled by customer", completedAt: now } });
    const inspectionFeeMayApply = ["INSPECTING", "AWAITING_QUOTE_APPROVAL", "QUOTE_APPROVED"].includes(request.status);
    const result = await tx.serviceRequest.update({ where: { id: requestId }, data: { status: "CANCELLED",scheduleVersion:{increment:1},assignmentStatus:"CANCELLED",autoAssignAt:null,cancellationReason: input.reason, cancelledAt: now, cancelledByUserId: customerId, assignedTechnicianUserId: null }, select: publicSelect });
    await tx.assignmentEvent.create({data:{serviceRequestId:requestId,scheduleVersion:result.scheduleVersion,action:"REQUEST_CANCELLED",note:input.reason}});
    await tx.serviceRequestStatusHistory.create({ data: { serviceRequestId: requestId, fromStatus: request.status, toStatus: "CANCELLED", action: "CUSTOMER_CANCELLED", changedByUserId: customerId, note: input.reason, metadata: { inspectionFeeMayApply, inspectionFee: inspectionFeeMayApply ? request.inspectionFee.toString() : "0" } } });
    return result;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  return serialize(cancelled);
}

export async function updateWorkStatus(id: string, input: UpdateWorkStatusInput, identity: Identity) {
  const requestId = BigInt(id);
  const transitions: Record<UpdateWorkStatusInput["status"], { from: ServiceRequestStatus; action: string }> = {
    TRAVELING: { from: "ASSIGNED", action: "TECHNICIAN_STARTED_TRAVELING" },
    INSPECTING: { from: "TRAVELING", action: "TECHNICIAN_STARTED_INSPECTION" },
    REPAIRING: { from: "QUOTE_APPROVED", action: "TECHNICIAN_STARTED_REPAIR" },
  };
  const transition = transitions[input.status];

  const updated = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw(Prisma.sql`SELECT id FROM service_requests WHERE id = ${requestId} FOR UPDATE`);
    const request = await tx.serviceRequest.findFirst({
      where: { id: requestId,isTestRequest:false, assignedTechnicianUserId: BigInt(identity.userId) },
      select: publicSelect,
    });
    if (!request) throw new AppError(404, "SERVICE_REQUEST_NOT_FOUND", "Không tìm thấy công việc được phân công");
    if(request.assignmentStatus!=='ASSIGNED')throw new AppError(409,'ASSIGNMENT_NOT_ACTIVE','Công việc chưa được phân công hoặc đã thu hồi');
    if (request.status !== transition.from) {
      throw new AppError(409, "INVALID_STATUS_TRANSITION", `Không thể chuyển từ ${request.status} sang ${input.status}`);
    }
    if (input.status === "TRAVELING") {
      if (request.preferredEndAt <= new Date()) throw new AppError(409, "APPOINTMENT_OVERDUE", "Lịch hẹn đã quá hạn. Khách hàng cần chọn lại ngày hoặc hủy yêu cầu.");
      const travelAllowedAt = new Date(request.preferredStartAt.getTime() - env.TECHNICIAN_TRAVEL_EARLY_MINUTES * 60_000);
      if (travelAllowedAt > new Date()) {
        throw new AppError(409, "TRAVEL_TOO_EARLY", `Chỉ có thể bắt đầu di chuyển trước giờ hẹn ${env.TECHNICIAN_TRAVEL_EARLY_MINUTES} phút`, { travelAllowedAt: travelAllowedAt.toISOString() });
      }
    }
    const result = await tx.serviceRequest.update({ where: { id: requestId }, data: { status: input.status }, select: publicSelect });
    await tx.serviceRequestStatusHistory.create({
      data: { serviceRequestId: requestId, fromStatus: request.status, toStatus: input.status, action: transition.action, changedByUserId: BigInt(identity.userId) },
    });
    return result;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });

  return serialize(updated);
}
