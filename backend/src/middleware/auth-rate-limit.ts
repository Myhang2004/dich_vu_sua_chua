import { rateLimit } from "express-rate-limit";

import { env } from "../config/env.js";

export const authRateLimiter = rateLimit({
  windowMs: env.RATE_LIMIT_WINDOW_MS,
  limit: env.AUTH_RATE_LIMIT_MAX,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  message: {
    success: false,
    error: {
      code: "AUTH_RATE_LIMIT_EXCEEDED",
      message: "Không thể xử lý yêu cầu đăng nhập lúc này. Vui lòng thử lại sau.",
    },
  },
});

export const adminAuthRateLimiter = rateLimit({
  windowMs: env.RATE_LIMIT_WINDOW_MS,
  limit: Math.max(3, Math.floor(env.AUTH_RATE_LIMIT_MAX / 2)),
  standardHeaders: "draft-8",
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  message: {
    success: false,
    error: {
      code: "AUTH_RATE_LIMIT_EXCEEDED",
      message: "Không thể xử lý yêu cầu đăng nhập lúc này. Vui lòng thử lại sau.",
    },
  },
});
