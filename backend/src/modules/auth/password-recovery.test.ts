import assert from 'node:assert/strict';
import { test } from 'node:test';
import bcrypt from 'bcrypt';
import express from 'express';
import { once } from 'node:events';
import type { Prisma } from '../../generated/prisma/client.js';
import { AppError } from '../../shared/errors/app-error.js';
import { forgotPasswordSchema, resetPasswordSchema } from './auth.schema.js';
import { createPasswordRecovery, createRecoveryTokens, RECOVERY_MESSAGE, type RecoveryUser } from './password-recovery.js';
import { commitPasswordReset } from './password-recovery.store.js';
import { recoveryEmailRateLimiter, recoveryRateLimiter } from './password-recovery.rate-limit.js';

// Offline tests: no env/database/provider imports, SMTP or real accounts.
const secret = 'offline-test-only-secret'.repeat(4);
const baseTime = Date.parse('2026-12-02T10:00:00Z');
const user = (): RecoveryUser => ({ id: 1n, email: 'offline@example.invalid', fullName: 'Offline Test', passwordHash: 'old-hash', tokenVersion: 2, status: 'ACTIVE' });
const context = { ipAddress: '127.0.0.1', userAgent: 'offline-tests' };
const invalid = (error: unknown) => error instanceof AppError && error.code === 'INVALID_RESET_LINK';

test('Recovery token is signed, unique, expires in 15 minutes and is bound to one account', () => {
  let now = baseTime;
  const tokens = createRecoveryTokens(secret, () => now), current = user();
  const token = tokens.create(current);
  assert.notEqual(token, tokens.create(current));
  assert.equal(tokens.verify(token, current).getTime(), baseTime + 900_000);
  assert.throws(() => tokens.verify(token, { ...current, id: 2n }), invalid);
  now += 900_000;
  assert.throws(() => tokens.verify(token, current), invalid);
});
test('Tampered, oversized, malformed and authentication JWT tokens cannot reset a password', () => {
  const tokens = createRecoveryTokens(secret, () => baseTime), current = user();
  const token = tokens.create(current), [payload, signature] = token.split('.') as [string, string];
  const changed = Buffer.from(JSON.stringify({ uid: '2', exp: baseTime / 1000 + 900, nonce: 'x'.repeat(43) })).toString('base64url');
  for (const value of ['', 'a'.repeat(1025), 'eyJ.jwt.signature', `${changed}.${signature}`, `${payload}.${signature.slice(0, 42)}!`]) {
    assert.throws(() => tokens.verify(value, current), invalid);
  }
});
test('Password, version, email, account status and signing key changes invalidate existing links', () => {
  const tokens = createRecoveryTokens(secret, () => baseTime), current = user(), token = tokens.create(current);
  for (const change of [{ passwordHash: 'changed-hash' }, { tokenVersion: 3 }, { email: 'changed@example.invalid' }, { status: 'SUSPENDED' }]) {
    assert.throws(() => tokens.verify(token, { ...current, ...change }), invalid);
  }
  assert.throws(() => createRecoveryTokens('other-key', () => baseTime).verify(token, current), invalid);
});
test('Forgot/reset schema normalize email, enforce password policy and reject mismatched confirmation', () => {
  assert.equal(forgotPasswordSchema.parse({ email: ' OFFLINE@example.invalid ' }).email, 'offline@example.invalid');
  assert.equal(forgotPasswordSchema.safeParse({ email: 'invalid' }).success, false);
  for (const password of ['short', 'ấ'.repeat(25)]) {
    assert.equal(resetPasswordSchema.safeParse({ token: 'value', password, passwordConfirmation: password }).success, false);
  }
  assert.equal(resetPasswordSchema.safeParse({ token: 'value', password: 'new-password-1234', passwordConfirmation: 'different' }).success, false);
  assert.equal(resetPasswordSchema.safeParse({ token: 'value', password: 'new-password-1234', passwordConfirmation: 'new-password-1234' }).success, true);
});

