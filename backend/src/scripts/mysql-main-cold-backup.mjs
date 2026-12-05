// Preservation copy only. Never starts, repairs or changes a MariaDB instance.
import fs from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import { createHash, randomBytes } from 'node:crypto';
import { spawnSync } from 'node:child_process';
const source = 'C:/xampp/mysql/data', ini = 'C:/xampp/mysql/bin/my.ini';
const run = `D:/DATN/.cache/mysql-main-cold-backup/${Date.now()}_${randomBytes(5).toString('hex')}`;
const report = { success: false, stage: 'PREFLIGHT', backupDirectory: run, sourceWritten: false,
  databaseSqlExecuted: false, migrationRun: false, restoreTested: false, serviceStarted: false };
const check = (ok, code) => { if (!ok) throw Error(code); };
async function stopped() {
  const closed = await new Promise(resolve => {
    const socket = net.connect({ host: '127.0.0.1', port: 3306 }); socket.setTimeout(1500);
    socket.once('connect', () => { socket.destroy(); resolve(false); });
    socket.once('error', e => { socket.destroy(); resolve(e.code === 'ECONNREFUSED'); });
    socket.once('timeout', () => { socket.destroy(); resolve(false); });
  });
  check(closed, 'MAIN_PORT_NOT_CONFIRMED_CLOSED');
  const probe = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
    "$ErrorActionPreference='Stop'; $running = @(Get-Process mysqld -ErrorAction SilentlyContinue | Where-Object { $_.Path -and $_.Path.StartsWith('C:\\xampp\\mysql\\',[StringComparison]::OrdinalIgnoreCase) }); if ($running.Count -gt 0) { exit 2 }; Write-Output 'MAIN_PROCESS_ABSENT'"], { encoding: 'utf8', windowsHide: true, timeout: 10000 });
  check(probe.status === 0 && probe.stdout.trim() === 'MAIN_PROCESS_ABSENT', 'MAIN_PROCESS_NOT_CONFIRMED_STOPPED');
}
function inventory(dir, prefix = '') {
  const output = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const absolute = path.join(dir, entry.name), relative = path.posix.join(prefix, entry.name);
    check(!fs.lstatSync(absolute).isSymbolicLink(), 'LINK_IN_SOURCE_REQUIRES_REVIEW');
    if (entry.isDirectory()) output.push(...inventory(absolute, relative));
    else { check(entry.isFile(), 'NON_REGULAR_SOURCE_FILE'); const stat = fs.statSync(absolute); output.push({ relative, size: stat.size, mtimeMs: stat.mtimeMs }); }
  }
  return output.sort((a, b) => a.relative.localeCompare(b.relative, 'en'));
}
async function digest(file) {
  const hash = createHash('sha256');
  for await (const chunk of fs.createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}
try {
  await stopped();
  check(fs.existsSync(source) && fs.existsSync(ini), 'SOURCE_OR_CONFIG_MISSING');
  check(!fs.existsSync(run), 'BACKUP_TARGET_ALREADY_EXISTS');
  const before = inventory(source), total = before.reduce((sum, item) => sum + BigInt(item.size), 0n);
  const disk = fs.statfsSync('D:/', { bigint: true });
  check(disk.bavail * disk.bsize > total + 1024n ** 3n, 'INSUFFICIENT_BACKUP_SPACE');
  check(before.length > 0, 'SOURCE_EMPTY');
  fs.mkdirSync(path.join(run, 'data'), { recursive: true });
  report.stage = 'COPY_AND_HASH';
  const manifest = [];
  for (const entry of before) {
    const original = path.join(source, entry.relative), target = path.join(run, 'data', entry.relative);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.copyFileSync(original, target, fs.constants.COPYFILE_EXCL);
    const sha256 = await digest(original);
    check(await digest(target) === sha256, 'COPIED_FILE_HASH_MISMATCH');
    manifest.push({ ...entry, sha256 });
  }
  const configTarget = path.join(run, 'my.ini');
  fs.copyFileSync(ini, configTarget, fs.constants.COPYFILE_EXCL);
  const configHash = await digest(ini);
  check(await digest(configTarget) === configHash, 'CONFIG_COPY_HASH_MISMATCH');
  report.stage = 'VERIFY_SOURCE_STILL_STOPPED_AND_UNCHANGED';
  await stopped();
  check(JSON.stringify(before) === JSON.stringify(inventory(source)), 'SOURCE_CHANGED_DURING_COPY');
  for (const item of manifest) check(await digest(path.join(source, item.relative)) === item.sha256, 'SOURCE_CONTENT_CHANGED_DURING_COPY');
  check(await digest(ini) === configHash, 'SOURCE_CONFIG_CHANGED_DURING_COPY');
  await stopped();
  fs.writeFileSync(path.join(run, 'manifest.json'), JSON.stringify({ files: manifest, configSha256: configHash }, null, 2), { flag: 'wx' });
  Object.assign(report, { success: true, stage: 'COMPLETE', filesVerified: manifest.length, bytesCopied: String(total),
    fileHashesVerified: true, sourceStillStopped: true, sourceFilesUnchanged: true, configCopiedAndVerified: true });
} catch (error) {
  report.code = error instanceof Error && /^[A-Z][A-Z0-9_]+$/.test(error.message) ? error.message : 'COLD_BACKUP_FAILED_STOP';
  process.exitCode = 1;
} finally {
  fs.mkdirSync(run, { recursive: true });
  fs.writeFileSync(path.join(run, 'result.json'), JSON.stringify(report, null, 2), { flag: 'wx' });
  console.log(JSON.stringify(report, null, 2));
  if (!report.success) console.error('STOPPED. Do not start, repair or reset MySQL. Return to chat.');
}
