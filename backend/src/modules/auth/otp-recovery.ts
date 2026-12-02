import { createHmac, randomInt, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { AppError } from '../../shared/errors/app-error.js';
import type { RecoveryContext, RecoveryUser } from './password-recovery.js';

export const OTP_MESSAGE = 'Nếu email thuộc tài khoản đang hoạt động, FixLink sẽ gửi mã xác minh. Vui lòng kiểm tra hộp thư và thư rác.';
export interface OtpChallenge {
  id: string; userId: bigint; credentialVersion: number; emailFingerprint: string;
  otpDigest: string; otpExpiresAt: Date; lastSentAt: Date; attemptWindowStartedAt: Date;
  failedAttempts: number; lockedUntil: Date | null; verifiedAt: Date | null;
  resetGrantDigest: string | null; resetGrantExpiresAt: Date | null; consumedAt: Date | null;
}
export interface OtpSession {
  user: RecoveryUser | null; challenge: OtpChallenge | null;
  save(challenge: OtpChallenge): Promise<void>;
  commitPassword(user: RecoveryUser, hash: string, expires: Date, context: RecoveryContext): Promise<boolean>;
}
export interface OtpStore {
  withAccount<T>(key: { email: string } | { id: bigint }, operation: (session: OtpSession) => Promise<T>): Promise<T>;
  findGrantOwner(digest: string): Promise<bigint | null>;
}
export function createOtpRecovery(deps: {
  store: OtpStore; secret: string; emailConfigured(): boolean;
  sendOtp(user: RecoveryUser, code: string): Promise<void>;
  sendChanged(user: RecoveryUser): Promise<void>; hashPassword(password: string): Promise<string>;
  reportFailure(code: string): void; clock?: () => number;
}) {
  const clock = deps.clock ?? Date.now;
  const digest = (...parts: unknown[]) => createHmac('sha256', deps.secret).update(JSON.stringify(['fixlink:otp:v1', ...parts])).digest('hex');
  const accountFingerprint = (user: RecoveryUser) => digest('account', user.email, user.passwordHash, user.tokenVersion);
  const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
  const validAccount = (session: OtpSession) => {
    const { user, challenge } = session;
    return user && challenge && user.status === 'ACTIVE' && user.tokenVersion === challenge.credentialVersion && same(accountFingerprint(user), challenge.emailFingerprint);
  };
  const invalidOtp = () => new AppError(400, 'INVALID_OTP', 'Mã xác minh không hợp lệ, đã hết hạn hoặc đã được sử dụng. Nếu đã nhập sai 5 lần, vui lòng chờ 15 phút rồi yêu cầu mã mới.');
  const invalidGrant = () => new AppError(400, 'INVALID_RESET_GRANT', 'Quyền đặt lại mật khẩu đã hết hạn hoặc đã sử dụng. Vui lòng xác minh OTP lại.');
  const pending = new Set<Promise<void>>();
  function background(fn: () => Promise<void>, errorCode: string) {
    const task = fn().catch(() => { deps.reportFailure(errorCode); });
    pending.add(task); void task.finally(() => pending.delete(task));
  }
  return {
    request(email: string) {
      if (!deps.emailConfigured()) throw new AppError(503, 'RECOVERY_EMAIL_UNAVAILABLE', 'Chức năng gửi email đang tạm ngừng. Vui lòng thử lại sau.');
      if (pending.size >= 10) throw new AppError(503, 'RECOVERY_BUSY', 'Hệ thống đang bận. Vui lòng thử lại sau.');
      background(async () => {
        const delivery = await deps.store.withAccount({ email }, async session => {
          const { user, challenge: old } = session, now = new Date(clock());
          if (!user || user.status !== 'ACTIVE') return null;
          if (old && (old.lastSentAt.getTime() + 60_000 > now.getTime() || (old.lockedUntil && old.lockedUntil > now))) return null;
          const keepAttempts = old && !old.consumedAt && old.attemptWindowStartedAt.getTime() + 900_000 > now.getTime();
          let code: string;
          do { code = randomInt(0, 1_000_000).toString().padStart(6, '0'); }
          while (old && same(digest('code', old.id, code), old.otpDigest));
          const id = randomUUID();
          await session.save({ id, userId: user.id, credentialVersion: user.tokenVersion, emailFingerprint: accountFingerprint(user),
            otpDigest: digest('code', id, code), otpExpiresAt: new Date(now.getTime() + 300_000), lastSentAt: now,
            attemptWindowStartedAt: keepAttempts ? old.attemptWindowStartedAt : now, failedAttempts: keepAttempts ? old.failedAttempts : 0,
            lockedUntil: null, verifiedAt: null, resetGrantDigest: null, resetGrantExpiresAt: null, consumedAt: null });
          return { user, code };
        });
        if (delivery) await deps.sendOtp(delivery.user, delivery.code);
      }, 'OTP_DELIVERY_FAILED');
      return { message: OTP_MESSAGE, resendAfterSeconds: 60 };
    },
    async verify(email: string, code: string) {
      if (!/^\d{6}$/.test(code)) throw invalidOtp();
      const result = await deps.store.withAccount({ email }, async session => {
        const { challenge: row } = session, now = new Date(clock());
        if (!validAccount(session) || !row || row.consumedAt || row.verifiedAt || row.otpExpiresAt <= now || row.failedAttempts >= 5 || (row.lockedUntil && row.lockedUntil > now)) return null;
        if (!same(digest('code', row.id, code), row.otpDigest)) {
          const failures = row.failedAttempts + 1;
          await session.save({ ...row, failedAttempts: failures, lockedUntil: failures >= 5 ? new Date(now.getTime() + 900_000) : null });
          return null; // Return, rather than throw, so the failed attempt commits.
        }
        const resetToken = randomBytes(32).toString('base64url');
        await session.save({ ...row, verifiedAt: now, resetGrantDigest: digest('grant', resetToken), resetGrantExpiresAt: new Date(now.getTime() + 300_000) });
        return { resetToken, expiresInSeconds: 300 };
      });
      if (!result) throw invalidOtp();
      return result;
    },
    async reset(resetToken: string, password: string, context: RecoveryContext) {
      if (!/^[A-Za-z0-9_-]{43}$/.test(resetToken)) throw invalidGrant();
      const grantDigest = digest('grant', resetToken);
      const id = await deps.store.findGrantOwner(grantDigest);
      if (!id) throw invalidGrant();
      const hash = await deps.hashPassword(password);
      const user = await deps.store.withAccount({ id }, async session => {
        const { challenge: row, user } = session, now = new Date(clock());
        if (!validAccount(session) || !user || !row?.verifiedAt || row.consumedAt || !row.resetGrantDigest || !row.resetGrantExpiresAt || row.resetGrantExpiresAt <= now || !same(row.resetGrantDigest, grantDigest)) return null;
        if (!await session.commitPassword(user, hash, row.resetGrantExpiresAt, context)) return null;
        await session.save({ ...row, consumedAt: now, resetGrantDigest: null, resetGrantExpiresAt: null });
        return user;
      });
      if (!user) throw invalidGrant();
      background(() => deps.sendChanged(user), 'PASSWORD_CHANGED_EMAIL_FAILED');
    },
    async whenIdle() { await Promise.all([...pending]); },
  };
}
