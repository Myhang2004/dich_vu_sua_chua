import { Router, type CookieOptions, type Request } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { AppError } from '../../shared/errors/app-error.js';
import type { createGoogleAuthService } from './google-auth.service.js';

type Service = ReturnType<typeof createGoogleAuthService>;
export function createGoogleRouter(config: {
  enabled: boolean; origin: string; cookieName: string; cookiePath: string;
  refreshCookieName: string; refreshCookieOptions: CookieOptions;
}, service: Service | undefined, ready: () => Promise<unknown>) {
  const router = Router();
  if (!config.enabled) return router; // OFF does not call readiness, service or Google.
  if (!service) throw Error('GOOGLE_SERVICE_MISSING');
  let readiness: Promise<unknown> | undefined;
  router.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    if (req.header('origin') !== config.origin) return next(new AppError(403, 'GOOGLE_ORIGIN_REJECTED', 'Nguồn yêu cầu đăng nhập không hợp lệ.'));
    next();
  });
  router.use(rateLimit({ windowMs: 60000, limit: 10, standardHeaders: 'draft-8', legacyHeaders: false,
    message: { success: false, error: { code: 'GOOGLE_RATE_LIMIT', message: 'Bạn thao tác quá nhanh. Vui lòng chờ một phút.' } } }));
  router.use(async (_req, _res, next) => {
    try { readiness ??= ready(); await readiness; next(); }
    catch { readiness = undefined; next(new AppError(503, 'GOOGLE_NOT_READY', 'Đăng nhập Google chưa sẵn sàng. Vui lòng dùng mật khẩu.')); }
  });
  const cookie: CookieOptions = { httpOnly: true, sameSite: 'strict', secure: false, path: config.cookiePath, maxAge: 300000 };
  const context = (req: Request) => ({ origin: req.header('origin'), browserSecret: req.cookies?.[config.cookieName] as string | undefined,
    ipAddress: req.ip ?? null, userAgent: req.header('user-agent') });
  const idSchema = z.string().uuid();
  const loginSchema = z.object({ challengeId: idSchema, credential: z.string().min(1).max(8192) }).strict();
  const linkSchema = z.object({ challengeId: idSchema, password: z.string().min(1).max(128), consent: z.literal(true) }).strict();
  router.post('/challenge', async (req, res) => {
    z.object({}).strict().parse(req.body ?? {});
    const { browserSecret, ...data } = await service.challenge();
    res.cookie(config.cookieName, browserSecret, cookie).json({ success: true, data });
  });
  router.post('/login', async (req, res) => {
    const body = loginSchema.parse(req.body);
    const result = await service.login(body.challengeId, body.credential, context(req));
    if (result.kind === 'LINK_REQUIRED') { res.json({ success: true, data: result }); return; }
    res.clearCookie(config.cookieName, { ...cookie, maxAge: undefined });
    res.cookie(config.refreshCookieName, result.session.refreshToken, config.refreshCookieOptions)
      .json({ success: true, data: { kind: 'SESSION', accessToken: result.session.accessToken, user: result.session.user } });
  });
  router.post('/link', async (req, res) => {
    const body = linkSchema.parse(req.body);
    const session = await service.link(body.challengeId, body.password, body.consent, context(req));
    res.clearCookie(config.cookieName, { ...cookie, maxAge: undefined });
    res.cookie(config.refreshCookieName, session.refreshToken, config.refreshCookieOptions)
      .json({ success: true, data: { kind: 'SESSION', accessToken: session.accessToken, user: session.user } });
  });
  return router;
}
