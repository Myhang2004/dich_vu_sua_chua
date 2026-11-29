import type { RequestHandler } from "express";

import {
  clearRefreshTokenCookieOptions,
  refreshTokenCookieOptions,
} from "../../config/auth-cookie.js";
import { env } from "../../config/env.js";
import { AppError } from "../../shared/errors/app-error.js";
import type { LoginInput, RegisterCustomerInput, RegisterTechnicianInput } from "./auth.schema.js";
import {
  login,
  logout,
  refreshSession,
  registerCustomer,
  registerTechnician,
} from "./auth.service.js";

function requestContext(request: Parameters<RequestHandler>[0]) {
  return {
    ipAddress: request.ip ?? null,
    userAgent: request.header("user-agent"),
  };
}

function publicSession(session: Awaited<ReturnType<typeof login>>) {
  return { accessToken: session.accessToken, user: session.user };
}

export const registerCustomerController: RequestHandler = async (request, response) => {
  const session = await registerCustomer(request.body as RegisterCustomerInput, requestContext(request));
  response.cookie(env.AUTH_COOKIE_NAME, session.refreshToken, refreshTokenCookieOptions);
  response.status(201).json({ success: true, data: publicSession(session) });
};

export const registerTechnicianController: RequestHandler = async (request, response) => {
  const session = await registerTechnician(request.body as RegisterTechnicianInput, requestContext(request));
  response.cookie(env.AUTH_COOKIE_NAME, session.refreshToken, refreshTokenCookieOptions);
  response.status(201).json({ success: true, data: publicSession(session) });
};

export const loginController: RequestHandler = async (request, response) => {
  const session = await login(request.body as LoginInput, requestContext(request));
  response.cookie(env.AUTH_COOKIE_NAME, session.refreshToken, refreshTokenCookieOptions);
  response.status(200).json({ success: true, data: publicSession(session) });
};

export const refreshController: RequestHandler = async (request, response) => {
  const rawToken = request.cookies?.[env.AUTH_COOKIE_NAME] as string | undefined;
  if (!rawToken) {
    throw new AppError(401, "INVALID_REFRESH_TOKEN", "Phiên đăng nhập không hợp lệ");
  }

  const session = await refreshSession(rawToken, requestContext(request));
  response.cookie(env.AUTH_COOKIE_NAME, session.refreshToken, refreshTokenCookieOptions);
  response.status(200).json({ success: true, data: publicSession(session) });
};

export const logoutController: RequestHandler = async (request, response) => {
  const rawToken = request.cookies?.[env.AUTH_COOKIE_NAME] as string | undefined;
  await logout(rawToken, requestContext(request));
  response.clearCookie(env.AUTH_COOKIE_NAME, clearRefreshTokenCookieOptions);
  response.status(204).end();
};

export const meController: RequestHandler = (request, response) => {
  response.status(200).json({ success: true, data: { user: request.auth } });
};