function harness() {
  let current: RecoveryUser | null = user(), now = baseTime, emailEnabled = true, failMail = false, failAudit = false;
  const links: string[] = [], notices: string[] = [], failures: string[] = [], audits: unknown[] = [];
  let revoked = false, hashCalls = 0, emailAttempts = 0;
  let queue = Promise.resolve();
  const tx = {
    user: { updateMany: async ({ where, data }: { where: RecoveryUser; data: { passwordHash: string } }) => {
      if (!current || current.id !== where.id || current.email !== where.email || current.passwordHash !== where.passwordHash || current.tokenVersion !== where.tokenVersion || current.status !== where.status) return { count: 0 };
      current = { ...current, passwordHash: data.passwordHash, tokenVersion: current.tokenVersion + 1 }; return { count: 1 };
    } },
    refreshToken: { updateMany: async () => { revoked = true; return { count: 1 }; } },
    securityAuditLog: { create: async ({ data }: { data: unknown }) => { if (failAudit) throw new Error('offline audit failed'); audits.push(data); return data; } },
  } as unknown as Prisma.TransactionClient;
  const tokens = createRecoveryTokens(secret, () => now);
  const recovery = createPasswordRecovery({
    tokens, webAppUrl: 'https://fixlink.example.invalid', emailConfigured: () => emailEnabled,
    findByEmail: async email => current?.email === email ? { ...current } : null,
    findById: async id => current?.id === id ? { ...current } : null,
    hashPassword: async value => { hashCalls++; return bcrypt.hash(value, 4); },
    commit: async (expected, hash, expires, requestContext) => {
      const previous = queue; let release!: () => void;
      queue = new Promise<void>(resolve => { release = resolve; }); await previous;
      const snapshot = current && { ...current }, oldRevoked = revoked, oldAudits = audits.length;
      try { return await commitPasswordReset(tx, expected, hash, expires, requestContext, new Date(now)); }
      catch (error) { current = snapshot; revoked = oldRevoked; audits.splice(oldAudits); throw error; }
      finally { release(); }
    },
    sendLink: async (_user, link) => { emailAttempts++; if (failMail) throw new Error('provider error with sensitive details'); links.push(link); },
    sendChanged: async changed => { notices.push(changed.email); },
    reportFailure: code => { failures.push(code); },
  });
  return { recovery, tokens, links, audits, notices, failures, get current() { return current; }, get revoked() { return revoked; }, get hashCalls() { return hashCalls; }, get emailAttempts() { return emailAttempts; },
    setUser(value: RecoveryUser | null) { current = value; }, disableEmail() { emailEnabled = false; }, failMail() { failMail = true; }, failAudit() { failAudit = true; }, advance(ms: number) { now += ms; } };
}
test('Forgot returns same generic response for existing, missing and suspended accounts; no credential writes', async () => {
  const h = harness(), before = { ...h.current! };
  assert.equal(h.recovery.request(before.email), RECOVERY_MESSAGE); await h.recovery.whenIdle();
  assert.deepEqual(h.current, before); assert.equal(h.audits.length, 0); assert.equal(h.revoked, false);
  const url = new URL(h.links[0]!);
  assert.equal(url.origin, 'https://fixlink.example.invalid'); assert.equal(url.pathname, '/reset-password'); assert.equal(url.search, '');
  assert.ok(new URLSearchParams(url.hash.slice(1)).get('token'));
  assert.equal(h.recovery.request('missing@example.invalid'), RECOVERY_MESSAGE); await h.recovery.whenIdle();
  h.setUser({ ...before, status: 'SUSPENDED' });
  assert.equal(h.recovery.request(before.email), RECOVERY_MESSAGE); await h.recovery.whenIdle();
  assert.equal(h.links.length, 1);
});
test('Unconfigured mail fails visibly for all accounts without changing credentials', () => {
  const h = harness(); h.disableEmail();
  assert.throws(() => h.recovery.request('missing@example.invalid'), error => error instanceof AppError && error.code === 'RECOVERY_EMAIL_UNAVAILABLE');
  assert.equal(h.current!.passwordHash, 'old-hash'); assert.equal(h.emailAttempts, 0);
});
test('SMTP failure is generic to callers, logs only a safe code and never resets password', async () => {
  const h = harness(); h.failMail();
  assert.equal(h.recovery.request(h.current!.email), RECOVERY_MESSAGE); await h.recovery.whenIdle();
  assert.deepEqual(h.failures, ['PASSWORD_RESET_DELIVERY_FAILED']);
  assert.equal(h.current!.passwordHash, 'old-hash'); assert.equal(h.revoked, false);
});
test('Successful reset stores bcrypt password, increments version, revokes sessions and writes audit once', async () => {
  const h = harness(), token = h.tokens.create(h.current!);
  await h.recovery.reset(token, 'new-password-1234', context); await h.recovery.whenIdle();
  assert.ok(await bcrypt.compare('new-password-1234', h.current!.passwordHash));
  assert.equal(h.current!.tokenVersion, 3); assert.equal(h.revoked, true); assert.equal(h.audits.length, 1); assert.equal(h.notices.length, 1);
  assert.equal((h.audits[0] as { eventType: string }).eventType, 'PASSWORD_CHANGED');
  assert.ok(!JSON.stringify(h.audits, (_, value) => typeof value === 'bigint' ? String(value) : value).includes(token));
});
test('Used links and all other outstanding links cannot reset password a second time', async () => {
  const h = harness(), token = h.tokens.create(h.current!), second = h.tokens.create(h.current!);
  await h.recovery.reset(token, 'new-password-1234', context);
  await assert.rejects(h.recovery.reset(token, 'other-password-123', context), invalid);
  await assert.rejects(h.recovery.reset(second, 'other-password-123', context), invalid);
  assert.equal(h.audits.length, 1);
});
test('Two concurrent resets can commit only one password change', async () => {
  const h = harness(), token = h.tokens.create(h.current!);
  const results = await Promise.allSettled([h.recovery.reset(token, 'new-password-1234', context), h.recovery.reset(token, 'different-password-1234', context)]);
  assert.equal(results.filter(result => result.status === 'fulfilled').length, 1);
  assert.equal(h.current!.tokenVersion, 3); assert.equal(h.audits.length, 1);
});
test('Audit failure rolls back password, token version and session revocation', async () => {
  const h = harness(), before = { ...h.current! }, token = h.tokens.create(h.current!); h.failAudit();
  await assert.rejects(h.recovery.reset(token, 'new-password-1234', context));
  assert.deepEqual(h.current, before); assert.equal(h.revoked, false); assert.equal(h.notices.length, 0);
});
test('Expired and nonexistent accounts cannot hash or change passwords', async () => {
  const h = harness(), token = h.tokens.create(h.current!); h.advance(900_000);
  await assert.rejects(h.recovery.reset(token, 'new-password-1234', context), invalid);
  h.advance(-900_000); h.setUser(null);
  await assert.rejects(h.recovery.reset(token, 'new-password-1234', context), invalid);
  assert.equal(h.hashCalls, 0); assert.equal(h.audits.length, 0);
});
test('Transaction expiry guard rejects reset without touching user, sessions or audit', async () => {
  const tx = new Proxy({}, { get() { throw new Error('Unexpected database operation'); } }) as Prisma.TransactionClient;
  assert.equal(await commitPasswordReset(tx, user(), 'new-hash', new Date(baseTime), context, new Date(baseTime)), false);
});

