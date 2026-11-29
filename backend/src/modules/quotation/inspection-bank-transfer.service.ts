import {z} from 'zod';
import {prisma} from '../../config/database.js';
import {env} from '../../config/env.js';
import {Prisma,type ServiceRequest,type InspectionBankTransfer} from '../../generated/prisma/client.js';
import {AppError} from '../../shared/errors/app-error.js';
import {api,lockRequest,transaction,type Identity} from '../assignment/assignment.service.js';
import {assertNoPaypalConflict} from '../payment/payment-foundation.service.js';
import {voucherPrice,consumeVoucher} from '../payment/voucher-checkout.service.js';
import {voucherRewardsEnabled} from '../payment/review-voucher.runtime.js';

export const bankActionSchema=z.discriminatedUnion('action',[
  z.object({action:z.literal('INIT')}).strict(),
  z.object({action:z.literal('REPORT'),note:z.string().trim().max(500).default('')}).strict(),
  z.object({action:z.literal('REJECT'),reportVersion:z.number().int().positive(),note:z.string().trim().min(5).max(500)}).strict(),
  z.object({action:z.literal('CONFIRM'),reportVersion:z.number().int().positive(),note:z.string().trim().min(5).max(500),transactionId:z.string().trim().min(5).max(100).regex(/^[a-zA-Z0-9_-]+$/).transform(v=>v.toUpperCase()),receivedAmount:z.number().int().positive().max(999999999999),confirmed:z.literal(true)}).strict(),
]);
function paymentFor(request:ServiceRequest){const repair=request.status==='COMPLETED';return {repair,purpose:repair?'REPAIR':'INSPECTION',prefix:repair?'REPAIR':'INSPECTION',amount:repair?request.repairAmountDue:request.inspectionAmountDue,status:repair?request.repairPaymentStatus:request.inspectionPaymentStatus,method:repair?request.repairPaymentMethod:request.inspectionPaymentMethod,due:repair?request.repairPaymentStatus==='UNPAID':request.status==='REPAIR_DECLINED'&&request.inspectionPaymentStatus==='UNPAID'};}
export const bankConfigured=()=>Boolean(env.INSPECTION_BANK_ENABLED&&env.INSPECTION_BANK_ACCOUNT&&env.INSPECTION_BANK_HOLDER);
function present(row:InspectionBankTransfer|null){
  if(!row)return null;
  const query=new URLSearchParams({amount:row.amount.toFixed(0),addInfo:row.reference,accountName:row.accountName});
  return {...api(row),qrUrl:`https://img.vietqr.io/image/${row.bankBin}-${row.accountNumber}-compact2.png?${query}`};
}
export async function getInspectionBankTransfer(id:string,identity:Identity){
  const request=await prisma.serviceRequest.findFirst({where:{id:BigInt(id),isTestRequest:false,...(identity.role==='ADMIN'?{}:{customerId:BigInt(identity.userId)})},include:{bankTransfer:true}});
  if(!request)throw new AppError(404,'SERVICE_REQUEST_NOT_FOUND','Không tìm thấy yêu cầu');
  const payment=paymentFor(request);
  if(payment.amount)payment.amount=(await voucherPrice(prisma,request,payment.repair?'REPAIR':'INSPECTION',payment.amount,voucherRewardsEnabled())).net;
  return {configured:!request.isTestRequest&&bankConfigured(),purpose:payment.purpose,amount:payment.amount?.toString()??null,paymentStatus:payment.status,method:payment.method,transfer:present(request.bankTransfer)};
}
export async function updateInspectionBankTransfer(id:string,input:z.infer<typeof bankActionSchema>,identity:Identity){
  const customer=input.action==='INIT'||input.action==='REPORT';
  if(identity.role!==(customer?'CUSTOMER':'ADMIN'))throw new AppError(403,'FORBIDDEN','Chỉ khách sở hữu được báo chuyển khoản; Admin đối chiếu và xác nhận');
  try{await transaction(async tx=>{
    const request=await lockRequest(tx,BigInt(id));
    if(request.isTestRequest)throw new AppError(409,'TEST_REAL_PAYMENT_DISABLED','Yêu cầu thử nghiệm không được tạo hoặc xác nhận chuyển khoản thật. Hãy dùng mô phỏng.');
    if(customer&&request.customerId!==BigInt(identity.userId))throw new AppError(404,'SERVICE_REQUEST_NOT_FOUND','Không tìm thấy yêu cầu');
    const payment=paymentFor(request);
    if(payment.amount)payment.amount=(await voucherPrice(tx,request,payment.repair?'REPAIR':'INSPECTION',payment.amount,voucherRewardsEnabled())).net;
    let row=await tx.inspectionBankTransfer.findUnique({where:{serviceRequestId:request.id}});
    if(row&&row.purpose!==payment.purpose)throw new AppError(409,'PAYMENT_PURPOSE_MISMATCH','Khoản chuyển không đúng loại thanh toán của yêu cầu.');
    if(input.action==='CONFIRM'&&row?.status==='CONFIRMED'&&row.reportVersion===input.reportVersion&&row.transactionId===input.transactionId&&row.amount.equals(input.receivedAmount))return;
    if(!payment.due||!payment.amount?.gt(0))throw new AppError(409,'PAYMENT_NOT_DUE','Không có khoản phí chờ thanh toán');
    if(input.action!=='REJECT')await assertNoPaypalConflict(tx, request.id, payment.repair?'REPAIR':'INSPECTION', env.PAYMENT_FOUNDATION_ENABLED);
    if(input.action==='INIT'){
      if(row)return;
      if(!bankConfigured())throw new AppError(409,'BANK_NOT_CONFIGURED','Chuyển khoản chưa được cấu hình. Vui lòng chọn tiền mặt hoặc liên hệ hỗ trợ.');
      if(!payment.amount.isInteger())throw new AppError(409,'INVALID_VND_AMOUNT','Khoản thanh toán cần là số nguyên đồng trước khi chuyển khoản.');
      await tx.inspectionBankTransfer.create({data:{serviceRequestId:request.id,purpose:payment.purpose,amount:payment.amount,reference:`${payment.repair?'FLSC':'FLKT'}${request.id}`,bankBin:env.INSPECTION_BANK_BIN,bankName:env.INSPECTION_BANK_NAME,accountNumber:env.INSPECTION_BANK_ACCOUNT!,accountName:env.INSPECTION_BANK_HOLDER!}});return;
    }
    if(!row||!row.amount.equals(payment.amount))throw new AppError(409,'TRANSFER_NOT_READY','Thông tin chuyển khoản không còn phù hợp. Vui lòng tải lại hoặc liên hệ hỗ trợ.');
    const now=new Date();let action:string;
    if(input.action==='REPORT'){
      if(row.status==='PENDING')return;
      if(!['READY','REJECTED'].includes(row.status))throw new AppError(409,'TRANSFER_NOT_REPORTABLE','Không thể báo chuyển khoản ở trạng thái này');
      row=await tx.inspectionBankTransfer.update({where:{id:row.id},data:{status:'PENDING',reportVersion:{increment:1},customerNote:input.note,reportedAt:now,reviewNote:null,reviewedAt:null,reviewedBy:null}});action=payment.prefix+'_BANK_REPORTED';
    }else{
      if(row.status!=='PENDING'||row.reportVersion!==input.reportVersion)throw new AppError(409,'STALE_TRANSFER_REVIEW','Khách đã cập nhật hoặc khoản chuyển đã được xử lý. Vui lòng tải lại.');
      if(input.action==='CONFIRM'&&!row.amount.equals(input.receivedAmount))throw new AppError(422,'AMOUNT_MISMATCH','Số tiền thực nhận phải khớp khoản phí cần thanh toán. Chưa đủ tiền thì không xác nhận.');
      await tx.inspectionBankTransfer.update({where:{id:row.id},data:{status:input.action==='CONFIRM'?'CONFIRMED':'REJECTED',reviewNote:input.note,reviewedAt:now,reviewedBy:BigInt(identity.userId),...(input.action==='CONFIRM'?{transactionId:input.transactionId}:{})}});
      action=payment.prefix+(input.action==='CONFIRM'?'_BANK_CONFIRMED':'_BANK_REJECTED');
      if(input.action==='CONFIRM')await tx.serviceRequest.update({where:{id:request.id},data:payment.repair?{repairPaymentStatus:'PAID',repairPaymentMethod:'BANK_TRANSFER',repairPaidAt:now,repairCollectedBy:BigInt(identity.userId),repairReceiptNote:`${input.transactionId} · ${input.note}`}:{status:'CLOSED',inspectionPaymentStatus:'PAID',inspectionPaymentMethod:'BANK_TRANSFER',inspectionPaidAt:now,inspectionCollectedBy:BigInt(identity.userId),inspectionReceiptNote:`${input.transactionId} · ${input.note}`,closedAt:now}});
    }
    if(input.action==='CONFIRM')await consumeVoucher(tx,request.id,payment.repair?'REPAIR':'INSPECTION',voucherRewardsEnabled());
    await tx.serviceRequestStatusHistory.create({data:{serviceRequestId:request.id,fromStatus:request.status,toStatus:input.action==='CONFIRM'&&!payment.repair?'CLOSED':request.status,action,changedByUserId:BigInt(identity.userId),note:input.note,metadata:{transferId:String(row.id),reportVersion:row.reportVersion,amount:row.amount.toString(),reference:row.reference,...(input.action==='CONFIRM'?{transactionId:input.transactionId}:{})}}});
    const recipients=customer?await tx.user.findMany({where:{role:'ADMIN',status:'ACTIVE'},select:{id:true}}):[{id:request.customerId},...(request.assignedTechnicianUserId?[{id:request.assignedTechnicianUserId}]:[])];
    await tx.dispatchNotification.createMany({data:[...new Set(recipients.map(u=>u.id))].map(userId=>({userId,serviceRequestId:request.id,title:customer?'Chờ đối chiếu chuyển khoản':input.action==='CONFIRM'?'Đã ghi nhận thanh toán':'Cần kiểm tra lại chuyển khoản',body:`${request.code}: ${row.amount.toString()}đ. ${customer?'Khách báo đã chuyển khoản, Admin cần kiểm tra giao dịch thực tế.':input.action==='CONFIRM'?'Admin đã xác nhận nhận đủ tiền. Yêu cầu đã kết thúc.':input.note}`}))});
  });}catch(e){if(e instanceof Prisma.PrismaClientKnownRequestError&&e.code==='P2002')throw new AppError(409,'BANK_TRANSACTION_ALREADY_USED','Mã giao dịch này đã được ghi nhận. Vui lòng đối chiếu lại.');throw e}
  return getInspectionBankTransfer(id,identity);
}
