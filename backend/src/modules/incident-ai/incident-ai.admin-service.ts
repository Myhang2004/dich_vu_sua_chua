import {Prisma,type PrismaClient,type IncidentAiSettings,type IncidentAiAnalysis} from '../../generated/prisma/client.js';
import {AppError} from '../../shared/errors/app-error.js';
import {INCIDENT_AI_MODEL} from './gemini-incident.provider.js';
import {verifyIncidentStorageIdentity} from './incident-ai.store.js';
import type {IncidentStorageOptions} from './incident-ai.persistence-policy.js';
import {storedAnalysisDto} from './incident-ai.persisted-service.js';
import {incidentAdminSettingsSchema,incidentAdminListSchema,type IncidentAdminSettingsInput,type IncidentAdminListInput} from './incident-ai.admin-schema.js';
export function incidentSettingsDto(settings:IncidentAiSettings|null){
 return {configured:Boolean(settings),version:settings?.version??0,enabled:settings?.enabled??false,freeTierConfirmed:settings?.freeTierConfirmed??false,model:INCIDENT_AI_MODEL,fallbackEnabled:false,userDailyLimit:settings?.userDailyLimit??10,userMinuteLimit:settings?.userMinuteLimit??3,globalDailyLimit:settings?.globalDailyLimit??100,globalConcurrency:settings?.globalConcurrency??2,updatedAt:settings?.updatedAt.toISOString()??null};
}
const summary=(row:Pick<IncidentAiAnalysis,'id'|'customerId'|'deviceTypeId'|'status'|'requestedModel'|'returnedModel'|'errorCode'|'createdAt'|'finishedAt'|'expiresAt'>)=>({id:row.id,customerId:String(row.customerId),deviceTypeId:String(row.deviceTypeId),status:row.status,requestedModel:row.requestedModel,returnedModel:row.returnedModel,errorCode:row.errorCode,createdAt:row.createdAt.toISOString(),finishedAt:row.finishedAt?.toISOString()??null,expiresAt:row.expiresAt.toISOString()});
export function createIncidentAiAdminService(db:PrismaClient,assertAllowed:()=>void,options:IncidentStorageOptions={}){
 async function transaction<T>(fn:(tx:Prisma.TransactionClient,now:Date)=>Promise<T>){
  assertAllowed();
  return db.$transaction(async tx=>fn(tx,await verifyIncidentStorageIdentity(tx,options)),{isolationLevel:Prisma.TransactionIsolationLevel.ReadCommitted,maxWait:5000,timeout:10000});
 }
 return {
  settings:()=>transaction(async tx=>incidentSettingsDto(await tx.incidentAiSettings.findUnique({where:{id:1}}))),
  updateSettings:async(raw:IncidentAdminSettingsInput,adminUserId:bigint,ipAddress:string|null)=>{
   const input=incidentAdminSettingsSchema.parse(raw);
   return transaction(async tx=>{
    await tx.$queryRaw`SELECT id FROM incident_ai_settings WHERE id=1 FOR UPDATE`;
    const current=await tx.incidentAiSettings.findUnique({where:{id:1}});
    if(input.expectedVersion!==(current?.version??0))throw new AppError(409,'AI_SETTINGS_CONFLICT','Cấu hình đã thay đổi. Vui lòng tải lại trước khi lưu.');
    const {expectedVersion:_version,reason,...changes}=input;
    const enabled=changes.enabled??current?.enabled??false,freeTierConfirmed=changes.freeTierConfirmed??current?.freeTierConfirmed??false;
    if(!current&&enabled)throw new AppError(422,'AI_SETTINGS_INITIALIZE_OFF','Lưu cấu hình tắt trước khi bật AI.');
    if(enabled&&!freeTierConfirmed)throw new AppError(422,'AI_FREE_TIER_REQUIRED','Cần xác nhận project Free Tier và chưa liên kết billing trước khi bật AI.');
    const updated=current?await tx.incidentAiSettings.update({where:{id:1},data:{...changes,model:INCIDENT_AI_MODEL,fallbackEnabled:false,version:{increment:1},updatedByUserId:adminUserId}}):await tx.incidentAiSettings.create({data:{id:1,...changes,enabled:false,model:INCIDENT_AI_MODEL,fallbackEnabled:false,updatedByUserId:adminUserId}});
    const before=incidentSettingsDto(current),after=incidentSettingsDto(updated);
    await tx.securityAuditLog.create({data:{userId:adminUserId,eventType:'ADMIN_ACTION',success:true,ipAddress,metadata:{action:'INCIDENT_AI_SETTINGS_CHANGED',reason,before,after}}});
    return after;
   });
  },
  list:async(raw:IncidentAdminListInput)=>{
   const input=incidentAdminListSchema.parse(raw);
   return transaction(async tx=>{
    const where:Prisma.IncidentAiAnalysisWhereInput={...(input.status?{status:input.status}:{}),...(input.customerId?{customerId:BigInt(input.customerId)}:{})};
    const total=await tx.incidentAiAnalysis.count({where});
    const rows=await tx.incidentAiAnalysis.findMany({where,orderBy:[{createdAt:'desc'},{id:'desc'}],skip:(input.page-1)*input.pageSize,take:input.pageSize,select:{id:true,customerId:true,deviceTypeId:true,status:true,requestedModel:true,returnedModel:true,errorCode:true,createdAt:true,finishedAt:true,expiresAt:true}});
    return {items:rows.map(summary),total,page:input.page,pageSize:input.pageSize};
   });
  },
  detail:async(id:string)=>transaction(async tx=>{
   const row=await tx.incidentAiAnalysis.findUnique({where:{id}});if(!row)throw new AppError(404,'AI_ANALYSIS_NOT_FOUND','Không tìm thấy lượt phân tích.');
   const safe=storedAnalysisDto(row);return {...summary(row),...safe,description:safe.contentExpired?null:row.description,promptVersion:row.promptVersion,settingsVersion:row.settingsVersion};
  }),
  overview:()=>transaction(async(tx,now)=>{
   const day=new Date(now.toISOString().slice(0,10)+'T00:00:00Z');
   const settings=await tx.incidentAiSettings.findUnique({where:{id:1}});
   const bucket=await tx.incidentAiDailyUsage.findUnique({where:{scopeKey_quotaDay:{scopeKey:'GLOBAL',quotaDay:day}}});
   const states=await tx.incidentAiAnalysis.groupBy({by:['status'],where:{quotaDay:day},_count:{_all:true}});
   const active=await tx.incidentAiAnalysis.count({where:{status:{in:['RESERVED','RUNNING']},leaseUntil:{gt:now}}});
   return {date:day.toISOString().slice(0,10),timezone:'UTC',globalDailyLimit:settings?.globalDailyLimit??100,used:bucket?.reservedCount??0,active,statusCounts:Object.fromEntries(states.map(s=>[s.status,s._count._all]))};
  }),
 };
}
