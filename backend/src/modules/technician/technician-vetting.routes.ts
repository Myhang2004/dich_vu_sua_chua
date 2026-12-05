import { Router, type Request, type RequestHandler } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { AppError } from '../../shared/errors/app-error.js';
import { MAX_VETTING_IMAGE_BYTES } from './technician-vetting.policy.js';
import type { TechnicianVettingService } from './technician-vetting.service.js';

const id = z.string().regex(/^[1-9]\d*$/);
const version = z.object({ version: z.number().int().min(0).max(2_147_483_646) }).strict();
const uploadFields = z.object({ version: z.coerce.number().int().min(0).max(2_147_483_646),
  kind: z.enum(['PORTRAIT', 'CERTIFICATE', 'EXPERIENCE', 'WORK_PHOTO']) }).strict();
const upload = multer({ storage: multer.memoryStorage(), limits: { files: 1, fileSize: MAX_VETTING_IMAGE_BYTES,
  fields: 2, fieldSize: 2048, parts: 3 }, fileFilter(_req, file, callback) {
  callback(null, ['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype));
} }).single('image');
function actor(req: Request) {
  if (!req.auth) throw new AppError(401, 'UNAUTHENTICATED', 'Yêu cầu xác thực');
  return { id: req.auth.userId, role: req.auth.role };
}
function technician(req: Request) {
  const user = actor(req);
  if (user.role !== 'TECHNICIAN') throw new AppError(403, 'FORBIDDEN', 'Chỉ dành cho KTV');
  return user;
}
function admin(req: Request) {
  const user = actor(req);
  if (user.role !== 'ADMIN') throw new AppError(403, 'FORBIDDEN', 'Chỉ dành cho Admin');
  return user;
}

// Explicit opt-in factory. NOT mounted in main app.ts. OFF never constructs a service.
export function createTechnicianVettingRouter(options: {
  enabled: boolean; authenticate: RequestHandler; getService: () => TechnicianVettingService;
}) {
  const router = Router();
  if (!options.enabled) return router;
  const service = options.getService();
  router.use(options.authenticate);
  router.use((_req, res, next) => { res.set('Cache-Control', 'private, no-store'); next(); });
  router.get('/me', async (req, res) => { res.json({ success: true, data: await service.get(technician(req)) }); });
  router.patch('/me', async (req, res) => { res.json({ success: true, data: await service.update(technician(req), req.body) }); });
  // Reject forbidden roles before parsing/buffering an uploaded file.
  router.post('/me/images', (req, _res, next) => { technician(req); next(); }, upload, async (req, res) => {
    const input = uploadFields.parse(req.body);
    if (!req.file) throw new AppError(422, 'VETTING_IMAGE_REQUIRED', 'Vui lòng chọn ảnh JPG, PNG hoặc WebP');
    res.status(201).json({ success: true, data: await service.upload(technician(req), input.version, input.kind, req.file) });
  });
  router.delete('/me/documents/:documentId', async (req, res) => {
    const input = version.parse(req.body);
    res.json({ success: true, data: await service.removeDocument(technician(req), input.version, z.string().uuid().parse(req.params.documentId)) });
  });
  router.post('/me/submit', async (req, res) => {
    const input = version.parse(req.body);
    res.json({ success: true, data: await service.submit(technician(req), input.version) });
  });
  router.get('/admin/:owner', async (req, res) => { res.json({ success: true, data: await service.get(admin(req), id.parse(req.params.owner)) }); });
  router.post('/admin/:owner/portrait', (req, _res, next) => { admin(req); next(); }, upload, async (req, res) => {
    const input = z.object({ expectedAvatarUrl: z.string().max(2000) }).strict().parse(req.body);
    if (!req.file) throw new AppError(422, 'VETTING_IMAGE_REQUIRED', 'Vui lòng chọn ảnh JPG, PNG hoặc WebP');
    res.status(201).json({ success: true, data: await service.updateApprovedPortrait(admin(req), id.parse(req.params.owner), input.expectedAvatarUrl || null, req.file) });
  });
  router.post('/admin/:owner/review', async (req, res) => { res.json({ success: true, data: await service.review(admin(req), id.parse(req.params.owner), req.body) }); });
  router.get('/documents/:owner/:documentId/content', async (req, res) => {
    const file = await service.readDocument(actor(req), id.parse(req.params.owner), z.string().uuid().parse(req.params.documentId));
    res.set({ 'Content-Type': file.mimeType, 'Content-Disposition': 'inline', 'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; sandbox" }).send(file.bytes);
  });
  router.get('/portraits/:owner/:key', async (req, res) => {
    const file = await service.readPortrait(actor(req), id.parse(req.params.owner), z.string().max(45).parse(req.params.key));
    res.set({ 'Content-Type': file.mimeType, 'Content-Disposition': 'inline', 'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; sandbox" }).send(file.bytes);
  });
  return router;
}
