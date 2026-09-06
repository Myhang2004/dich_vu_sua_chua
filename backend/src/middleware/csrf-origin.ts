import type { RequestHandler } from "express";

import { env } from "../config/env.js";
import { AppError } from "../shared/errors/app-error.js";

export const verifyCookieRequestOrigin: RequestHandler = (request, _response, next) => {
  const origin = request.header("origin");

  if (!origin && env.NODE_ENV !== "production") {
    next();
    return;
  }

  if (!origin || !env.CORS_ORIGINS.includes(origin)) {
    throw new AppError(403, "INVALID_REQUEST_ORIGIN", "Nguồn yêu cầu không hợp lệ");
  }

  next();
};
