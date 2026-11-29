import {Router} from 'express';
import {z} from 'zod';
import {env} from '../../config/env.js';
import {prisma} from '../../config/database.js';
import {authenticate,requireRole} from '../../middleware/authenticate.js';
import {AppError} from '../../shared/errors/app-error.js';
import {assertIncidentPersistenceTarget} from './incident-ai.persistence-policy.js';
import {createIncidentAiAdminService} from './incident-ai.admin-service.js';
import {incidentAdminSettingsSchema,incidentAdminListSchema} from './incident-ai.admin-schema.js';
const storageOptions={mainEnabled:env.INCIDENT_AI_MAIN_ENABLED,mainDataDirectory:env.INCIDENT_AI_MAIN_DATADIR};
const assertAllowed=()=>{
 if(!env.INCIDENT_AI_PERSISTENCE_ENABLED)throw new AppError(503,'AI_STORAGE_DISABLED','Quản lý AI chưa được bật trong môi trường này.');
 assertIncidentPersistenceTarget(env.DATABASE_URL,env.NODE_ENV,storageOptions);
};
const service=createIncidentAiAdminService(prisma,assertAllowed,storageOptions);
export const incidentAiAdminRouter=Router();
incidentAiAdminRouter.use(authenticate,requireRole('ADMIN'),(_req,_res,next)=>{assertAllowed();next();});
incidentAiAdminRouter.get('/settings',async(_req,res)=>{res.json({success:true,data:await service.settings()});});
incidentAiAdminRouter.patch('/settings',async(req,res)=>{
 const input=incidentAdminSettingsSchema.parse(req.body);
 if(input.enabled&&(!env.INCIDENT_AI_ENABLED||!env.GEMINI_FREE_TIER_CONFIRMED||!env.GEMINI_API_KEY))throw new AppError(503,'AI_RUNTIME_NOT_CONFIGURED','Backend chưa được cấu hình AI Free Tier để bật tính năng.');
 res.json({success:true,data:await service.updateSettings(input,BigInt(req.auth!.userId),req.ip??null)});
});
incidentAiAdminRouter.get('/analyses',async(req,res)=>{res.json({success:true,data:await service.list(incidentAdminListSchema.parse(req.query))});});
incidentAiAdminRouter.get('/analyses/:id',async(req,res)=>{res.json({success:true,data:await service.detail(z.uuid().parse(req.params.id).toLowerCase())});});
incidentAiAdminRouter.get('/overview',async(_req,res)=>{res.json({success:true,data:await service.overview()});});
