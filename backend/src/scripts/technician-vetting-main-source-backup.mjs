import fs from 'node:fs';
import path from 'node:path';
import { createHash, randomBytes } from 'node:crypto';
import { spawnSync } from 'node:child_process';
const root = 'D:/DATN';
const run = path.join(root, '.cache/technician-vetting/main-preparation', `source-${Date.now()}-${randomBytes(5).toString('hex')}`);
const sha = b => createHash('sha256').update(b).digest('hex');
const git = args => {
  const result = spawnSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
  if (result.status !== 0) throw Error('SOURCE_GIT_INVENTORY_FAILED');
  return result.stdout;
};
const files = [...new Set(git(['ls-files', '--cached', '--others', '--exclude-standard', '-z']).split('\0').filter(Boolean))];
fs.mkdirSync(path.join(run, 'source'), { recursive: true });
const manifest = [];
for (const file of files) {
  const parts = file.replaceAll('\\', '/').split('/'), name = parts.at(-1);
  if (path.isAbsolute(file) || parts.includes('..')) throw Error('UNSAFE_SOURCE_PATH');
  if (parts.some(p => ['.git', '.cache', '.npm-cache', 'node_modules', 'dist', 'uploads', '.aws', '.ssh'].includes(p)) ||
      name.startsWith('.env') || /\.(pem|pfx|key|dpapi|log|bak|sql\.gz)$/i.test(name) ||
      /(?:credential|secret|token)[-_]?cache/i.test(name)) continue;
  const source = path.join(root, file);
  if (!fs.existsSync(source) || !fs.lstatSync(source).isFile()) continue;
  const target = path.join(run, 'source', file);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.copyFileSync(source, target, fs.constants.COPYFILE_EXCL);
  const digest = sha(fs.readFileSync(source));
  if (sha(fs.readFileSync(target)) !== digest) throw Error('SOURCE_BACKUP_MISMATCH');
  manifest.push({ file, sha256: digest });
}
for (const item of manifest) if (sha(fs.readFileSync(path.join(root, item.file))) !== item.sha256) throw Error('SOURCE_CHANGED_DURING_BACKUP');
fs.writeFileSync(path.join(run, 'manifest.json'), JSON.stringify(manifest, null, 2), { flag: 'wx' });
fs.writeFileSync(path.join(run, 'git-status.txt'), git(['status', '--porcelain=v1']), { flag: 'wx' });
fs.writeFileSync(path.join(run, 'git-head.txt'), git(['rev-parse', 'HEAD']), { flag: 'wx' });
const report = { success: true, sourceBackup: run, filesVerified: manifest.length, uncommittedFilesIncluded: true,
  envFilesExcluded: true, databaseConnected: false, migrationsRun: false };
fs.writeFileSync(path.join(run, 'result.json'), JSON.stringify(report, null, 2), { flag: 'wx' });
console.log(JSON.stringify(report, null, 2));
