import type { Prisma } from '../../generated/prisma/client.js';
import { hashUserAgent } from '../../shared/security/request-fingerprint.js';
import type { RecoveryContext, RecoveryUser } from './password-recovery.js';

export async function commitPasswordReset(
  tx: Prisma.TransactionClient, user: RecoveryUser, passwordHash: string,
  expiresAt: Date, context: RecoveryContext, now = new Date(),
): Promise<boolean> {
  if (now >= expiresAt) return false;
  const claimed = await tx.user.updateMany({
    where: { id: user.id, email: user.email, passwordHash: user.passwordHash, tokenVersion: user.tokenVersion, status: 'ACTIVE' },
    data: { passwordHash, passwordChangedAt: now, tokenVersion: { increment: 1 }, failedLoginAttempts: 0, lockedUntil: null },
  });
  if (claimed.count !== 1) return false;
  await tx.refreshToken.updateMany({ where: { userId: user.id, revokedAt: null }, data: { revokedAt: now, revokedReason: 'PASSWORD_RESET' } });
  await tx.securityAuditLog.create({ data: {
    userId: user.id, eventType: 'PASSWORD_CHANGED', success: true,
    ipAddress: context.ipAddress, userAgentHash: hashUserAgent(context.userAgent),
    metadata: { method: 'EMAIL_RECOVERY' },
  } });
  return true;
}
