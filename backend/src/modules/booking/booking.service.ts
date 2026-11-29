import {Prisma,type BookingStatus} from '../../generated/prisma/client.js';
import {prisma} from '../../config/database.js';
import {AppError} from '../../shared/errors/app-error.js';
import type {AuthRole} from '../../shared/security/token.js';
import type {ListBookingsQuery} from './booking.schema.js';
import {sendNewBookingEmail,sendBookingResponseEmail} from '../../shared/email/booking-email.js';
import {api,transaction,lockRequest,expireInvitation,fallback,finishAssignment,assignmentEvent,preferredDeadline,autoAssignmentAt} from '../assignment/assignment.service.js';
import {rankEligible} from '../assignment/assignment-eligibility.js';
interface Identity{userId:string;role:AuthRole}
export const bookingInclude={serviceRequest:{include:{bankTransfer:{select:{status:true}},images:{where:{imageType:'BEFORE_REPAIR'},select:{id:true,imageUrl:true},orderBy:{createdAt:'asc'}},transferDemo:{select:{state:true}},quotations:{orderBy:{version:'desc'},take:1,select:{id:true,totalAmount:true,technicianResponse:true,status:true,rejectionReason:true,version:true}}}},technician:{include:{user:{select:{id:true,fullName:true,avatarUrl:true}}}}} satisfies Prisma.BookingInclude;
function scope(identity:Identity):Prisma.BookingWhereInput{return {AND:[{serviceRequest:{isTestRequest:false}},identity.role==='ADMIN'?{}:identity.role==='CUSTOMER'?{serviceRequest:{customerId:BigInt(identity.userId)}}:{technician:{userId:BigInt(identity.userId)}}]}}

export async function createBooking(id:string,matchId:string,identity:Identity){
  const result=await transaction(async tx=>{
    const request=await lockRequest(tx,BigInt(id));const now=new Date();
    if(request.customerId!==BigInt(identity.userId))throw new AppError(404,'SERVICE_REQUEST_NOT_FOUND','Không tìm thấy yêu cầu');
    if(request.serviceStatus!=='WAITING_SERVICE'||request.assignmentStatus!=='SELECTING_PREFERRED'||request.status!=='AWAITING_BOOKING_CONFIRMATION')throw new AppError(409,'BOOKING_NOT_ALLOWED','Yêu cầu không còn ở bước chọn KTV ưu tiên');
    if(await tx.booking.count({where:{serviceRequestId:request.id,status:{in:['PENDING','ACCEPTED']}}}))throw new AppError(409,'ACTIVE_BOOKING_EXISTS','Yêu cầu đã có lời mời hoặc KTV phụ trách');
    const latest=await tx.matchingRun.findFirst({where:{serviceRequestId:request.id,scheduleVersion:request.scheduleVersion,status:'COMPLETED'},orderBy:{createdAt:'desc'}});
    const match=latest?await tx.technicianMatch.findFirst({where:{id:BigInt(matchId),matchingRunId:latest.id,serviceRequestId:request.id}}):null;
    if(!match)throw new AppError(409,'STALE_MATCHING_RESULT','Kết quả Matching thuộc lịch cũ. Vui lòng tìm lại');
    await tx.$queryRaw(Prisma.sql`SELECT id FROM technician_profiles WHERE id = ${match.technicianId} FOR UPDATE`);
    const selected=(await rankEligible(tx,request,now,match.technicianId)).scored[0];
    if(!selected)throw new AppError(409,'TECHNICIAN_UNAVAILABLE','KTV không còn khả dụng hoặc không thể đến đúng giờ');
    const autoAt=request.autoAssignAt??autoAssignmentAt(request.preferredStartAt,request.autoAssignLeadHours);
    const deadline=preferredDeadline(now,request.preferredStartAt,autoAt);
    if(deadline<=now)throw new AppError(409,'BOOKING_TIME_PASSED','Thời gian đặt lịch đã qua');
    const booking=await tx.booking.create({data:{serviceRequestId:request.id,technicianId:match.technicianId,technicianMatchId:match.id,scheduleVersion:request.scheduleVersion,assignmentSource:'PREFERRED',activeRequestKey:id,scheduledStartAt:request.preferredStartAt,scheduledEndAt:request.preferredEndAt,responseDeadlineAt:deadline},include:bookingInclude});
    await tx.serviceRequest.update({where:{id:request.id},data:{assignmentStatus:'WAITING_PREFERRED',autoAssignAt:autoAt}});
    await assignmentEvent(tx,request,'PREFERRED_INVITED',undefined,{bookingId:String(booking.id),deadline:deadline.toISOString()});
    return booking;
  });
  if(!result.serviceRequest.isTestRequest)void sendNewBookingEmail({technicianEmail:(await prisma.user.findUniqueOrThrow({where:{id:result.technician.userId}})).email,technicianName:result.technician.user.fullName,requestCode:result.serviceRequest.code,requestTitle:result.serviceRequest.title,scheduledStartAt:result.scheduledStartAt,scheduledEndAt:result.scheduledEndAt,responseDeadlineAt:result.responseDeadlineAt,district:result.serviceRequest.district,city:result.serviceRequest.city}).catch(error=>console.error('Booking email',error));
  return api(await prisma.booking.findUniqueOrThrow({where:{id:result.id},include:bookingInclude}));
}

