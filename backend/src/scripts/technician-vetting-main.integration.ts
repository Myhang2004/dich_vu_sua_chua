// Only the user-confirmed clone. No migration, application bootstrap, .env or provider.
import fs from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import assert from 'node:assert/strict';
import { randomBytes, createHash } from 'node:crypto';
import express, { type ErrorRequestHandler } from 'express';
import type { Server } from 'node:http';
import bcrypt from 'bcrypt';
import { PrismaMariaDb } from '@prisma/adapter-mariadb';
import { PrismaClient } from '../generated/prisma/client.js';
import { TechnicianVettingService } from '../modules/technician/technician-vetting.service.js';
import { createTechnicianVettingRouter } from '../modules/technician/technician-vetting.routes.js';

const root = 'D:/DATN', database = 'fixlink_vetting_restore_1796471218643_2814938260';
const run = path.join(root, '.cache/technician-vetting/main-preparation/integration', `${Date.now()}_${randomBytes(5).toString('hex')}`);
const report: Record<string, unknown> = { success: false, stage: 'INPUT', port: 3308, target: database,
  main3306Connected: false, sourceTestWritten: false, envFilesRead: false, schemaChanged: false,
  externalApiCalled: false, tests: [] };
const tests = report.tests as string[];
const ids: bigint[] = [], profiles: bigint[] = [];
let password = '', db: PrismaClient | undefined, authDb: { $disconnect(): Promise<void> } | undefined;
let server: Server | undefined, service: TechnicianVettingService | undefined;
let initial: unknown;
const prefix = `vetting_${randomBytes(8).toString('hex')}`;
const hash = (s: string) => createHash('sha256').update(s).digest('hex');
const pass = (s: string) => { tests.push(s); console.log('PASS', s); };
async function identity() {
  const [r] = await db!.$queryRaw<{ db: string; port: number; dir: string }[]>`SELECT DATABASE() AS db, @@port AS port, @@datadir AS dir`;
  assert.ok(r && r.db === database && Number(r.port) === 3308 && r.dir.replaceAll('\\', '/').replace(/\/+$/, '').toLowerCase() === 'd:/datn/.cache/mariadb-payment-3308/data');
}
async function snapshot() {
  const names = await db!.$queryRaw<{ name: string }[]>`SELECT TABLE_NAME AS name FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_TYPE='BASE TABLE' ORDER BY TABLE_NAME`;
  const out: Record<string, unknown> = {};
  for (const { name } of names) {
    assert.match(name, /^[a-zA-Z0-9_]+$/);
    const [count] = await db!.$queryRawUnsafe<{ n: bigint }[]>(`SELECT COUNT(*) AS n FROM \`${name}\``);
    const [sum] = await db!.$queryRawUnsafe<{ Checksum: bigint }[]>(`CHECKSUM TABLE \`${name}\` EXTENDED`);
    const [ddl] = await db!.$queryRawUnsafe<Record<string, string>[]>(`SHOW CREATE TABLE \`${name}\``);
    assert.ok(sum?.Checksum != null);
    out[name] = { count: String(count!.n), checksum: String(sum.Checksum), structure: hash(ddl!['Create Table']!.replace(/AUTO_INCREMENT=\d+\s*/g, '')) };
  }
  return out;
}
async function cleanup() {
  if (!db || !ids.length) return;
  await identity();
  // Only exact fixture IDs created by this run; no bulk cleanup by arbitrary prefix.
  await db.$transaction(async tx => {
    await tx.securityAuditLog.deleteMany({ where: { userId: { in: ids } } });
    await tx.technicianSkill.deleteMany({ where: { technicianId: { in: profiles } } });
    await tx.technicianProfile.deleteMany({ where: { id: { in: profiles }, userId: { in: ids } } });
    await tx.user.deleteMany({ where: { id: { in: ids }, email: { startsWith: prefix + '_' } } });
  });
  // Uploaded evidence is immutable; integration cleanup removes only keys audited for fixtures.
}

