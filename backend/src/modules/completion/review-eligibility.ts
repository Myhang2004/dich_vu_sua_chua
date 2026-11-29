import {AppError} from '../../shared/errors/app-error.js';
export function assertReviewEligible(request:{status:string;assignedTechnicianUserId:bigint|null;repairPaymentStatus:string|null;inspectionPaymentStatus:string|null;repairDeclinedReason:string|null}):asserts request is typeof request & {assignedTechnicianUserId:bigint}{
  const inspection=request.status==='CLOSED'&&Boolean(request.repairDeclinedReason);
  if(!request.assignedTechnicianUserId||(!inspection&&request.status!=='COMPLETED'))throw new AppError(409,'REVIEW_NOT_ALLOWED','Chỉ đánh giá sau khi dịch vụ đã kết thúc');
  if(!['PAID','NOT_REQUIRED'].includes((inspection?request.inspectionPaymentStatus:request.repairPaymentStatus)??''))throw new AppError(409,'PAYMENT_REQUIRED','Vui lòng hoàn tất thanh toán trước khi đánh giá');
}
