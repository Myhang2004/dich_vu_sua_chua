import { createHash, randomUUID } from "node:crypto";

import jwt, { type JwtPayload, type SignOptions } from "jsonwebtoken";

import { env } from "../../config/env.js";
import { AppError } from "../errors/app-error.js";

export type AuthRole = "CUSTOMER" | "TECHNICIAN" | "ADMIN";
export type TokenType = "access" | "refresh";

export interface AuthTokenPayload {
  sub: string;
  jti: string;
  role: AuthRole;
  tokenVersion: number;
  type: TokenType;
}

interface CreateTokenInput {
  userId: string;
  role: AuthRole;
  tokenVersion: number;
}

function signToken(
  input: CreateTokenInput,
  type: TokenType,
  secret: string,
  expiresIn: SignOptions["expiresIn"],
): string {
  return jwt.sign(
    {
      role: input.role,
      tokenVersion: input.tokenVersion,
      type,
    },
    secret,
    {
      algorithm: "HS256",
      audience: env.JWT_AUDIENCE,
      issuer: env.JWT_ISSUER,
      subject: input.userId,
      jwtid: randomUUID(),
      expiresIn,
    },
  );
}

export function createAccessToken(input: CreateTokenInput): string {
  const expiresIn =
    input.role === "ADMIN"
      ? env.JWT_ADMIN_ACCESS_EXPIRES_IN
      : env.JWT_ACCESS_EXPIRES_IN;

  return signToken(
    input,
    "access",
    env.JWT_ACCESS_SECRET,
    expiresIn as SignOptions["expiresIn"],
  );
}

export function createRefreshToken(input: CreateTokenInput): string {
  return signToken(
    input,
    "refresh",
    env.JWT_REFRESH_SECRET,
    env.JWT_REFRESH_EXPIRES_IN as SignOptions["expiresIn"],
  );
}

function verifyToken(
  token: string,
  expectedType: TokenType,
  secret: string,
): AuthTokenPayload {
  let decoded: string | JwtPayload;

  try {
    decoded = jwt.verify(token, secret, {
      algorithms: ["HS256"],
      audience: env.JWT_AUDIENCE,
      issuer: env.JWT_ISSUER,
    });
  } catch {
    throw new AppError(401, "INVALID_TOKEN", "Phiên đăng nhập không hợp lệ");
  }

  if (
    typeof decoded === "string" ||
    typeof decoded.sub !== "string" ||
    typeof decoded.jti !== "string" ||
    !["CUSTOMER", "TECHNICIAN", "ADMIN"].includes(String(decoded.role)) ||
    typeof decoded.tokenVersion !== "number" ||
    decoded.type !== expectedType
  ) {
    throw new AppError(401, "INVALID_TOKEN", "Phiên đăng nhập không hợp lệ");
  }

  return {
    sub: decoded.sub,
    jti: decoded.jti,
    role: decoded.role as AuthRole,
    tokenVersion: decoded.tokenVersion,
    type: decoded.type,
  };
}

export function verifyAccessToken(token: string): AuthTokenPayload {
  return verifyToken(token, "access", env.JWT_ACCESS_SECRET);
}

export function verifyRefreshToken(token: string): AuthTokenPayload {
  return verifyToken(token, "refresh", env.JWT_REFRESH_SECRET);
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

export function getTokenExpiration(token: string): Date {
  const decoded = jwt.decode(token);

  if (typeof decoded === "string" || typeof decoded?.exp !== "number") {
    throw new AppError(401, "INVALID_TOKEN", "Phiên đăng nhập không hợp lệ");
  }

  return new Date(decoded.exp * 1000);
}
