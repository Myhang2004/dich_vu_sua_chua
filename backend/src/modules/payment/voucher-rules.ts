import {Prisma} from '../../generated/prisma/client.js';
import {AppError} from '../../shared/errors/app-error.js';
export function voucherDiscount(gross:Prisma.Decimal,inspection:Prisma.Decimal){
  if(!gross.isFinite()||!inspection.isFinite()||!gross.isInteger()||!inspection.isInteger()||!gross.gt(0)||!inspection.gt(0)||inspection.gt(gross))throw new AppError(409,'VOUCHER_AMOUNT_INVALID','Số tiền áp dụng voucher không hợp lệ');
  const discount=inspection.mul('0.10').toDecimalPlaces(0,Prisma.Decimal.ROUND_HALF_UP);
  if(!discount.gt(0)||!gross.minus(discount).gt(0))throw new AppError(409,'VOUCHER_AMOUNT_TOO_SMALL','Khoản thanh toán quá nhỏ để áp dụng voucher');
  return {grossAmountVnd:gross,inspectionBaseVnd:inspection,discountAmountVnd:discount,netAmountVnd:gross.minus(discount)};
}
export function assertVoucherUsable(voucher:{customerId:bigint;sourceServiceRequestId:bigint;issuedAt:Date;expiresAt:Date;status:string},request:{id:bigint;customerId:bigint;createdAt:Date},now:Date){
  if(voucher.customerId!==request.customerId||voucher.sourceServiceRequestId===request.id||request.createdAt<=voucher.issuedAt||voucher.expiresAt<=now||voucher.issuedAt>now||voucher.status!=='AVAILABLE')throw new AppError(409,'VOUCHER_NOT_AVAILABLE','Voucher không hợp lệ cho yêu cầu này hoặc đã được sử dụng/giữ cho giao dịch khác');
}
export function voucherExpiry(issuedAt:Date){return new Date(issuedAt.getTime()+30*24*60*60*1000);}
