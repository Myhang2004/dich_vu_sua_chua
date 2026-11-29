
import { Prisma, type ServiceRequest, type AssignmentSource } from '../../generated/prisma/client.js';
import { prisma } from '../../config/database.js';
import { AppError } from '../../shared/errors/app-error.js';
import type { AuthRole } from '../../shared/security/token.js';
import { autoAssignmentAt, preferredDeadline } from './assignment-time.js';
import { rankEligible } from './assignment-eligibility.js';

export interface Identity{userId:string;role:AuthRole}
export function api(value:any):any{if(typeof value==='bigint')return String(value);if(value instanceof Date)return value.toISOString();if(value&&typeof value==='object'&&typeof value.toFixed==='function')return value.toString();if(Array.isArray(value))return value.map(api);if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value).map(([k,v])=>[k,api(v)]));return value}
export async function transaction<T>(fn:(tx:Prisma.TransactionClient)=>Promise<T>):Promise<T>{
  for(let attempt=0;;attempt++){try{return await prisma.$transaction(fn,{isolationLevel:Prisma.TransactionIsolationLevel.Serializable,maxWait:10000,timeout:20000})}catch(error){const retryable=error instanceof Prisma.PrismaClientKnownRequestError&&(error.code==='P2034'||(error.code==='P2010'&&/1213|1205|deadlock|lock wait timeout|40001/i.test(JSON.stringify(error.meta))));if(retryable&&attempt<2)continue;if(retryable)throw new AppError(409,'ASSIGNMENT_CONFLICT','Phân công vừa thay đổi. Vui lòng tải lại');throw error}}
}
export async function lockRequest(tx:Prisma.TransactionClient,id:bigint){await tx.$queryRaw(Prisma.sql`SELECT id FROM service_requests WHERE id = ${id} FOR UPDATE`);const request=await tx.serviceRequest.findUnique({where:{id}});if(!request||request.isTestRequest)throw new AppError(404,'SERVICE_REQUEST_NOT_FOUND','Không tìm thấy yêu cầu');return request}
export async function getPolicy(){return await prisma.assignmentPolicy.findUnique({where:{id:1}})??{id:1,autoAssignLeadHours:12}}
export async function setPolicy(hours:number,identity:Identity){return transaction(async tx=>{const policy=await tx.assignmentPolicy.upsert({where:{id:1},create:{id:1,autoAssignLeadHours:hours},update:{autoAssignLeadHours:hours}});await tx.securityAuditLog.create({data:{userId:BigInt(identity.userId),eventType:'ADMIN_ACTION',success:true,metadata:{action:'ASSIGNMENT_POLICY_UPDATED',autoAssignLeadHours:hours}}});return policy})}
export async function initializeDispatch(tx:Prisma.TransactionClient,request:ServiceRequest){
  const hours=(await tx.assignmentPolicy.findUnique({where:{id:1}}))?.autoAssignLeadHours??12;
  return tx.serviceRequest.update({where:{id:request.id},data:{autoAssignLeadHours:hours,autoAssignAt:autoAssignmentAt(request.preferredStartAt,hours)}});
}
export async function assignmentEvent(tx:Prisma.TransactionClient,request:ServiceRequest,action:string,note?:string,metadata?:Prisma.InputJsonValue){
  await tx.assignmentEvent.create({data:{serviceRequestId:request.id,scheduleVersion:request.scheduleVersion,action,note,metadata}});
}
async function notify(tx:Prisma.TransactionClient,request:ServiceRequest,userIds:bigint[],title:string,body:string,emailPending=false){
  await tx.dispatchNotification.createMany({data:[...new Set(userIds)].map(userId=>({userId,serviceRequestId:request.id,title,body,emailPending:emailPending&&!request.isTestRequest}))});
}
async function notifyRevoked(tx:Prisma.TransactionClient,request:ServiceRequest,reason:string){
  if(!request.assignedTechnicianUserId)return;
  // Do not deliver an obsolete assignment email after withdrawing the job.
  await tx.dispatchNotification.updateMany({where:{serviceRequestId:request.id,emailPending:true,title:{in:['Đã phân công kỹ thuật viên','Lịch sửa chữa đã được xác nhận','KTV phụ trách đã thay đổi','Bạn đã được phân công công việc','Bạn được phân công công việc thay thế']}},data:{emailPending:false}});
  await notify(tx,request,[request.assignedTechnicianUserId],'Công việc đã được thu hồi',`${request.code}: ${request.title}. Công việc đã được thu hồi khỏi lịch của bạn. Lý do: ${reason}. Bạn không cần tiếp tục thực hiện yêu cầu này.`,true);
}
export async function needsAdmin(tx:Prisma.TransactionClient,request:ServiceRequest,reason:string){
  await tx.serviceRequest.update({where:{id:request.id},data:{assignmentStatus:'NEEDS_ADMIN',assignmentFailureReason:reason,status:'NO_TECHNICIAN_FOUND'}});
  await assignmentEvent(tx,request,'NEEDS_ADMIN',reason);
  const admins=await tx.user.findMany({where:{role:'ADMIN',status:'ACTIVE'},select:{id:true}});
  await notify(tx,request,[request.customerId,...admins.map(a=>a.id)],'Cần hỗ trợ phân công',`${request.code}: ${reason}. Khách có thể chọn lại lịch hoặc hủy yêu cầu.`);
}
export async function finishAssignment(tx:Prisma.TransactionClient,request:ServiceRequest,technicianId:bigint,source:AssignmentSource,now:Date,pendingBookingId?:bigint){
  await tx.$queryRaw(Prisma.sql`SELECT id FROM technician_profiles WHERE id = ${technicianId} FOR UPDATE`);
  const {scored}=await rankEligible(tx,request,now,technicianId);
  const selected=scored[0];if(!selected)throw new AppError(409,'TECHNICIAN_UNAVAILABLE','KTV không còn đáp ứng kỹ năng, lịch hoặc thời gian di chuyển');
  const reassigned=await tx.assignmentEvent.count({where:{serviceRequestId:request.id,action:'ASSIGNED'}})>0;
  const booking=pendingBookingId?await tx.booking.update({where:{id:pendingBookingId},data:{status:'ACCEPTED',respondedAt:now,assignmentSource:source}}):await tx.booking.create({data:{serviceRequestId:request.id,technicianId,assignmentSource:source,scheduleVersion:request.scheduleVersion,status:'ACCEPTED',activeRequestKey:String(request.id),scheduledStartAt:request.preferredStartAt,scheduledEndAt:request.preferredEndAt,responseDeadlineAt:now,respondedAt:now}});
  await tx.serviceRequest.update({where:{id:request.id},data:{assignedTechnicianUserId:selected.candidate.userId,assignmentStatus:'ASSIGNED',assignmentSource:source,assignmentFailureReason:null,status:'ASSIGNED',serviceStatus:'WAITING_SERVICE'}});
  await assignmentEvent(tx,request,'ASSIGNED',undefined,{bookingId:String(booking.id),technicianId:String(technicianId),source});
  await tx.serviceRequestStatusHistory.create({data:{serviceRequestId:request.id,fromStatus:request.status,toStatus:'ASSIGNED',action:source==='AUTO'?'SYSTEM_AUTO_ASSIGNED':source==='CLAIM'?'TECHNICIAN_CLAIMED':'TECHNICIAN_ASSIGNED',metadata:{bookingId:String(booking.id),source,scheduleVersion:request.scheduleVersion}}});
  const sourceText={PREFERRED:'Khách chọn',CLAIM:'KTV chủ động nhận',AUTO:'Hệ thống tự phân công',ADMIN:'Admin phân công'}[source];
  const formatter=new Intl.DateTimeFormat('vi-VN',{timeZone:'Asia/Ho_Chi_Minh',dateStyle:'short',timeStyle:'short'});
  const localTime=`${formatter.format(request.preferredStartAt)} – ${formatter.format(request.preferredEndAt)}`;
  await notify(tx,request,[request.customerId],reassigned?'KTV phụ trách đã thay đổi':'Lịch sửa chữa đã được xác nhận',`${request.code}: ${reassigned?'Kỹ thuật viên thay thế: ':''}${selected.candidate.user.fullName} phụ trách ${request.title}. ${sourceText}. Lịch ${localTime}. Đăng nhập để theo dõi tiến độ sửa chữa.`,source==='AUTO'||reassigned);
  await notify(tx,request,[selected.candidate.userId],reassigned?'Bạn được phân công công việc thay thế':'Bạn đã được phân công công việc',`${request.code}: ${request.title}. ${sourceText}. Lịch ${localTime}. Địa chỉ: ${[request.addressLine,request.district,request.city].filter(Boolean).join(', ')}. ${source==='AUTO'?'Công việc đã được hệ thống tự động phân công vào lịch làm việc của bạn. Bạn không cần xác nhận nhận việc.':'Công việc đã được thêm vào lịch làm việc của bạn.'} Vui lòng xem chi tiết và chuẩn bị thực hiện theo lịch hẹn; nếu có sự cố bất khả kháng, hãy báo không thể thực hiện trên hệ thống.`,source==='AUTO'||reassigned);
  return booking;
}
export async function fallback(tx:Prisma.TransactionClient,request:ServiceRequest,now:Date){
  if(request.preferredStartAt<=now){await needsAdmin(tx,request,'Đã qua giờ bắt đầu mong muốn');return}
  if(request.autoAssignAt&&request.autoAssignAt>now){
    await tx.serviceRequest.update({where:{id:request.id},data:{assignmentStatus:'OPEN_FOR_CLAIM',status:'PENDING',assignedTechnicianUserId:null}});
    await assignmentEvent(tx,request,'OPEN_FOR_CLAIM');
    await notify(tx,request,[request.customerId],'Đang tìm kỹ thuật viên',`${request.code}: Đề nghị ưu tiên đã kết thúc. Công việc đang mở cho KTV phù hợp chủ động nhận.`);
    return;
  }
  await tx.serviceRequest.update({where:{id:request.id},data:{assignmentStatus:'AUTO_ASSIGNING'}});
  try{
    const {scored}=await rankEligible(tx,request,now);
    for(const selected of scored){
      try{await finishAssignment(tx,request,selected.candidate.id,'AUTO',now);return}catch(error){if(error instanceof AppError&&error.code==='TECHNICIAN_UNAVAILABLE')continue;throw error}
    }
    await needsAdmin(tx,request,'Không có KTV đủ điều kiện và có thể đến đúng giờ');
  }catch(error){if(error instanceof AppError&&error.code==='MATCHING_NOT_CONFIGURED'){await needsAdmin(tx,request,error.message);return}throw error}
}
export async function expireInvitation(tx:Prisma.TransactionClient,booking:{id:bigint;serviceRequestId:bigint},now:Date){
  const request=await lockRequest(tx,booking.serviceRequestId);
  const current=await tx.booking.findUniqueOrThrow({where:{id:booking.id}});
  if(current.status!=='PENDING'||current.responseDeadlineAt>now)return;
  await tx.booking.update({where:{id:current.id},data:{status:'EXPIRED',respondedAt:now,activeRequestKey:null}});
  if(current.scheduleVersion!==request.scheduleVersion||request.serviceStatus!=='WAITING_SERVICE'||request.assignmentStatus!=='WAITING_PREFERRED')return;
  await assignmentEvent(tx,request,'PREFERRED_EXPIRED',undefined,{bookingId:String(current.id)});
  const excluded=Array.isArray(request.assignmentExcludedTechnicianIds)?request.assignmentExcludedTechnicianIds.map(String):[];
  const next=await tx.serviceRequest.update({where:{id:request.id},data:{assignmentExcludedTechnicianIds:[...new Set([...excluded,String(current.technicianId)])]}});
  await fallback(tx,next,now);
}
export async function processDispatch(id:string,version:number,now=new Date()){
  return transaction(async tx=>{
    const request=await lockRequest(tx,BigInt(id));
    if(request.scheduleVersion!==version||request.serviceStatus!=='WAITING_SERVICE'||!['SELECTING_PREFERRED','WAITING_PREFERRED','OPEN_FOR_CLAIM','AUTO_ASSIGNING'].includes(request.assignmentStatus))return;
    if(request.assignmentStatus==='WAITING_PREFERRED'){
      const pending=await tx.booking.findFirst({where:{serviceRequestId:request.id,scheduleVersion:version,status:'PENDING'}});
      if(pending&&pending.responseDeadlineAt>now)return; // A short invitation sent after autoAt still gets its allotted wait.
      if(pending){await expireInvitation(tx,pending,now);return}
    }
    if(request.autoAssignAt&&request.autoAssignAt<=now)await fallback(tx,request,now);
  });
}
export async function listOpenJobs(identity:Identity){
  const profile=await prisma.technicianProfile.findUnique({where:{userId:BigInt(identity.userId)}});if(!profile)return [];
  const requests=await prisma.serviceRequest.findMany({where:{isTestRequest:false,assignmentStatus:'OPEN_FOR_CLAIM',serviceStatus:'WAITING_SERVICE',preferredStartAt:{gt:new Date()},autoAssignAt:{gt:new Date()}},orderBy:{preferredStartAt:'asc'},take:100});
  const result=[];
  for(const request of requests){const {scored}=await rankEligible(prisma,request,new Date(),profile.id);if(scored.length)result.push({id:String(request.id),code:request.code,title:request.title,description:request.description,city:request.city,district:request.district,preferredStartAt:request.preferredStartAt.toISOString(),preferredEndAt:request.preferredEndAt.toISOString(),autoAssignAt:request.autoAssignAt!.toISOString(),scheduleVersion:request.scheduleVersion,score:scored[0]!.scores.total})}
  return result;
}
export async function claimJob(id:string,version:number,identity:Identity){return api(await transaction(async tx=>{
  const request=await lockRequest(tx,BigInt(id));
  if(request.scheduleVersion!==version)throw new AppError(409,'STALE_SCHEDULE','Lịch đã thay đổi. Vui lòng tải lại');
  const profile=await tx.technicianProfile.findUnique({where:{userId:BigInt(identity.userId)}});if(!profile)throw new AppError(403,'TECHNICIAN_REQUIRED','Không có hồ sơ KTV');
  if(request.assignmentStatus!=='OPEN_FOR_CLAIM'||request.serviceStatus!=='WAITING_SERVICE'||!request.autoAssignAt||request.autoAssignAt<=new Date())throw new AppError(409,'JOB_NOT_OPEN','Công việc không còn mở để tự nhận');
  return finishAssignment(tx,request,profile.id,'CLAIM',new Date());
}))}
export async function reportUnable(id:string,version:number,reason:string,identity:Identity){return transaction(async tx=>{
  const request=await lockRequest(tx,BigInt(id));
  if(request.assignedTechnicianUserId!==BigInt(identity.userId))throw new AppError(404,'SERVICE_REQUEST_NOT_FOUND','Không tìm thấy công việc');
  if(request.scheduleVersion!==version||request.assignmentStatus!=='ASSIGNED'||!['WAITING_SERVICE','TRAVELING'].includes(request.serviceStatus))throw new AppError(409,'REPORT_NOT_ALLOWED','Chỉ báo không thể thực hiện trước khi bắt đầu kiểm tra. Sau đó cần Admin hỗ trợ');
  const profile=await tx.technicianProfile.findUniqueOrThrow({where:{userId:BigInt(identity.userId)}});
  await tx.booking.updateMany({where:{serviceRequestId:request.id,status:{in:['PENDING','ACCEPTED']}},data:{status:'CANCELLED',activeRequestKey:null,cancelledByUserId:BigInt(identity.userId),cancellationReason:reason}});
  const excluded=Array.isArray(request.assignmentExcludedTechnicianIds)?request.assignmentExcludedTechnicianIds.map(String):[];
  const updated=await tx.serviceRequest.update({where:{id:request.id},data:{status:'PENDING',serviceStatus:'WAITING_SERVICE',assignmentStatus:'AUTO_ASSIGNING',assignedTechnicianUserId:null,assignmentSource:null,assignmentExcludedTechnicianIds:[...new Set([...excluded,String(profile.id)])],autoAssignAt:new Date()}});
  await assignmentEvent(tx,request,'TECHNICIAN_UNABLE',reason,{technicianId:String(profile.id)});
  await notifyRevoked(tx,request,reason);
  await fallback(tx,updated,new Date());
  return {ok:true};
})}
export async function retryAssignment(id:string,version:number,technicianId?:string){return api(await transaction(async tx=>{
  const request=await lockRequest(tx,BigInt(id));
  if(request.scheduleVersion!==version||request.serviceStatus!=='WAITING_SERVICE'||request.assignmentStatus!=='NEEDS_ADMIN')throw new AppError(409,'RETRY_NOT_ALLOWED','Yêu cầu không còn chờ Admin xử lý');
  if(technicianId)return finishAssignment(tx,request,BigInt(technicianId),'ADMIN',new Date());
  await fallback(tx,{...request,autoAssignAt:new Date()},new Date());return {ok:true};
}))}
export async function changeSchedule(tx:Prisma.TransactionClient,request:ServiceRequest,start:Date,end:Date,customerId:bigint){
  if(request.serviceStatus!=='WAITING_SERVICE')throw new AppError(409,'SCHEDULE_UPDATE_NOT_ALLOWED','Chỉ đổi lịch trước khi KTV bắt đầu di chuyển');
  const version=request.scheduleVersion+1;
  await tx.matchingRun.updateMany({where:{serviceRequestId:request.id,status:'RUNNING'},data:{status:'FAILED',activeKey:null,failureReason:'Schedule changed',completedAt:new Date()}});
  await tx.booking.updateMany({where:{serviceRequestId:request.id,status:'PENDING'},data:{status:'CANCELLED',activeRequestKey:null,cancelledByUserId:customerId,cancellationReason:'Khách đổi lịch'}});
  const next={...request,preferredStartAt:start,preferredEndAt:end,scheduleVersion:version,autoAssignAt:autoAssignmentAt(start,request.autoAssignLeadHours),assignmentExcludedTechnicianIds:[]};
  let retain=false;
  if(request.assignedTechnicianUserId){
    const profile=await tx.technicianProfile.findUnique({where:{userId:request.assignedTechnicianUserId}});
    if(profile){await tx.$queryRaw(Prisma.sql`SELECT id FROM technician_profiles WHERE id = ${profile.id} FOR UPDATE`);retain=(await rankEligible(tx,next,new Date(),profile.id)).scored.length>0}
  }
  if(retain){await tx.booking.updateMany({where:{serviceRequestId:request.id,status:'ACCEPTED'},data:{scheduledStartAt:start,scheduledEndAt:end,scheduleVersion:version}})}
  else await tx.booking.updateMany({where:{serviceRequestId:request.id,status:'ACCEPTED'},data:{status:'CANCELLED',activeRequestKey:null,cancellationReason:'KTV không đáp ứng lịch mới',cancelledByUserId:customerId}});
  const updated=await tx.serviceRequest.update({where:{id:request.id},data:{preferredStartAt:start,preferredEndAt:end,scheduleVersion:version,autoAssignAt:next.autoAssignAt,assignmentExcludedTechnicianIds:[],assignmentStatus:retain?'ASSIGNED':request.assignedTechnicianUserId?'AUTO_ASSIGNING':'SELECTING_PREFERRED',assignmentSource:retain?request.assignmentSource:null,assignedTechnicianUserId:retain?request.assignedTechnicianUserId:null,status:retain?'ASSIGNED':'PENDING',assignmentFailureReason:null}});
  await assignmentEvent(tx,updated,retain?'SCHEDULE_CHANGED_TECHNICIAN_RETAINED':'SCHEDULE_CHANGED',undefined,{previousVersion:request.scheduleVersion});
  if(!retain)await notifyRevoked(tx,request,'KTV không đáp ứng lịch hẹn mới của khách hàng');
  await notify(tx,updated,[customerId,...(request.assignedTechnicianUserId?[request.assignedTechnicianUserId]:[])],'Lịch hẹn đã thay đổi',`${request.code}: ${retain?'Giữ nguyên KTV phụ trách':'Đang sắp xếp lại kỹ thuật viên'}. Lịch mới ${start.toISOString()}.`);
  if(!retain&&request.assignedTechnicianUserId)await fallback(tx,{...updated,autoAssignAt:new Date()},new Date());
  return tx.serviceRequest.findUniqueOrThrow({where:{id:request.id}});
}
export {preferredDeadline,autoAssignmentAt};
