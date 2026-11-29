import {createHash} from 'node:crypto';
import {z} from 'zod';
import {Prisma,type IncidentAiAnalysis} from '../../generated/prisma/client.js';
import {AppError} from '../../shared/errors/app-error.js';
import {incidentInputSchema,type IncidentCatalog,type IncidentImage} from './incident-ai.schema.js';
import {validateIncidentResult} from './incident-ai.service.js';
import type {IncidentAiStore} from './incident-ai.store.js';
export function storedAnalysisDto(row:IncidentAiAnalysis){
 const expired=row.expiresAt<=new Date();
 return {id:row.id,status:row.status,mode:'ai' as const,model:row.returnedModel??row.requestedModel,deviceTypeId:String(row.deviceTypeId),createdAt:row.createdAt.toISOString(),expiresAt:row.expiresAt.toISOString(),persisted:true,contentExpired:expired,...(!expired&&row.status==='SUCCEEDED'&&row.result&&typeof row.result==='object'&&!Array.isArray(row.result)?row.result:{}),errorCode:row.errorCode,notice:'Gợi ý tham khảo từ AI, không phải kết luận chẩn đoán. Kỹ thuật viên cần kiểm tra thực tế.'};
}
export function createPersistedIncidentService(deps:{enabled():boolean;store:IncidentAiStore;loadCatalog(id:string):Promise<IncidentCatalog|null>;analyze(input:{description:string;images:IncidentImage[];catalog:IncidentCatalog}):Promise<unknown>}){
 return {async analyze(userId:string,raw:unknown,images:IncidentImage[],key:unknown){
  if(!deps.enabled())throw new AppError(503,'AI_DISABLED','Chức năng AI chưa được bật.');
  const input=incidentInputSchema.parse(raw),idempotencyKey=z.uuid().parse(key).toLowerCase();
  if(images.length<1||images.length>2||images.some(i=>i.bytes.length>2*1024*1024))throw new AppError(422,'AI_INVALID_IMAGES','Chọn từ 1 đến 2 ảnh, mỗi ảnh tối đa 2 MB.');
  const catalog=await deps.loadCatalog(input.deviceTypeId);
  if(!catalog||catalog.deviceId!==input.deviceTypeId||!catalog.problems.length)throw new AppError(422,'AI_CATALOG_UNAVAILABLE','Thiết bị chưa có danh mục sự cố để phân tích.');
  const imageMetadata=images.map(i=>({sha256:createHash('sha256').update(i.bytes).digest('hex'),mimeType:i.mimeType,size:i.bytes.length}));
  const inputHash=createHash('sha256').update(JSON.stringify({deviceTypeId:input.deviceTypeId,description:input.description,images:imageMetadata})).digest('hex');
  const reservation=await deps.store.reserve({customerId:BigInt(userId),deviceId:BigInt(input.deviceTypeId),idempotencyKey,inputHash,description:input.description,imageMetadata,catalog});
  if(!reservation.created)return storedAnalysisDto(reservation.row);
  await deps.store.start(reservation.row);
  let result:ReturnType<typeof validateIncidentResult>;
  try{result=validateIncidentResult(await deps.analyze({description:input.description,images,catalog}),catalog);}
  catch(error){const code=error instanceof AppError?error.code:'AI_ANALYSIS_FAILED';await deps.store.finish(reservation.row,null,code);throw error instanceof AppError?error:new AppError(503,'AI_ANALYSIS_FAILED','Phân tích AI chưa thành công. Bạn có thể tự chọn sự cố.');}
  return storedAnalysisDto(await deps.store.finish(reservation.row,result as Prisma.InputJsonValue));
 }};
}
