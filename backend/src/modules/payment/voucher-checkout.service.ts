import {randomUUID} from 'node:crypto';
import {Prisma,type ServiceRequest,type PaymentPurpose} from '../../generated/prisma/client.js';
import {AppError} from '../../shared/errors/app-error.js';
import {voucherDiscount,assertVoucherUsable} from './voucher-rules.js';
import type {ReviewVoucherRow} from './review-voucher.service.js';
import {payableAmount} from './payment-rules.js';
type Store=Pick<Prisma.TransactionClient,'$queryRaw'|'$executeRaw'>;
export interface RedemptionRow {id:string;voucher_id:string;service_request_id:bigint;purpose:string;status:string;payment_transaction_id:string|null;gross_amount_vnd:Prisma.Decimal;inspection_base_vnd:Prisma.Decimal;discount_amount_vnd:Prisma.Decimal;net_amount_vnd:Prisma.Decimal}
const key=(id:bigint,purpose:PaymentPurpose)=>`${id}:${purpose}`;
export async function voucherPrice(tx:Store,request:Pick<ServiceRequest,'id'|'inspectionFee'>,purpose:PaymentPurpose,gross:Prisma.Decimal,enabled:boolean){
  if(!enabled)return {gross,discount:new Prisma.Decimal(0),net:gross,reservation:null as RedemptionRow|null};
  const [row]=await tx.$queryRaw<RedemptionRow[]>`SELECT * FROM voucher_redemptions WHERE active_payment_key=${key(request.id,purpose)} AND status IN ('RESERVED','USED')`;
  if(!row)return {gross,discount:new Prisma.Decimal(0),net:gross,reservation:null};
  const expected=voucherDiscount(gross,purpose==='INSPECTION'?gross:request.inspectionFee);
  if(!new Prisma.Decimal(row.gross_amount_vnd).equals(gross)||!new Prisma.Decimal(row.inspection_base_vnd).equals(expected.inspectionBaseVnd)||!new Prisma.Decimal(row.discount_amount_vnd).equals(expected.discountAmountVnd)||!new Prisma.Decimal(row.net_amount_vnd).equals(expected.netAmountVnd))throw new AppError(409,'VOUCHER_PRICE_CHANGED','Số tiền đã thay đổi; cần kiểm tra voucher trước khi thanh toán');
  return {gross,discount:expected.discountAmountVnd,net:expected.netAmountVnd,reservation:row};
}
export async function bindVoucherPayment(tx:Store,requestId:bigint,purpose:PaymentPurpose,paymentId:string,enabled:boolean){
  if(!enabled)return;
  const [r]=await tx.$queryRaw<RedemptionRow[]>`SELECT * FROM voucher_redemptions WHERE active_payment_key=${key(requestId,purpose)} AND status='RESERVED' FOR UPDATE`;
  if(!r)return;
  if(r.payment_transaction_id&&r.payment_transaction_id!==paymentId)throw new AppError(409,'VOUCHER_PAYMENT_CONFLICT','Voucher đã gắn với giao dịch khác');
  await tx.$executeRaw`UPDATE voucher_redemptions SET payment_transaction_id=${paymentId} WHERE id=${r.id}`;
}
export async function consumeVoucher(tx:Store,requestId:bigint,purpose:PaymentPurpose,enabled:boolean,paymentId:string|null=null){
  if(!enabled)return;
  const [r]=await tx.$queryRaw<RedemptionRow[]>`SELECT * FROM voucher_redemptions WHERE active_payment_key=${key(requestId,purpose)} FOR UPDATE`;
  if(!r)return;
  if(r.payment_transaction_id!==paymentId)throw new AppError(409,'VOUCHER_PAYMENT_CONFLICT','Voucher không thuộc phương thức thanh toán này');
  if(r.status==='USED')return;
  if(r.status!=='RESERVED')throw new AppError(409,'VOUCHER_NOT_RESERVED','Voucher chưa được giữ cho giao dịch');
  const now=new Date();
  const updated=await tx.$executeRaw`UPDATE review_vouchers SET status='USED',used_at=${now} WHERE id=${r.voucher_id} AND status='RESERVED'`;
  if(updated!==1)throw new AppError(409,'VOUCHER_STATE_CONFLICT','Trạng thái voucher không còn phù hợp');
  await tx.$executeRaw`UPDATE voucher_redemptions SET status='USED',used_at=${now} WHERE id=${r.id}`;
}
// Caller holds ServiceRequest FOR UPDATE. No request totals are overwritten.
export async function chooseVoucher(tx:Prisma.TransactionClient,request:ServiceRequest,purpose:PaymentPurpose,voucherId:string|null){
  const gross=payableAmount(request,purpose),paymentKey=key(request.id,purpose);
  const [current]=await tx.$queryRaw<RedemptionRow[]>`SELECT * FROM voucher_redemptions WHERE active_payment_key=${paymentKey} FOR UPDATE`;
  if(current?.voucher_id===voucherId&&current.status==='RESERVED')return;
  const payment=await tx.paymentTransaction.findFirst({where:{serviceRequestId:request.id,purpose,OR:[{activePaymentKey:{not:null}},{status:{in:['CREATING','CREATED','APPROVED','CAPTURING','PENDING','RECONCILING','NEEDS_REVIEW','COMPLETED']}}]}});
  const bank=await tx.inspectionBankTransfer.findUnique({where:{serviceRequestId:request.id}});
  if(payment||bank||current?.payment_transaction_id)throw new AppError(409,'PAYMENT_ALREADY_STARTED','Hãy chọn voucher trước khi tạo giao dịch PayPal hoặc mã QR. Không thay đổi số tiền của giao dịch đã tạo.');
  if(current){
    if(current.status!=='RESERVED')throw new AppError(409,'VOUCHER_ALREADY_USED','Khoản thanh toán đã sử dụng voucher');
    await tx.$executeRaw`UPDATE review_vouchers SET status='AVAILABLE' WHERE id=${current.voucher_id} AND status='RESERVED'`;
    await tx.$executeRaw`UPDATE voucher_redemptions SET status='RELEASED',active_voucher_key=NULL,active_payment_key=NULL,released_at=${new Date()} WHERE id=${current.id}`;
  }
  if(!voucherId)return;
  const [voucher]=await tx.$queryRaw<ReviewVoucherRow[]>`SELECT * FROM review_vouchers WHERE id=${voucherId} FOR UPDATE`;
  if(!voucher)throw new AppError(404,'VOUCHER_NOT_FOUND','Không tìm thấy voucher');
  assertVoucherUsable({customerId:voucher.customer_id,sourceServiceRequestId:voucher.source_service_request_id,issuedAt:voucher.issued_at,expiresAt:voucher.expires_at,status:voucher.status},request,new Date());
  const price=voucherDiscount(gross,purpose==='INSPECTION'?gross:request.inspectionFee),id=randomUUID();
  await tx.$executeRaw`UPDATE review_vouchers SET status='RESERVED' WHERE id=${voucher.id}`;
  await tx.$executeRaw`INSERT INTO voucher_redemptions (id,voucher_id,service_request_id,purpose,active_voucher_key,active_payment_key,gross_amount_vnd,inspection_base_vnd,discount_amount_vnd,net_amount_vnd) VALUES (${id},${voucher.id},${request.id},${purpose},${voucher.id},${paymentKey},${price.grossAmountVnd},${price.inspectionBaseVnd},${price.discountAmountVnd},${price.netAmountVnd})`;
}
