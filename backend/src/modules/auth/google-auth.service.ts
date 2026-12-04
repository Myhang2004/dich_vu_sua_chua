import { randomBytes, randomUUID } from 'node:crypto';
import type { PrismaClient, Prisma } from '../../generated/prisma/client.js';
import { AppError } from '../../shared/errors/app-error.js';
import { hashUserAgent } from '../../shared/security/request-fingerprint.js';
import { assertGoogleBrowserChallenge, createGoogleChallenge, decideGoogleAccount, validateVerifiedGoogleClaims, type GoogleIdentity } from './google-auth-policy.js';
import type { createSession } from './auth.service.js';

type Context = { origin: string | undefined; browserSecret: string | undefined; ipAddress: string | null; userAgent: string | undefined };
type Challenge = { id: string; browserDigest: string; nonceDigest: string; purpose: 'LOGIN' | 'LINK';
  googleSubject: string | null; linkUserId: bigint | null; credentialVersion: number | null;
  failedAttempts: number; expiresAt: Date; consumedAt: Date | null };
type RawChallenge = Omit<Challenge, 'credentialVersion' | 'failedAttempts'> & { credentialVersion: number | bigint | null; failedAttempts: number | bigint };
const columns = 'id,browser_digest AS browserDigest,nonce_digest AS nonceDigest,purpose,google_subject AS googleSubject,link_user_id AS linkUserId,credential_version AS credentialVersion,failed_attempts AS failedAttempts,expires_at AS expiresAt,consumed_at AS consumedAt';
const invalid = () => new AppError(401, 'INVALID_GOOGLE_CHALLENGE', 'Phiên xác minh Google không hợp lệ hoặc đã hết hạn. Vui lòng bắt đầu lại.');
const conflict = () => new AppError(409, 'GOOGLE_ACCOUNT_CONFLICT', 'Thông tin tài khoản đã thay đổi. Vui lòng bắt đầu đăng nhập lại.');
const selection = { id: true, fullName: true, email: true, phone: true, role: true, status: true, lockedUntil: true,
  passwordHash: true, tokenVersion: true, failedLoginAttempts: true } as const;
const normalize = (r: RawChallenge): Challenge => ({ ...r,
  credentialVersion: r.credentialVersion === null ? null : Number(r.credentialVersion), failedAttempts: Number(r.failedAttempts) });

