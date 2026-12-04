import { Router } from "express";
import { googleAuthRouter } from './google-auth.runtime.js';
import { env } from '../../config/env.js';
import { otpRecovery } from './otp-recovery.service.js';
import { otpRecoveryEnabled } from './otp-test-policy.js';
import { verifyOtpSchema, resetOtpPasswordSchema } from './auth.schema.js';
import { clearRefreshTokenCookieOptions } from '../../config/auth-cookie.js';

import { authRateLimiter } from "../../middleware/auth-rate-limit.js";
import { recoveryRateLimiter, recoveryEmailRateLimiter } from './password-recovery.rate-limit.js';
import { authenticate } from "../../middleware/authenticate.js";
import { verifyCookieRequestOrigin } from "../../middleware/csrf-origin.js";
import { validateBody } from "../../middleware/validate-request.js";
import {
  loginController,
  logoutController,
  meController,
  refreshController,
  registerCustomerController,
  registerTechnicianController,
  forgotPasswordController,
  resetPasswordController,
} from "./auth.controller.js";
import { loginSchema, registerCustomerSchema, registerTechnicianSchema, forgotPasswordSchema, resetPasswordSchema } from "./auth.schema.js";

export const authRouter = Router();
authRouter.use('/google', googleAuthRouter);

if (otpRecoveryEnabled(env)) {
  authRouter.post('/otp/request', recoveryRateLimiter, validateBody(forgotPasswordSchema), (req, res) => {
    res.set('Cache-Control', 'no-store').status(202).json({ success: true, data: otpRecovery.request(req.body.email) });
  });
  authRouter.post('/otp/verify', recoveryRateLimiter, validateBody(verifyOtpSchema), async (req, res) => {
    res.set('Cache-Control', 'no-store').json({ success: true, data: await otpRecovery.verify(req.body.email, req.body.code) });
  });
  authRouter.post('/otp/reset', recoveryRateLimiter, validateBody(resetOtpPasswordSchema), async (req, res) => {
    await otpRecovery.reset(req.body.resetToken, req.body.password, { ipAddress: req.ip ?? null, userAgent: req.header('user-agent') });
    res.clearCookie(env.AUTH_COOKIE_NAME, clearRefreshTokenCookieOptions).set('Cache-Control', 'no-store').json({ success: true, data: { message: 'Đã đặt lại mật khẩu. Vui lòng đăng nhập lại.' } });
  });
} else {
  authRouter.post('/forgot-password', recoveryRateLimiter, validateBody(forgotPasswordSchema), recoveryEmailRateLimiter, forgotPasswordController);
  authRouter.post('/reset-password', recoveryRateLimiter, validateBody(resetPasswordSchema), resetPasswordController);
}

authRouter.post("/register", authRateLimiter, validateBody(registerCustomerSchema), registerCustomerController);
authRouter.post("/register/technician", authRateLimiter, validateBody(registerTechnicianSchema), registerTechnicianController);
authRouter.post("/login", authRateLimiter, validateBody(loginSchema), loginController);
authRouter.post("/refresh", authRateLimiter, verifyCookieRequestOrigin, refreshController);
authRouter.post("/logout", authRateLimiter, verifyCookieRequestOrigin, logoutController);
authRouter.get("/me", authenticate, meController);
