import { Prisma, type ServiceRequest } from '../../generated/prisma/client.js';
import { AppError } from '../../shared/errors/app-error.js';
import { distanceKm, scheduleCovers } from './assignment-time.js';

export const activeRepairStatuses=['PENDING','MATCHING','AWAITING_BOOKING_CONFIRMATION','ASSIGNED','TRAVELING','INSPECTING','AWAITING_QUOTE_APPROVAL','QUOTE_APPROVED','REPAIRING','AWAITING_CUSTOMER_CONFIRMATION'] as const;
export async function rankEligible(tx:Prisma.TransactionClient,request:ServiceRequest,now:Date,onlyTechnicianId?:bigint){
  const config=await tx.matchingConfig.findFirst({where:{isActive:true,activeKey:true}});
  if(!config)throw new AppError(503,'MATCHING_NOT_CONFIGURED','Thuật toán Matching chưa được cấu hình');
  const required=await tx.problemRequiredSkill.findMany({where:{problemTypeId:request.problemTypeId}});
  const excluded=Array.isArray(request.assignmentExcludedTechnicianIds)?request.assignmentExcludedTechnicianIds.map(String):[];
  const candidates=await tx.technicianProfile.findMany({where:{...(onlyTechnicianId?{id:onlyTechnicianId}:{}),approvalStatus:'APPROVED',workingStatus:'AVAILABLE',user:{status:'ACTIVE'}},include:{user:{select:{id:true,fullName:true,avatarUrl:true}},skills:{where:{isVerified:true}},schedules:{where:{isActive:true}},timeOffs:{where:{startAt:{lt:request.preferredEndAt},endAt:{gt:request.preferredStartAt}}},bookings:{where:{serviceRequestId:{not:request.id},serviceRequest:{isTestRequest:false,status:{in:[...activeRepairStatuses]}},OR:[{status:'ACCEPTED'},{status:'PENDING',responseDeadlineAt:{gt:now}}]},include:{serviceRequest:{select:{latitude:true,longitude:true}}}}}});
  const totalImportance=required.reduce((sum,s)=>sum+Number(s.importanceWeight),0)||1;
  const weights={skill:Number(config.skillWeight),distance:Number(config.distanceWeight),availability:Number(config.availabilityWeight),rating:Number(config.ratingWeight),workload:Number(config.workloadWeight)};
  const scored=candidates.flatMap(candidate=>{
    if(request.preferredStartAt<=now||excluded.includes(candidate.id.toString())||candidate.timeOffs.length||candidate.bookings.length>=candidate.maxConcurrentJobs)return [];
    const skills=new Set(candidate.skills.map(s=>s.skillId.toString()));
    if(required.some(s=>s.isRequired&&!skills.has(s.skillId.toString())))return [];
    if(!scheduleCovers(candidate.schedules,request.preferredStartAt,request.preferredEndAt))return [];
    const distance=distanceKm(Number(candidate.baseLatitude),Number(candidate.baseLongitude),Number(request.latitude),Number(request.longitude));
    const radius=Math.min(Number(candidate.serviceRadiusKm),Number(config.maxDistanceKm));
    if(distance>radius)return [];
    // Conservative road allowance: 25 km/h plus 15 min preparation. Never relax it for urgent work.
    const travelMs=(km:number)=>Math.ceil(km/25*60+15)*60_000;
    let earliest=now.getTime()+travelMs(distance);
    for(const booking of candidate.bookings){
      if(booking.scheduledStartAt<request.preferredEndAt&&booking.scheduledEndAt>request.preferredStartAt)return [];
      const journey=distanceKm(Number(booking.serviceRequest.latitude),Number(booking.serviceRequest.longitude),Number(request.latitude),Number(request.longitude));
      if(booking.scheduledEndAt<=request.preferredStartAt)earliest=Math.max(earliest,booking.scheduledEndAt.getTime()+travelMs(journey));
      if(booking.scheduledStartAt>=request.preferredEndAt&&request.preferredEndAt.getTime()+travelMs(journey)>booking.scheduledStartAt.getTime())return [];
    }
    if(earliest>request.preferredStartAt.getTime())return [];
    const matched=required.filter(s=>skills.has(s.skillId.toString())).reduce((sum,s)=>sum+Number(s.importanceWeight),0);
    const adjusted=candidate.reviewCount>=config.minimumReviewCount?Number(candidate.averageRating):(Number(candidate.averageRating)*candidate.reviewCount+Number(config.defaultGlobalRating)*(config.minimumReviewCount-candidate.reviewCount))/Math.max(1,config.minimumReviewCount);
    const scores={skill:matched/totalImportance*weights.skill*100,distance:Math.max(0,1-distance/Math.max(radius,.001))*weights.distance*100,availability:weights.availability*100,rating:adjusted/5*weights.rating*100,workload:Math.max(0,1-candidate.bookings.length/candidate.maxConcurrentJobs)*weights.workload*100};
    return [{candidate,distanceKm:distance,activeJobCount:candidate.bookings.length,scores:{...scores,total:Object.values(scores).reduce((a,b)=>a+b,0)},adjustedRating:adjusted}];
  }).sort((a,b)=>b.scores.total-a.scores.total||a.distanceKm-b.distanceKm||(a.candidate.id<b.candidate.id?-1:1));
  return {config,required,weights,scored};
}
