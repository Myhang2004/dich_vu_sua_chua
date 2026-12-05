import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { PrismaClient } from '../../generated/prisma/client.js';
import { TechnicianVettingService } from './technician-vetting.service.js';

// Offline only: no database, disk writes, credentials or application startup.
function fixture(status = 'APPROVED', actorRole = 'ADMIN') {
  let avatarUrl: string | null = null;
  let discarded = 0;
  const writes: string[] = [];
  const key = '11111111-1111-4111-8111-111111111111.png';
  const tx = {
    user: {
      findUnique: async () => ({ role: actorRole, status: 'ACTIVE' }),
      findUniqueOrThrow: async () => ({ role: 'TECHNICIAN', status: 'ACTIVE', fullName: 'Fixture', avatarUrl }),
      update: async ({ data }: { data: { avatarUrl: string } }) => { avatarUrl = data.avatarUrl; writes.push('avatar'); return { id: 1n }; },
    },
    technicianProfile: {
      findUniqueOrThrow: async () => ({ id: 1n, approvalStatus: status, workingStatus: 'BUSY' }),
      findUnique: async () => ({ approvalStatus: status, user: { role: 'TECHNICIAN', status: 'ACTIVE', avatarUrl } }),
    },
    technicianSkill: { findMany: async () => [] },
    securityAuditLog: { create: async () => { writes.push('audit'); } },
    $queryRaw: async (s: TemplateStringsArray) => s.join('').includes('FOR UPDATE') ? [{ id: 1n }] : [{ documents: null, version: 2, submittedVersion: 2, submittedAt: new Date(), needsAdditions: 0, reviewNote: 'Approved' }],
  };
  const db = {
    $queryRaw: async (s: TemplateStringsArray) => s.join('').includes('@@datadir')
      ? [{ db: 'fixlink_vetting_restore_1796462100369_e8e8a42d6e', port: 3308, dir: 'D:/DATN/.cache/mariadb-payment-3308/data/' }]
      : ['vetting_documents', 'vetting_review_note', 'vetting_version', 'vetting_submitted_version', 'vetting_submitted_at', 'vetting_needs_additions'].map(name => ({ name })),
    $transaction: async (fn: (client: unknown) => unknown) => fn(tx),
  } as unknown as PrismaClient;
  const service = new TechnicianVettingService(db, { enabled: true, databaseUrl: 'mysql://offline@127.0.0.1:3308/fixlink_vetting_restore_1796462100369_e8e8a42d6e', port: 3001, host: '127.0.0.1' });
  service.files.put = async () => ({ storageKey: key, sha256: '0'.repeat(64), mimeType: 'image/png', sizeBytes: 1, uploadedAt: new Date().toISOString() });
  service.files.read = async () => Buffer.from('image');
  service.files.discardUnreferencedUpload = async () => { discarded++; };
  return { service, writes, key, discarded: () => discarded, setAvatar: () => { avatarUrl = `/api/v1/technician-vetting/portraits/1/${key}`; } };
}
const image = { buffer: Buffer.from('image'), mimetype: 'image/png', size: 5 };
const admin = { id: '9', role: 'ADMIN' };

test('Admin changes only avatar and audit; approved revision and skills remain intact', async () => {
  const f = fixture(); await f.service.verifyReady();
  const result = await f.service.updateApprovedPortrait(admin, '1', null, image);
  assert.deepEqual(f.writes, ['avatar', 'audit']);
  assert.equal(result.approvalStatus, 'APPROVED'); assert.equal(result.version, 2); assert.equal(result.submittedVersion, 2);
  assert.equal(result.reviewNote, 'Approved'); assert.ok(result.avatarUrl?.endsWith(f.key));
  await assert.rejects(f.service.updateApprovedPortrait(admin, '1', null, image), { code: 'VETTING_PORTRAIT_CONFLICT' });
  assert.equal(f.discarded(), 1); assert.deepEqual(f.writes, ['avatar', 'audit']);
});
test('Unapproved profiles cannot use the approved-avatar shortcut', async () => {
  const f = fixture('PENDING'); await f.service.verifyReady();
  await assert.rejects(f.service.updateApprovedPortrait(admin, '1', null, image), { code: 'VETTING_PORTRAIT_CONFLICT' });
  assert.deepEqual(f.writes, []); assert.equal(f.discarded(), 1);
});
test('Customer cannot upload an approved technician avatar', async () => {
  const f = fixture(); await f.service.verifyReady();
  await assert.rejects(f.service.updateApprovedPortrait({ id: '2', role: 'CUSTOMER' }, '1', null, image), { code: 'VETTING_ADMIN_REQUIRED' });
  assert.deepEqual(f.writes, []);
});
test('Authenticated customers can read only the current approved portrait', async () => {
  const f = fixture('APPROVED', 'CUSTOMER'); await f.service.verifyReady();
  f.setAvatar();
  const current = await f.service.readPortrait({ id: '2', role: 'CUSTOMER' }, '1', f.key);
  assert.equal(current.mimeType, 'image/png');
  await assert.rejects(f.service.readPortrait({ id: '2', role: 'CUSTOMER' }, '1', '22222222-2222-4222-8222-222222222222.png'), { code: 'VETTING_FILE_NOT_FOUND' });
  assert.deepEqual(f.writes, []);
});
test('Customer cannot read an unapproved portrait or private evidence', async () => {
  const f = fixture('PENDING', 'CUSTOMER'); await f.service.verifyReady(); f.setAvatar();
  const customer = { id: '2', role: 'CUSTOMER' };
  await assert.rejects(f.service.readPortrait(customer, '1', f.key), { code: 'VETTING_FILE_NOT_FOUND' });
  await assert.rejects(f.service.readDocument(customer, '1', '11111111-1111-4111-8111-111111111111'), { code: 'VETTING_ACCESS_DENIED' });
});