test('Actual HTTP limiters suppress repeat inbox delivery and throttle successful recovery requests', async () => {
  const app = express(); let deliveries = 0;
  app.use(express.json(), recoveryRateLimiter);
  app.post('/forgot-password', (request, _response, next) => { request.body = forgotPasswordSchema.parse(request.body); next(); }, recoveryEmailRateLimiter, (_request, response) => {
    deliveries++;
    response.status(202).json({ success: true, data: { message: RECOVERY_MESSAGE } });
  });
  const server = app.listen(0, '127.0.0.1'); await once(server, 'listening');
  const address = server.address(); assert.ok(address && typeof address !== 'string');
  try {
    const responses: Response[] = [];
    for (let i = 0; i < 11; i++) responses.push(await fetch(`http://127.0.0.1:${address.port}/forgot-password`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: i % 2 ? ' OFFLINE@EXAMPLE.invalid ' : 'offline@example.invalid' }),
    }));
    assert.equal(deliveries, 1);
    for (const response of responses.slice(0, 10)) {
      const body = await response.json() as { data: { message: string } };
      assert.equal(response.status, 202); assert.equal(body.data.message, RECOVERY_MESSAGE);
    }
    assert.equal(responses[10]!.status, 429); assert.ok(responses[10]!.headers.get('retry-after'));
  } finally { await new Promise<void>((resolve, reject) => { server.close(error => error ? reject(error) : resolve()); server.closeAllConnections(); }); }
});
