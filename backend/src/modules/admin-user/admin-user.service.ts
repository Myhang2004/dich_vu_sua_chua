import { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../../config/database.js";
import { AppError } from "../../shared/errors/app-error.js";
import type { AdminListUsersQuery } from "./admin-user.schema.js";

function api(value:unknown):any{if(typeof value==="bigint")return value.toString();if(value instanceof Date)return value.toISOString();if(Array.isArray(value))return value.map(api);if(value&&typeof value==="object")return Object.fromEntries(Object.entries(value).map(([key,item])=>[key,api(item)]));return value}

export async function listCustomersForAdmin(query:AdminListUsersQuery){
 const search=query.search?.trim();const where:Prisma.UserWhereInput={role:"CUSTOMER",...(query.status?{status:query.status}:{}),...(search?{OR:[{fullName:{contains:search}},{email:{contains:search}},{phone:{contains:search}}]}:{})};const skip=(query.page-1)*query.pageSize
 const[items,total]=await prisma.$transaction([prisma.user.findMany({where,skip,take:query.pageSize,orderBy:{createdAt:"desc"},select:{id:true,fullName:true,email:true,phone:true,avatarUrl:true,status:true,emailVerifiedAt:true,lastLoginAt:true,createdAt:true,_count:{select:{serviceRequests:true}},serviceRequests:{select:{status:true},orderBy:{createdAt:"desc"},take:1}}}),prisma.user.count({where})])
 return{items:api(items.map((item)=>({...item,latestRequestStatus:item.serviceRequests[0]?.status??null,serviceRequests:undefined}))),pagination:{page:query.page,pageSize:query.pageSize,total,totalPages:Math.ceil(total/query.pageSize)}}
}

export async function getCustomerForAdmin(customerId:string){
 const id=BigInt(customerId);const customer=await prisma.user.findFirst({where:{id,role:"CUSTOMER"},select:{id:true,fullName:true,email:true,phone:true,avatarUrl:true,status:true,emailVerifiedAt:true,lastLoginAt:true,createdAt:true,updatedAt:true,serviceRequests:{orderBy:{createdAt:"desc"},take:20,select:{id:true,code:true,title:true,status:true,priority:true,createdAt:true,completedAt:true,deviceType:{select:{name:true}},assignedTechnician:{select:{fullName:true}},review:{select:{rating:true,comment:true,createdAt:true}}}},_count:{select:{serviceRequests:true,customerReviews:true}}}});if(!customer)throw new AppError(404,"CUSTOMER_NOT_FOUND","Không tìm thấy tài khoản khách hàng")
 const statusCounts=await prisma.serviceRequest.groupBy({by:["status"],where:{customerId:id},_count:{_all:true}});const counts=Object.fromEntries(statusCounts.map((item)=>[item.status,item._count._all]));const completed=counts.COMPLETED??0;const cancelled=counts.CANCELLED??0;const noTechnician=counts.NO_TECHNICIAN_FOUND??0;const active=customer._count.serviceRequests-completed-cancelled-noTechnician-(counts.CLOSED??0)
 return api({...customer,statistics:{totalRequests:customer._count.serviceRequests,activeRequests:active,completedRequests:completed,cancelledRequests:cancelled,reviews:customer._count.customerReviews}})
}

export async function setCustomerAccountStatus(customerId:string,status:"ACTIVE"|"BLOCKED",adminUserId:string,ipAddress:string|null){
 const id=BigInt(customerId);const updated=await prisma.$transaction(async(tx)=>{const customer=await tx.user.findFirst({where:{id,role:"CUSTOMER"},select:{id:true}});if(!customer)throw new AppError(404,"CUSTOMER_NOT_FOUND","Không tìm thấy tài khoản khách hàng");const user=await tx.user.update({where:{id},data:{status,tokenVersion:{increment:1}},select:{id:true,fullName:true,email:true,phone:true,status:true}});await tx.refreshToken.updateMany({where:{userId:id,revokedAt:null},data:{revokedAt:new Date(),revokedReason:status==="BLOCKED"?"ACCOUNT_BLOCKED":"ACCOUNT_REACTIVATED"}});await tx.securityAuditLog.create({data:{userId:BigInt(adminUserId),eventType:"ADMIN_ACTION",success:true,ipAddress,metadata:{action:"CUSTOMER_ACCOUNT_STATUS_CHANGED",customerId,status}}});return user})
 return api(updated)
}