try {
  const chunks: Buffer[] = []; let size = 0;
  for await (const chunk of process.stdin) { const b = Buffer.from(chunk); chunks.push(b); size += b.length; assert.ok(size <= 8192); }
  const bytes = Buffer.concat(chunks);
  try { const input = JSON.parse(bytes.toString('utf8')); assert.ok(typeof input.password === 'string' && input.password); password = input.password; input.password = ''; }
  finally { bytes.fill(0); chunks.forEach(b => b.fill(0)); }
  report.stage = 'PREFLIGHT';
  await new Promise<void>((resolve, reject) => { const probe = net.createServer(); probe.once('error', () => reject(Error('STOP_TEST_BACKEND_3001'))); probe.listen(3001, '127.0.0.1', () => probe.close(() => resolve())); });
  const previous = JSON.parse(fs.readFileSync(path.join(root, '.cache/technician-vetting/main-preparation/rehearsals/1796471528708_f274398155/result.json'), 'utf8'));
  assert.ok(previous.success && previous.testsPassed === 10 && previous.target === database && previous.sourceTestUnchanged && previous.tablesVerified === 41 && previous.main3306Connected === false);
  db = new PrismaClient({ adapter: new PrismaMariaDb({ host: '127.0.0.1', port: 3308, user: 'root', password, database,
    connectionLimit: 1, minimumIdle: 0 }), log: [], errorFormat: 'minimal' });
  await identity();
  const [others] = await db.$queryRaw<{ n: bigint }[]>`SELECT COUNT(*) AS n FROM information_schema.PROCESSLIST WHERE DB=DATABASE() AND ID<>CONNECTION_ID()`;
  if (Number(others!.n) !== 0) throw Error('CLOSE_CLONE_SQL_CLIENTS');
  initial = await snapshot();
  fs.mkdirSync(run, { recursive: true });
  fs.writeFileSync(path.join(run, 'clone-before.json'), JSON.stringify(initial, null, 2), { flag: 'wx' });
  const initialFiles = new Set(fs.existsSync(path.join(root, '.cache/technician-vetting/private', database)) ? fs.readdirSync(path.join(root, '.cache/technician-vetting/private', database)) : []);
  // Refuse concurrent fixture runs; file cleanup below compares new names only while DB is exclusive.
  const config = { enabled: true, databaseUrl: `mysql://root:${encodeURIComponent(password)}@127.0.0.1:3308/${database}`, port: 3001, host: '127.0.0.1' };
  service = new TechnicianVettingService(db, config); await service.verifyReady();
  const noEnv = path.join(root, '.cache/technician-vetting/no-env');
  assert.ok(!fs.existsSync(noEnv));
  Object.assign(process.env, { DOTENV_CONFIG_PATH: noEnv, DOTENV_CONFIG_QUIET: 'true', NODE_ENV: 'test',
    APP_HOST: '127.0.0.1', PORT: '3001', DATABASE_URL: config.databaseUrl, DATABASE_CONNECTION_LIMIT: '2',
    JWT_ACCESS_SECRET: randomBytes(48).toString('hex'), JWT_REFRESH_SECRET: randomBytes(48).toString('hex'),
    JWT_ISSUER: 'fixlink-vetting-test', JWT_AUDIENCE: 'fixlink-vetting-test',
    DISABLE_EMAIL: 'true', PASSWORD_RESET_OTP_TEST_ENABLED: 'false', PASSWORD_RESET_OTP_MAIN_ENABLED: 'false',
    PAYMENT_FOUNDATION_ENABLED: 'false', PAYMENT_MAIN_SANDBOX_ENABLED: 'false', PAYPAL_SANDBOX_ENABLED: 'false',
    PAYPAL_WEBHOOK_ENABLED: 'false', PAYPAL_WEBHOOK_MAIN_SANDBOX_ENABLED: 'false', VOUCHER_REWARDS_ENABLED: 'false',
    INSPECTION_BANK_ENABLED: 'false', INCIDENT_AI_ENABLED: 'false', INCIDENT_AI_PERSISTENCE_ENABLED: 'false', INCIDENT_AI_MAIN_ENABLED: 'false',
    GOOGLE_AUTH_TEST_ENABLED: 'false', GOOGLE_AUTH_MAIN_ENABLED: 'false', CORS_ORIGINS: 'http://127.0.0.1:5174' });
  password = '';
  const { authenticate } = await import('../middleware/authenticate.js');
  const { errorHandler } = await import('../middleware/error-handler.js');
  const { createAccessToken } = await import('../shared/security/token.js');
  authDb = (await import('../config/database.js')).prisma;
  const app = express(); app.use(express.json({ limit: '30kb' }));
  app.use('/api/v1/technician-vetting', createTechnicianVettingRouter({ enabled: true, authenticate, getService: () => service! }));
  const diagnosticError: ErrorRequestHandler = (error: unknown, _req, _res, next) => {
    if (error instanceof TypeError) {
      report.lastUnexpectedError = { name: error.name,
        bigintSerialization: /serializ.*bigint/i.test(error.message),
        dateConversion: /toISOString/.test(error.message),
        frames: (error.stack ?? '').split('\n').slice(1).filter(line => /technician-vetting\.(service|routes|integration)/.test(line)).slice(0, 4).map(line => line.trim()) };
    }
    next(error);
  };
  app.use(diagnosticError);
  app.use(errorHandler);
  server = app.listen(3001, '127.0.0.1');
  await new Promise<void>((resolve, reject) => { server!.once('listening', resolve); server!.once('error', reject); });
  const fixtureHash = await bcrypt.hash(randomBytes(24).toString('hex'), 4);
  async function user(role: 'TECHNICIAN' | 'ADMIN' | 'CUSTOMER', suffix: string) {
    await identity();
    const u = await db!.user.create({ data: { email: `${prefix}_${suffix}@example.invalid`, fullName: 'Synthetic vetting test', role, passwordHash: fixtureHash }, select: { id: true } });
    ids.push(u.id);
    report.fixtureUserIds = ids.map(String);
    if (role === 'TECHNICIAN') {
      const p = await db!.technicianProfile.create({ data: { userId: u.id, baseLatitude: 16.05, baseLongitude: 108.2 }, select: { id: true } });
      profiles.push(p.id);
      report.fixtureProfileIds = profiles.map(String);
    }
    return { id: String(u.id), role, token: createAccessToken({ userId: String(u.id), role, tokenVersion: 0 }) };
  }
  const owner = await user('TECHNICIAN', 'owner'), other = await user('TECHNICIAN', 'other');
  const admin = await user('ADMIN', 'admin'), customer = await user('CUSTOMER', 'customer');
  async function request(who: { token: string } | null, endpoint: string, method = 'GET', body?: object | FormData) {
    report.stage = `${method} ${endpoint}`;
    const headers: Record<string, string> = who ? { Authorization: `Bearer ${who.token}` } : {};
    if (body && !(body instanceof FormData)) headers['Content-Type'] = 'application/json';
    return fetch(`http://127.0.0.1:3001/api/v1/technician-vetting${endpoint}`, { method, headers,
      body: body instanceof FormData ? body : body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(20000) });
  }
  async function value(response: Response, status = 200): Promise<any> { assert.equal(response.status, status); return (await response.json() as { data: unknown }).data; }
  const skill = await db.skill.findFirst({ where: { isActive: true }, select: { id: true } }); assert.ok(skill);
  assert.equal((await request(null, '/me')).status, 401);
  assert.equal((await request(customer, '/me')).status, 403);
  assert.equal((await request(owner, `/admin/${owner.id}`)).status, 403);
  pass('Real JWT authentication and CUSTOMER/TECHNICIAN/ADMIN guards enforced');
  let state = await value(await request(owner, '/me'));
  assert.equal(state.version, 0); assert.deepEqual(state.documents, []);
  state = await value(await request(owner, '/me', 'PATCH', { version: 0, bio: 'Synthetic experience', experienceYears: 2, skillIds: [String(skill.id)] }));
  assert.equal(state.version, 1);
  assert.equal((await request(owner, '/me/submit', 'POST', { version: 1 })).status, 422);
  pass('Missing portrait/evidence cannot be submitted');
  const portrait = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jMRsAAAAASUVORK5CYII=', 'base64');
  const image = (kind: string, version: number, bytes = portrait) => {
    const form = new FormData(); form.set('kind', kind); form.set('version', String(version));
    form.set('image', new Blob([new Uint8Array(bytes)], { type: 'image/png' }), 'synthetic.png'); return form;
  };
  state = await value(await request(owner, '/me/images', 'POST', image('PORTRAIT', 1)), 201);
  state = await value(await request(owner, '/me/images', 'POST', image('WORK_PHOTO', 2)), 201);
  assert.equal(state.version, 3); assert.equal(state.documents.length, 1);
  assert.ok(!('storageKey' in state.documents[0]));
  assert.equal((await request(owner, '/me/images', 'POST', image('WORK_PHOTO', 3))).status, 422);
  assert.equal((await request(owner, '/me/images', 'POST', image('CERTIFICATE', 3, Buffer.from('not an image')))).status, 422);
  pass('Private uploads validate signature, deduplicate evidence and omit storage metadata');
  const doc = state.documents[0].id;
  const fileEndpoint = `/documents/${owner.id}/${doc}/content`;
  assert.equal((await request(other, fileEndpoint)).status, 403);
  assert.equal((await request(customer, fileEndpoint)).status, 403);
  assert.equal((await request(null, fileEndpoint)).status, 401);
  const content = await request(admin, fileEndpoint); assert.equal(content.status, 200);
  assert.equal(content.headers.get('cache-control'), 'private, no-store');
  assert.deepEqual(Buffer.from(await content.arrayBuffer()), portrait);
  assert.equal((await fetch(`http://127.0.0.1:3001/uploads/${doc}`)).status, 404);
  pass('Owner/Admin private evidence endpoint works; other users and public uploads cannot read it');
  const submitted = await Promise.all([request(owner, '/me/submit', 'POST', { version: 3 }), request(owner, '/me/submit', 'POST', { version: 3 })]);
  assert.deepEqual(submitted.map(r => r.status).sort(), [200, 409]);
  assert.equal((await request(owner, '/me', 'PATCH', { version: 3, bio: '', experienceYears: 2, skillIds: [String(skill.id)] })).status, 409);
  assert.equal((await request(admin, `/admin/${owner.id}/review`, 'POST', { action: 'APPROVE', version: 2, note: 'Synthetic stale review' })).status, 409);
  pass('Concurrent submissions create one submission; pending edits and stale approval rejected');
  state = await value(await request(admin, `/admin/${owner.id}/review`, 'POST', { action: 'REQUEST_ADDITIONS', version: 3, note: 'Synthetic additional information requested' }));
  assert.equal(state.approvalStatus, 'PENDING'); assert.equal(state.needsAdditions, true);
  state = await value(await request(owner, '/me', 'PATCH', { version: 3, bio: 'Synthetic updated experience', experienceYears: 3, skillIds: [String(skill.id)] }));
  assert.equal(state.version, 4);
  await value(await request(owner, '/me/submit', 'POST', { version: 4 }));
  pass('Request additions and resubmission reuse the profile and existing status enum');
  const approvals = await Promise.all([request(admin, `/admin/${owner.id}/review`, 'POST', { action: 'APPROVE', version: 4, note: 'Synthetic verified evidence' }),
    request(admin, `/admin/${owner.id}/review`, 'POST', { action: 'APPROVE', version: 4, note: 'Synthetic concurrent decision' })]);
  assert.deepEqual(approvals.map(r => r.status).sort(), [200, 409]);
  state = await value(await request(admin, `/admin/${owner.id}`)); assert.equal(state.approvalStatus, 'APPROVED');
  const approved = await db.technicianProfile.findUniqueOrThrow({ where: { userId: BigInt(owner.id) }, select: { workingStatus: true, approvedByUserId: true } });
  assert.equal(approved.workingStatus, 'AVAILABLE'); assert.equal(String(approved.approvedByUserId), admin.id);
  assert.equal(await db.technicianSkill.count({ where: { technicianId: profiles[0], isVerified: true } }), 1);
  pass('Concurrent Admin approval commits once with verified skills and existing AVAILABLE state');
  const audits = await db.securityAuditLog.findMany({ where: { userId: { in: ids } }, select: { metadata: true } });
  const actions = audits.map(a => (a.metadata as { action?: string })?.action);
  assert.equal(actions.filter(a => a === 'TECHNICIAN_VETTING_SUBMITTED').length, 2);
  assert.equal(actions.filter(a => a === 'TECHNICIAN_VETTING_REVIEWED').length, 2);
  pass('Submission and decisions have one durable audit per successful action');
  assert.equal((await request(owner, '/me/images', 'POST', image('WORK_PHOTO', 4))).status, 409);
  pass('Approved profile cannot silently replace its reviewed evidence');
  // The second fixture covers rejection/revision without touching any real KTV.
  await value(await request(other, '/me', 'PATCH', { version: 0, bio: 'Synthetic second profile', experienceYears: 0, skillIds: [String(skill.id)] }));
  await value(await request(other, '/me/images', 'POST', image('PORTRAIT', 1)), 201);
  await value(await request(other, '/me/images', 'POST', image('EXPERIENCE', 2)), 201);
  await value(await request(other, '/me/submit', 'POST', { version: 3 }));
  await value(await request(admin, `/admin/${other.id}/review`, 'POST', { action: 'REJECT', version: 3, note: 'Synthetic rejection for resubmission test' }));
  state = await value(await request(other, '/me', 'PATCH', { version: 3, bio: 'Synthetic corrected profile', experienceYears: 1, skillIds: [String(skill.id)] }));
  assert.equal(state.version, 4); assert.equal(state.approvalStatus, 'PENDING');
  await value(await request(other, '/me/submit', 'POST', { version: 4 }));
  pass('Rejected KTV can revise and resubmit the same profile');
  const allAudits = await db.securityAuditLog.findMany({ where: { userId: { in: ids } }, select: { metadata: true } });
  server.closeAllConnections(); await new Promise<void>(resolve => server!.close(() => resolve())); server = undefined;
  await authDb.$disconnect(); authDb = undefined;
  await cleanup();
  const createdFileKeys = new Set(allAudits.map(a => (a.metadata as { snapshot?: { file?: { storageKey?: string } } })?.snapshot?.file?.storageKey).filter((k): k is string => typeof k === 'string'));
  for (const name of createdFileKeys) {
    assert.ok(!initialFiles.has(name)); assert.match(name, /^[a-f0-9-]{36}\.(png|jpg|webp)$/);
    await service.files.discardUnreferencedUpload(name);
  }
  assert.deepEqual(fs.readdirSync(service.files.directory).sort(), [...initialFiles].sort());
  assert.deepEqual(await snapshot(), initial);
  report.syntheticFixturesRemoved = true; report.oldRowsAndSchemaUnchanged = true;
  report.stage = 'FINAL_COMPARISON';
  report.autoIncrementNotice = 'Synthetic tests advance sequences in disposable clone only; sequences are not reset.';
  report.testsPassed = tests.length; report.success = true; report.stage = 'COMPLETE';
} catch (error) {
  report.code = error instanceof Error && /^[A-Z][A-Z0-9_]+$/.test(error.message) ? error.message : 'VETTING_INTEGRATION_STOP';
  if (error && typeof error === 'object' && 'code' in error && typeof error.code === 'string' && /^[A-Z0-9_]+$/.test(error.code)) report.errorCode = error.code;
  process.exitCode = 1;
  // On failure keep fixtures for diagnosis; never automatically reset/retry/repair.
} finally {
  password = ''; server?.closeAllConnections(); server?.close();
  await authDb?.$disconnect(); await db?.$disconnect();
  fs.mkdirSync(run, { recursive: true }); fs.writeFileSync(path.join(run, 'result.json'), JSON.stringify(report, null, 2), { flag: 'wx' });
  console.log('Audit:', path.join(run, 'result.json')); console.log(JSON.stringify(report, null, 2));
  if (!report.success) console.error('STOPPED. Return to chat; do not rerun, reset or migrate.');
}
