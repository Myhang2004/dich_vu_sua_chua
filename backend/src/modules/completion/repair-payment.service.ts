import {z} from 'zod';
import {prisma} from '../../config/database.js';
import {AppError} from '../../shared/errors/app-error.js';
import {api,transaction,lockRequest,type Identity} from '../assignment/assignment.service.js';
import {env} from '../../config/env.js';
import {assertNoPaypalConflict} from '../payment/payment-foundation.service.js';
import {voucherPrice,consumeVoucher} from '../payment/voucher-checkout.service.js';
import {voucherRewardsEnabled} from '../payment/review-voucher.runtime.js';
export const repairPaySchema=z.object({action:z.literal('CASH'),note:z.string().trim().min(5).max(500),confirmed:z.literal(true)}).strict();
export async function repairPayment(id:string,identity:Identity){
 const request=await prisma.serviceRequest.findFirst({where:{id:BigInt(id),isTestRequest:false,...(identity.role==='ADMIN'?{}:identity.role==='CUSTOMER'?{customerId:BigInt(identity.userId)}:{assignedTechnicianUserId:BigInt(identity.userId)})},select:{status:true,repairPaymentStatus:true,repairAmountDue:true,repairPaymentMethod:true,repairPaidAt:true,repairReceiptNote:true,bankTransfer:{select:{status:true}}}});
 if(!request)throw new AppError(404,'SERVICE_REQUEST_NOT_FOUND','Không tìm thấy yêu cầu');
 return api(request);
}
export async function payRepair(id:string,input:z.infer<typeof repairPaySchema>,identity:Identity){
 await transaction(async tx=>{
  const request=await lockRequest(tx,BigInt(id));
  if(request.isTestRequest)throw new AppError(404,'SERVICE_REQUEST_NOT_FOUND','Yêu cầu thử nghiệm đã ngừng sử dụng');
  if(identity.role!=='TECHNICIAN'||request.assignedTechnicianUserId!==BigInt(identity.userId))throw new AppError(403,'FORBIDDEN','Chỉ kỹ thuật viên phụ trách được xác nhận tiền mặt');
  if(request.status!=='COMPLETED')throw new AppError(409,'REPAIR_NOT_COMPLETED','Khách cần xác nhận hoàn tất sửa chữa trước khi thanh toán');
  if(request.repairPaymentStatus==='PAID'){
    if(request.repairPaymentMethod==='CASH')return;
    throw new AppError(409,'ALREADY_PAID','Khoản sửa chữa đã được thanh toán, không thu thêm');
  }
  if(request.repairPaymentStatus!=='UNPAID'||!request.repairAmountDue?.gt(0))throw new AppError(409,'PAYMENT_NOT_DUE','Không có chi phí sửa chữa chờ thanh toán');
  const transfer=await tx.inspectionBankTransfer.findUnique({where:{serviceRequestId:request.id}});
  if(transfer?.status==='PENDING')throw new AppError(409,'BANK_REVIEW_PENDING','Đang chờ Admin đối chiếu chuyển khoản, không thu thêm tiền mặt');
  await assertNoPaypalConflict(tx, request.id, 'REPAIR', env.PAYMENT_FOUNDATION_ENABLED);
  const price=await voucherPrice(tx,request,'REPAIR',request.repairAmountDue,voucherRewardsEnabled());
  await tx.serviceRequest.update({where:{id:request.id},data:{repairPaymentStatus:'PAID',repairPaymentMethod:'CASH',repairPaidAt:new Date(),repairCollectedBy:BigInt(identity.userId),repairReceiptNote:input.note}});
  if(transfer&&['READY','REJECTED'].includes(transfer.status))await tx.inspectionBankTransfer.update({where:{id:transfer.id},data:{status:'CANCELLED'}});
  await tx.serviceRequestStatusHistory.create({data:{serviceRequestId:request.id,fromStatus:request.status,toStatus:request.status,action:'REPAIR_PAYMENT_CASH',changedByUserId:BigInt(identity.userId),note:input.note,metadata:{amount:price.net.toString(),grossAmount:price.gross.toString(),discount:price.discount.toString(),method:'CASH'}}});
  await consumeVoucher(tx,request.id,'REPAIR',voucherRewardsEnabled());
 });
 return repairPayment(id,identity);
}
