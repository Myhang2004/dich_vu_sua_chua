import {randomUUID} from 'node:crypto';
import {AppError} from '../../shared/errors/app-error.js';
import {incidentInputSchema,incidentOutputSchema,type IncidentCatalog,type IncidentImage} from './incident-ai.schema.js';
import {INCIDENT_AI_MODEL} from './gemini-incident.provider.js';
interface Dependencies {
  enabled():boolean;
  loadCatalog(deviceId:string):Promise<IncidentCatalog|null>;
  acquire(userId:string):()=>void;
  analyze(input:{description:string;images:IncidentImage[];catalog:IncidentCatalog}):Promise<unknown>;
}
export function validateIncidentResult(raw:unknown,catalog:IncidentCatalog){
 const parsed=incidentOutputSchema.safeParse(raw);
 if(!parsed.success)throw new AppError(502,'AI_INVALID_RESULT','Kết quả AI không đúng cấu trúc yêu cầu.');
 const result=parsed.data,ids=new Set<string>();
 const suggestions=result.suggestions.map(item=>{
  const problem=catalog.problems.find(p=>p.id===item.problemTypeId);
  if(!problem||ids.has(item.problemTypeId))throw new AppError(502,'AI_INVALID_SUGGESTION','Gợi ý AI không khớp danh mục sự cố.');
  ids.add(item.problemTypeId);return {...item,name:problem.name};
 });
 if(result.deviceMatch==='MISMATCH'&&suggestions.length)throw new AppError(502,'AI_DEVICE_MISMATCH','Ảnh không phù hợp với thiết bị đã chọn.');
 return {...result,suggestions};
}
export function createIncidentAnalysisService(deps:Dependencies){
 return {async analyze(userId:string,raw:unknown,images:IncidentImage[]){
  if(!deps.enabled())throw new AppError(503,'AI_DISABLED','Chức năng AI chưa được bật.');
  const input=incidentInputSchema.parse(raw);
  if(images.length<1||images.length>2||images.some(i=>i.bytes.length>2*1024*1024))throw new AppError(422,'AI_INVALID_IMAGES','Chọn từ 1 đến 2 ảnh, mỗi ảnh tối đa 2 MB.');
  const catalog=await deps.loadCatalog(input.deviceTypeId);
  if(!catalog||catalog.deviceId!==input.deviceTypeId||!catalog.problems.length)throw new AppError(422,'AI_CATALOG_UNAVAILABLE','Thiết bị chưa có danh mục sự cố để phân tích.');
  const release=deps.acquire(userId);
  try{
   const result=validateIncidentResult(await deps.analyze({description:input.description,images,catalog}),catalog);
   return {id:randomUUID(),mode:'ai' as const,model:INCIDENT_AI_MODEL,deviceTypeId:catalog.deviceId,createdAt:new Date().toISOString(),...result,persisted:false,notice:'Gợi ý tham khảo từ AI, không phải kết luận chẩn đoán. Kỹ thuật viên cần kiểm tra thực tế.'};
  }finally{release();}
 }};
}
