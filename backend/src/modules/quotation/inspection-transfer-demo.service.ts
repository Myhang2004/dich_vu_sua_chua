import { z } from "zod";
import { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../../config/database.js";
import { AppError } from "../../shared/errors/app-error.js";
import type { AuthRole } from "../../shared/security/token.js";

interface Identity {userId:string;role:AuthRole}
const stateSchema=z.object({status:z.enum(['READY','PENDING','REJECTED','CONFIRMED']),customerNote:z.string(),reviewNote:z.string(),transaction:z.string(),events:z.array(z.object({label:z.string(),at:z.string()}))});
const initial=()=>({status:'READY' as const,customerNote:'',reviewNote:'',transaction:'',events:[] as Array<{label:string;at:string}>});
export function transferDemoStatus(value:unknown){return stateSchema.safeParse(value).data?.status??null}
export const transferDemoActionSchema=z.discriminatedUnion('action',[
  z.object({action:z.literal('REPORT'),note:z.string().trim().max(500).default('')}).strict(),
  z.object({action:z.literal('REJECT'),note:z.string().trim().min(5).max(500)}).strict(),
  z.object({action:z.literal('CONFIRM'),note:z.string().trim().min(5).max(500),transaction:z.string().trim().min(5).max(100)}).strict(),
  z.object({action:z.literal('RESET')}).strict(),
]);
type Action=z.infer<typeof transferDemoActionSchema>;
const scope=(id:string,identity:Identity)=>({id:BigInt(id),...(identity.role==='ADMIN'?{}:{customerId:BigInt(identity.userId)})});

export async function getTransferDemo(id:string,identity:Identity){
  const request=await prisma.serviceRequest.findFirst({where:scope(id,identity),select:{id:true,transferDemo:{select:{state:true}}}});
  if(!request)throw new AppError(404,'SERVICE_REQUEST_NOT_FOUND','Không tìm thấy yêu cầu');
  return request.transferDemo?stateSchema.parse(request.transferDemo.state):initial();
}

// Demo state lives in its own table. These operations never change real payment or request status.
export async function updateTransferDemo(id:string,input:Action,identity:Identity){
  if((input.action==='REPORT'&&identity.role!=='CUSTOMER')||(input.action!=='REPORT'&&identity.role!=='ADMIN'))throw new AppError(403,'FORBIDDEN','Khách báo chuyển thử; chỉ Admin được xác nhận, từ chối hoặc đặt lại mô phỏng');
  const requestId=BigInt(id);
  return prisma.$transaction(async tx=>{
    await tx.$queryRaw(Prisma.sql`SELECT id FROM service_requests WHERE id = ${requestId} FOR UPDATE`);
    const request=await tx.serviceRequest.findFirst({where:scope(id,identity),select:{status:true,repairDeclinedReason:true,inspectionAmountDue:true,transferDemo:{select:{state:true}}}});
    if(!request)throw new AppError(404,'SERVICE_REQUEST_NOT_FOUND','Không tìm thấy yêu cầu');
    if(!request.repairDeclinedReason||!['REPAIR_DECLINED','CLOSED'].includes(request.status)||!request.inspectionAmountDue?.gt(0))throw new AppError(409,'DEMO_NOT_AVAILABLE','Mô phỏng dành cho yêu cầu không sửa chữa có phí kiểm tra');
    const current=request.transferDemo?stateSchema.parse(request.transferDemo.state):initial();
    let next:z.infer<typeof stateSchema>;
    let label='';
    if(input.action==='RESET'){next=initial()}
    else if(input.action==='REPORT'){
      if(current.status==='PENDING')return current;
      if(!['READY','REJECTED'].includes(current.status))throw new AppError(409,'DEMO_ALREADY_CONFIRMED','Admin đã xác nhận thử. Cần đặt lại mô phỏng để thử tiếp');
      next={...current,status:'PENDING',customerNote:input.note,reviewNote:''};label='Khách báo đã chuyển khoản thử';
    }else{
      if(input.action==='CONFIRM'&&current.status==='CONFIRMED'&&current.transaction===input.transaction)return current;
      if(current.status!=='PENDING')throw new AppError(409,'DEMO_NOT_PENDING','Chưa có chuyển khoản thử đang chờ Admin xác nhận');
      next={...current,status:input.action==='CONFIRM'?'CONFIRMED':'REJECTED',reviewNote:input.note,transaction:input.action==='CONFIRM'?input.transaction:''};
      label=input.action==='CONFIRM'?'Admin xác nhận nhận đủ tiền thử':'Admin chưa xác nhận: '+input.note;
    }
    if(label)next.events=[...next.events,{label,at:new Date().toISOString()}].slice(-100);
    await tx.inspectionTransferDemo.upsert({where:{serviceRequestId:requestId},create:{serviceRequestId:requestId,state:next},update:{state:next}});
    return next;
  },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
}
