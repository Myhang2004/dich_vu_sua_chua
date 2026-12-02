import type { PrismaClient, Prisma } from '../../generated/prisma/client.js';
import type { OtpChallenge, OtpStore } from './otp-recovery.js';
import { commitPasswordReset } from './password-recovery.store.js';

const columns = `id,user_id AS userId,credential_version AS credentialVersion,email_fingerprint AS emailFingerprint,otp_digest AS otpDigest,otp_expires_at AS otpExpiresAt,last_sent_at AS lastSentAt,attempt_window_started_at AS attemptWindowStartedAt,failed_attempts AS failedAttempts,locked_until AS lockedUntil,verified_at AS verifiedAt,reset_grant_digest AS resetGrantDigest,reset_grant_expires_at AS resetGrantExpiresAt,consumed_at AS consumedAt`;
type RawOtpChallenge = Omit<OtpChallenge, 'credentialVersion' | 'failedAttempts'> & { credentialVersion: number | bigint; failedAttempts: number | bigint };
export function normalizeOtpChallenge(row: RawOtpChallenge): OtpChallenge {
  // adapter-mariadb maps UNSIGNED LONG to Int64 for raw queries, whereas
  // generated Prisma Int fields are numbers. TypeScript query generics do NOT cast.
  const credentialVersion = Number(row.credentialVersion), failedAttempts = Number(row.failedAttempts);
  if (!Number.isSafeInteger(credentialVersion) || credentialVersion < 0 || credentialVersion > 4294967295 || !Number.isInteger(failedAttempts) || failedAttempts < 0 || failedAttempts > 5) throw Error('OTP_INVALID_INTEGER_STATE');
  return { ...row, credentialVersion, failedAttempts };
}
export function createPrismaOtpStore(db: PrismaClient, clock: () => number = Date.now): OtpStore {
  return {
    findGrantOwner: async digest => {
      const rows = await db.$queryRaw<Array<{ userId: bigint }>>`SELECT user_id AS userId FROM password_reset_challenges WHERE reset_grant_digest=${digest} AND consumed_at IS NULL`;
      return rows[0]?.userId ?? null;
    },
    withAccount: (key, operation) => db.$transaction(async (tx: Prisma.TransactionClient) => {
      // Every operation locks users FIRST, including initial requests where no
      // challenge row exists yet. All writers therefore share the same lock.
      const ids = 'email' in key
        ? await tx.$queryRaw<Array<{ id: bigint }>>`SELECT id FROM users WHERE email=${key.email} FOR UPDATE`
        : await tx.$queryRaw<Array<{ id: bigint }>>`SELECT id FROM users WHERE id=${key.id} FOR UPDATE`;
      const id = ids[0]?.id;
      const user = id ? await tx.user.findUnique({ where: { id }, select: { id: true, email: true, fullName: true, passwordHash: true, tokenVersion: true, status: true } }) : null;
      const rows = id ? await tx.$queryRawUnsafe<RawOtpChallenge[]>(`SELECT ${columns} FROM password_reset_challenges WHERE user_id=? FOR UPDATE`, id) : [];
      return operation({ user, challenge: rows[0] ? normalizeOtpChallenge(rows[0]) : null,
        commitPassword: (expected, hash, expires, context) => commitPasswordReset(tx, expected, hash, expires, context, new Date(clock())),
        save: async r => {
          if (!id || r.userId !== id) throw new Error('OTP_ACCOUNT_MISMATCH');
          await tx.$executeRaw`INSERT INTO password_reset_challenges
            (id,user_id,credential_version,email_fingerprint,otp_digest,otp_expires_at,last_sent_at,attempt_window_started_at,failed_attempts,locked_until,verified_at,reset_grant_digest,reset_grant_expires_at,consumed_at)
            VALUES (${r.id},${r.userId},${r.credentialVersion},${r.emailFingerprint},${r.otpDigest},${r.otpExpiresAt},${r.lastSentAt},${r.attemptWindowStartedAt},${r.failedAttempts},${r.lockedUntil},${r.verifiedAt},${r.resetGrantDigest},${r.resetGrantExpiresAt},${r.consumedAt})
            ON DUPLICATE KEY UPDATE id=VALUES(id),credential_version=VALUES(credential_version),email_fingerprint=VALUES(email_fingerprint),otp_digest=VALUES(otp_digest),otp_expires_at=VALUES(otp_expires_at),last_sent_at=VALUES(last_sent_at),attempt_window_started_at=VALUES(attempt_window_started_at),failed_attempts=VALUES(failed_attempts),locked_until=VALUES(locked_until),verified_at=VALUES(verified_at),reset_grant_digest=VALUES(reset_grant_digest),reset_grant_expires_at=VALUES(reset_grant_expires_at),consumed_at=VALUES(consumed_at),updated_at=CURRENT_TIMESTAMP(3)`;
        },
      });
    }, { isolationLevel: 'ReadCommitted', maxWait: 5000, timeout: 10000 }),
  };
}
