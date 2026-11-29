import {randomUUID} from 'node:crypto';
import {Prisma, type PaymentPurpose, type PaymentTransaction,type ServiceRequest} from '../../generated/prisma/client.js';
import {AppError} from '../../shared/errors/app-error.js';
import type {AuthRole} from '../../shared/security/token.js';
import {activePaymentKey, assertSandboxAvailable, BLOCKING_PAYMENT_STATUSES, payableAmount, SANDBOX_VND_PER_USD, sandboxUsd} from './payment-rules.js';

type PaymentReader = Pick<Prisma.TransactionClient, 'paymentTransaction'>;

// Caller MUST already hold SELECT ... FOR UPDATE on service_requests.
// Disabled means no query to new tables: old databases can run before migration.
export async function assertNoPaypalConflict(
  tx: PaymentReader, requestId: bigint, purpose: PaymentPurpose, enabled: boolean,
): Promise<void> {
  if (!enabled) return;
  const existing = await tx.paymentTransaction.findFirst({where: {
    serviceRequestId: requestId, purpose,
    OR: [{activePaymentKey: {not: null}}, {status: {in: [...BLOCKING_PAYMENT_STATUSES]}}],
  }, select: {id: true}});
  if (existing) throw new AppError(409, 'PAYPAL_PAYMENT_CONFLICT', 'Có giao dịch PayPal đang xử lý hoặc đã xác minh. Không thu thêm bằng phương thức khác');
}

export interface FoundationDependencies {
  enabled: () => boolean;
  nodeEnvironment: () => string;
  transaction: <T>(fn: (tx: Prisma.TransactionClient) => Promise<T>) => Promise<T>;
  paymentAmount?:(tx:Prisma.TransactionClient,request:ServiceRequest,purpose:PaymentPurpose,gross:Prisma.Decimal)=>Promise<Prisma.Decimal>;
  onPrepared?:(tx:Prisma.TransactionClient,payment:PaymentTransaction)=>Promise<void>;
}

// Internal preparation only. No routes, credentials, PayPal requests or PAID writes.
// Inject a short transaction runner; never put an external API call in its callback.
export function createPaymentFoundation(dependencies: FoundationDependencies) {
  return {
    async prepare(
      requestId: bigint, purpose: PaymentPurpose, identity: {userId: string; role: AuthRole},
    ): Promise<PaymentTransaction> {
      assertSandboxAvailable(dependencies.enabled(), dependencies.nodeEnvironment());
      if (identity.role !== 'CUSTOMER') throw new AppError(403, 'FORBIDDEN', 'Chỉ khách sở hữu được khởi tạo thanh toán');
      return dependencies.transaction(async tx => {
        await tx.$queryRaw(Prisma.sql`SELECT id FROM service_requests WHERE id = ${requestId} FOR UPDATE`);
        const request = await tx.serviceRequest.findUnique({where: {id: requestId}});
        if (!request || request.customerId !== BigInt(identity.userId) || request.isTestRequest) {
          throw new AppError(404, 'SERVICE_REQUEST_NOT_FOUND', 'Không tìm thấy yêu cầu');
        }
        const gross = payableAmount(request, purpose);
        const amountVnd = dependencies.paymentAmount?await dependencies.paymentAmount(tx,request,purpose,gross):gross;
        const amountUsd = sandboxUsd(amountVnd);
        const bank = await tx.inspectionBankTransfer.findUnique({where: {serviceRequestId: requestId}, select: {status: true}});
        if (bank && ['PENDING', 'CONFIRMED'].includes(bank.status)) {
          throw new AppError(409, 'BANK_PAYMENT_CONFLICT', 'Khoản chuyển ngân hàng đang chờ đối chiếu hoặc đã được xác nhận');
        }
        const existing = await tx.paymentTransaction.findFirst({where: {
          serviceRequestId: requestId, purpose,
          OR: [{activePaymentKey: {not: null}}, {status: {in: [...BLOCKING_PAYMENT_STATUSES]}}],
        }});
        if (existing) {
          // Only an untouched preparation can be reused in phase 1. Never release on TTL.
          if (existing.status === 'PREPARED' && existing.environment === 'SANDBOX' &&
              existing.provider === 'PAYPAL' && existing.initiatedByUserId === request.customerId &&
              existing.currency === 'USD' && existing.amountVnd.equals(amountVnd) &&
              existing.amountUsd.equals(amountUsd) && existing.exchangeRate.equals(SANDBOX_VND_PER_USD) &&
              existing.activePaymentKey === activePaymentKey(requestId, purpose) &&
              !existing.paypalOrderId && !existing.paypalCaptureId) return existing;
          throw new AppError(409, 'PAYPAL_PAYMENT_CONFLICT', 'Giao dịch trước cần được kiểm tra; không tạo thêm giao dịch');
        }
        const id = randomUUID();
        const payment = await tx.paymentTransaction.create({data: {
          id, serviceRequestId: requestId, initiatedByUserId: request.customerId, purpose,
          provider: 'PAYPAL', environment: 'SANDBOX', status: 'PREPARED', currency: 'USD',
          amountVnd, amountUsd, exchangeRate: SANDBOX_VND_PER_USD,
          createRequestKey: randomUUID(), captureRequestKey: randomUUID(),
          activePaymentKey: activePaymentKey(requestId, purpose),
        }});
        await tx.paymentTransactionEvent.create({data: {
          paymentTransactionId: id, type: 'SANDBOX_PAYMENT_PREPARED', toStatus: 'PREPARED',
          deduplicationKey: `prepared:${id}`,
          metadata: {environment: 'SANDBOX', amountVnd: amountVnd.toFixed(0), amountUsd: amountUsd.toFixed(2), exchangeRate: '25000'},
        }});
        await dependencies.onPrepared?.(tx,payment);
        return payment;
      });
    },
  };
}
