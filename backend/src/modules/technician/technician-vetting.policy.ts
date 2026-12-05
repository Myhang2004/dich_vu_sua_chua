// Pure rules only. Not connected to routes, Prisma, configuration or uploads yet.
import { z } from 'zod';
import { AppError } from '../../shared/errors/app-error.js';

export const MAX_VETTING_DOCUMENTS = 4;
export const MAX_VETTING_IMAGE_BYTES = 5 * 1024 * 1024;
export const vettingDocumentSchema = z.object({
  id: z.string().uuid(),
  kind: z.enum(['CERTIFICATE', 'EXPERIENCE', 'WORK_PHOTO']),
  storageKey: z.string().regex(/^[a-f0-9-]{36}\.(?:jpg|png|webp)$/).refine(value => z.string().uuid().safeParse(value.split('.')[0]).success),
  mimeType: z.enum(['image/jpeg', 'image/png', 'image/webp']),
  sizeBytes: z.number().int().min(1).max(MAX_VETTING_IMAGE_BYTES),
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
  uploadedAt: z.string().datetime(),
}).strict().refine(item => item.storageKey.endsWith(
  item.mimeType === 'image/jpeg' ? '.jpg' : item.mimeType === 'image/png' ? '.png' : '.webp'),
{ message: 'Loại file không khớp metadata' });

export const vettingDocumentsSchema = z.array(vettingDocumentSchema).max(MAX_VETTING_DOCUMENTS).superRefine((items, ctx) => {
  for (const key of ['id', 'storageKey', 'sha256'] as const) {
    if (new Set(items.map(item => item[key])).size !== items.length) ctx.addIssue({ code: 'custom', message: 'Minh chứng bị trùng' });
  }
});
export type VettingDocument = z.infer<typeof vettingDocumentSchema>;
export const vettingReviewSchema = z.object({
  action: z.enum(['APPROVE', 'REQUEST_ADDITIONS', 'REJECT']),
  version: z.number().int().min(1).max(2_147_483_647),
  note: z.string().trim().min(2).max(2000),
}).strict();

function requireRule(ok: boolean, code: string, message: string, status = 422): void {
  if (!ok) throw new AppError(status, code, message);
}

export function assertVettingTestTarget(input: { enabled: boolean; databaseUrl: string; port: number; host: string }): void {
  if (!input.enabled) return;
  let url: URL;
  try { url = new URL(input.databaseUrl); } catch { throw new AppError(503, 'VETTING_TEST_TARGET_REJECTED', 'Cấu hình kiểm thử không hợp lệ'); }
  requireRule(url.protocol === 'mysql:' && url.hostname === '127.0.0.1' && url.port === '3308' &&
    /^\/fixlink_vetting_restore_\d+_[a-f0-9]{10}$/.test(url.pathname) && !url.search && !url.hash &&
    input.port === 3001 && input.host === '127.0.0.1', 'VETTING_TEST_TARGET_REJECTED', 'Chỉ cho phép clone kiểm thử riêng trên 3308', 503);
}

export function assertVettingTarget(input: { enabled: boolean; mainEnabled?: boolean; nodeEnv?: string; databaseUrl: string; port: number; host: string }): void {
  if (!input.enabled) return;
  if (!input.mainEnabled) return assertVettingTestTarget(input);
  let url: URL;
  try { url = new URL(input.databaseUrl); } catch { throw new AppError(503, 'VETTING_MAIN_TARGET_REJECTED', 'Cấu hình xét duyệt không hợp lệ'); }
  requireRule(input.nodeEnv === 'development' && url.protocol === 'mysql:' && url.hostname === '127.0.0.1' &&
    url.port === '3306' && url.pathname === '/dich_vu_sua_chua' && !url.search && !url.hash &&
    input.port === 3000 && input.host === '127.0.0.1', 'VETTING_MAIN_TARGET_REJECTED', 'Sai môi trường xét duyệt bản chính', 503);
}

export function legacyVettingWriteBlocked(enabled: boolean, method: string, routePath: string, body: unknown): boolean {
  if (!enabled) return false;
  return method !== 'PATCH' || routePath !== '/me' || ['bio', 'experienceYears'].some(key =>
    body !== null && typeof body === 'object' && Object.prototype.hasOwnProperty.call(body, key));
}

