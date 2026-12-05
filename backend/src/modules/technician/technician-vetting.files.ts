import path from 'node:path';
import { constants } from 'node:fs';
import { lstat, mkdir, open, realpath, unlink } from 'node:fs/promises';
import { createHash, randomUUID } from 'node:crypto';
import { z } from 'zod';
import { AppError } from '../../shared/errors/app-error.js';
import { MAX_VETTING_IMAGE_BYTES } from './technician-vetting.policy.js';

export type VettingImage = { buffer: Buffer; mimetype: string; size: number };
export class VettingPrivateFiles {
  readonly directory: string;
  constructor(directory: string) { this.directory = path.resolve(directory); }
  private async safeDirectory() {
    await mkdir(this.directory, { recursive: true });
    const stat = await lstat(this.directory);
    if (stat.isSymbolicLink() || path.resolve(await realpath(this.directory)).toLowerCase() !== this.directory.toLowerCase()) {
      throw new AppError(503, 'VETTING_STORAGE_UNSAFE', 'Thư mục lưu minh chứng không hợp lệ');
    }
  }
  private keyPath(key: string) {
    const [id, extension, extra] = key.split('.');
    if (!z.string().uuid().safeParse(id).success || !['jpg', 'png', 'webp'].includes(extension ?? '') || extra !== undefined || key.includes('/') || key.includes('\\')) {
      throw new AppError(404, 'VETTING_FILE_NOT_FOUND', 'Không tìm thấy ảnh');
    }
    return path.join(this.directory, key);
  }
  async put(file: VettingImage) {
    const b = file.buffer;
    const png = b.length >= 8 && b.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
    const jpeg = b.length >= 3 && b[0] === 255 && b[1] === 216 && b[2] === 255;
    const webp = b.length >= 12 && b.subarray(0, 4).toString() === 'RIFF' && b.subarray(8, 12).toString() === 'WEBP';
    const extension = file.mimetype === 'image/jpeg' && jpeg ? 'jpg' : file.mimetype === 'image/png' && png ? 'png' : file.mimetype === 'image/webp' && webp ? 'webp' : null;
    if (!extension || b.length === 0 || b.length > MAX_VETTING_IMAGE_BYTES || file.size !== b.length) throw new AppError(422, 'VETTING_IMAGE_INVALID', 'Chỉ nhận ảnh JPG, PNG, WebP hợp lệ, tối đa 5 MB');
    await this.safeDirectory();
    const key = `${randomUUID()}.${extension}`;
    const handle = await open(this.keyPath(key), 'wx', 0o600);
    try { await handle.writeFile(b); } finally { await handle.close(); }
    return { storageKey: key, mimeType: file.mimetype as 'image/jpeg' | 'image/png' | 'image/webp', sizeBytes: b.length,
      sha256: createHash('sha256').update(b).digest('hex'), uploadedAt: new Date().toISOString() };
  }
  async read(key: string) {
    await this.safeDirectory();
    const target = this.keyPath(key);
    try {
      const stat = await lstat(target);
      if (stat.isSymbolicLink() || !stat.isFile() || stat.size > MAX_VETTING_IMAGE_BYTES) throw Error('UNSAFE_FILE');
      const handle = await open(target, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
      try {
        const info = await handle.stat();
        if (!info.isFile() || info.size > MAX_VETTING_IMAGE_BYTES) throw Error('UNSAFE_FILE');
        return await handle.readFile();
      } finally { await handle.close(); }
    } catch { throw new AppError(404, 'VETTING_FILE_NOT_FOUND', 'Không tìm thấy ảnh'); }
  }
  // Only used for a newly uploaded file whose DB transaction was rejected.
  async discardUnreferencedUpload(key: string) { await unlink(this.keyPath(key)); }
}
