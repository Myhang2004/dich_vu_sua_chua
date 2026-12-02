import { createHash } from 'node:crypto';
import { rateLimit } from 'express-rate-limit';
import { RECOVERY_MESSAGE } from './password-recovery.js';

// Count successful requests too: forgot-password always replies generically.
export const recoveryRateLimiter = rateLimit({
  windowMs: 15 * 60_000, limit: 10, standardHeaders: 'draft-8', legacyHeaders: false,
  message: { success: false, error: { code: 'RECOVERY_RATE_LIMIT', message: 'Bạn đã gửi quá nhiều yêu cầu đặt lại mật khẩu. Vui lòng thử lại sau.' } },
});
export const recoveryEmailRateLimiter = rateLimit({
  windowMs: 60_000, limit: 1, standardHeaders: false, legacyHeaders: false,
  keyGenerator: request => createHash('sha256').update(String(request.body.email)).digest('hex'),
  // Same result even for an unknown account; never disclose which inbox exists.
  handler: (_request, response) => { response.set('Cache-Control', 'no-store').status(202).json({ success: true, data: { message: RECOVERY_MESSAGE } }); },
});
