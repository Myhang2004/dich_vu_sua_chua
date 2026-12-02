import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { PrismaClient } from '../generated/prisma/client.js';
import { createOtpRecovery } from '../modules/auth/otp-recovery.js';
import { createPrismaOtpStore } from '../modules/auth/otp-recovery.store.js';
import bcrypt from 'bcrypt';

export async function runOtpDatabaseChecks(db: PrismaClient) {
  const created: bigint[] = [], passed: string[] = [];
  let now = Date.now(); const mail = new Map<string, string[]>(), failures: string[] = [];
  const originalPassword = 'Offline-test-only-1234', changedPassword = 'Offline-changed-only-1234';
  const passwordHash = await bcrypt.hash(originalPassword, 10);
  const otpSecret = randomUUID().repeat(3), store = createPrismaOtpStore(db, () => now);
  const service = createOtpRecovery({ store, secret: otpSecret, clock: () => now,
    emailConfigured: () => true, hashPassword: value => bcrypt.hash(value, 10),
    sendOtp: async (user, code) => { mail.set(user.email, [...mail.get(user.email) ?? [], code]); }, sendChanged: async () => {},
    reportFailure: code => { failures.push(code); },
  });
  async function account(role: 'CUSTOMER' | 'TECHNICIAN' | 'ADMIN' = 'CUSTOMER') {
    const user = await db.user.create({ data: { email: `otp-${randomUUID()}@example.invalid`, fullName: 'OTP isolated test', passwordHash, role } });
    created.push(user.id); return user;
  }
  const issue = async (email: string) => { service.request(email); await service.whenIdle(); assert.ok(mail.get(email)?.length); return mail.get(email)!.at(-1)!; };
  const record = async (id: bigint) => (await db.$queryRaw<Array<{ otp_digest: string; failed_attempts: number; consumed_at: Date | null }>>`SELECT otp_digest,failed_attempts,consumed_at FROM password_reset_challenges WHERE user_id=${id}`)[0]!;
  const pass = (name: string) => { passed.push(name); console.log(`PASS ${name}`); };
  let server: import('node:http').Server | undefined;
  try {
    // Existing routes/guards, real HTTP on the authorized TEST port; no SMTP.
    const { app } = await import('../app.js');
    server = await new Promise<import('node:http').Server>((resolve, reject) => { const s = app.listen(3001, '127.0.0.1', () => resolve(s)); s.on('error', reject); });
    const call = async (url: string, body?: unknown, token?: string) => {
      const response = await fetch(`http://127.0.0.1:3001/api/v1${url}`, { method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
      return { status: response.status, data: await response.json() as { data?: { accessToken?: string; user?: { role: string } } } };
    };
    const user = await account(), code = await issue(user.email);
    assert.match(code, /^\d{6}$/); assert.match((await record(user.id)).otp_digest, /^[a-f0-9]{64}$/); assert.notEqual((await record(user.id)).otp_digest, code);
    pass('Six-digit OTP stored only as keyed digest on test 3308');
    const beforeLogin = await call('/auth/login', { email: user.email, password: originalPassword }); assert.equal(beforeLogin.status, 200);
    const grant = await service.verify(user.email, code);
    await assert.rejects(service.verify(user.email, code));
    await service.reset(grant.resetToken, changedPassword, { ipAddress: '127.0.0.1', userAgent: 'otp-integration' });
    await service.whenIdle(); await assert.rejects(service.reset(grant.resetToken, changedPassword, { ipAddress: null, userAgent: undefined }));
    assert.ok((await record(user.id)).consumed_at);
    assert.equal((await call('/auth/me', undefined, beforeLogin.data.data!.accessToken!)).status, 401);
    assert.equal((await call('/auth/login', { email: user.email, password: originalPassword })).status, 401);
    const afterLogin = await call('/auth/login', { email: user.email, password: changedPassword }); assert.equal(afterLogin.status, 200);
    assert.equal(afterLogin.data.data!.user!.role, 'CUSTOMER');
    pass('Correct OTP resets once; old password/session rejected; new password logs in');
    const wrongUser = await account(), correct = await issue(wrongUser.email), wrong = correct === '000000' ? '000001' : '000000';
    await Promise.all(Array.from({ length: 7 }, () => service.verify(wrongUser.email, wrong).catch(() => null)));
    assert.equal(Number((await record(wrongUser.id)).failed_attempts), 5); await assert.rejects(service.verify(wrongUser.email, correct));
    now += 61_000; service.request(wrongUser.email); await service.whenIdle(); assert.equal(mail.get(wrongUser.email)!.length, 1);
    pass('Concurrent wrong OTP attempts cap at five; resend cannot bypass lock');
    const expiryUser = await account(), expCode = await issue(expiryUser.email); now += 300_000; await assert.rejects(service.verify(expiryUser.email, expCode));
    pass('OTP rejected exactly at five-minute expiry');
    const resendUser = await account(), first = await issue(resendUser.email);
    service.request(resendUser.email); await service.whenIdle(); assert.equal(mail.get(resendUser.email)!.length, 1);
    now += 60_000; const second = await issue(resendUser.email); assert.notEqual(first, second);
    await assert.rejects(service.verify(resendUser.email, first)); const secondGrant = await service.verify(resendUser.email, second);
    pass('Resend blocked before 60 seconds; old OTP rejected and new OTP accepted');
    now += 300_000; await assert.rejects(service.reset(secondGrant.resetToken, changedPassword, { ipAddress: null, userAgent: undefined }));
    pass('Expired verified reset grant cannot update password');
    const raceUser = await account(), raceCode = await issue(raceUser.email);
    const grants = await Promise.allSettled([service.verify(raceUser.email, raceCode), service.verify(raceUser.email, raceCode)]);
    assert.equal(grants.filter(result => result.status === 'fulfilled').length, 1);
    const raceGrant = (grants.find(result => result.status === 'fulfilled') as PromiseFulfilledResult<{ resetToken: string }>).value;
    const resets = await Promise.allSettled([service.reset(raceGrant.resetToken, changedPassword, { ipAddress: null, userAgent: undefined }), service.reset(raceGrant.resetToken, changedPassword, { ipAddress: null, userAgent: undefined })]);
    assert.equal(resets.filter(result => result.status === 'fulfilled').length, 1);
    pass('Actual MariaDB locks permit one concurrent verification and one password reset');
    const rollbackUser = await account(), rollbackCode = await issue(rollbackUser.email), rollbackGrant = await service.verify(rollbackUser.email, rollbackCode);
    const auditBefore = await db.securityAuditLog.count({ where: { userId: rollbackUser.id } });
    const rollbackService = createOtpRecovery({ secret: otpSecret, clock: () => now, emailConfigured: () => true,
      hashPassword: value => bcrypt.hash(value, 10), sendOtp: async () => {}, sendChanged: async () => {}, reportFailure: code => { failures.push(code); },
      store: { findGrantOwner: store.findGrantOwner, withAccount: (key, operation) => store.withAccount(key, session => operation({ ...session, save: async row => { if (row.consumedAt) throw Error('TEST_INJECTED_FAILURE'); await session.save(row); } })) },
    });
    await assert.rejects(rollbackService.reset(rollbackGrant.resetToken, changedPassword, { ipAddress: null, userAgent: undefined }));
    const rolledBack = await db.user.findUniqueOrThrow({ where: { id: rollbackUser.id } });
    assert.equal(rolledBack.passwordHash, rollbackUser.passwordHash); assert.equal(rolledBack.tokenVersion, rollbackUser.tokenVersion);
    assert.equal(await db.securityAuditLog.count({ where: { userId: rollbackUser.id } }), auditBefore); assert.equal((await record(rollbackUser.id)).consumed_at, null);
    pass('Injected failure rolls back actual password/version/audit and grant consumption');
    const customerToken = afterLogin.data.data!.accessToken!;
    assert.equal((await call('/admin/dashboard', undefined, customerToken)).status, 403);
    assert.equal((await call('/technicians/me', undefined, customerToken)).status, 403);
    assert.equal((await call('/admin/dashboard')).status, 401);
    for (const role of ['TECHNICIAN', 'ADMIN'] as const) {
      const actor = await account(role), login = await call('/auth/login', { email: actor.email, password: originalPassword });
      assert.equal(login.status, 200); assert.equal(login.data.data!.user!.role, role);
      assert.equal((await call('/auth/me', undefined, login.data.data!.accessToken!)).status, 200);
      if (role === 'TECHNICIAN') assert.equal((await call('/admin/dashboard', undefined, login.data.data!.accessToken!)).status, 403);
      else assert.equal((await call('/admin/dashboard', undefined, login.data.data!.accessToken!)).status, 200);
    }
    pass('Existing CUSTOMER/TECHNICIAN/ADMIN login and role guards remain enforced');
    assert.deepEqual(failures, []);
    return { testsPassed: passed.length, tests: passed, smtp: 'STUB_ONLY', realEmailSent: false };
  } finally {
    await service.whenIdle();
    if (server) await new Promise<void>((resolve, reject) => { server!.close(error => error ? reject(error) : resolve()); server!.closeAllConnections(); });
    // Delete ONLY newly created synthetic fixtures, never pre-existing rows.
    await db.$transaction(async tx => {
      for (const id of created) {
        await tx.$executeRaw`DELETE FROM password_reset_challenges WHERE user_id=${id}`;
        await tx.refreshToken.deleteMany({ where: { userId: id } });
        await tx.securityAuditLog.deleteMany({ where: { userId: id } });
        await tx.user.delete({ where: { id } });
      }
    });
  }
}
