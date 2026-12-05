import { Router, type RequestHandler } from 'express';
import { env } from '../../config/env.js';
import { prisma } from '../../config/database.js';
import { authenticate } from '../../middleware/authenticate.js';
import { AppError } from '../../shared/errors/app-error.js';
import { TechnicianVettingService } from './technician-vetting.service.js';
import { createTechnicianVettingRouter } from './technician-vetting.routes.js';
import { legacyVettingWriteBlocked } from './technician-vetting.policy.js';

let service: TechnicianVettingService | undefined;
export async function verifyMainVettingReady() {
  if (!env.TECHNICIAN_VETTING_MAIN_ENABLED) return;
  service ??= new TechnicianVettingService(prisma, { enabled: true, mainEnabled: true, nodeEnv: env.NODE_ENV,
    databaseUrl: env.DATABASE_URL, port: env.PORT, host: env.APP_HOST });
  await service.verifyReady();
}
export const mainVettingRouter = Router();
mainVettingRouter.get('/capabilities', authenticate, (_req, res) => {
  res.set('Cache-Control', 'private, no-store').json({ success: true, data: { enabled: env.TECHNICIAN_VETTING_MAIN_ENABLED } });
});
// Lazy factory: OFF never constructs a service or queries the new columns.
if (env.TECHNICIAN_VETTING_MAIN_ENABLED) {
  mainVettingRouter.use(createTechnicianVettingRouter({ enabled: true, authenticate, getService: () => {
    service ??= new TechnicianVettingService(prisma, { enabled: true, mainEnabled: true, nodeEnv: env.NODE_ENV,
      databaseUrl: env.DATABASE_URL, port: env.PORT, host: env.APP_HOST });
    return service;
  } }));
}
export const guardLegacyVettingWrite: RequestHandler = (req, _res, next) => {
  if (legacyVettingWriteBlocked(env.TECHNICIAN_VETTING_MAIN_ENABLED, req.method, req.path, req.body)) {
    return next(new AppError(409, 'VETTING_REVIEW_FLOW_REQUIRED', 'Vui lòng cập nhật hoặc xét duyệt qua hồ sơ minh chứng chuyên môn.'));
  }
  next();
};
