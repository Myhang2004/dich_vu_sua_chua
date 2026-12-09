import path from 'node:path';
import { Router, type RequestHandler } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { prisma } from '../../config/database.js';
import { authenticate } from '../../middleware/authenticate.js';
import { AppError } from '../../shared/errors/app-error.js';
import { VettingPrivateFiles } from '../technician/technician-vetting.files.js';
import { assertCustomerPortraitAccess } from './customer-portrait.policy.js';

// Separate persistent storage, outside the publicly served uploads directory.
const files = new VettingPrivateFiles(path.resolve(process.cwd(), 'private-uploads/customer-portraits'));
const prefix = '/api/v1/customer-portraits/';
const upload = multer({ storage: multer.memoryStorage(), limits: { files: 1, fileSize: 5 * 1024 * 1024, fields: 0, parts: 1 } }).single('image');
const ownerId = z.string().regex(/^[1-9]\d*$/);
const keySchema = z.string().regex(/^[a-f0-9-]{36}\.(jpg|png|webp)$/);

export const customerPortraitRouter = Router();
customerPortraitRouter.use(authenticate);
customerPortraitRouter.use((_req, res, next) => { res.set('Cache-Control', 'private, no-store'); next(); });
const selfOnly: RequestHandler = (req, _res, next) => {
  if (req.auth!.role !== 'CUSTOMER') throw new AppError(403, 'FORBIDDEN', 'Chỉ dành cho khách hàng');
  next();
};
const adminOnly: RequestHandler = (req, _res, next) => {
  if (req.auth!.role !== 'ADMIN') throw new AppError(403, 'FORBIDDEN', 'Chỉ dành cho quản trị viên');
  next();
};
async function customer(owner: string) {
  const user = await prisma.user.findFirst({ where: { id: BigInt(owner), role: 'CUSTOMER' }, select: { id: true, avatarUrl: true } });
  if (!user) throw new AppError(404, 'CUSTOMER_NOT_FOUND', 'Không tìm thấy khách hàng');
  return user;
}
customerPortraitRouter.get('/me', selfOnly, async (req, res) => {
  const user = await customer(req.auth!.userId);
  res.json({ success: true, data: { avatarUrl: user.avatarUrl } });
});
const save: RequestHandler = async (req, res) => {
  const owner = ownerId.parse(req.params.owner ?? req.auth!.userId);
  assertCustomerPortraitAccess(req.auth!, owner);
  await customer(owner);
  if (!req.file) throw new AppError(422, 'IMAGE_REQUIRED', 'Vui lòng chọn ảnh JPG, PNG hoặc WebP');
  const image = await files.put(req.file);
  const avatarUrl = `${prefix}${owner}/${image.storageKey}`;
  try {
    await prisma.$transaction(async tx => {
      const updated = await tx.user.updateMany({ where: { id: BigInt(owner), role: 'CUSTOMER' }, data: { avatarUrl } });
      if (updated.count !== 1) throw new AppError(404, 'CUSTOMER_NOT_FOUND', 'Không tìm thấy khách hàng');
      await tx.securityAuditLog.create({ data: { userId: BigInt(req.auth!.userId), eventType: 'ADMIN_ACTION', success: true,
        metadata: { action: 'CUSTOMER_PORTRAIT_CHANGED', owner, avatarUrl } } });
    });
  } catch (error) {
    await files.discardUnreferencedUpload(image.storageKey).catch(() => {});
    throw error;
  }
  res.status(201).json({ success: true, data: { avatarUrl } });
};
customerPortraitRouter.post('/me', selfOnly, upload, save);
customerPortraitRouter.post('/admin/:owner', adminOnly, upload, save);
customerPortraitRouter.get('/:owner/:key', async (req, res) => {
  const owner = ownerId.parse(req.params.owner), key = keySchema.parse(req.params.key);
  assertCustomerPortraitAccess(req.auth!, owner);
  const user = await customer(owner);
  if (user.avatarUrl !== `${prefix}${owner}/${key}`) throw new AppError(404, 'IMAGE_NOT_FOUND', 'Không tìm thấy ảnh');
  const bytes = await files.read(key);
  res.set({ 'Content-Type': key.endsWith('.jpg') ? 'image/jpeg' : key.endsWith('.png') ? 'image/png' : 'image/webp',
    'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; sandbox" }).send(bytes);
});
