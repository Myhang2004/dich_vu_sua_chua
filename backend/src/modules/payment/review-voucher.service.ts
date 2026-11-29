import {randomUUID} from 'node:crypto';
import {Prisma} from '../../generated/prisma/client.js';
import {AppError} from '../../shared/errors/app-error.js';
import {voucherExpiry} from './voucher-rules.js';
import {sandboxPaymentTarget} from './sandbox-payment-policy.js';
export interface ReviewVoucherRow {
  id:string;code:string;customer_id:bigint;source_review_id:bigint;source_service_request_id:bigint;
  status:string;percent:number;issued_at:Date;expires_at:Date;used_at:Date|null;
}
export type VoucherStore=Pick<Prisma.TransactionClient,'$queryRaw'|'$executeRaw'>;
export function voucherTestEnvironmentEnabled(enabled:boolean,nodeEnvironment:string,databaseUrl:string,allowMain=false){
  return enabled&&sandboxPaymentTarget(databaseUrl,nodeEnvironment,allowMain)!==null;
}
// Must run in the same transaction as review.create. OFF means zero new-table queries.
export async function issueReviewVoucher(tx:VoucherStore,enabled:boolean,review:{id:bigint;customerId:bigint;serviceRequestId:bigint},now=new Date()){
  if(!enabled)return null;
  const existing=await tx.$queryRaw<ReviewVoucherRow[]>`SELECT * FROM review_vouchers WHERE source_review_id=${review.id} FOR UPDATE`;
  if(existing[0]){
    if(existing[0].customer_id!==review.customerId||existing[0].source_service_request_id!==review.serviceRequestId)throw new AppError(409,'VOUCHER_OWNER_MISMATCH','Không thể xác minh chủ sở hữu voucher');
    return existing[0];
  }
  const id=randomUUID(),code='FL10-'+randomUUID().replaceAll('-','').toUpperCase(),expires=voucherExpiry(now);
  await tx.$executeRaw`INSERT INTO review_vouchers (id,code,customer_id,source_review_id,source_service_request_id,status,percent,issued_at,expires_at) VALUES (${id},${code},${review.customerId},${review.id},${review.serviceRequestId},'AVAILABLE',10,${now},${expires})`;
  const rows=await tx.$queryRaw<ReviewVoucherRow[]>`SELECT * FROM review_vouchers WHERE id=${id}`;
  if(!rows[0])throw new AppError(500,'VOUCHER_ISSUE_FAILED','Chưa thể cấp voucher');
  return rows[0];
}
export function presentVoucher(v:ReviewVoucherRow,now=new Date()){
  return {id:v.id,code:v.code,percent:v.percent,status:v.status==='AVAILABLE'&&v.expires_at<=now?'EXPIRED':v.status,issuedAt:v.issued_at.toISOString(),expiresAt:v.expires_at.toISOString(),sourceRequestId:String(v.source_service_request_id),scope:'INSPECTION_FEE'};
}
