import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assertVettingPrivateAccess, assertVettingTestTarget, planVettingReview, publicVettingSummary,
  validateVettingSubmission, vettingDocumentsSchema } from './technician-vetting.policy.js';

const document = { id: '610f7439-8ba3-4cb5-84a2-3598848b4f81', kind: 'WORK_PHOTO',
  storageKey: 'bb1aa35d-3313-41b2-84ee-879516a8b4f1.jpg', mimeType: 'image/jpeg',
  sizeBytes: 1024, sha256: 'a'.repeat(64), uploadedAt: '2026-12-05T00:00:00Z' };
const submission = { portraitOwned: true, skillIds: ['1'], experienceYears: 0, documents: [document], ownedStorageKeys: new Set([document.storageKey]) };
const review = { actorRole: 'ADMIN', currentVersion: 2, submittedVersion: 2, submittedAt: new Date('2026-12-05T00:00:00Z'),
  approvalStatus: 'PENDING' as const, needsAdditions: false, review: { action: 'APPROVE', version: 2, note: 'Đã kiểm tra minh chứng' } };
const code = (expected: string) => (error: unknown) => error instanceof Error && 'code' in error && error.code === expected;

test('Disabled rules do not require any database configuration', () => {
  assert.doesNotThrow(() => assertVettingTestTarget({ enabled: false, databaseUrl: 'invalid', port: 3000, host: 'any' }));
});
test('Enabled rules only allow isolated clone / loopback backend 3001', () => {
  const config = { enabled: true, databaseUrl: 'mysql://test@127.0.0.1:3308/fixlink_vetting_restore_1796462100369_e8e8a42d6e', port: 3001, host: '127.0.0.1' };
  assert.doesNotThrow(() => assertVettingTestTarget(config));
  for (const changes of [{ port: 3000 }, { host: '0.0.0.0' }, { databaseUrl: config.databaseUrl.replace('3308', '3306') },
    { databaseUrl: config.databaseUrl.replace(/fixlink_vetting_restore_.+$/, 'fixlink_payment_test') }, { databaseUrl: config.databaseUrl + '?database=other' }]) {
    assert.throws(() => assertVettingTestTarget({ ...config, ...changes }), code('VETTING_TEST_TARGET_REJECTED'));
  }
});
test('Work photos or experience proof substitute for optional certificates', () => {
  assert.equal(validateVettingSubmission(submission).length, 1);
  assert.equal(validateVettingSubmission({ ...submission, documents: [{ ...document, kind: 'EXPERIENCE' }] }).length, 1);
});
test('Portrait, skills, experience and at least one proof are required', () => {
  for (const changes of [{ portraitOwned: false }, { skillIds: [] }, { skillIds: ['1', '1'] }, { experienceYears: -1 },
    { experienceYears: 1.5 }, { experienceYears: 61 }, { documents: [] }]) assert.throws(() => validateVettingSubmission({ ...submission, ...changes }));
});
test('Reject oversized files, unsupported MIME, paths, extra data and duplicates', () => {
  for (const changes of [{ sizeBytes: 5242881 }, { mimeType: 'application/pdf' }, { storageKey: '../secret.jpg' },
    { storageKey: 'https://host/private.jpg' }, { mimeType: 'image/png' }, { sha256: 'x' }, { publicUrl: '/uploads/private' }]) {
    assert.equal(vettingDocumentsSchema.safeParse([{ ...document, ...changes }]).success, false);
  }
  assert.equal(vettingDocumentsSchema.safeParse([document, document]).success, false);
  assert.equal(vettingDocumentsSchema.safeParse(Array(5).fill(document)).success, false);
});
test('Metadata alone cannot claim another owner file', () => {
  assert.throws(() => validateVettingSubmission({ ...submission, ownedStorageKeys: new Set() }), code('VETTING_DOCUMENT_NOT_OWNED'));
});
test('Only owner technician and Admin can read private evidence', () => {
  assert.doesNotThrow(() => assertVettingPrivateAccess({ id: '1', role: 'TECHNICIAN' }, '1'));
  assert.doesNotThrow(() => assertVettingPrivateAccess({ id: '2', role: 'ADMIN' }, '1'));
  for (const actor of [{ id: '1', role: 'CUSTOMER' }, { id: '2', role: 'TECHNICIAN' }]) assert.throws(() => assertVettingPrivateAccess(actor, '1'));
});
test('Approval, additions and rejection reuse existing approval enums', () => {
  assert.equal(planVettingReview(review).approvalStatus, 'APPROVED');
  const additions = planVettingReview({ ...review, review: { action: 'REQUEST_ADDITIONS', version: 2, note: 'Bổ sung ảnh rõ hơn' } });
  assert.equal(additions.approvalStatus, 'PENDING'); assert.equal(additions.needsAdditions, true); assert.equal(additions.workingStatus, 'OFFLINE');
  assert.equal(planVettingReview({ ...review, review: { action: 'REJECT', version: 2, note: 'Thông tin không phù hợp' } }).approvalStatus, 'REJECTED');
});
test('Stale, unsubmitted, already processed or resubmission-needed profiles cannot be approved', () => {
  for (const changes of [{ currentVersion: 3 }, { submittedVersion: null }, { submittedAt: null }, { needsAdditions: true },
    { approvalStatus: 'APPROVED' as const }, { approvalStatus: 'REJECTED' as const }]) assert.throws(() => planVettingReview({ ...review, ...changes }), code('VETTING_REVIEW_CONFLICT'));
});
test('Admin role and review note cannot be omitted', () => {
  assert.throws(() => planVettingReview({ ...review, actorRole: 'TECHNICIAN' }), code('VETTING_ADMIN_REQUIRED'));
  assert.throws(() => planVettingReview({ ...review, review: { action: 'APPROVE', version: 2, note: '  ' } }), code('VETTING_REVIEW_INVALID'));
});
test('Public summary omits evidence and internal notes; legacy approval is not evidence verification', () => {
  const privateInput = { avatarUrl: null, approvalStatus: 'APPROVED', evidenceReviewed: false, documents: [document], reviewNote: 'Private' };
  assert.deepEqual(publicVettingSummary(privateInput), { avatarUrl: null, profileReviewed: true, evidenceReviewed: false });
  assert.equal(publicVettingSummary({ ...privateInput, approvalStatus: 'PENDING', evidenceReviewed: true }).evidenceReviewed, false);
});
