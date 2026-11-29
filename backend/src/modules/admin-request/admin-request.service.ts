

import { Prisma, type ServiceRequestStatus } from "../../generated/prisma/client.js";
import { prisma } from "../../config/database.js";
import { AppError } from "../../shared/errors/app-error.js";
import type { AdminRequestListQuery } from "./admin-request.schema.js";
import { transferDemoStatus } from "../quotation/inspection-transfer-demo.service.js";

function api(value:unknown):any{if(typeof value==="bigint")return value.toString();if(value instanceof Date)return value.toISOString();if(value&&typeof value==="object"&&"toFixed"in value&&typeof value.toFixed==="function")return value.toString();if(Array.isArray(value))return value.map(api);if(value&&typeof value==="object")return Object.fromEntries(Object.entries(value).map(([key,item])=>[key,api(item)]));return value}

export async function listRequestsForAdmin(query:AdminRequestListQuery){
 const search=query.search?.trim();const where:Prisma.ServiceRequestWhereInput={isTestRequest:false,...(query.status?{status:query.status as ServiceRequestStatus}:{}),...(query.deviceTypeId?{deviceTypeId:BigInt(query.deviceTypeId)}:{}),...(search?{OR:[{code:{contains:search}},{title:{contains:search}},{customer:{fullName:{contains:search}}},{customer:{email:{contains:search}}},{assignedTechnician:{fullName:{contains:search}}}]}:{})};const skip=(query.page-1)*query.pageSize;
 const[items,total]=await prisma.$transaction([prisma.serviceRequest.findMany({where,skip,take:query.pageSize,orderBy:{createdAt:"desc"},select:{id:true,code:true,title:true,status:true,serviceStatus:true,assignmentStatus:true,assignmentSource:true,scheduleVersion:true,autoAssignAt:true,autoAssignLeadHours:true,assignmentFailureReason:true,priority:true,preferredStartAt:true,city:true,createdAt:true,bankTransfer:{select:{status:true}},transferDemo:{select:{state:true}},customer:{select:{id:true,fullName:true,email:true}},assignedTechnician:{select:{id:true,fullName:true}},deviceType:{select:{id:true,name:true}},problemType:{select:{name:true}}}}),prisma.serviceRequest.count({where})]);
 return{items:items.map(({transferDemo,...item})=>({...api(item),transferDemoStatus:item.bankTransfer?null:transferDemoStatus(transferDemo?.state)})),pagination:{page:query.page,pageSize:query.pageSize,total,totalPages:Math.ceil(total/query.pageSize)}};
}

export async function getRequestForAdmin(id:string){
 const item=await prisma.serviceRequest.findUnique({where:{id:BigInt(id)},include:{bankTransfer:{select:{status:true}},transferDemo:{select:{state:true}},images:{select:{id:true,imageUrl:true,imageType:true,createdAt:true},orderBy:[{createdAt:"asc"},{id:"asc"}]},customer:{select:{id:true,fullName:true,email:true,phone:true}},assignedTechnician:{select:{id:true,fullName:true,email:true,phone:true}},deviceType:{select:{id:true,name:true}},problemType:{select:{id:true,name:true}},statusHistory:{orderBy:{createdAt:"asc"},include:{changedBy:{select:{id:true,fullName:true,role:true}}}},bookings:{orderBy:{createdAt:"desc"},include:{technician:{include:{user:{select:{id:true,fullName:true,email:true}}}}}},diagnostic:true,quotations:{orderBy:{version:"desc"},include:{items:true}},completion:true,review:true}});
 if(!item||item.isTestRequest)throw new AppError(404,"SERVICE_REQUEST_NOT_FOUND","Không tìm thấy yêu cầu sửa chữa");return api(item);
}
