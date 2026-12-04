import fs from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID, createHash } from 'node:crypto';
import bcrypt from 'bcrypt';
import { PrismaMariaDb } from '@prisma/adapter-mariadb';
import { PrismaClient } from '../generated/prisma/client.js';
import { createGoogleAuthService } from '../modules/auth/google-auth.service.js';
import { assertGoogleDatabaseReady } from '../modules/auth/google-auth.readiness.js';

const root = 'D:/DATN', database = 'fixlink_payment_test', origin = 'http://127.0.0.1:5174';
const clientId = '226108373511-4jv8r6l837jnnfoo8bv4v5703r21dt4n.apps.googleusercontent.com';
const run = path.join(root, '.cache/google-auth/integration', `${Date.now()}_${randomBytes(5).toString('hex')}`);
const report: Record<string, unknown> = { success: false, stage: 'INPUT', port: 3308, target: database,
  main3306Connected: false, mainEnvRead: false, sqlSchemaChanged: false, provider: 'STUB_ONLY', realGoogleLogin: false, tests: [] };
const tests = report.tests as string[];
const sha = (v: string) => createHash('sha256').update(v).digest('hex');
const userIds = new Set<bigint>(), challengeIds = new Set<string>();
const fixtureEmails = new Set<string>();
let db: PrismaClient | undefined, runtimeDb: PrismaClient | undefined, cleanupStarted = false;
let password = '', initial: unknown, mode: 'integration' | 'diagnose' = 'integration';
const fixturePrefix = `google_${randomBytes(10).toString('hex')}`;
const fixturePassword = randomBytes(24).toString('base64url');
let fixtureHash = '';
const pass = (name: string) => { tests.push(name); console.log('PASS', name); };
async function target() {
  const [r] = await db!.$queryRaw<Array<{ db: string; port: bigint; dir: string }>>`SELECT DATABASE() AS db,@@port AS port,@@datadir AS dir`;
  assert.ok(r && r.db === database && Number(r.port) === 3308 && r.dir.replaceAll('\\', '/').replace(/\/+$/, '').toLowerCase() === 'd:/datn/.cache/mariadb-payment-3308/data');
}
async function snapshot() {
  const names = await db!.$queryRaw<Array<{ name: string }>>`SELECT TABLE_NAME AS name FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_TYPE='BASE TABLE' ORDER BY TABLE_NAME`;
  const rows: Record<string, unknown> = {};
  for (const { name } of names) {
    assert.match(name, /^[a-zA-Z0-9_]+$/);
    const [count] = await db!.$queryRawUnsafe<Array<{ n: bigint }>>(`SELECT COUNT(*) AS n FROM \`${name}\``);
    const [sum] = await db!.$queryRawUnsafe<Array<{ Checksum: bigint }>>(`CHECKSUM TABLE \`${name}\` EXTENDED`);
    const [ddl] = await db!.$queryRawUnsafe<Array<Record<string, string>>>(`SHOW CREATE TABLE \`${name}\``);
    rows[name] = { count: String(count!.n), checksum: String(sum!.Checksum),
      // Fixtures consume auto-increment values. Never reset a table's sequence to hide this.
      schema: sha(ddl!['Create Table']!.replace(/AUTO_INCREMENT=\d+\s*/g, '')) };
  }
  return rows;
}
try {
  const chunks: Buffer[] = []; let bytesRead = 0;
  for await (const chunk of process.stdin) { const bytes = Buffer.from(chunk); chunks.push(bytes); bytesRead += bytes.length; if (bytesRead > 8192) throw Error('INPUT_TOO_LARGE'); }
  const bytes = Buffer.concat(chunks);
  try {
    const input = JSON.parse(bytes.toString('utf8')) as { password: string; mode?: 'integration' | 'diagnose' };
    assert.ok(input.password); password = input.password; input.password = '';
    if (input.mode !== undefined && !['integration', 'diagnose'].includes(input.mode)) throw Error('INVALID_MODE');
    mode = input.mode ?? 'integration'; report.mode = mode;
  }
  finally { bytes.fill(0); chunks.forEach(c => c.fill(0)); }
  report.stage = 'PREFLIGHT_PORT';
  await new Promise<void>((resolve, reject) => { const probe = net.createServer(); probe.once('error', () => reject(Error('STOP_TEST_BACKEND_3001'))); probe.listen(3001, '127.0.0.1', () => probe.close(() => resolve())); });
  const config = { enabled: true, clientId, nodeEnv: 'test', host: '127.0.0.1', port: 3001,
    databaseUrl: `mysql://root:${encodeURIComponent(password)}@127.0.0.1:3308/${database}`, frontendOrigin: origin };
  // Preflight must own exactly one connection: MariaDB defaults minimumIdle to
  // connectionLimit, otherwise our own idle pool connections look like outsiders.
  db = new PrismaClient({ adapter: new PrismaMariaDb({ host: '127.0.0.1', port: 3308, user: 'root', password, database, connectionLimit: 1, minimumIdle: 0 }), log: [], errorFormat: 'minimal' });
  let readinessQuery = 0;
  const reader = { $queryRawUnsafe: async (sql: string, ...values: unknown[]) => {
    report.stage = `PREFLIGHT_READINESS_QUERY_${++readinessQuery}`;
    return db!.$queryRawUnsafe(sql, ...values);
  } } as Pick<PrismaClient, '$queryRawUnsafe'>;
  await assertGoogleDatabaseReady(reader, config);
  report.schemaReady = true;
  report.stage = 'PREFLIGHT_TARGET'; await target();
  report.stage = 'PREFLIGHT_IDLE_CLIENTS';
  const [others] = await db.$queryRaw<Array<{ n: bigint }>>`SELECT COUNT(*) AS n FROM information_schema.PROCESSLIST WHERE DB=DATABASE() AND ID<>CONNECTION_ID()`;
  report.otherDatabaseConnections = Number(others!.n);
  if (Number(others!.n) !== 0) throw Error('TEST_DATABASE_HAS_OTHER_CONNECTIONS');
  report.stage = 'PREFLIGHT_SNAPSHOT';
  const baseline = await snapshot();
  report.snapshotTables = Object.keys(baseline).length;
  if (mode === 'diagnose') {
    report.success = true; report.stage = 'DIAGNOSIS_COMPLETE';
  } else {
  report.stage = 'OPEN_INTEGRATION_POOL';
  await db.$disconnect();
  db = new PrismaClient({ adapter: new PrismaMariaDb({ host: '127.0.0.1', port: 3308, user: 'root', password, database, connectionLimit: 6, minimumIdle: 0 }), log: [], errorFormat: 'minimal' });
  await target();
  initial = baseline;
  // No dotenv main-file load. Configure the imported session/password modules for TEST only.
  Object.assign(process.env, {
    DOTENV_CONFIG_PATH: path.join(root, '.cache/google-auth/no-env'), DOTENV_CONFIG_QUIET: 'true', NODE_ENV: 'test', APP_HOST: '127.0.0.1', PORT: '3001',
    DATABASE_URL: config.databaseUrl, WEB_APP_URL: origin, CORS_ORIGINS: origin,
    JWT_ACCESS_SECRET: randomBytes(48).toString('hex'), JWT_REFRESH_SECRET: randomBytes(48).toString('hex'),
    JWT_ISSUER: 'fixlink-google-test', JWT_AUDIENCE: 'fixlink-google-test', BCRYPT_ROUNDS: '10',
    AUTH_COOKIE_NAME: 'fixlink_google_test_refresh', COOKIE_SECURE: 'false', COOKIE_SAME_SITE: 'strict',
    DISABLE_EMAIL: 'true', GOOGLE_AUTH_TEST_ENABLED: 'true', GOOGLE_AUTH_CLIENT_ID: clientId,
    PASSWORD_RESET_OTP_TEST_ENABLED: 'false', PASSWORD_RESET_OTP_MAIN_ENABLED: 'false',
    PAYMENT_FOUNDATION_ENABLED: 'false', PAYMENT_MAIN_SANDBOX_ENABLED: 'false', PAYPAL_SANDBOX_ENABLED: 'false', PAYPAL_WEBHOOK_ENABLED: 'false', PAYPAL_WEBHOOK_MAIN_SANDBOX_ENABLED: 'false',
    VOUCHER_REWARDS_ENABLED: 'false', INSPECTION_BANK_ENABLED: 'false', INCIDENT_AI_ENABLED: 'false', INCIDENT_AI_PERSISTENCE_ENABLED: 'false', INCIDENT_AI_MAIN_ENABLED: 'false',
  });
  const auth = await import('../modules/auth/auth.service.js');
  runtimeDb = (await import('../config/database.js')).prisma;
  const verifyPassword = (plain: string, hash: string) => bcrypt.compare(plain, hash);
  fixtureHash = await bcrypt.hash(fixturePassword, 10);
  let providerCalls = 0;
  const proofs = new Map<string, object>();
  const deps = { db, clientId, frontendOrigin: origin, lockAttempts: 5, lockMinutes: 15,
    hashPassword: (v: string) => bcrypt.hash(v, 10), verifyPassword, createSession: auth.createSession,
    verifyToken: async (credential: string) => { providerCalls++; const proof = proofs.get(credential); if (!proof) throw Error('STUB_PROVIDER_REJECTED'); return proof; } };
  const service = createGoogleAuthService(deps);
  const context = { origin, browserSecret: undefined as string | undefined, ipAddress: '127.0.0.1', userAgent: 'FixLink Google isolated test' };
  async function attempt(subject: string, email: string, engine = service) {
    const c = await engine.challenge(); challengeIds.add(c.challengeId);
    const credential = randomUUID(); proofs.set(credential, { iss: 'https://accounts.google.com', aud: clientId, sub: subject, email,
      email_verified: true, iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 300, nonce: c.nonce, name: 'Google Test Only' });
    return { c, credential, context: { ...context, browserSecret: c.browserSecret } };
  }
  async function fixture(role: 'CUSTOMER' | 'TECHNICIAN' | 'ADMIN' = 'CUSTOMER', status: 'ACTIVE' | 'BLOCKED' = 'ACTIVE') {
    const email = `${fixturePrefix}_${randomBytes(3).toString('hex')}@gmail.com`; fixtureEmails.add(email);
    const u = await db!.user.create({ data: { email, fullName: 'Google Test Only', passwordHash: fixtureHash, role, status, passwordChangedAt: new Date() } });
    userIds.add(u.id); return u;
  }
  report.stage = 'SERVICE_INTEGRATION';
  const newEmail = `${fixturePrefix}_new@gmail.com`, subject = `${fixturePrefix}-subject`;
  fixtureEmails.add(newEmail);
  const first = await attempt(subject, newEmail);
  const registered = await service.login(first.c.challengeId, first.credential, first.context);
  assert.equal(registered.kind, 'SESSION');
  if (registered.kind !== 'SESSION') throw Error('EXPECTED_SESSION');
  const createdId = BigInt(registered.session.user.id); userIds.add(createdId);
  assert.equal(registered.session.user.role, 'CUSTOMER');
  const [owner] = await db.$queryRaw<Array<{ id: bigint }>>`SELECT user_id AS id FROM google_identities WHERE google_subject=${subject}`;
  assert.equal(owner!.id, createdId);
  assert.equal(await db.refreshToken.count({ where: { userId: createdId } }), 1);
  pass('Actual service registers CUSTOMER with identity, audit and existing refresh-session storage');
  await assert.rejects(service.login(first.c.challengeId, first.credential, first.context));
  assert.equal(await db.refreshToken.count({ where: { userId: createdId } }), 1);
  pass('Consumed Google challenge cannot issue another session');
  const repeat = await attempt(subject, newEmail);
  const returning = await service.login(repeat.c.challengeId, repeat.credential, repeat.context);
  assert.equal(returning.kind === 'SESSION' ? returning.session.user.id : '', String(createdId));
  pass('Returning Google subject resolves the same customer');
  const noOrigin = await attempt(subject, newEmail); const beforeCalls = providerCalls;
  await assert.rejects(service.login(noOrigin.c.challengeId, noOrigin.credential, { ...noOrigin.context, origin: undefined }));
  await assert.rejects(service.login(noOrigin.c.challengeId, noOrigin.credential, { ...noOrigin.context, browserSecret: undefined }));
  assert.equal(providerCalls, beforeCalls);
  pass('Missing Origin/cookie is rejected before the provider');
  const account = await fixture(); const link = await attempt(`${fixturePrefix}-link`, account.email);
  const pending = await service.login(link.c.challengeId, link.credential, link.context);
  assert.equal(pending.kind, 'LINK_REQUIRED'); assert.equal(await db.refreshToken.count({ where: { userId: account.id } }), 0);
  const [unlinked] = await db.$queryRaw<Array<{ n: bigint }>>`SELECT COUNT(*) AS n FROM google_identities WHERE user_id=${account.id}`;
  assert.equal(Number(unlinked!.n), 0); pass('Same-email existing account is never silently linked or logged in');
  await assert.rejects(service.link(link.c.challengeId, fixturePassword, false, link.context));
  await assert.rejects(service.link(link.c.challengeId, 'wrong-password', true, link.context));
  const [failed] = await db.$queryRaw<Array<{ n: number | bigint }>>`SELECT failed_attempts AS n FROM google_auth_challenges WHERE id=${link.c.challengeId}`;
  assert.equal(Number(failed!.n), 1); pass('Link requires explicit consent and commits a failed-password attempt');
  const linked = await service.link(link.c.challengeId, fixturePassword, true, link.context);
  assert.equal(linked.user.id, String(account.id));
  const unchanged = await db.user.findUniqueOrThrow({ where: { id: account.id } });
  assert.equal(unchanged.passwordHash, account.passwordHash); assert.equal(unchanged.tokenVersion, account.tokenVersion);
  await assert.rejects(service.link(link.c.challengeId, fixturePassword, true, link.context));
  pass('Explicit link succeeds once without changing the old password or token version');
  const locked = await fixture(); const lockAttempt = await attempt(`${fixturePrefix}-lock`, locked.email);
  await service.login(lockAttempt.c.challengeId, lockAttempt.credential, lockAttempt.context);
  for (let n = 0; n < 5; n++) await assert.rejects(service.link(lockAttempt.c.challengeId, 'wrong', true, lockAttempt.context));
  assert.ok((await db.user.findUniqueOrThrow({ where: { id: locked.id } })).lockedUntil);
  await assert.rejects(service.link(lockAttempt.c.challengeId, fixturePassword, true, lockAttempt.context));
  const restart = await attempt(`${fixturePrefix}-lock`, locked.email);
  await assert.rejects(service.login(restart.c.challengeId, restart.credential, restart.context));
  pass('Five failed link attempts lock the account; a fresh challenge cannot bypass it');
  for (const [role, status] of [['ADMIN', 'ACTIVE'], ['TECHNICIAN', 'ACTIVE'], ['CUSTOMER', 'BLOCKED']] as const) {
    const u = await fixture(role, status), a = await attempt(`${fixturePrefix}-${role}-${status}`, u.email);
    await assert.rejects(service.login(a.c.challengeId, a.credential, a.context));
  }
  pass('Admin, technician and blocked accounts cannot use customer Google login');
  const resetAccount = await fixture(), resetLink = await attempt(`${fixturePrefix}-reset`, resetAccount.email);
  await service.login(resetLink.c.challengeId, resetLink.credential, resetLink.context);
  await db.user.update({ where: { id: resetAccount.id }, data: { tokenVersion: { increment: 1 } } });
  await assert.rejects(service.link(resetLink.c.challengeId, fixturePassword, true, resetLink.context));
  pass('Credential version change invalidates an outstanding link challenge');
  const rollbackAccount = await fixture(), badService = createGoogleAuthService({ ...deps, createSession: async () => { throw Error('INJECTED_AUDIT_SESSION_FAILURE'); } });
  const rollback = await attempt(`${fixturePrefix}-rollback`, rollbackAccount.email, badService);
  await badService.login(rollback.c.challengeId, rollback.credential, rollback.context);
  await assert.rejects(badService.link(rollback.c.challengeId, fixturePassword, true, rollback.context));
  const [rolled] = await db.$queryRaw<Array<{ n: bigint }>>`SELECT COUNT(*) AS n FROM google_identities WHERE user_id=${rollbackAccount.id}`;
  const [unconsumed] = await db.$queryRaw<Array<{ consumed: Date | null }>>`SELECT consumed_at AS consumed FROM google_auth_challenges WHERE id=${rollback.c.challengeId}`;
  assert.equal(Number(rolled!.n), 0); assert.equal(unconsumed!.consumed, null);
  assert.equal(await db.securityAuditLog.count({ where: { userId: rollbackAccount.id, eventType: 'LOGIN_SUCCESS' } }), 0);
  pass('Session failure rolls back identity, consumed state and success audit atomically');
  const concurrent = await attempt(subject, newEmail);
  const outcomes = await Promise.allSettled([0, 1].map(() => service.login(concurrent.c.challengeId, concurrent.credential, concurrent.context)));
  assert.equal(outcomes.filter(o => o.status === 'fulfilled').length, 1);
  pass('Concurrent logins on one challenge create exactly one session');
  const oldLogin = await auth.login({ email: account.email, password: fixturePassword }, context);
  assert.equal(oldLogin.user.id, String(account.id));
  pass('Existing password login still works for an explicitly linked customer');
  report.testsPassed = tests.length; report.stage = 'CLEANUP'; cleanupStarted = true;
  }
} catch (error) {
  report.code = error instanceof Error && /^[A-Z][A-Z0-9_]+$/.test(error.message) ? error.message : 'GOOGLE_INTEGRATION_STOP';
  if (error && typeof error === 'object' && 'code' in error && /^P\d{4}$/.test(String(error.code))) report.prismaErrorCode = error.code;
  if (error instanceof Error) report.errorType = /^[A-Za-z0-9_]+$/.test(error.name) ? error.name : 'Error';
  // Record only bounded codes/numbers, never messages, SQL contents, tokens or credentials.
  let current: unknown = error;
  const causes: Array<Record<string, string | number>> = [];
  for (let depth = 0; depth < 4 && current && typeof current === 'object'; depth++) {
    const obj = current as { code?: unknown; errno?: unknown; cause?: unknown };
    const safe: Record<string, string | number> = {};
    if (typeof obj.code === 'string' && /^[A-Z][A-Z0-9_]{1,60}$/.test(obj.code)) safe.code = obj.code;
    if (typeof obj.errno === 'number' && Number.isInteger(obj.errno)) safe.errno = obj.errno;
    if (Object.keys(safe).length) causes.push(safe);
    current = obj.cause;
  }
  if (causes.length) report.safeErrorCodes = causes;
  process.exitCode = 1;
} finally {
  password = '';
  if (db && initial) {
    try {
      await target();
      // Include any newly-created test account if an assertion failed immediately after registration.
      const fixtures = await db.user.findMany({ where: { email: { in: [...fixtureEmails] } }, select: { id: true } });
      fixtures.forEach(u => userIds.add(u.id));
      await db.$transaction(async tx => {
        for (const id of challengeIds) await tx.$executeRaw`DELETE FROM google_auth_challenges WHERE id=${id}`;
        for (const id of userIds) {
          await tx.$executeRaw`DELETE FROM google_identities WHERE user_id=${id}`;
          await tx.refreshToken.deleteMany({ where: { userId: id } });
          await tx.securityAuditLog.deleteMany({ where: { userId: id } });
          await tx.user.delete({ where: { id } });
        }
      }, { timeout: 10000 });
      assert.deepEqual(await snapshot(), initial);
      report.existingRowsAndSchemasUnchanged = true; report.syntheticFixturesRemoved = true;
      report.autoIncrementMayAdvance = true;
      if (cleanupStarted && !process.exitCode) { report.success = true; report.stage = 'COMPLETE'; }
    } catch { report.cleanupVerified = false; report.code = 'FIXTURE_CLEANUP_OR_BASELINE_CHECK_FAILED'; process.exitCode = 1; }
  }
  await runtimeDb?.$disconnect(); await db?.$disconnect();
  fs.mkdirSync(run, { recursive: true });
  fs.writeFileSync(path.join(run, 'result.json'), JSON.stringify(report, null, 2), { flag: 'wx' });
  console.log('Audit:', path.join(run, 'result.json')); console.log(JSON.stringify(report, null, 2));
  if (!report.success) console.error('STOPPED. Do not rerun, reset or migrate. Return to chat.');
}
