import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createOtpRecovery, OTP_MESSAGE, type OtpChallenge, type OtpStore } from './otp-recovery.js';
import type { RecoveryUser } from './password-recovery.js';
import { isIsolatedOtpTestTarget } from './otp-test-policy.js';
import { normalizeOtpChallenge } from './otp-recovery.store.js';
test('MariaDB raw unsigned Int64 values normalize to Prisma Int numbers', () => {
  const row = normalizeOtpChallenge({ credentialVersion: 0n, failedAttempts: 2n } as Parameters<typeof normalizeOtpChallenge>[0]);
  assert.equal(row.credentialVersion, 0); assert.equal(row.failedAttempts, 2);
  assert.throws(() => normalizeOtpChallenge({ credentialVersion: 0n, failedAttempts: 6n } as Parameters<typeof normalizeOtpChallenge>[0]));
});
test('OTP enablement rejects main 3306, 3307, wrong database, public host and production', () => {
  const valid = { NODE_ENV: 'test', APP_HOST: '127.0.0.1', PORT: 3001, DATABASE_URL: 'mysql://offline@127.0.0.1:3308/fixlink_payment_test' };
  assert.equal(isIsolatedOtpTestTarget(valid), true);
  for (const changes of [{ DATABASE_URL: 'mysql://offline@127.0.0.1:3306/dich_vu_sua_chua' }, { DATABASE_URL: 'mysql://offline@127.0.0.1:3307/fixlink_payment_test' }, { DATABASE_URL: 'mysql://offline@127.0.0.1:3308/other_database' }, { PORT: 3000 }, { APP_HOST: '0.0.0.0' }, { NODE_ENV: 'production' }]) assert.equal(isIsolatedOtpTestTarget({ ...valid, ...changes }), false);
});
function harness() {
  let now = Date.now(), row: OtpChallenge | null = null, failSave = false, queue = Promise.resolve();
  let user: RecoveryUser = { id: 1n, email: 'offline@example.invalid', fullName: 'Offline', status: 'ACTIVE', passwordHash: 'old-hash', tokenVersion: 0 };
  const emails: string[] = [], errors: string[] = []; let commits = 0;
  const store: OtpStore = {
    findGrantOwner: async digest => row?.resetGrantDigest === digest ? user.id : null,
    withAccount: async (key, fn) => {
      const previous = queue; let release!: () => void; queue = new Promise<void>(resolve => { release = resolve; }); await previous;
      const before = structuredClone({ user, row, commits });
      try {
        const exists = 'email' in key ? user.email === key.email : user.id === key.id;
        return await fn({ user: exists ? { ...user } : null, challenge: exists && row ? { ...row } : null,
          save: async value => { if (failSave) throw Error('save failed'); row = structuredClone(value); },
          commitPassword: async (expected, hash) => { if (expected.tokenVersion !== user.tokenVersion) return false; user = { ...user, passwordHash: hash, tokenVersion: user.tokenVersion + 1 }; commits++; return true; },
        });
      } catch (error) { user = before.user; row = before.row; commits = before.commits; throw error; }
      finally { release(); }
    },
  };
  const service = createOtpRecovery({ store, secret: 'offline-only'.repeat(10), clock: () => now, emailConfigured: () => true,
    sendOtp: async (_, code) => { emails.push(code); }, sendChanged: async () => {}, hashPassword: async value => `hashed:${value}`, reportFailure: code => { errors.push(code); } });
  const request = async () => { const response = service.request(user.email); await service.whenIdle(); return response; };
  return { service, request, emails, errors, get row() { return row!; }, get user() { return user; }, get commits() { return commits; }, advance(ms: number) { now += ms; }, failSave() { failSave = true; } };
}
test('OTP is six digits, HMAC-only storage, generic response and no password change before verification', async () => {
  const h = harness(); assert.equal((await h.request()).message, OTP_MESSAGE);
  assert.match(h.emails[0]!, /^\d{6}$/); assert.match(h.row.otpDigest, /^[a-f0-9]{64}$/);
  assert.notEqual(h.row.otpDigest, h.emails[0]); assert.equal(h.commits, 0);
  assert.equal(h.service.request('missing@example.invalid').message, OTP_MESSAGE); await h.service.whenIdle(); assert.equal(h.emails.length, 1);
});
test('Correct OTP grants a single reset; replay of both OTP and grant is rejected', async () => {
  const h = harness(); await h.request();
  const { resetToken } = await h.service.verify(h.user.email, h.emails[0]!);
  await assert.rejects(h.service.verify(h.user.email, h.emails[0]!));
  await h.service.reset(resetToken, 'new-password-1234', { ipAddress: null, userAgent: undefined });
  await assert.rejects(h.service.reset(resetToken, 'another-password', { ipAddress: null, userAgent: undefined }));
  assert.equal(h.commits, 1); assert.ok(h.row.consumedAt); assert.equal(h.row.resetGrantDigest, null);
});
test('Wrong OTP commits attempt counter; five concurrent failures block even the correct code', async () => {
  const h = harness(); await h.request(); const wrong = h.emails[0] === '000000' ? '000001' : '000000';
  const results = await Promise.allSettled(Array.from({ length: 7 }, () => h.service.verify(h.user.email, wrong)));
  assert.ok(results.every(result => result.status === 'rejected')); assert.equal(h.row.failedAttempts, 5); assert.ok(h.row.lockedUntil);
  await assert.rejects(h.service.verify(h.user.email, h.emails[0]!)); h.advance(61_000); await h.request(); assert.equal(h.emails.length, 1);
});
test('Expired OTP and expired reset grant are rejected', async () => {
  const h = harness(); await h.request(); h.advance(300_000);
  await assert.rejects(h.service.verify(h.user.email, h.emails[0]!));
  await h.request(); const { resetToken } = await h.service.verify(h.user.email, h.emails.at(-1)!); h.advance(300_000);
  await assert.rejects(h.service.reset(resetToken, 'new-password-1234', { ipAddress: null, userAgent: undefined })); assert.equal(h.commits, 0);
});
test('Resend waits 60 seconds, invalidates previous challenge and preserves wrong attempts', async () => {
  const h = harness(); await h.request(); const old = h.row.id;
  await h.request(); assert.equal(h.emails.length, 1);
  const wrong = h.emails[0] === '000000' ? '000001' : '000000'; await assert.rejects(h.service.verify(h.user.email, wrong));
  h.advance(60_000); await h.request(); assert.equal(h.emails.length, 2); assert.notEqual(h.row.id, old); assert.equal(h.row.failedAttempts, 1);
});
test('Resend invalidates an already verified reset grant', async () => {
  const h = harness(); await h.request(); const { resetToken } = await h.service.verify(h.user.email, h.emails[0]!);
  h.advance(60_000); await h.request(); await assert.rejects(h.service.reset(resetToken, 'new-password-1234', { ipAddress: null, userAgent: undefined }));
});
test('Concurrent correct OTP submissions produce exactly one reset grant', async () => {
  const h = harness(); await h.request(); const results = await Promise.allSettled([h.service.verify(h.user.email, h.emails[0]!), h.service.verify(h.user.email, h.emails[0]!)]);
  assert.equal(results.filter(result => result.status === 'fulfilled').length, 1);
});
test('Saving consumed state fails atomically with password change rolled back', async () => {
  const h = harness(); await h.request(); const { resetToken } = await h.service.verify(h.user.email, h.emails[0]!); h.failSave();
  await assert.rejects(h.service.reset(resetToken, 'new-password-1234', { ipAddress: null, userAgent: undefined })); assert.equal(h.commits, 0); assert.equal(h.user.passwordHash, 'old-hash');
});
