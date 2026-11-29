import {randomUUID} from 'node:crypto';
import {Prisma,type PrismaClient,type IncidentAiAnalysis} from '../../generated/prisma/client.js';
import {AppError} from '../../shared/errors/app-error.js';
import {INCIDENT_AI_MODEL} from './gemini-incident.provider.js';
import type {IncidentCatalog} from './incident-ai.schema.js';
import {incidentMainDirectory,normalizeIncidentDirectory,type IncidentStorageOptions} from './incident-ai.persistence-policy.js';
export interface StoredIncidentInput {
 customerId:bigint;deviceId:bigint;idempotencyKey:string;inputHash:string;description:string;
 imageMetadata:Array<{sha256:string;mimeType:string;size:number}>;catalog:IncidentCatalog;
}
export async function verifyIncidentStorageIdentity(tx:Prisma.TransactionClient,options:IncidentStorageOptions={}){
 const [identity]=await tx.$queryRaw<Array<{port:bigint;db:string;dir:string;now:Date}>>`SELECT @@port AS port,DATABASE() AS db,@@datadir AS dir,UTC_TIMESTAMP(3) AS now`;
 const test=identity&&Number(identity.port)===3308&&(identity.db==='fixlink_payment_test'||/^fixlink_ai_storage_\d{17}_[a-f0-9]{8}$/.test(identity.db))&&normalizeIncidentDirectory(identity.dir)==='d:/datn/.cache/mariadb-payment-3308/data';
 const main=identity&&options.mainEnabled===true&&Number(identity.port)===3306&&identity.db==='dich_vu_sua_chua'&&Boolean(incidentMainDirectory(options))&&normalizeIncidentDirectory(identity.dir)===incidentMainDirectory(options);
 if(!test&&!main)throw new AppError(503,'AI_STORAGE_IDENTITY_MISMATCH','Database AI không đúng môi trường đã duyệt.');
 return identity.now;
}
export function createIncidentAiStore(db:PrismaClient,assertAllowed:()=>void,options:IncidentStorageOptions={}){
 async function transaction<T>(fn:(tx:Prisma.TransactionClient,now:Date)=>Promise<T>):Promise<T>{
  assertAllowed();
  for(let attempt=0;;attempt++){
   try{return await db.$transaction(async tx=>{
    const now=await verifyIncidentStorageIdentity(tx,options);
    await tx.$queryRaw`SELECT id FROM incident_ai_settings WHERE id=1 FOR UPDATE`;
    return fn(tx,now);
   },{isolationLevel:Prisma.TransactionIsolationLevel.ReadCommitted,maxWait:5000,timeout:10000});}
   catch(error){if(error instanceof Prisma.PrismaClientKnownRequestError&&error.code==='P2034'&&attempt<2)continue;throw error;}
  }
 }
 async function expire(tx:Prisma.TransactionClient,now:Date){
  await tx.incidentAiAnalysis.updateMany({where:{status:{in:['RESERVED','RUNNING']},leaseUntil:{lte:now}},data:{status:'EXPIRED',activeUserKey:null,leaseToken:null,leaseUntil:null,finishedAt:now,errorCode:'AI_LEASE_EXPIRED'}});
 }
 return {
  async reserve(input:StoredIncidentInput){return transaction(async(tx,now)=>{
   const settings=await tx.incidentAiSettings.findUnique({where:{id:1}});
   if(!settings?.enabled||!settings.freeTierConfirmed||settings.fallbackEnabled||settings.model!==INCIDENT_AI_MODEL)throw new AppError(503,'AI_STORAGE_DISABLED','Cấu hình lưu trữ AI chưa được bật.');
   await expire(tx,now);
   const existing=await tx.incidentAiAnalysis.findUnique({where:{customerId_idempotencyKey:{customerId:input.customerId,idempotencyKey:input.idempotencyKey}}});
   if(existing){if(existing.inputHash!==input.inputHash)throw new AppError(409,'AI_IDEMPOTENCY_CONFLICT','Mã phân tích đã được dùng với nội dung khác.');return {created:false,row:existing};}
   const day=new Date(now.toISOString().slice(0,10)+'T00:00:00Z');
   const global=await tx.incidentAiDailyUsage.upsert({where:{scopeKey_quotaDay:{scopeKey:'GLOBAL',quotaDay:day}},create:{scopeKey:'GLOBAL',quotaDay:day},update:{}});
   const scopeKey=`USER:${input.customerId}`;
   const own=await tx.incidentAiDailyUsage.upsert({where:{scopeKey_quotaDay:{scopeKey,quotaDay:day}},create:{scopeKey,quotaDay:day,customerId:input.customerId},update:{}});
   const minuteCount=await tx.incidentAiAnalysis.count({where:{customerId:input.customerId,createdAt:{gt:new Date(now.getTime()-60000)}}});
   if(global.reservedCount>=settings.globalDailyLimit||own.reservedCount>=settings.userDailyLimit||minuteCount>=settings.userMinuteLimit)throw new AppError(429,'AI_USAGE_LIMIT','Đã đạt giới hạn phân tích AI. Bạn vẫn có thể tự chọn sự cố.');
   const busy=await tx.incidentAiAnalysis.count({where:{status:{in:['RESERVED','RUNNING']},leaseUntil:{gt:now}}});
   const ownBusy=await tx.incidentAiAnalysis.findUnique({where:{activeUserKey:String(input.customerId)}});
   if(ownBusy||busy>=settings.globalConcurrency)throw new AppError(429,'AI_BUSY','Đang có lượt phân tích xử lý. Vui lòng chờ.');
   const row=await tx.incidentAiAnalysis.create({data:{id:randomUUID(),customerId:input.customerId,deviceTypeId:input.deviceId,idempotencyKey:input.idempotencyKey,inputHash:input.inputHash,activeUserKey:String(input.customerId),status:'RESERVED',description:input.description,imageMetadata:input.imageMetadata,catalogSnapshot:input.catalog as unknown as Prisma.InputJsonValue,requestedModel:INCIDENT_AI_MODEL,promptVersion:'incident-v1',settingsVersion:settings.version,quotaDay:day,leaseToken:randomUUID(),leaseUntil:new Date(now.getTime()+90000),expiresAt:new Date(now.getTime()+30*86400000),createdAt:now}});
   await tx.incidentAiDailyUsage.update({where:{id:global.id},data:{reservedCount:{increment:1}}});
   await tx.incidentAiDailyUsage.update({where:{id:own.id},data:{reservedCount:{increment:1}}});
   return {created:true,row};
  });},
  async start(row:IncidentAiAnalysis){return transaction(async(tx,now)=>{
   const updated=await tx.incidentAiAnalysis.updateMany({where:{id:row.id,status:'RESERVED',leaseToken:row.leaseToken,leaseUntil:{gt:now}},data:{status:'RUNNING',startedAt:now}});
   if(updated.count!==1)throw new AppError(409,'AI_LEASE_LOST','Lượt phân tích không còn hiệu lực.');
  });},
  async finish(row:IncidentAiAnalysis,result:Prisma.InputJsonValue|null,errorCode?:string){return transaction(async(tx,now)=>{
   const updated=await tx.incidentAiAnalysis.updateMany({where:{id:row.id,status:'RUNNING',leaseToken:row.leaseToken,leaseUntil:{gt:now}},data:{status:errorCode?'FAILED':'SUCCEEDED',result:result??Prisma.DbNull,returnedModel:errorCode?null:INCIDENT_AI_MODEL,errorCode:errorCode??null,activeUserKey:null,leaseToken:null,leaseUntil:null,finishedAt:now}});
   if(updated.count!==1)throw new AppError(409,'AI_LEASE_LOST','Lượt phân tích không còn hiệu lực.');
   return tx.incidentAiAnalysis.findUniqueOrThrow({where:{id:row.id}});
  });},
  async get(userId:bigint,id:string){return transaction(async(tx,now)=>{
   await expire(tx,now);
   const row=await tx.incidentAiAnalysis.findFirst({where:{id,customerId:userId}});
   if(!row)throw new AppError(404,'AI_ANALYSIS_NOT_FOUND','Không tìm thấy lượt phân tích.');
   return row;
  });},
  async usage(userId:bigint){return transaction(async(tx,now)=>{
   const settings=await tx.incidentAiSettings.findUnique({where:{id:1}});if(!settings)throw new AppError(503,'AI_STORAGE_DISABLED','Cấu hình AI chưa sẵn sàng.');
   const day=new Date(now.toISOString().slice(0,10)+'T00:00:00Z');
   const row=await tx.incidentAiDailyUsage.findUnique({where:{scopeKey_quotaDay:{scopeKey:`USER:${userId}`,quotaDay:day}}});
   return {dailyLimit:settings.userDailyLimit,used:row?.reservedCount??0,remaining:Math.max(0,settings.userDailyLimit-(row?.reservedCount??0)),resetAt:new Date(day.getTime()+86400000).toISOString(),timezone:'UTC'};
  });},
 };
}
export type IncidentAiStore=ReturnType<typeof createIncidentAiStore>;
