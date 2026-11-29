import {Prisma} from '../../generated/prisma/client.js';
import {prisma} from '../../config/database.js';
import {AppError} from '../../shared/errors/app-error.js';
import type {AuthRole} from '../../shared/security/token.js';
import type {CreateMatchingConfigInput} from './matching.schema.js';
import {api,transaction,lockRequest} from '../assignment/assignment.service.js';
import {rankEligible} from '../assignment/assignment-eligibility.js';
interface Identity{userId:string;role:AuthRole}
function ownership(identity:Identity):Prisma.ServiceRequestWhereInput{return identity.role==='ADMIN'?{}:identity.role==='CUSTOMER'?{customerId:BigInt(identity.userId)}:{id:-1n}}
export async function createMatchingConfig(input:CreateMatchingConfigInput,identity:Identity,ipAddress:string|null){return api(await transaction(async tx=>{await tx.matchingConfig.updateMany({where:{isActive:true},data:{isActive:false,activeKey:null}});const config=await tx.matchingConfig.create({data:{...input,isActive:true,activeKey:true,createdByUserId:BigInt(identity.userId)}});await tx.securityAuditLog.create({data:{userId:BigInt(identity.userId),eventType:'ADMIN_ACTION',success:true,ipAddress,metadata:{action:'MATCHING_CONFIG_ACTIVATED',version:input.version}}});return config}))}
export async function getActiveMatchingConfig(){const config=await prisma.matchingConfig.findFirst({where:{isActive:true,activeKey:true}});if(!config)throw new AppError(503,'MATCHING_NOT_CONFIGURED','Matching chưa được cấu hình');return api(config)}
export async function runMatching(id:string,identity:Identity){
  await transaction(async tx=>{
    const request=await lockRequest(tx,BigInt(id));
    if(identity.role!=='ADMIN'&&request.customerId!==BigInt(identity.userId))throw new AppError(404,'SERVICE_REQUEST_NOT_FOUND','Không tìm thấy yêu cầu');
    if(request.serviceStatus!=='WAITING_SERVICE'||!['PENDING','NO_TECHNICIAN_FOUND'].includes(request.status)||!['SELECTING_PREFERRED','NEEDS_ADMIN'].includes(request.assignmentStatus)||request.assignedTechnicianUserId)throw new AppError(409,'MATCHING_NOT_ALLOWED','Yêu cầu đang chờ phản hồi hoặc đã mở cho KTV nhận');
    const {config,required,weights,scored}=await rankEligible(tx,request,new Date());
    const run=await tx.matchingRun.create({data:{serviceRequestId:request.id,matchingConfigId:config.id,scheduleVersion:request.scheduleVersion,status:'COMPLETED',completedAt:new Date(),candidateCount:scored.length,summary:{selectedCount:scored.length,eligibleCandidateCount:scored.length}}});
    for(let index=0;index<scored.length;index++){
      const item=scored[index]!;
      await tx.technicianMatch.create({data:{matchingRunId:run.id,serviceRequestId:request.id,technicianId:item.candidate.id,skillScore:item.scores.skill,distanceScore:item.scores.distance,availabilityScore:item.scores.availability,ratingScore:item.scores.rating,workloadScore:item.scores.workload,totalScore:item.scores.total,distanceKm:item.distanceKm,earliestAvailableStart:request.preferredStartAt,activeJobCount:item.activeJobCount,rankPosition:index+1,explanation:{weights,adjustedRating:Number(item.adjustedRating.toFixed(2)),requiredSkillCount:required.filter(r=>r.isRequired).length,matchedSkillCount:item.candidate.skills.length}}});
    }
    const next=scored.length?'AWAITING_BOOKING_CONFIRMATION':'NO_TECHNICIAN_FOUND';
    await tx.serviceRequest.update({where:{id:request.id},data:{status:next,assignmentStatus:scored.length?'SELECTING_PREFERRED':'NEEDS_ADMIN',assignmentFailureReason:scored.length?null:'Không có KTV đủ điều kiện'}});
    await tx.serviceRequestStatusHistory.create({data:{serviceRequestId:request.id,fromStatus:request.status,toStatus:next,action:'MATCHING_COMPLETED',changedByUserId:BigInt(identity.userId),metadata:{matchingRunId:String(run.id),scheduleVersion:request.scheduleVersion,selectedCount:scored.length}}});
  });
  return getLatestMatches(id,identity);
}
export async function getLatestMatches(id:string,identity:Identity){
  const request=await prisma.serviceRequest.findFirst({where:{id:BigInt(id),...ownership(identity)}});if(!request)throw new AppError(404,'SERVICE_REQUEST_NOT_FOUND','Không tìm thấy yêu cầu');
  const run=await prisma.matchingRun.findFirst({
    where:{serviceRequestId:request.id,scheduleVersion:request.scheduleVersion,status:'COMPLETED'},orderBy:{createdAt:'desc'},
    include:{matchingConfig:{select:{version:true}},matches:{orderBy:{rankPosition:'asc'},include:{technician:{include:{user:{select:{id:true,fullName:true,avatarUrl:true}}}}}}},
  });
  if(!run)throw new AppError(404,'MATCHING_RESULT_NOT_FOUND','Chưa có kết quả Matching của lịch hiện tại');return api(run);
}
