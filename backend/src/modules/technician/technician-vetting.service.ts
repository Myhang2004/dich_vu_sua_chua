import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { z } from 'zod';
import { Prisma, type PrismaClient } from '../../generated/prisma/client.js';
import { AppError } from '../../shared/errors/app-error.js';
import { assertVettingPrivateAccess, assertVettingTarget, planVettingReview, validateVettingSubmission,
  vettingDocumentsSchema, vettingReviewSchema, type VettingDocument } from './technician-vetting.policy.js';
import { VettingPrivateFiles, type VettingImage } from './technician-vetting.files.js';

type Actor = { id: string; role: string };
type Tx = Prisma.TransactionClient;
type Extra = { documents: string | null; version: number | null; submittedVersion: number | null; submittedAt: Date | null; needsAdditions: number | null; reviewNote: string | null };
type RawExtra = Omit<Extra, 'version' | 'submittedVersion' | 'needsAdditions'> & {
  version: number | bigint | null; submittedVersion: number | bigint | null; needsAdditions: number | bigint | null;
};
function normalizeExtra(row: RawExtra): Extra {
  const integer = (value: number | bigint | null): number | null => {
    if (value === null) return null;
    const result = Number(value);
    if (!Number.isSafeInteger(result) || result < 0 || result > 4_294_967_295) {
      throw new AppError(503, 'VETTING_STORED_VERSION_INVALID', 'Dữ liệu phiên bản hồ sơ không hợp lệ');
    }
    return result;
  };
  return { ...row, version: integer(row.version), submittedVersion: integer(row.submittedVersion), needsAdditions: integer(row.needsAdditions) };
}
const draftSchema = z.object({ version: z.number().int().min(0), bio: z.string().trim().max(5000),
  experienceYears: z.number().int().min(0).max(60), skillIds: z.array(z.string().regex(/^[1-9]\d*$/)).min(1).max(50)
    .refine(ids => new Set(ids).size === ids.length) }).strict();
const basicSelect = { id: true, userId: true, bio: true, experienceYears: true, approvalStatus: true,
  workingStatus: true, approvedAt: true, approvedByUserId: true } satisfies Prisma.TechnicianProfileSelect;
export type VettingTestConfig = { enabled: boolean; mainEnabled?: boolean; nodeEnv?: string; databaseUrl: string; port: number; host: string };

