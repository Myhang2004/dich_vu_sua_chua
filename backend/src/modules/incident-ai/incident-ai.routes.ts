import {Router} from 'express';
import {z} from 'zod';
import multer from 'multer';
import {env} from '../../config/env.js';
import {prisma} from '../../config/database.js';
import {authenticate,requireRole} from '../../middleware/authenticate.js';
import {AppError} from '../../shared/errors/app-error.js';
import {isValidImageContent} from '../service-request/service-request-image.upload.js';
import {createIncidentQuota} from './incident-ai.quota.js';
import {createGeminiIncidentProvider} from './gemini-incident.provider.js';
import {createIncidentAnalysisService} from './incident-ai.service.js';
import {createIncidentAiStore} from './incident-ai.store.js';
import {createPersistedIncidentService,storedAnalysisDto} from './incident-ai.persisted-service.js';
import {assertIncidentPersistenceTarget} from './incident-ai.persistence-policy.js';

const enabled=()=>env.INCIDENT_AI_ENABLED&&env.GEMINI_FREE_TIER_CONFIRMED&&Boolean(env.GEMINI_API_KEY);
const storageOptions={mainEnabled:env.INCIDENT_AI_MAIN_ENABLED,mainDataDirectory:env.INCIDENT_AI_MAIN_DATADIR};
const quota=createIncidentQuota({perDay:env.INCIDENT_AI_USER_DAILY_LIMIT,perMinute:3,globalPerDay:env.INCIDENT_AI_GLOBAL_DAILY_LIMIT,concurrency:2});
const provider=createGeminiIncidentProvider(env.GEMINI_API_KEY);
const loadCatalog=async(id:string)=>{
  const device=await prisma.deviceType.findFirst({where:{id:BigInt(id),isActive:true},select:{id:true,name:true,problemTypes:{where:{isActive:true},take:100,orderBy:{id:'asc'},select:{id:true,name:true,description:true}}}});
  return device?{deviceId:String(device.id),deviceName:device.name,problems:device.problemTypes.map(p=>({id:String(p.id),name:p.name,description:p.description}))}:null;
 };
const service=createIncidentAnalysisService({enabled,acquire:quota.acquire,analyze:provider.analyze,loadCatalog});
const assertStorage=()=>{
 if(!env.INCIDENT_AI_PERSISTENCE_ENABLED)throw new AppError(503,'AI_STORAGE_DISABLED','Lưu trữ AI chưa được bật.');
 assertIncidentPersistenceTarget(env.DATABASE_URL,env.NODE_ENV,storageOptions);
};
const store=createIncidentAiStore(prisma,assertStorage,storageOptions);
const persistedService=createPersistedIncidentService({enabled,store,loadCatalog,analyze:provider.analyze});
const upload=multer({storage:multer.memoryStorage(),limits:{files:2,fileSize:2*1024*1024,fields:2,fieldSize:8192,parts:4},fileFilter:(_req,file,done)=>{
 if(!['image/jpeg','image/png','image/webp'].includes(file.mimetype)){done(new AppError(422,'AI_INVALID_IMAGE_TYPE','Chỉ chấp nhận ảnh JPG, PNG hoặc WebP.'));return;}done(null,true);
}}).array('images',2);
export const incidentAiRouter=Router();
incidentAiRouter.get('/status',authenticate,requireRole('CUSTOMER'),async(_req,res)=>{
 if(!enabled()||!env.INCIDENT_AI_PERSISTENCE_ENABLED){res.json({success:true,data:{enabled:false,persistence:false}});return;}
 assertStorage();
 const settings=await prisma.incidentAiSettings.findUnique({where:{id:1},select:{enabled:true,freeTierConfirmed:true,model:true,fallbackEnabled:true}});
 res.json({success:true,data:{enabled:Boolean(settings?.enabled&&settings.freeTierConfirmed&&!settings.fallbackEnabled&&settings.model==='gemini-3.5-flash-lite'),persistence:true,maxImages:2,maxImageBytes:2*1024*1024}});
});
incidentAiRouter.post('/analyses',(_req,_res,next)=>{if(!enabled())throw new AppError(503,'AI_DISABLED','Chức năng AI chưa được bật.');next();},authenticate,requireRole('CUSTOMER'),(req,res,next)=>upload(req,res,error=>{
 if(error instanceof multer.MulterError){next(new AppError(422,'AI_UPLOAD_LIMIT','Chỉ gửi tối đa 2 ảnh, mỗi ảnh 2 MB, cùng thiết bị và mô tả.'));return;}next(error);
}),async(req,res)=>{
 const files=Array.isArray(req.files)?req.files:[];
 if(files.some(file=>!isValidImageContent(file)))throw new AppError(422,'AI_INVALID_IMAGE_CONTENT','Nội dung ảnh không hợp lệ.');
 try{
  const images=files.map(file=>({mimeType:file.mimetype,bytes:file.buffer}));
  if(env.INCIDENT_AI_PERSISTENCE_ENABLED){
   assertStorage();const result=await persistedService.analyze(req.auth!.userId,req.body,images,req.get('Idempotency-Key'));
   res.status(['RESERVED','RUNNING'].includes(result.status)?202:200).json({success:true,data:result});
  }else res.json({success:true,data:await service.analyze(req.auth!.userId,req.body,images)});
 }
 finally{for(const file of files)file.buffer.fill(0);}
});
incidentAiRouter.get('/analyses/:id',(_req,_res,next)=>{if(!enabled())throw new AppError(503,'AI_DISABLED','Chức năng AI chưa được bật.');assertStorage();next();},authenticate,requireRole('CUSTOMER'),async(req,res)=>{
 const id=z.uuid().parse(req.params.id).toLowerCase();res.json({success:true,data:storedAnalysisDto(await store.get(BigInt(req.auth!.userId),id))});
});
incidentAiRouter.get('/usage',(_req,_res,next)=>{if(!enabled())throw new AppError(503,'AI_DISABLED','Chức năng AI chưa được bật.');assertStorage();next();},authenticate,requireRole('CUSTOMER'),async(req,res)=>{
 res.json({success:true,data:await store.usage(BigInt(req.auth!.userId))});
});
