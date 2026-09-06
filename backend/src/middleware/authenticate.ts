import type { RequestHandler } from "express";

import { prisma } from "../config/database.js";
import { AppError } from "../shared/errors/app-error.js";
import { verifyAccessToken, type AuthRole } from "../shared/security/token.js";

export const authenticate: RequestHandler = async (request, _response, next) => {
  const authorization = request.header("authorization");

  if (!authorization?.startsWith("Bearer ")) {
    throw new AppError(401, "UNAUTHENTICATED", "Yêu cầu xác thực");
  }

  const payload = verifyAccessToken(authorization.slice(7));
  const user = await prisma.user.findUnique({
    where: { id: BigInt(payload.sub) },
    select: { id: true, role: true, status: true, tokenVersion: true, lockedUntil: true },
  });

  if (
    !user ||
    user.status !== "ACTIVE" ||
    user.tokenVersion !== payload.tokenVersion ||
    user.role !== payload.role ||
    (user.lockedUntil !== null && user.lockedUntil > new Date())
  ) {
    throw new AppError(401, "UNAUTHENTICATED", "Phiên đăng nhập không hợp lệ");
  }

  request.auth = {
    userId: user.id.toString(),
    role: user.role as AuthRole,
    tokenVersion: user.tokenVersion,
    jti: payload.jti,
  };

  next();
};

export function requireRole(...roles: AuthRole[]): RequestHandler {
  return (request, _response, next) => {
    if (!request.auth) {
      throw new AppError(401, "UNAUTHENTICATED", "Yêu cầu xác thực");
    }

    if (!roles.includes(request.auth.role)) {
      throw new AppError(403, "FORBIDDEN", "Bạn không có quyền thực hiện thao tác này");
    }

    next();
  };
}
