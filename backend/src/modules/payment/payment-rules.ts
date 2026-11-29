import {Prisma, type ServiceRequest, type PaymentPurpose} from '../../generated/prisma/client.js';
import {AppError} from '../../shared/errors/app-error.js';

export const SANDBOX_VND_PER_USD = new Prisma.Decimal(25000);
export const BLOCKING_PAYMENT_STATUSES = [
  'PREPARED', 'CREATING', 'CREATED', 'APPROVED', 'CAPTURING', 'PENDING',
  'RECONCILING', 'NEEDS_REVIEW', 'COMPLETED',
] as const;

export type PayableRequest = Pick<ServiceRequest,
  'id'|'customerId'|'isTestRequest'|'status'|'inspectionPaymentStatus'|'inspectionAmountDue'|
  'repairPaymentStatus'|'repairAmountDue'>;

export function activePaymentKey(requestId: bigint, purpose: PaymentPurpose): string {
  return `${requestId}:${purpose}`;
}

export function assertSandboxAvailable(enabled: boolean, nodeEnvironment: string): void {
  if (nodeEnvironment === 'production') {
    throw new AppError(403, 'SANDBOX_DISABLED_IN_PRODUCTION', 'Không được dùng thanh toán Sandbox trong production');
  }
  if (!enabled) {
    throw new AppError(503, 'PAYMENT_FOUNDATION_DISABLED', 'Nền tảng thanh toán chưa được bật sau migration');
  }
}

export function payableAmount(request: PayableRequest, purpose: PaymentPurpose): Prisma.Decimal {
  if (request.isTestRequest) throw new AppError(404, 'SERVICE_REQUEST_NOT_FOUND', 'Yêu cầu thử nghiệm cũ đã ngừng sử dụng');
  // Runtime validation is intentional: do not infer a different purpose on invalid input.
  if (purpose !== 'INSPECTION' && purpose !== 'REPAIR') {
    throw new AppError(422, 'INVALID_PAYMENT_PURPOSE', 'Loại khoản thu không hợp lệ');
  }
  const inspection = purpose === 'INSPECTION';
  const status = inspection ? request.inspectionPaymentStatus : request.repairPaymentStatus;
  const amount = inspection ? request.inspectionAmountDue : request.repairAmountDue;
  if (status === 'PAID') throw new AppError(409, 'ALREADY_PAID', 'Khoản thu đã được thanh toán');
  if (request.status !== (inspection ? 'REPAIR_DECLINED' : 'COMPLETED') || status !== 'UNPAID') {
    throw new AppError(409, 'PAYMENT_NOT_DUE', 'Chưa có khoản phải thu ở trạng thái cho phép thanh toán');
  }
  if (!amount || !amount.isFinite() || !amount.gt(0) || !amount.isInteger() || amount.gt('9999999999.99')) {
    throw new AppError(409, 'INVALID_VND_AMOUNT', 'Khoản phải thu phải là số nguyên đồng dương hợp lệ');
  }
  return new Prisma.Decimal(amount);
}

export function sandboxUsd(amountVnd: Prisma.Decimal): Prisma.Decimal {
  if (!amountVnd.isFinite() || !amountVnd.gt(0) || !amountVnd.isInteger() || amountVnd.gt('9999999999.99')) {
    throw new AppError(409, 'INVALID_VND_AMOUNT', 'Số tiền VND không hợp lệ');
  }
  const amount = amountVnd.div(SANDBOX_VND_PER_USD).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
  if (!amount.gt(0)) throw new AppError(409, 'USD_AMOUNT_TOO_SMALL', 'Số tiền quá nhỏ để thanh toán thử bằng USD');
  return amount;
}
