import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { PrismaClient } from '../../generated/prisma/client.js';
import { TechnicianVettingService } from './technician-vetting.service.js';

// Raw MySQL UNSIGNED integers can be returned as bigint by Prisma.
// No connection, file I/O, application bootstrap or .env is used here.
function fixture(raw: Record<string, unknown>) {
  const profile = { id: 1n, userId: 1n, bio: null, experienceYears: 2, approvalStatus: 'PENDING',
    workingStatus: 'OFFLINE', approvedAt: null, approvedByUserId: null };
  const tx = {
    user: { findUnique: async () => ({ role: 'TECHNICIAN', status: 'ACTIVE' }),
      findUniqueOrThrow: async () => ({ fullName: 'Synthetic', avatarUrl: null, role: 'TECHNICIAN', status: 'ACTIVE' }) },
    technicianProfile: { findUniqueOrThrow: async () => profile },
    technicianSkill: { findMany: async () => [] },
    $queryRaw: async (strings: TemplateStringsArray) => strings.join('').includes('FOR UPDATE') ? [{ id: 1n }] : [raw],
  };
  const db = {
    $queryRaw: async (strings: TemplateStringsArray) => strings.join('').includes('@@datadir')
      ? [{ db: 'fixlink_vetting_restore_1796462100369_e8e8a42d6e', port: 3308n, dir: 'D:\\DATN\\.cache\\mariadb-payment-3308\\data\\' }]
      : ['vetting_documents', 'vetting_review_note', 'vetting_version', 'vetting_submitted_version', 'vetting_submitted_at', 'vetting_needs_additions'].map(name => ({ name })),
    $transaction: async (fn: (client: unknown) => unknown) => fn(tx),
  } as unknown as PrismaClient;
  return new TechnicianVettingService(db, { enabled: true, databaseUrl: 'mysql://offline@127.0.0.1:3308/fixlink_vetting_restore_1796462100369_e8e8a42d6e', port: 3001, host: '127.0.0.1' });
}
const base = { documents: null, version: null, submittedVersion: null, submittedAt: null, needsAdditions: null, reviewNote: null };

test('Legacy NULL fields produce a JSON-safe draft response', async () => {
  const service = fixture(base); await service.verifyReady();
  const result = await service.get({ id: '1', role: 'TECHNICIAN' });
  assert.equal(result.version, 0); assert.doesNotThrow(() => JSON.stringify(result));
});
test('Raw UNSIGNED bigint fields are normalized before comparison and JSON response', async () => {
  const service = fixture({ ...base, version: 1n, submittedVersion: 1n, needsAdditions: 0n, submittedAt: new Date('2026-12-05T00:00:00Z') });
  await service.verifyReady();
  const result = await service.get({ id: '1', role: 'TECHNICIAN' });
  assert.equal(result.version, 1); assert.equal(result.submittedVersion, 1);
  assert.equal(result.needsAdditions, false);
  assert.doesNotThrow(() => JSON.stringify(result));
});
test('Raw UNSIGNED number fields and additions flag keep their intended meanings', async () => {
  const service = fixture({ ...base, version: 2, submittedVersion: 2, needsAdditions: 1 });
  await service.verifyReady();
  const result = await service.get({ id: '1', role: 'TECHNICIAN' });
  assert.equal(result.version, 2); assert.equal(result.needsAdditions, true);
});
test('Stored out-of-range versions are rejected rather than silently rounded', async () => {
  const service = fixture({ ...base, version: 9007199254740993n });
  await service.verifyReady();
  await assert.rejects(service.get({ id: '1', role: 'TECHNICIAN' }), e => e instanceof Error && 'code' in e && e.code === 'VETTING_STORED_VERSION_INVALID');
});
