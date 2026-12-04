import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { AppError } from '../../shared/errors/app-error.js';

// Foundation only: no database, environment loading, routes or external calls.
export type GoogleTestConfig = {
  enabled: boolean; clientId: string; nodeEnv: string; host: string; port: number;
  databaseUrl: string; frontendOrigin: string; mainEnabled?: boolean;
};
export function assertGoogleTestConfig(config: GoogleTestConfig): void {
  if (!config.enabled) return;
  let valid = false;
  try {
    const db = new URL(config.databaseUrl);
    const target = config.mainEnabled === true
      ? config.nodeEnv === 'development' && config.port === 3000 && db.port === '3306' &&
        db.pathname === '/dich_vu_sua_chua' &&
        ['http://localhost:5173', 'http://127.0.0.1:5173'].includes(config.frontendOrigin)
      : config.nodeEnv === 'test' && config.port === 3001 && db.port === '3308' &&
        db.pathname === '/fixlink_payment_test' &&
        ['http://localhost:5174', 'http://127.0.0.1:5174'].includes(config.frontendOrigin);
    valid = target && config.host === '127.0.0.1' && db.protocol === 'mysql:' &&
      db.hostname === '127.0.0.1' && !db.search && !db.hash &&
      /^\d+-[a-z0-9]+\.apps\.googleusercontent\.com$/.test(config.clientId);
  } catch { /* Invalid URL is rejected without exposing credentials. */ }
  if (!valid) throw new Error('GOOGLE_TEST_CONFIGURATION_REJECTED');
}

export const GOOGLE_CHALLENGE_TTL_MS = 5 * 60_000;
export function googleSecretDigest(purpose: 'browser' | 'nonce', value: string): string {
  return createHash('sha256').update(`fixlink:google:v1:${purpose}:`).update(value).digest('hex');
}
export function createGoogleChallenge(now = new Date()) {
  const browserSecret = randomBytes(32).toString('base64url');
  const nonce = randomBytes(32).toString('base64url');
  return {
    browserSecret, nonce,
    // Only these digests and timestamps should be persisted. Never persist a Google ID token.
    browserDigest: googleSecretDigest('browser', browserSecret),
    nonceDigest: googleSecretDigest('nonce', nonce),
    createdAt: now, expiresAt: new Date(now.getTime() + GOOGLE_CHALLENGE_TTL_MS),
  };
}
function equalDigest(actual: string, expected: string): boolean {
  return /^[a-f0-9]{64}$/.test(expected) && timingSafeEqual(Buffer.from(actual, 'hex'), Buffer.from(expected, 'hex'));
}
const invalid = () => new AppError(401, 'INVALID_GOOGLE_CREDENTIAL', 'Không thể xác minh đăng nhập Google. Vui lòng thử lại.');
export function assertGoogleBrowserChallenge(input: {
  origin: string | undefined; expectedOrigin: string; browserSecret: string | undefined;
  browserDigest: string; expiresAt: Date; consumedAt: Date | null; now?: Date;
}): void {
  if (!['http://localhost:5174', 'http://127.0.0.1:5174', 'http://localhost:5173', 'http://127.0.0.1:5173'].includes(input.expectedOrigin) ||
      input.origin !== input.expectedOrigin || !input.browserSecret ||
      !/^[A-Za-z0-9_-]{43}$/.test(input.browserSecret) || input.consumedAt ||
      !Number.isFinite(input.expiresAt.getTime()) || input.expiresAt <= (input.now ?? new Date()) ||
      !equalDigest(googleSecretDigest('browser', input.browserSecret), input.browserDigest)) throw invalid();
  // The future persistence adapter MUST recheck and consume this in the session transaction.
}

const claimsSchema = z.object({
  iss: z.enum(['accounts.google.com', 'https://accounts.google.com']),
  aud: z.string(), azp: z.string().optional(),
  sub: z.string().min(1).max(255).regex(/^[\x21-\x7e]+$/),
  email: z.string().max(254).email(), email_verified: z.literal(true),
  exp: z.number().int().positive(), iat: z.number().int().positive(),
  nonce: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
  hd: z.string().min(1).max(253).optional(), name: z.string().max(500).optional(),
});
export type GoogleIdentity = { subject: string; email: string; fullName: string; authoritativeEmail: boolean };

/** Input MUST come from a cryptographically verified token (Google verifyIdToken).
 * This checks additional application policy; it does NOT verify a JWT signature.
 * Never pass a decoded frontend payload directly to this function.
 */
export function validateVerifiedGoogleClaims(payload: unknown, input: {
  clientId: string; nonceDigest: string; now?: Date;
}): GoogleIdentity {
  const result = claimsSchema.safeParse(payload);
  if (!result.success) throw invalid();
  const claims = result.data, seconds = Math.floor((input.now ?? new Date()).getTime() / 1000);
  if (claims.aud !== input.clientId || (claims.azp !== undefined && claims.azp !== input.clientId) ||
      claims.exp <= seconds || claims.iat > seconds + 30 || claims.exp <= claims.iat ||
      !equalDigest(googleSecretDigest('nonce', claims.nonce), input.nonceDigest)) throw invalid();
  const email = claims.email.toLowerCase();
  return { subject: claims.sub, email,
    fullName: claims.name?.trim().slice(0, 150) || 'Khách hàng FixLink',
    authoritativeEmail: email.endsWith('@gmail.com') || claims.hd !== undefined,
  };
}

export type GoogleAccount = { id: bigint; role: string; status: string; lockedUntil: Date | null };
function assertCustomer(account: GoogleAccount, now: Date) {
  if (account.role !== 'CUSTOMER' || account.status !== 'ACTIVE' ||
      (account.lockedUntil && account.lockedUntil > now)) {
    throw new AppError(403, 'GOOGLE_ACCOUNT_NOT_ALLOWED', 'Tài khoản này không thể đăng nhập qua Google.');
  }
}
export function decideGoogleAccount(input: {
  identity: GoogleIdentity; linkedAccount: GoogleAccount | null;
  sameEmailAccount: GoogleAccount | null; now?: Date;
}) {
  const now = input.now ?? new Date();
  // Resolve by Google's stable subject first, not a changed email or frontend user ID.
  if (input.linkedAccount) {
    assertCustomer(input.linkedAccount, now);
    return { kind: 'LOGIN_LINKED' as const, userId: input.linkedAccount.id };
  }
  if (input.sameEmailAccount) {
    assertCustomer(input.sameEmailAccount, now);
    return { kind: 'REQUIRE_EXPLICIT_LINK' as const, userId: input.sameEmailAccount.id };
  }
  if (!input.identity.authoritativeEmail) return { kind: 'REQUIRE_EMAIL_VERIFICATION' as const };
  return { kind: 'REGISTER_CUSTOMER' as const, role: 'CUSTOMER' as const };
}
