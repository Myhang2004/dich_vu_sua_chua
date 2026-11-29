import {z} from 'zod';
export const incidentAdminSettingsSchema=z.object({
 expectedVersion:z.number().int().min(0).max(2147483647),
 enabled:z.boolean().optional(),freeTierConfirmed:z.boolean().optional(),
 userDailyLimit:z.number().int().min(1).max(100).optional(),
 userMinuteLimit:z.number().int().min(1).max(10).optional(),
 globalDailyLimit:z.number().int().min(1).max(1000).optional(),
 globalConcurrency:z.number().int().min(1).max(2).optional(),
 reason:z.string().trim().min(5).max(300),
}).strict().refine(value=>Object.keys(value).some(k=>k!=='expectedVersion'&&k!=='reason'),'Cần cung cấp cấu hình muốn thay đổi.');
export const incidentAdminListSchema=z.object({
 page:z.coerce.number().int().min(1).max(100000).default(1),pageSize:z.coerce.number().int().min(1).max(50).default(10),
 status:z.enum(['RESERVED','RUNNING','SUCCEEDED','FAILED','EXPIRED']).optional(),
 customerId:z.string().regex(/^[1-9]\d{0,18}$/).optional(),
}).strict();
export type IncidentAdminSettingsInput=z.infer<typeof incidentAdminSettingsSchema>;
export type IncidentAdminListInput=z.infer<typeof incidentAdminListSchema>;