export async function getBooking(id:string,identity:Identity){
  const found=await prisma.booking.findFirst({where:{id:BigInt(id),...scope(identity)},include:bookingInclude});
  if(!found)throw new AppError(404,'BOOKING_NOT_FOUND','Không tìm thấy lịch đặt');
  if(found.status==='PENDING'&&found.responseDeadlineAt<=new Date())await transaction(tx=>expireInvitation(tx,found,new Date()));
  return api(await prisma.booking.findUniqueOrThrow({where:{id:found.id},include:bookingInclude}));
}
export async function listBookings(query:ListBookingsQuery,identity:Identity){
  const expired=await prisma.booking.findMany({where:{...scope(identity),status:'PENDING',responseDeadlineAt:{lte:new Date()}},select:{id:true,serviceRequestId:true},take:100});
  for(const booking of expired)await transaction(tx=>expireInvitation(tx,booking,new Date()));
  const where:Prisma.BookingWhereInput={...scope(identity),...(query.status?{status:query.status as BookingStatus}:{})};
  const [items,total]=await prisma.$transaction([prisma.booking.findMany({where,include:bookingInclude,orderBy:{createdAt:'desc'},skip:(query.page-1)*query.pageSize,take:query.pageSize}),prisma.booking.count({where})]);
  return api({items,pagination:{page:query.page,pageSize:query.pageSize,total,totalPages:Math.ceil(total/query.pageSize)}});
}
export async function respondBooking(id:string,decision:'ACCEPTED'|'REJECTED',reason:string|undefined,identity:Identity){
  const result=await transaction(async tx=>{
    const initial=await tx.booking.findFirst({where:{id:BigInt(id),...scope(identity)}});if(!initial)throw new AppError(404,'BOOKING_NOT_FOUND','Không tìm thấy lịch đặt');
    const request=await lockRequest(tx,initial.serviceRequestId);
    const booking=await tx.booking.findUniqueOrThrow({where:{id:initial.id},include:bookingInclude});
    if(booking.scheduleVersion!==request.scheduleVersion||booking.status!=='PENDING'||request.assignmentStatus!=='WAITING_PREFERRED'||request.serviceStatus!=='WAITING_SERVICE')throw new AppError(409,'STALE_INVITATION','Lời mời đã hết hiệu lực hoặc lịch đã thay đổi');
    const now=new Date();
    if(booking.responseDeadlineAt<=now){await expireInvitation(tx,booking,now);return {expired:true as const}}
    if(decision==='REJECTED'){
      await tx.booking.update({where:{id:booking.id},data:{status:'REJECTED',respondedAt:now,rejectionReason:reason,activeRequestKey:null}});
      // Rejected preferred technicians are excluded from fallback for this schedule.
      const excluded=Array.isArray(request.assignmentExcludedTechnicianIds)?request.assignmentExcludedTechnicianIds.map(String):[];
      const next=await tx.serviceRequest.update({where:{id:request.id},data:{assignmentExcludedTechnicianIds:[...new Set([...excluded,String(booking.technicianId)])]}});
      await assignmentEvent(tx,request,'PREFERRED_REJECTED',reason);
      await fallback(tx,next,now);
    }else await finishAssignment(tx,request,booking.technicianId,'PREFERRED',now,booking.id);
    return {expired:false as const,booking:await tx.booking.findUniqueOrThrow({where:{id:booking.id},include:bookingInclude})};
  });
  if(result.expired)throw new AppError(409,'BOOKING_EXPIRED','Lời mời đã hết hạn, hệ thống tiếp tục tìm KTV');
  const customer=await prisma.user.findUniqueOrThrow({where:{id:result.booking.serviceRequest.customerId}});
  if(!result.booking.serviceRequest.isTestRequest)void sendBookingResponseEmail({customerEmail:customer.email,customerName:customer.fullName,technicianName:result.booking.technician.user.fullName,requestCode:result.booking.serviceRequest.code,requestTitle:result.booking.serviceRequest.title,scheduledStartAt:result.booking.scheduledStartAt,scheduledEndAt:result.booking.scheduledEndAt,decision,rejectionReason:reason}).catch(error=>console.error('Booking response email',error));
  return api(result.booking);
}
export async function cancelBooking(id:string,reason:string,identity:Identity){
  return transaction(async tx=>{
    const initial=await tx.booking.findFirst({where:{id:BigInt(id),...scope(identity)}});if(!initial)throw new AppError(404,'BOOKING_NOT_FOUND','Không tìm thấy lịch đặt');
    const request=await lockRequest(tx,initial.serviceRequestId);const booking=await tx.booking.findUniqueOrThrow({where:{id:initial.id}});
    if(booking.status==='ACCEPTED')throw new AppError(409,'USE_EXCEPTION_FLOW','KTV dùng Báo không thể thực hiện; khách dùng Hủy yêu cầu');
    if(booking.status!=='PENDING'||booking.scheduleVersion!==request.scheduleVersion)throw new AppError(409,'BOOKING_CANNOT_BE_CANCELLED','Lời mời không còn hiệu lực');
    const updated=await tx.booking.update({where:{id:booking.id},data:{status:'CANCELLED',activeRequestKey:null,cancellationReason:reason,cancelledByUserId:BigInt(identity.userId)}});
    await fallback(tx,request,new Date());return api(updated);
  });
}
