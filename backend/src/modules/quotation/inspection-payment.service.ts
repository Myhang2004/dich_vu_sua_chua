import { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../../config/database.js";
import { AppError } from "../../shared/errors/app-error.js";
import type { AuthRole } from "../../shared/security/token.js";
import {env} from '../../config/env.js';
import {assertNoPaypalConflict} from '../payment/payment-foundation.service.js';
import {voucherPrice,consumeVoucher} from '../payment/voucher-checkout.service.js';
import {voucherRewardsEnabled} from '../payment/review-voucher.runtime.js';

interface Identity { userId: string; role: AuthRole }

// Both operations lock the request first so collection, decline and work updates cannot race.
export async function declineRepair(id: string, reason: string, identity: Identity) {
  const requestId = BigInt(id);
  return prisma.$transaction(async tx => {
    await tx.$queryRaw(Prisma.sql`SELECT id FROM service_requests WHERE id = ${requestId} FOR UPDATE`);
    const request = await tx.serviceRequest.findFirst({ where: { id: requestId, customerId: BigInt(identity.userId) } });
    if (!request) throw new AppError(404, "SERVICE_REQUEST_NOT_FOUND", "Không tìm thấy yêu cầu");
    if (request.status === "REPAIR_DECLINED" || (request.status === "CLOSED" && request.repairDeclinedReason)) return { status: request.status };
    if (!["INSPECTING", "AWAITING_QUOTE_APPROVAL"].includes(request.status)) throw new AppError(409, "REPAIR_DECLINE_NOT_ALLOWED", "Chỉ có thể dừng sửa chữa sau khi có báo giá và trước khi đồng ý sửa chữa");
    const quote = await tx.quotation.findFirst({ where: { serviceRequestId: requestId }, orderBy: { version: "desc" } });
    if (!quote || !["PENDING", "REJECTED"].includes(quote.status)) throw new AppError(409, "QUOTATION_NOT_AVAILABLE", "Chưa có báo giá để xác nhận không sửa chữa");
    const now = new Date();
    const free = request.inspectionFee.isZero();
    const status = free ? "CLOSED" : "REPAIR_DECLINED";
    await tx.booking.updateMany({ where: { serviceRequestId: requestId, status: "ACCEPTED" }, data: { activeRequestKey: null } });
    await tx.quotation.update({ where: { id: quote.id }, data: { status: "REJECTED", rejectionReason: reason, respondedAt: now } });
    await tx.serviceRequest.update({ where: { id: requestId }, data: {
      status, repairDeclinedReason: reason, inspectionAmountDue: request.inspectionFee,
      inspectionPaymentStatus: free ? "NOT_REQUIRED" : "UNPAID", closedAt: free ? now : null,
    } });
    await tx.serviceRequestStatusHistory.create({ data: {
      serviceRequestId: requestId, fromStatus: request.status, toStatus: status,
      action: "CUSTOMER_DECLINED_REPAIR", changedByUserId: BigInt(identity.userId), note: reason,
      metadata: { quotationId: quote.id.toString(), amountDue: request.inspectionFee.toString() },
    } });
    return { status };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}

export async function collectInspectionCash(id: string, receiptNote: string, identity: Identity) {
  const requestId = BigInt(id);
  return prisma.$transaction(async tx => {
    await tx.$queryRaw(Prisma.sql`SELECT id FROM service_requests WHERE id = ${requestId} FOR UPDATE`);
    const request = await tx.serviceRequest.findFirst({ where: { id: requestId, assignedTechnicianUserId: BigInt(identity.userId) } });
    if (!request) throw new AppError(404, "SERVICE_REQUEST_NOT_FOUND", "Không tìm thấy công việc được phân công");
    if(request.isTestRequest)throw new AppError(409,'TEST_REAL_PAYMENT_DISABLED','Yêu cầu thử nghiệm chỉ dùng mô phỏng thanh toán, không xác nhận thu tiền thật.');
    if (request.status === "CLOSED" && request.inspectionPaymentStatus === "PAID") {
      if(['BANK_TRANSFER','PAYPAL_SANDBOX'].includes(request.inspectionPaymentMethod??''))throw new AppError(409,'ALREADY_PAID_BY_BANK','Khoản phí đã được thanh toán trực tuyến. Không thu thêm tiền mặt.');
      return { status: request.status };
    }
    const transfer=await tx.inspectionBankTransfer.findUnique({where:{serviceRequestId:requestId}});
    if(transfer?.status==='PENDING')throw new AppError(409,'BANK_REVIEW_PENDING','Khách đang chờ Admin đối chiếu chuyển khoản. Cần xử lý khoản chuyển trước khi thu tiền mặt.');
    if (request.status !== "REPAIR_DECLINED" || request.inspectionPaymentStatus !== "UNPAID" || !request.inspectionAmountDue?.gt(0)) {
      throw new AppError(409, "INSPECTION_COLLECTION_NOT_ALLOWED", "Yêu cầu không có phí kiểm tra chờ thu");
    }
    await assertNoPaypalConflict(tx, requestId, 'INSPECTION', env.PAYMENT_FOUNDATION_ENABLED);
    const price=await voucherPrice(tx,request,'INSPECTION',request.inspectionAmountDue,voucherRewardsEnabled());
    const now = new Date();
    await tx.serviceRequest.update({ where: { id: requestId }, data: {
      status: "CLOSED", inspectionPaymentStatus: "PAID", inspectionPaidAt: now,
      inspectionPaymentMethod:'CASH',
      inspectionCollectedBy: BigInt(identity.userId), inspectionReceiptNote: receiptNote, closedAt: now,
    } });
    if(transfer&&['READY','REJECTED'].includes(transfer.status))await tx.inspectionBankTransfer.update({where:{id:transfer.id},data:{status:'CANCELLED'}});
    await tx.serviceRequestStatusHistory.create({ data: {
      serviceRequestId: requestId, fromStatus: "REPAIR_DECLINED", toStatus: "CLOSED",
      action: "INSPECTION_CASH_COLLECTED", changedByUserId: BigInt(identity.userId), note: receiptNote,
      metadata: { amount: price.net.toString(), grossAmount:price.gross.toString(),discount:price.discount.toString(), method: "CASH" },
    } });
    await consumeVoucher(tx,requestId,'INSPECTION',voucherRewardsEnabled());
    return { status: "CLOSED" };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}
