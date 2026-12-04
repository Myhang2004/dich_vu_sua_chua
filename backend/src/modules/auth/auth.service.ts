import { randomUUID } from "node:crypto";

import { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../../config/database.js";
import { env } from "../../config/env.js";
import { AppError } from "../../shared/errors/app-error.js";
import { hashPassword, verifyPassword } from "../../shared/security/password.js";
import { hashUserAgent } from "../../shared/security/request-fingerprint.js";
import {
  createAccessToken,
  createRefreshToken,
  getTokenExpiration,
  hashToken,
  verifyRefreshToken,
} from "../../shared/security/token.js";
import type { LoginInput, RegisterCustomerInput, RegisterTechnicianInput } from "./auth.schema.js";

interface RequestContext {
  ipAddress: string | null;
  userAgent: string | undefined;
}

interface SessionResult {
  accessToken: string;
  refreshToken: string;
  user: { id: string; fullName: string; email: string; phone: string | null; role: string };
}

function genericLoginError(): AppError {
  return new AppError(401, "INVALID_CREDENTIALS", "Email hoặc mật khẩu không chính xác");
}

async function runSerializable<T>(
  operation: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  const maximumAttempts = 3;

  for (let attempt = 1; attempt <= maximumAttempts; attempt += 1) {
    try {
      return await prisma.$transaction(operation, {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
        maxWait: 10_000,
        timeout: 15_000,
      });
    } catch (error) {
      const retryable =
        error instanceof Prisma.PrismaClientKnownRequestError &&
        ["P2028", "P2034"].includes(error.code);

      if (!retryable || attempt === maximumAttempts) {
        throw error;
      }
    }
  }

  throw new Error("Unreachable transaction state");
}
export async function createSession(
  tx: Prisma.TransactionClient,
  user: { id: bigint; fullName: string; email: string; phone: string | null; role: "CUSTOMER" | "TECHNICIAN" | "ADMIN"; tokenVersion: number },
  context: RequestContext,
  tokenFamily: string = randomUUID(),
): Promise<SessionResult> {
  const tokenInput = { userId: user.id.toString(), role: user.role, tokenVersion: user.tokenVersion };
  const accessToken = createAccessToken(tokenInput);
  const refreshToken = createRefreshToken(tokenInput);

  await tx.refreshToken.create({
    data: {
      userId: user.id,
      tokenHash: hashToken(refreshToken),
      tokenFamily,
      expiresAt: getTokenExpiration(refreshToken),
      createdByIp: context.ipAddress,
      userAgentHash: hashUserAgent(context.userAgent),
    },
  });

  return {
    accessToken,
    refreshToken,
    user: { id: user.id.toString(), fullName: user.fullName, email: user.email, phone: user.phone, role: user.role },
  };
}

export async function registerCustomer(
  input: RegisterCustomerInput,
  context: RequestContext,
): Promise<SessionResult> {
  const passwordHash = await hashPassword(input.password);

  try {
    return await runSerializable(async (tx) => {
      const user = await tx.user.create({
        data: {
          fullName: input.fullName,
          email: input.email,
          phone: input.phone,
          passwordHash,
          role: "CUSTOMER",
          passwordChangedAt: new Date(),
        },
        select: { id: true, fullName: true, email: true, phone: true, role: true, tokenVersion: true },
      });

      await tx.securityAuditLog.create({
        data: {
          userId: user.id,
          eventType: "REGISTER",
          success: true,
          ipAddress: context.ipAddress,
          userAgentHash: hashUserAgent(context.userAgent),
        },
      });

      return createSession(tx, user, context);
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw new AppError(409, "ACCOUNT_ALREADY_EXISTS", "Không thể tạo tài khoản với thông tin đã cung cấp");
    }
    throw error;
  }
}

export async function registerTechnician(input: RegisterTechnicianInput, context: RequestContext): Promise<SessionResult> {
  const passwordHash = await hashPassword(input.password);
  const startTime = new Date(`1970-01-01T${input.workStartTime}:00.000Z`);
  const endTime = new Date(`1970-01-01T${input.workEndTime}:00.000Z`);
  try {
    return await runSerializable(async (tx) => {
      const skills = await tx.skill.findMany({ where: { id: { in: input.skillIds.map(BigInt) }, isActive: true }, select: { id: true } });
      if (skills.length !== input.skillIds.length) throw new AppError(422, "INVALID_SKILL", "Có kỹ năng không tồn tại hoặc đã ngừng hoạt động");
      const user = await tx.user.create({
        data: { fullName: input.fullName, email: input.email, phone: input.phone, passwordHash, role: "TECHNICIAN", passwordChangedAt: new Date() },
        select: { id: true, fullName: true, email: true, phone: true, role: true, tokenVersion: true },
      });
      const profile = await tx.technicianProfile.create({ data: { userId: user.id, bio: input.bio, experienceYears: input.experienceYears, serviceRadiusKm: input.serviceRadiusKm, baseLatitude: input.baseLatitude, baseLongitude: input.baseLongitude, baseAddressLine: input.baseAddressLine, baseWard: input.baseWard, baseDistrict: input.baseDistrict, baseCity: input.baseCity, approvalStatus: "PENDING", workingStatus: "OFFLINE" } });
      await tx.technicianSkill.createMany({ data: skills.map(skill => ({ technicianId: profile.id, skillId: skill.id, proficiencyLevel: "INTERMEDIATE", experienceYears: input.experienceYears, isVerified: false })) });
      await tx.technicianSchedule.createMany({ data: input.workingDays.map(dayOfWeek => ({ technicianId: profile.id, dayOfWeek, startTime, endTime })) });
      await tx.securityAuditLog.create({ data: { userId: user.id, eventType: "REGISTER", success: true, ipAddress: context.ipAddress, userAgentHash: hashUserAgent(context.userAgent), metadata: { accountType: "TECHNICIAN" } } });
      return createSession(tx, user, context);
    });
  } catch (error) {
    if (error instanceof AppError) throw error;
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") throw new AppError(409, "ACCOUNT_ALREADY_EXISTS", "Không thể tạo tài khoản với thông tin đã cung cấp");
    throw error;
  }
}

export async function login(input: LoginInput, context: RequestContext): Promise<SessionResult> {
  const user = await prisma.user.findUnique({ where: { email: input.email } });

  if (!user) {
    await hashPassword(input.password);
    await prisma.securityAuditLog.create({
      data: { eventType: "LOGIN_FAILURE", success: false, ipAddress: context.ipAddress, userAgentHash: hashUserAgent(context.userAgent) },
    });
    throw genericLoginError();
  }

  if (user.lockedUntil && user.lockedUntil > new Date()) {
    await prisma.securityAuditLog.create({
      data: { userId: user.id, eventType: "LOGIN_FAILURE", success: false, ipAddress: context.ipAddress, userAgentHash: hashUserAgent(context.userAgent) },
    });
    throw genericLoginError();
  }

  const passwordValid = await verifyPassword(input.password, user.passwordHash);

  if (!passwordValid || user.status !== "ACTIVE") {
    await runSerializable(async (tx) => {
      const current = await tx.user.findUniqueOrThrow({ where: { id: user.id }, select: { failedLoginAttempts: true } });
      const attempts = current.failedLoginAttempts + 1;
      const shouldLock = attempts >= env.ACCOUNT_LOCK_MAX_ATTEMPTS;
      await tx.user.update({
        where: { id: user.id },
        data: {
          failedLoginAttempts: shouldLock ? 0 : { increment: 1 },
          lockedUntil: shouldLock ? new Date(Date.now() + env.ACCOUNT_LOCK_MINUTES * 60_000) : undefined,
        },
      });
      await tx.securityAuditLog.create({
        data: { userId: user.id, eventType: shouldLock ? "ACCOUNT_LOCKED" : "LOGIN_FAILURE", success: false, ipAddress: context.ipAddress, userAgentHash: hashUserAgent(context.userAgent) },
      });
    });
    throw genericLoginError();
  }

  return runSerializable(async (tx) => {
    // A password reset may finish while bcrypt is verifying the old password.
    // Do not issue a fresh session from that stale verification.
    const claimed = await tx.user.updateMany({
      where: { id: user.id, status: 'ACTIVE', passwordHash: user.passwordHash, tokenVersion: user.tokenVersion },
      data: { failedLoginAttempts: 0, lockedUntil: null, lastLoginAt: new Date(), lastLoginIp: context.ipAddress },
    });
    if (claimed.count !== 1) throw genericLoginError();
    const updated = await tx.user.findUniqueOrThrow({
      where: { id: user.id },
      select: { id: true, fullName: true, email: true, phone: true, role: true, tokenVersion: true },
    });
    await tx.securityAuditLog.create({
      data: { userId: user.id, eventType: "LOGIN_SUCCESS", success: true, ipAddress: context.ipAddress, userAgentHash: hashUserAgent(context.userAgent) },
    });
    return createSession(tx, updated, context);
  });
}

export async function refreshSession(rawToken: string, context: RequestContext): Promise<SessionResult> {
  const payload = verifyRefreshToken(rawToken);
  const tokenHash = hashToken(rawToken);

  const outcome = await runSerializable(async (tx) => {
    const record = await tx.refreshToken.findUnique({
      where: { tokenHash },
      include: { user: true },
    });

    if (!record) return { kind: "invalid" as const };

    if (record.revokedAt) {
      await tx.refreshToken.updateMany({ where: { tokenFamily: record.tokenFamily, revokedAt: null }, data: { revokedAt: new Date(), revokedReason: "TOKEN_REUSE" } });
      await tx.user.update({ where: { id: record.userId }, data: { tokenVersion: { increment: 1 } } });
      await tx.securityAuditLog.create({ data: { userId: record.userId, eventType: "TOKEN_REUSE_DETECTED", success: false, ipAddress: context.ipAddress, userAgentHash: hashUserAgent(context.userAgent) } });
      return { kind: "reuse" as const };
    }

    if (record.expiresAt <= new Date() || record.user.status !== "ACTIVE" || record.user.tokenVersion !== payload.tokenVersion || record.user.id.toString() !== payload.sub) {
      await tx.refreshToken.updateMany({ where: { id: record.id, revokedAt: null }, data: { revokedAt: new Date(), revokedReason: "INVALID_SESSION" } });
      return { kind: "invalid" as const };
    }

    const claimed = await tx.refreshToken.updateMany({
      where: { id: record.id, revokedAt: null },
      data: { revokedAt: new Date(), revokedReason: "ROTATED", lastUsedAt: new Date() },
    });

    if (claimed.count !== 1) return { kind: "race" as const, family: record.tokenFamily, userId: record.userId };

    const session = await createSession(tx, record.user, context, record.tokenFamily);
    await tx.securityAuditLog.create({ data: { userId: record.userId, eventType: "TOKEN_REFRESHED", success: true, ipAddress: context.ipAddress, userAgentHash: hashUserAgent(context.userAgent) } });
    return { kind: "success" as const, session };
  });

  if (outcome.kind === "race") {
    await prisma.$transaction([
      prisma.refreshToken.updateMany({ where: { tokenFamily: outcome.family, revokedAt: null }, data: { revokedAt: new Date(), revokedReason: "CONCURRENT_REUSE" } }),
      prisma.user.update({ where: { id: outcome.userId }, data: { tokenVersion: { increment: 1 } } }),
      prisma.securityAuditLog.create({ data: { userId: outcome.userId, eventType: "TOKEN_REUSE_DETECTED", success: false, ipAddress: context.ipAddress, userAgentHash: hashUserAgent(context.userAgent) } }),
    ]);
  }

  if (outcome.kind !== "success") {
    throw new AppError(401, "INVALID_REFRESH_TOKEN", "Phiên đăng nhập không hợp lệ");
  }

  return outcome.session;
}

export async function logout(rawToken: string | undefined, context: RequestContext): Promise<void> {
  if (!rawToken) return;
  const record = await prisma.refreshToken.findUnique({ where: { tokenHash: hashToken(rawToken) } });
  if (!record || record.revokedAt) return;
  await prisma.$transaction([
    prisma.refreshToken.update({ where: { id: record.id }, data: { revokedAt: new Date(), revokedReason: "LOGOUT" } }),
    prisma.securityAuditLog.create({ data: { userId: record.userId, eventType: "LOGOUT", success: true, ipAddress: context.ipAddress, userAgentHash: hashUserAgent(context.userAgent) } }),
  ]);
}