export class TechnicianVettingService {
  readonly files: VettingPrivateFiles;
  private ready = false;
  private readonly databaseName: string;
  constructor(private readonly db: PrismaClient, private readonly config: VettingTestConfig) {
    assertVettingTarget(config);
    if (!config.enabled) throw new AppError(503, 'VETTING_DISABLED', 'Chức năng chưa được bật');
    this.databaseName = new URL(config.databaseUrl).pathname.slice(1);
    this.files = new VettingPrivateFiles(path.join('D:/DATN/.cache/technician-vetting/private', this.databaseName));
  }
  async verifyReady() {
    const [row] = await this.db.$queryRaw<{ db: string; port: number; dir: string }[]>`SELECT DATABASE() AS db, @@port AS port, @@datadir AS dir`;
    const expectedPort = this.config.mainEnabled ? 3306 : 3308;
    const expectedDirectory = this.config.mainEnabled ? 'd:/fixlinkdata/mariadb-main/data' : 'd:/datn/.cache/mariadb-payment-3308/data';
    if (!row || row.db !== this.databaseName || Number(row.port) !== expectedPort || row.dir.replaceAll('\\', '/').replace(/\/+$/, '').toLowerCase() !== expectedDirectory) throw new AppError(503, 'VETTING_DATABASE_REJECTED', 'Sai môi trường xét duyệt');
    const columns = await this.db.$queryRaw<{ name: string }[]>`SELECT COLUMN_NAME AS name FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='technician_profiles' AND LEFT(COLUMN_NAME,8)='vetting_'`;
    const expected = ['vetting_documents', 'vetting_review_note', 'vetting_version', 'vetting_submitted_version', 'vetting_submitted_at', 'vetting_needs_additions'];
    if (columns.length !== 6 || !expected.every(name => columns.some(c => c.name === name))) throw new AppError(503, 'VETTING_SCHEMA_NOT_READY', 'Cấu trúc kiểm thử chưa sẵn sàng');
    this.ready = true;
  }
  private async transaction<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
    if (!this.ready) throw new AppError(503, 'VETTING_NOT_READY', 'Chưa kiểm chứng kết nối kiểm thử');
    for (let n = 0; n < 3; n++) {
      try { return await this.db.$transaction(fn, { isolationLevel: 'Serializable', maxWait: 5000, timeout: 10000 }); }
      catch (e) {
        if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2034' && n < 2) continue;
        throw e;
      }
    }
    throw Error('UNREACHABLE');
  }
  private async profile(tx: Tx, actor: Actor, owner: string) {
    assertVettingPrivateAccess(actor, owner);
    const currentActor = await tx.user.findUnique({ where: { id: BigInt(actor.id) }, select: { role: true, status: true } });
    if (!currentActor || currentActor.status !== 'ACTIVE' || currentActor.role !== actor.role) throw new AppError(403, 'VETTING_ACCESS_DENIED', 'Không được truy cập hồ sơ');
    // Serialize all mutations on the existing profile; never create a second profile.
    const locked = await tx.$queryRaw<{ id: bigint }[]>`SELECT id FROM technician_profiles WHERE user_id=${BigInt(owner)} FOR UPDATE`;
    if (!locked.length) throw new AppError(404, 'TECHNICIAN_PROFILE_NOT_FOUND', 'Không tìm thấy hồ sơ');
    const profile = await tx.technicianProfile.findUniqueOrThrow({ where: { userId: BigInt(owner) }, select: basicSelect });
    const user = await tx.user.findUniqueOrThrow({ where: { id: BigInt(owner) }, select: { fullName: true, avatarUrl: true, role: true, status: true } });
    if (user.role !== 'TECHNICIAN' || user.status !== 'ACTIVE') throw new AppError(409, 'VETTING_OWNER_UNAVAILABLE', 'Tài khoản KTV không hoạt động');
    const [rawExtra] = await tx.$queryRaw<RawExtra[]>`SELECT vetting_documents AS documents, vetting_version AS version, vetting_submitted_version AS submittedVersion, vetting_submitted_at AS submittedAt, vetting_needs_additions AS needsAdditions, vetting_review_note AS reviewNote FROM technician_profiles WHERE id=${profile.id}`;
    if (!rawExtra) throw Error('VETTING_ROW_MISSING');
    const extra = normalizeExtra(rawExtra);
    const documents = vettingDocumentsSchema.parse(extra.documents ? JSON.parse(extra.documents) : []);
    const skills = await tx.technicianSkill.findMany({ where: { technicianId: profile.id }, select: { skillId: true, proficiencyLevel: true, experienceYears: true, skill: { select: { name: true, isActive: true } } }, orderBy: { skillId: 'asc' } });
    return { profile, user, extra, documents, skills };
  }
  private editable(state: Awaited<ReturnType<TechnicianVettingService['profile']>>, version: number) {
    if (state.profile.approvalStatus === 'APPROVED' || (state.profile.approvalStatus === 'PENDING' && state.extra.submittedAt && !state.extra.needsAdditions) ||
      (state.extra.version ?? 0) !== version) throw new AppError(409, 'VETTING_EDIT_CONFLICT', 'Hồ sơ đang được duyệt hoặc đã thay đổi; vui lòng tải lại');
    if (version >= 2_147_483_647) throw new AppError(409, 'VETTING_VERSION_LIMIT', 'Không thể cập nhật phiên bản hồ sơ');
  }
  private async audit(tx: Tx, actor: Actor, owner: string, action: string, snapshot: unknown) {
    await tx.securityAuditLog.create({ data: { userId: BigInt(actor.id), eventType: 'ADMIN_ACTION', success: true,
      metadata: { action, ownerUserId: owner, schemaVersion: 1, snapshot: JSON.parse(JSON.stringify(snapshot, (_, v) => typeof v === 'bigint' ? String(v) : v)) } } });
  }
  private portraitKey(owner: string, url: string | null) {
    const prefix = `/api/v1/technician-vetting/portraits/${owner}/`;
    if (!url?.startsWith(prefix)) return null;
    const key = url.slice(prefix.length);
    return /^[a-f0-9-]{36}\.(jpg|png|webp)$/.test(key) ? key : null;
  }
  private snapshot(s: Awaited<ReturnType<TechnicianVettingService['profile']>>) {
    return { bio: s.profile.bio, experienceYears: s.profile.experienceYears, avatarUrl: s.user.avatarUrl,
      skills: s.skills.map(k => ({ skillId: String(k.skillId), proficiencyLevel: k.proficiencyLevel, experienceYears: k.experienceYears })),
      documents: s.documents, version: s.extra.version ?? 0 };
  }
  async get(actor: Actor, owner = actor.id) {
    return this.transaction(async tx => {
      const s = await this.profile(tx, actor, owner);
      return { userId: owner, fullName: s.user.fullName, avatarUrl: s.user.avatarUrl, bio: s.profile.bio,
        experienceYears: s.profile.experienceYears, approvalStatus: s.profile.approvalStatus, version: s.extra.version ?? 0,
        submittedVersion: s.extra.submittedVersion, submittedAt: s.extra.submittedAt?.toISOString() ?? null,
        needsAdditions: Boolean(s.extra.needsAdditions), reviewNote: s.extra.reviewNote,
        skills: s.skills.map(k => ({ skillId: String(k.skillId), name: k.skill.name, proficiencyLevel: k.proficiencyLevel, experienceYears: k.experienceYears })),
        documents: s.documents.map(({ storageKey: _key, sha256: _hash, ...doc }) => doc) };
    });
  }
  async update(actor: Actor, input: unknown) {
    const values = draftSchema.parse(input);
    if (actor.role !== 'TECHNICIAN') throw new AppError(403, 'VETTING_ACCESS_DENIED', 'Chỉ KTV được sửa hồ sơ của mình');
    await this.transaction(async tx => {
      const s = await this.profile(tx, actor, actor.id); this.editable(s, values.version);
      const valid = await tx.skill.count({ where: { id: { in: values.skillIds.map(BigInt) }, isActive: true } });
      if (valid !== values.skillIds.length) throw new AppError(422, 'INVALID_SKILL', 'Kỹ năng không hợp lệ');
      await tx.technicianProfile.update({ where: { id: s.profile.id }, data: { bio: values.bio, experienceYears: values.experienceYears,
        approvalStatus: 'PENDING', workingStatus: 'OFFLINE', approvedByUserId: null, approvedAt: null }, select: { id: true } });
      await tx.technicianSkill.deleteMany({ where: { technicianId: s.profile.id } });
      await tx.technicianSkill.createMany({ data: values.skillIds.map(id => ({ technicianId: s.profile.id, skillId: BigInt(id), proficiencyLevel: 'INTERMEDIATE', experienceYears: values.experienceYears, isVerified: false })) });
      await tx.$executeRaw`UPDATE technician_profiles SET vetting_version=${values.version + 1}, vetting_submitted_at=NULL, vetting_submitted_version=NULL WHERE id=${s.profile.id}`;
      await this.audit(tx, actor, actor.id, 'TECHNICIAN_VETTING_DRAFT_CHANGED', { before: this.snapshot(s), nextVersion: values.version + 1 });
    });
    return this.get(actor);
  }
  async upload(actor: Actor, version: number, kind: 'PORTRAIT' | VettingDocument['kind'], image: VettingImage) {
    if (actor.role !== 'TECHNICIAN') throw new AppError(403, 'VETTING_ACCESS_DENIED', 'Chỉ KTV được bổ sung ảnh');
    // File I/O occurs before the short DB transaction; rejected uploads are unlinked.
    const file = await this.files.put(image);
    try {
      await this.transaction(async tx => {
        const s = await this.profile(tx, actor, actor.id); this.editable(s, version);
        const documents = [...s.documents];
        if (kind === 'PORTRAIT') {
          await tx.user.update({ where: { id: BigInt(actor.id) }, data: { avatarUrl: `/api/v1/technician-vetting/portraits/${actor.id}/${file.storageKey}` }, select: { id: true } });
        } else {
          documents.push({ id: randomUUID(), kind, ...file });
          vettingDocumentsSchema.parse(documents);
        }
        await tx.$executeRaw`UPDATE technician_profiles SET vetting_documents=${JSON.stringify(documents)}, vetting_version=${version + 1}, vetting_submitted_at=NULL, vetting_submitted_version=NULL, updated_at=UTC_TIMESTAMP(3) WHERE id=${s.profile.id}`;
        await this.audit(tx, actor, actor.id, 'TECHNICIAN_VETTING_IMAGE_ADDED', { before: this.snapshot(s), kind, file, nextVersion: version + 1 });
      });
    } catch (error) {
      // If commit acknowledgement was lost, the file may already be referenced.
      // Only domain/validation rejections are known transaction rollbacks.
      if (error instanceof AppError || error instanceof z.ZodError) await this.files.discardUnreferencedUpload(file.storageKey).catch(() => {});
      throw error;
    }
    return this.get(actor);
  }
  async updateApprovedPortrait(actor: Actor, owner: string, expectedAvatarUrl: string | null, image: VettingImage) {
    if (actor.role !== 'ADMIN') throw new AppError(403, 'VETTING_ADMIN_REQUIRED', 'Chỉ Admin được cập nhật ảnh KTV đã duyệt');
    const file = await this.files.put(image);
    try {
      await this.transaction(async tx => {
        const s = await this.profile(tx, actor, owner);
        if (s.profile.approvalStatus !== 'APPROVED' || s.user.avatarUrl !== expectedAvatarUrl) {
          throw new AppError(409, 'VETTING_PORTRAIT_CONFLICT', 'Hồ sơ hoặc ảnh đã thay đổi; vui lòng tải lại');
        }
        const avatarUrl = `/api/v1/technician-vetting/portraits/${owner}/${file.storageKey}`;
        await tx.user.update({ where: { id: BigInt(owner) }, data: { avatarUrl }, select: { id: true } });
        // Avatar-only change: preserve approval, availability, skills and the reviewed revision.
        await this.audit(tx, actor, owner, 'TECHNICIAN_APPROVED_PORTRAIT_CHANGED', { before: s.user.avatarUrl, avatarUrl, file });
      });
    } catch (error) {
      if (error instanceof AppError || error instanceof z.ZodError) await this.files.discardUnreferencedUpload(file.storageKey).catch(() => {});
      throw error;
    }
    return this.get(actor, owner);
  }
  async removeDocument(actor: Actor, version: number, documentId: string) {
    if (actor.role !== 'TECHNICIAN') throw new AppError(403, 'VETTING_ACCESS_DENIED', 'Chỉ KTV được sửa minh chứng');
    await this.transaction(async tx => {
      const s = await this.profile(tx, actor, actor.id); this.editable(s, version);
      const documents = s.documents.filter(d => d.id !== documentId);
      if (documents.length === s.documents.length) throw new AppError(404, 'VETTING_FILE_NOT_FOUND', 'Không tìm thấy minh chứng');
      await tx.$executeRaw`UPDATE technician_profiles SET vetting_documents=${JSON.stringify(documents)}, vetting_version=${version + 1}, vetting_submitted_at=NULL, vetting_submitted_version=NULL, updated_at=UTC_TIMESTAMP(3) WHERE id=${s.profile.id}`;
      await this.audit(tx, actor, actor.id, 'TECHNICIAN_VETTING_IMAGE_REMOVED', { before: this.snapshot(s), documentId, nextVersion: version + 1 });
      // Keep immutable file for audit snapshots; no physical deletion here.
    });
    return this.get(actor);
  }
  private complete(s: Awaited<ReturnType<TechnicianVettingService['profile']>>, owner: string) {
    if (!s.skills.every(k => k.skill.isActive)) throw new AppError(422, 'INVALID_SKILL', 'Có kỹ năng đã ngừng hoạt động');
    return validateVettingSubmission({ portraitOwned: this.portraitKey(owner, s.user.avatarUrl) !== null,
      skillIds: s.skills.map(k => String(k.skillId)), experienceYears: s.profile.experienceYears,
      documents: s.documents, ownedStorageKeys: new Set(s.documents.map(d => d.storageKey)) });
  }
  private async verifyFiles(actor: Actor, owner: string, version: number) {
    const snapshot = await this.transaction(async tx => {
      const s = await this.profile(tx, actor, owner);
      if ((s.extra.version ?? 0) !== version) throw new AppError(409, 'VETTING_REVIEW_CONFLICT', 'Hồ sơ đã thay đổi');
      this.complete(s, owner);
      return { portrait: this.portraitKey(owner, s.user.avatarUrl)!, documents: s.documents };
    });
    // Outside SQL locks. The later transaction checks the same version again.
    await this.files.read(snapshot.portrait);
    for (const doc of snapshot.documents) {
      const bytes = await this.files.read(doc.storageKey);
      if (bytes.length !== doc.sizeBytes || createHash('sha256').update(bytes).digest('hex') !== doc.sha256) {
        throw new AppError(409, 'VETTING_FILE_INTEGRITY_FAILED', 'Minh chứng đã thay đổi; vui lòng bổ sung lại');
      }
    }
  }
  async submit(actor: Actor, version: number) {
    if (actor.role !== 'TECHNICIAN') throw new AppError(403, 'VETTING_ACCESS_DENIED', 'Chỉ KTV được gửi hồ sơ');
    await this.verifyFiles(actor, actor.id, version);
    await this.transaction(async tx => {
      const s = await this.profile(tx, actor, actor.id); this.editable(s, version); this.complete(s, actor.id);
      if (!s.extra.version) throw new AppError(422, 'VETTING_DRAFT_REQUIRED', 'Vui lòng bổ sung hồ sơ trước');
      await tx.$executeRaw`UPDATE technician_profiles SET vetting_submitted_version=${version}, vetting_submitted_at=UTC_TIMESTAMP(3), vetting_needs_additions=0, vetting_review_note=NULL, approval_status='PENDING', working_status='OFFLINE', approved_by_user_id=NULL, approved_at=NULL, updated_at=UTC_TIMESTAMP(3) WHERE id=${s.profile.id}`;
      await tx.technicianSkill.updateMany({ where: { technicianId: s.profile.id }, data: { isVerified: false } });
      await this.audit(tx, actor, actor.id, 'TECHNICIAN_VETTING_SUBMITTED', this.snapshot(s));
    });
    return this.get(actor);
  }
  async review(actor: Actor, owner: string, input: unknown) {
    if (actor.role !== 'ADMIN') throw new AppError(403, 'VETTING_ADMIN_REQUIRED', 'Chỉ Admin được xét duyệt');
    const reviewInput = vettingReviewSchema.parse(input);
    if (reviewInput.action === 'APPROVE') await this.verifyFiles(actor, owner, reviewInput.version);
    await this.transaction(async tx => {
      const s = await this.profile(tx, actor, owner);
      const decision = planVettingReview({ actorRole: actor.role, currentVersion: s.extra.version,
        submittedVersion: s.extra.submittedVersion, submittedAt: s.extra.submittedAt, approvalStatus: s.profile.approvalStatus,
        needsAdditions: Boolean(s.extra.needsAdditions), review: reviewInput });
      if (decision.approvalStatus === 'APPROVED') this.complete(s, owner);
      await tx.technicianProfile.update({ where: { id: s.profile.id }, data: { approvalStatus: decision.approvalStatus,
        workingStatus: decision.workingStatus, approvedByUserId: BigInt(actor.id), approvedAt: decision.approvalStatus === 'APPROVED' ? new Date() : null }, select: { id: true } });
      await tx.technicianSkill.updateMany({ where: { technicianId: s.profile.id }, data: { isVerified: decision.approvalStatus === 'APPROVED' } });
      await tx.$executeRaw`UPDATE technician_profiles SET vetting_review_note=${decision.reviewNote}, vetting_needs_additions=${decision.needsAdditions ? 1 : 0} WHERE id=${s.profile.id}`;
      await this.audit(tx, actor, owner, 'TECHNICIAN_VETTING_REVIEWED', { ...this.snapshot(s), decision });
    });
    return this.get(actor, owner);
  }
  async readDocument(actor: Actor, owner: string, documentId: string) {
    const file = await this.transaction(async tx => {
      const s = await this.profile(tx, actor, owner);
      const found = s.documents.find(d => d.id === documentId);
      if (!found) throw new AppError(404, 'VETTING_FILE_NOT_FOUND', 'Không tìm thấy minh chứng');
      return found;
    });
    return { bytes: await this.files.read(file.storageKey), mimeType: file.mimeType };
  }
  async readPortrait(actor: Actor, owner: string, key: string) {
    await this.transaction(async tx => {
      if (actor.role === 'ADMIN' || (actor.role === 'TECHNICIAN' && actor.id === owner)) {
        const s = await this.profile(tx, actor, owner);
        if (this.portraitKey(owner, s.user.avatarUrl) !== key) throw new AppError(404, 'VETTING_FILE_NOT_FOUND', 'Không tìm thấy ảnh');
      } else {
        const currentActor = await tx.user.findUnique({ where: { id: BigInt(actor.id) }, select: { role: true, status: true } });
        if (!currentActor || currentActor.status !== 'ACTIVE' || currentActor.role !== actor.role || !['CUSTOMER', 'TECHNICIAN'].includes(actor.role)) {
          throw new AppError(403, 'VETTING_ACCESS_DENIED', 'Không được truy cập ảnh');
        }
        const profile = await tx.technicianProfile.findUnique({ where: { userId: BigInt(owner) }, select: { approvalStatus: true, user: { select: { role: true, status: true, avatarUrl: true } } } });
        if (!profile || profile.approvalStatus !== 'APPROVED' || profile.user.role !== 'TECHNICIAN' || profile.user.status !== 'ACTIVE' || this.portraitKey(owner, profile.user.avatarUrl) !== key) {
          throw new AppError(404, 'VETTING_FILE_NOT_FOUND', 'Không tìm thấy ảnh');
        }
      }
    });
    return { bytes: await this.files.read(key), mimeType: key.endsWith('.jpg') ? 'image/jpeg' : key.endsWith('.png') ? 'image/png' : 'image/webp' };
  }
}
