// Work only on a NEW copy of the verified cold backup. Never edits XAMPP.
import fs from 'node:fs';
import path from 'node:path';
import { createHash, randomBytes } from 'node:crypto';
import net from 'node:net';
const backup = 'D:/DATN/.cache/mysql-main-cold-backup/1796365453193_ce2befa5d0';
const run = `D:/DATN/.cache/mysql-recovery-clone/${Date.now()}_${randomBytes(5).toString('hex')}`;
const check = (ok, code) => { if (!ok) throw Error(code); };
async function hash(file) { const h = createHash('sha256'); for await (const chunk of fs.createReadStream(file)) h.update(chunk); return h.digest('hex'); }
async function closed(port) {
  return new Promise(resolve => { const s = net.connect({ host: '127.0.0.1', port }); s.setTimeout(1000);
    s.once('connect', () => { s.destroy(); resolve(false); }); s.once('error', e => { s.destroy(); resolve(e.code === 'ECONNREFUSED'); }); s.once('timeout', () => { s.destroy(); resolve(false); }); });
}
const report = { success: false, stage: 'PREFLIGHT', workDirectory: run, port: 3309, sourceBackup: backup,
  mainFilesWritten: false, backupFilesWritten: false, serviceStarted: false, migrationRun: false, filesQuarantined: [] };
try {
  check(await closed(3306) && await closed(3309), 'MAIN_MUST_BE_STOPPED_AND_3309_FREE');
  const prior = JSON.parse(fs.readFileSync(path.join(backup, 'result.json'), 'utf8'));
  check(prior.success && prior.fileHashesVerified && prior.sourceStillStopped, 'COLD_BACKUP_NOT_VERIFIED');
  const manifest = JSON.parse(fs.readFileSync(path.join(backup, 'manifest.json'), 'utf8'));
  check(manifest.files.length === prior.filesVerified && !fs.existsSync(run), 'SOURCE_OR_TARGET_REJECTED');
  const disk = fs.statfsSync('D:/', { bigint: true }); check(disk.bavail * disk.bsize > BigInt(prior.bytesCopied) + 1024n ** 3n, 'INSUFFICIENT_DISK_SPACE');
  fs.mkdirSync(path.join(run, 'data'), { recursive: true });
  for (const file of manifest.files) {
    check(!path.isAbsolute(file.relative) && !file.relative.split(/[\\/]/).includes('..'), 'UNSAFE_SOURCE_PATH');
    const source = path.join(backup, 'data', file.relative), destination = path.join(run, 'data', file.relative);
    check(await hash(source) === file.sha256, 'COLD_BACKUP_HASH_CHANGED');
    fs.mkdirSync(path.dirname(destination), { recursive: true }); fs.copyFileSync(source, destination, fs.constants.COPYFILE_EXCL);
    check(await hash(destination) === file.sha256, 'WORK_COPY_MISMATCH');
  }
  report.stage = 'QUARANTINE_WORK_COPY_INDEX_ONLY';
  const index = path.join(run, 'data/multi-master.info');
  const lines = fs.readFileSync(index, 'utf8').split(/\r?\n/).filter(Boolean);
  check(lines.filter(line => /Aborted connection|\[Warning\]|\[ERROR\]/.test(line)).length >= 1, 'EXPECTED_INDEX_CORRUPTION_NOT_FOUND');
  fs.mkdirSync(path.join(run, 'quarantine'));
  // Exactly this file, and ONLY in the new work directory; keep it for rollback.
  fs.renameSync(index, path.join(run, 'quarantine/multi-master.info'));
  report.filesQuarantined.push('multi-master.info');
  const base = 'D:/DATN/.cache/mariadb-payment-3308/server';
  const config = `[mysqld]\nbasedir="${base}"\ndatadir="${run}/data"\nport=3309\nbind-address=127.0.0.1\n` +
    `tmpdir="${run}/tmp"\npid-file="${run}/clone.pid"\nlog-error="${run}/clone-error.log"\naria-log-dir-path="${run}/data"\n` +
    `innodb-data-home-dir="${run}/data"\ninnodb-log-group-home-dir="${run}/data"\ninnodb-data-file-path=ibdata1:10M:autoextend\n` +
    `innodb-log-file-size=5M\ninnodb-buffer-pool-size=32M\ncharacter-set-server=utf8mb4\ncollation-server=utf8mb4_unicode_ci\n` +
    `skip-slave-start\nskip-log-bin\nevent-scheduler=OFF\nread-only=ON\nmax-connections=5\n`;
  fs.mkdirSync(path.join(run, 'tmp'));
  fs.writeFileSync(path.join(run, 'my.ini'), config, { flag: 'wx' });
  check(await closed(3306) && await closed(3309), 'PORT_STATE_CHANGED_STOP');
  for (const file of manifest.files) check(await hash(path.join(backup, 'data', file.relative)) === file.sha256, 'COLD_BACKUP_CHANGED');
  Object.assign(report, { success: true, stage: 'PREPARED', filesCopiedAndVerified: manifest.files.length,
    configFile: path.join(run, 'my.ini'), startupVerified: false });
} catch (error) { report.code = error instanceof Error && /^[A-Z][A-Z0-9_]+$/.test(error.message) ? error.message : 'RECOVERY_PREPARE_STOP'; process.exitCode = 1; }
finally {
  fs.mkdirSync(run, { recursive: true }); fs.writeFileSync(path.join(run, 'result.json'), JSON.stringify(report, null, 2), { flag: 'wx' });
  console.log(JSON.stringify(report, null, 2));
}