export function createGoogleAuthService(deps: {
  db: PrismaClient; clientId: string; frontendOrigin: string;
  verifyToken(credential: string): Promise<unknown>; hashPassword(value: string): Promise<string>;
  verifyPassword(value: string, hash: string): Promise<boolean>;
  createSession: typeof createSession; lockAttempts: number; lockMinutes: number; clock?: () => number;
}) {
  const now = () => new Date((deps.clock ?? Date.now)());
  function bind(row: Challenge | undefined, purpose: 'LOGIN' | 'LINK', context: Context): asserts row is Challenge {
    if (!row || row.purpose !== purpose || row.failedAttempts >= 5) throw invalid();
    assertGoogleBrowserChallenge({ origin: context.origin, expectedOrigin: deps.frontendOrigin,
      browserSecret: context.browserSecret, browserDigest: row.browserDigest, expiresAt: row.expiresAt, consumedAt: row.consumedAt, now: now() });
  }
  async function read(id: string) {
    const rows = await deps.db.$queryRawUnsafe<RawChallenge[]>(`SELECT ${columns} FROM google_auth_challenges WHERE id=?`, id);
    return rows[0] ? normalize(rows[0]) : undefined;
  }
  async function lockChallenge(tx: Prisma.TransactionClient, id: string, purpose: 'LOGIN' | 'LINK', context: Context) {
    const rows = await tx.$queryRawUnsafe<RawChallenge[]>(`SELECT ${columns} FROM google_auth_challenges WHERE id=? FOR UPDATE`, id);
    const row = rows[0] ? normalize(rows[0]) : undefined; bind(row, purpose, context); return row;
  }
  async function lockUser(tx: Prisma.TransactionClient, id: bigint) {
    await tx.$queryRaw`SELECT id FROM users WHERE id=${id} FOR UPDATE`;
    const user = await tx.user.findUnique({ where: { id }, select: selection });
    if (!user) throw conflict();
    // Enforce status/role/account lock on both login and explicit-link paths.
    decideGoogleAccount({ identity: { subject: '', email: '', fullName: '', authoritativeEmail: false }, linkedAccount: user, sameEmailAccount: null, now: now() });
    return user;
  }
  async function identityOwner(db: Prisma.TransactionClient | PrismaClient, subject: string) {
    const rows = await db.$queryRaw<Array<{ userId: bigint }>>`SELECT user_id AS userId FROM google_identities WHERE google_subject=${subject}`;
    return rows[0]?.userId ?? null;
  }
  async function consume(tx: Prisma.TransactionClient, row: Challenge) {
    const count = await tx.$executeRaw`UPDATE google_auth_challenges SET consumed_at=${now()}
      WHERE id=${row.id} AND consumed_at IS NULL AND expires_at>${now()} AND failed_attempts<5`;
    if (count !== 1) throw invalid();
  }
  async function session(tx: Prisma.TransactionClient, user: Awaited<ReturnType<typeof lockUser>>, context: Context, action: string) {
    const updated = await tx.user.update({ where: { id: user.id }, data: { lastLoginAt: now(), lastLoginIp: context.ipAddress, failedLoginAttempts: 0, lockedUntil: null }, select: selection });
    await tx.securityAuditLog.create({ data: { userId: user.id, eventType: 'LOGIN_SUCCESS', success: true,
      ipAddress: context.ipAddress, userAgentHash: hashUserAgent(context.userAgent), metadata: { provider: 'GOOGLE', action } } });
    return deps.createSession(tx, updated, context);
  }
  async function transaction<T>(fn: (tx: Prisma.TransactionClient) => Promise<T>) {
    try { return await deps.db.$transaction(fn, { isolationLevel: 'ReadCommitted', maxWait: 5000, timeout: 10000 }); }
    catch (error) {
      if (error instanceof AppError) throw error;
      // Do not retry credential/session mutations automatically; caller starts a fresh challenge.
      if (typeof error === 'object' && error && 'code' in error && ['P2002', 'P2010', 'P2034', 'P2028'].includes(String(error.code))) throw conflict();
      throw error;
    }
  }
  return {
    async challenge() {
      const draft = createGoogleChallenge(now()), id = randomUUID();
      await deps.db.$executeRaw`INSERT INTO google_auth_challenges(id,browser_digest,nonce_digest,purpose,expires_at,created_at)
        VALUES (${id},${draft.browserDigest},${draft.nonceDigest},'LOGIN',${draft.expiresAt},${draft.createdAt})`;
      return { challengeId: id, nonce: draft.nonce, clientId: deps.clientId, expiresInSeconds: 300, browserSecret: draft.browserSecret };
    },
    async login(id: string, credential: string, context: Context) {
      const observed = await read(id); bind(observed, 'LOGIN', context);
      // All network and bcrypt work is outside the transaction.
      const identity: GoogleIdentity = validateVerifiedGoogleClaims(await deps.verifyToken(credential), {
        clientId: deps.clientId, nonceDigest: observed.nonceDigest, now: now() });
      const owner = await identityOwner(deps.db, identity.subject);
      const sameEmail = owner === null ? await deps.db.user.findUnique({ where: { email: identity.email }, select: selection }) : null;
      const target = owner ?? sameEmail?.id;
      if (target === undefined && !identity.authoritativeEmail) throw new AppError(422, 'GOOGLE_EMAIL_VERIFICATION_REQUIRED', 'Email Google này cần được xác minh bổ sung. Vui lòng dùng đăng ký bằng email trong giai đoạn hiện tại.');
      const passwordHash = target === undefined ? await deps.hashPassword(randomBytes(32).toString('base64url')) : undefined;
      return transaction(async tx => {
        let user = target !== undefined ? await lockUser(tx, target) : null;
        const row = await lockChallenge(tx, id, 'LOGIN', context);
        if (row.nonceDigest !== observed.nonceDigest) throw invalid();
        const currentOwner = await identityOwner(tx, identity.subject);
        if (owner !== currentOwner) throw conflict();
        if (owner !== null) {
          if (!user || user.id !== owner) throw conflict();
          await consume(tx, row);
          await tx.$executeRaw`UPDATE google_identities SET last_login_at=${now()} WHERE google_subject=${identity.subject} AND user_id=${user.id}`;
          return { kind: 'SESSION' as const, session: await session(tx, user, context, 'LOGIN') };
        }
        if (user) {
          if (user.email !== identity.email || user.id !== sameEmail?.id) throw conflict();
          const changed = await tx.$executeRaw`UPDATE google_auth_challenges SET purpose='LINK',google_subject=${identity.subject},link_user_id=${user.id},credential_version=${user.tokenVersion}
            WHERE id=${row.id} AND purpose='LOGIN' AND consumed_at IS NULL AND expires_at>${now()}`;
          if (changed !== 1) throw invalid();
          return { kind: 'LINK_REQUIRED' as const, challengeId: row.id,
            message: 'Vui lòng nhập mật khẩu FixLink và đồng ý liên kết để tiếp tục.' };
        }
        if (!passwordHash || !identity.authoritativeEmail) throw conflict();
        // Unique email/subject constraints prevent racing registrations from merging accounts.
        user = await tx.user.create({ data: { email: identity.email, fullName: identity.fullName, passwordHash,
          role: 'CUSTOMER', emailVerifiedAt: now(), passwordChangedAt: now() }, select: selection });
        await tx.$executeRaw`INSERT INTO google_identities(id,user_id,google_subject,last_login_at) VALUES (${randomUUID()},${user.id},${identity.subject},${now()})`;
        await consume(tx, row);
        await tx.securityAuditLog.create({ data: { userId: user.id, eventType: 'REGISTER', success: true,
          ipAddress: context.ipAddress, userAgentHash: hashUserAgent(context.userAgent), metadata: { provider: 'GOOGLE' } } });
        return { kind: 'SESSION' as const, session: await session(tx, user, context, 'REGISTER') };
      });
    },
    async link(id: string, password: string, consent: boolean, context: Context) {
      if (consent !== true) throw new AppError(422, 'GOOGLE_LINK_CONSENT_REQUIRED', 'Bạn cần đồng ý liên kết tài khoản.');
      const observed = await read(id); bind(observed, 'LINK', context);
      if (!observed.linkUserId || !observed.googleSubject) throw invalid();
      const expected = await deps.db.user.findUnique({ where: { id: observed.linkUserId }, select: selection });
      if (!expected) throw invalid();
      const passwordValid = await deps.verifyPassword(password, expected.passwordHash);
      const outcome = await transaction(async tx => {
        const user = await lockUser(tx, expected.id);
        const row = await lockChallenge(tx, id, 'LINK', context);
        if (row.linkUserId !== user.id || row.googleSubject !== observed.googleSubject || row.credentialVersion !== user.tokenVersion ||
          user.tokenVersion !== expected.tokenVersion || user.passwordHash !== expected.passwordHash) throw invalid();
        if (!passwordValid) {
          const attempts = user.failedLoginAttempts + 1;
          const lock = attempts >= deps.lockAttempts;
          await tx.user.update({ where: { id: user.id }, data: { failedLoginAttempts: lock ? 0 : attempts,
            lockedUntil: lock ? new Date(now().getTime() + deps.lockMinutes * 60000) : undefined } });
          await tx.$executeRaw`UPDATE google_auth_challenges SET failed_attempts=failed_attempts+1 WHERE id=${row.id} AND failed_attempts<5`;
          await tx.securityAuditLog.create({ data: { userId: user.id, eventType: lock ? 'ACCOUNT_LOCKED' : 'LOGIN_FAILURE', success: false,
            ipAddress: context.ipAddress, userAgentHash: hashUserAgent(context.userAgent), metadata: { provider: 'GOOGLE', action: 'LINK' } } });
          return null; // Commit attempt/lock before returning an authentication error.
        }
        const existing = await tx.$queryRaw<Array<{ userId: bigint; subject: string }>>`SELECT user_id AS userId,google_subject AS subject FROM google_identities WHERE user_id=${user.id} OR google_subject=${observed.googleSubject}`;
        if (existing.length) throw conflict();
        await tx.$executeRaw`INSERT INTO google_identities(id,user_id,google_subject,last_login_at) VALUES (${randomUUID()},${user.id},${observed.googleSubject},${now()})`;
        await consume(tx, row);
        return session(tx, user, context, 'EXPLICIT_LINK');
      });
      if (!outcome) throw new AppError(401, 'INVALID_CREDENTIALS', 'Không thể liên kết với thông tin đã cung cấp.');
      return outcome;
    },
  };
}