export function assertVettingPrivateAccess(actor: { id: string; role: string }, ownerUserId: string): void {
  requireRule(actor.role === 'ADMIN' || (actor.role === 'TECHNICIAN' && actor.id === ownerUserId),
    'VETTING_ACCESS_DENIED', 'Không được truy cập minh chứng này', 403);
}

// Input must be assembled from persisted server-side records, never accepted as client assertions.
export function validateVettingSubmission(input: {
  portraitOwned: boolean;
  skillIds: string[];
  experienceYears: number;
  documents: unknown;
  ownedStorageKeys: ReadonlySet<string>;
}): VettingDocument[] {
  requireRule(input.portraitOwned, 'VETTING_PORTRAIT_REQUIRED', 'Vui lòng bổ sung ảnh đại diện');
  requireRule(input.skillIds.length > 0 && input.skillIds.length <= 50 && input.skillIds.every(id => /^[1-9]\d*$/.test(id)) &&
    new Set(input.skillIds).size === input.skillIds.length, 'VETTING_SKILLS_REQUIRED', 'Vui lòng chọn kỹ năng chuyên môn hợp lệ');
  requireRule(Number.isInteger(input.experienceYears) && input.experienceYears >= 0 && input.experienceYears <= 60,
    'VETTING_EXPERIENCE_INVALID', 'Số năm kinh nghiệm không hợp lệ');
  const parsed = vettingDocumentsSchema.safeParse(input.documents);
  requireRule(parsed.success, 'VETTING_DOCUMENTS_INVALID', 'Thông tin minh chứng không hợp lệ');
  const documents = parsed.success ? parsed.data : [];
  requireRule(documents.length > 0, 'VETTING_EVIDENCE_REQUIRED', 'Cần ít nhất một minh chứng chuyên môn');
  requireRule(documents.every(doc => input.ownedStorageKeys.has(doc.storageKey)), 'VETTING_DOCUMENT_NOT_OWNED', 'Minh chứng không thuộc hồ sơ này', 403);
  return documents;
}

export function planVettingReview(input: {
  actorRole: string;
  currentVersion: number | null;
  submittedVersion: number | null;
  submittedAt: Date | null;
  approvalStatus: 'PENDING' | 'APPROVED' | 'REJECTED';
  needsAdditions: boolean;
  review: unknown;
}) {
  requireRule(input.actorRole === 'ADMIN', 'VETTING_ADMIN_REQUIRED', 'Chỉ Admin được xét duyệt', 403);
  const parsed = vettingReviewSchema.safeParse(input.review);
  requireRule(parsed.success, 'VETTING_REVIEW_INVALID', 'Vui lòng nhập nhận xét và phiên bản hợp lệ');
  if (!parsed.success) throw new Error('UNREACHABLE');
  const review = parsed.data;
  requireRule(input.approvalStatus === 'PENDING' && !input.needsAdditions && input.submittedAt instanceof Date &&
    Number.isFinite(input.submittedAt.getTime()) && input.currentVersion === review.version &&
    input.submittedVersion === review.version, 'VETTING_REVIEW_CONFLICT', 'Hồ sơ đã thay đổi hoặc chưa được gửi xét duyệt; vui lòng tải lại', 409);
  return {
    approvalStatus: review.action === 'APPROVE' ? 'APPROVED' as const : review.action === 'REJECT' ? 'REJECTED' as const : 'PENDING' as const,
    needsAdditions: review.action === 'REQUEST_ADDITIONS',
    workingStatus: review.action === 'APPROVE' ? 'AVAILABLE' as const : 'OFFLINE' as const,
    reviewNote: review.note,
    reviewedVersion: review.version,
  };
}

// Explicit allowlist; never spread private profile/JSON metadata into public responses.
export function publicVettingSummary(input: { avatarUrl: string | null; approvalStatus: string; evidenceReviewed: boolean }) {
  return {
    avatarUrl: input.avatarUrl,
    profileReviewed: input.approvalStatus === 'APPROVED',
    evidenceReviewed: input.approvalStatus === 'APPROVED' && input.evidenceReviewed,
  };
}
