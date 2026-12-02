import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { AppError } from '../../shared/errors/app-error.js';

export const RECOVERY_MESSAGE = 'Nếu email thuộc tài khoản đang hoạt động, FixLink sẽ gửi liên kết đặt lại mật khẩu. Vui lòng kiểm tra cả thư rác.';
const TOKEN_TTL_SECONDS = 15 * 60;
export interface RecoveryUser {
  id: bigint; email: string; fullName: string; passwordHash: string;
  tokenVersion: number; status: string;
}
export interface RecoveryContext { ipAddress: string | null; userAgent: string | undefined }
function invalidLink() { return new AppError(400, 'INVALID_RESET_LINK', 'Liên kết không hợp lệ, đã hết hạn hoặc đã được sử dụng. Vui lòng yêu cầu liên kết mới.'); }

// Purpose-separated HMAC key bound to the current account credentials. Updating
// passwordHash/tokenVersion invalidates every outstanding link without a new table.
export function createRecoveryTokens(secret: string, clock: () => number = Date.now) {
  const key = (user: RecoveryUser) => createHmac('sha256', secret)
    .update(JSON.stringify(['fixlink:password-reset:v1', String(user.id), user.email, user.passwordHash, user.tokenVersion])).digest();
  const sign = (payload: string, user: RecoveryUser) => createHmac('sha256', key(user)).update(payload).digest();
  function parse(token: string) {
    if (token.length > 1024 || !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{43}$/.test(token)) throw invalidLink();
    const [payload, signature] = token.split('.') as [string, string];
    try {
      const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as { uid?: unknown; exp?: unknown; nonce?: unknown };
      if (typeof data.uid !== 'string' || !/^[1-9]\d{0,19}$/.test(data.uid) ||
          BigInt(data.uid) > 18446744073709551615n ||
          typeof data.exp !== 'number' || !Number.isSafeInteger(data.exp) ||
          data.exp <= Math.floor(clock() / 1000) || data.exp > Math.floor(clock() / 1000) + TOKEN_TTL_SECONDS ||
          typeof data.nonce !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(data.nonce)) throw invalidLink();
      return { payload, signature, userId: BigInt(data.uid), expiresAt: new Date(data.exp * 1000) };
    } catch { throw invalidLink(); }
  }
  return {
    create(user: RecoveryUser) {
      const payload = Buffer.from(JSON.stringify({ uid: String(user.id), exp: Math.floor(clock() / 1000) + TOKEN_TTL_SECONDS, nonce: randomBytes(32).toString('base64url') })).toString('base64url');
      return `${payload}.${sign(payload, user).toString('base64url')}`;
    },
    parse,
    verify(token: string, user: RecoveryUser) {
      const parsed = parse(token);
      const actual = Buffer.from(parsed.signature, 'base64url');
      const expected = sign(parsed.payload, user);
      if (parsed.userId !== user.id || user.status !== 'ACTIVE' || actual.length !== expected.length || !timingSafeEqual(actual, expected)) throw invalidLink();
      return parsed.expiresAt;
    },
  };
}

interface RecoveryDependencies {
  tokens: ReturnType<typeof createRecoveryTokens>;
  webAppUrl: string;
  emailConfigured(): boolean;
  findByEmail(email: string): Promise<RecoveryUser | null>;
  findById(id: bigint): Promise<RecoveryUser | null>;
  hashPassword(password: string): Promise<string>;
  // Must compare current passwordHash, tokenVersion, email and ACTIVE status,
  // update password, revoke sessions and write audit in ONE short transaction.
  commit(user: RecoveryUser, passwordHash: string, expiresAt: Date, context: RecoveryContext): Promise<boolean>;
  sendLink(user: RecoveryUser, link: string): Promise<void>;
  sendChanged(user: RecoveryUser): Promise<void>;
  reportFailure(code: string): void;
}
export function createPasswordRecovery(deps: RecoveryDependencies) {
  const pending = new Set<Promise<void>>();
  function background(operation: () => Promise<void>, code: string) {
    const task = operation().catch(() => deps.reportFailure(code));
    pending.add(task);
    void task.finally(() => pending.delete(task));
  }
  return {
    request(email: string) {
      if (!deps.emailConfigured()) throw new AppError(503, 'RECOVERY_EMAIL_UNAVAILABLE', 'Chức năng gửi email đang tạm ngừng. Vui lòng liên hệ quản trị viên hoặc thử lại sau.');
      if (pending.size >= 10) throw new AppError(503, 'RECOVERY_BUSY', 'Hệ thống đang bận. Vui lòng thử lại sau.');
      // SMTP/database timing is kept out of the public response. Never return a
      // token, reveal account existence or log an email/link/provider error.
      background(async () => {
        const user = await deps.findByEmail(email);
        if (!user || user.status !== 'ACTIVE') return;
        const url = new URL('/reset-password', deps.webAppUrl);
        url.hash = new URLSearchParams({ token: deps.tokens.create(user) }).toString();
        await deps.sendLink(user, url.toString());
      }, 'PASSWORD_RESET_DELIVERY_FAILED');
      return RECOVERY_MESSAGE;
    },
    async reset(token: string, password: string, context: RecoveryContext) {
      const parsed = deps.tokens.parse(token);
      const user = await deps.findById(parsed.userId);
      if (!user) throw invalidLink();
      const expiresAt = deps.tokens.verify(token, user);
      const passwordHash = await deps.hashPassword(password);
      deps.tokens.verify(token, user); // bcrypt may run past the expiry boundary.
      if (!await deps.commit(user, passwordHash, expiresAt, context)) throw invalidLink();
      background(() => deps.sendChanged(user), 'PASSWORD_CHANGED_EMAIL_FAILED');
    },
    async whenIdle() { await Promise.all([...pending]); },
  };
}
