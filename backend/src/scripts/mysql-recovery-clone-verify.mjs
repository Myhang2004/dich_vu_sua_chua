// Authenticated read-only verification of the isolated recovery copy, NOT 3306.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { createHash, randomBytes } from 'node:crypto';
const root = 'D:/DATN', work = `${root}/.cache/mysql-recovery-clone/1796365849271_60d5cab005`;
const mariadb = createRequire(`${root}/backend/package.json`)('mariadb');
const run = path.join(work, `verification-${Date.now()}_${randomBytes(4).toString('hex')}`);
const check = (ok, code) => { if (!ok) throw Error(code); };
const q = name => { check(/^[A-Za-z0-9_]+$/.test(name), 'UNSAFE_TABLE_NAME'); return '`' + name + '`'; };
const sha = value => createHash('sha256').update(value).digest('hex');
const report = { success: false, stage: 'INPUT', port: 3309, database: 'dich_vu_sua_chua',
  main3306Connected: false, test3308Connected: false, readOnly: true, migrationRun: false, repairRun: false };
let input, db;
try {
  const chunks = []; let length = 0;
  for await (const chunk of process.stdin) { const b = Buffer.from(chunk); chunks.push(b); length += b.length; check(length <= 8192, 'INPUT_TOO_LARGE'); }
  const bytes = Buffer.concat(chunks);
  try { input = JSON.parse(bytes.toString('utf8')); }
  finally { bytes.fill(0); chunks.forEach(chunk => chunk.fill(0)); }
  check(input && typeof input.user === 'string' && /^[A-Za-z0-9_]+$/.test(input.user) && typeof input.password === 'string', 'INVALID_INPUT');
  report.stage = 'CONNECT_RECOVERY_COPY';
  db = await mariadb.createConnection({ host: '127.0.0.1', port: 3309, user: input.user, password: input.password,
    database: 'dich_vu_sua_chua', multipleStatements: false, connectTimeout: 5000, socketTimeout: 120000 });
  const [target] = await db.query('SELECT DATABASE() AS db,@@port AS port,@@datadir AS dir,VERSION() AS version,@@read_only AS readonly');
  check(target.db === report.database && Number(target.port) === 3309 && target.version.startsWith('10.4.32-MariaDB') &&
    target.dir.replaceAll('\\', '/').replace(/\/+$/, '').toLowerCase() === `${work}/data`.toLowerCase() && Number(target.readonly) === 1, 'WRONG_COPY_IDENTITY');
  await db.query('SET SESSION TRANSACTION READ ONLY');
  report.stage = 'VERIFY_REPLICATION_PRECONDITION';
  const replicationChannels = await db.query('SHOW ALL SLAVES STATUS');
  check(replicationChannels.length === 0, 'REPLICATION_CHANNELS_REQUIRE_REVIEW');
  const mainData = 'C:/xampp/mysql/data';
  const index = fs.readFileSync(`${mainData}/multi-master.info`, 'utf8');
  check(sha(Buffer.from(index)) === 'af6a5b965565b93ac2c5ac6d35a1f703c71125b05779e6aa7d4aab5b2a7155fd', 'MAIN_INDEX_CHANGED');
  const indexLines = index.split(/\r?\n/).filter(line => line.trim());
  check(indexLines.length === 16 && indexLines.every(line => /^\d{4}-\d{2}-\d{2}.*\[(Note|Warning|ERROR)\]/.test(line) || /^Version:.*MariaDB/.test(line)), 'INDEX_HAS_NON_LOG_CONNECTION_NAME');
  const metadata = fs.readdirSync(mainData).filter(name => /^(master-|relay-log-)/.test(name));
  check(metadata.length === 8 && metadata.every(name => /^(master-|relay-log-)(2026@002d|version@003a)/.test(name)), 'OTHER_REPLICATION_METADATA_REQUIRES_REVIEW');
  const configLines = fs.readFileSync('C:/xampp/mysql/bin/my.ini', 'utf8').split(/\r?\n/).filter(line => !/^\s*[#;]/.test(line));
  // Match complete option names: log_bin_trust_function_creators does not enable log_bin.
  check(!configLines.some(line => /^\s*(master[-_](host|user|password|port)(?=\s|=|$)|replicate[-_]|log[-_]bin(?=\s|=|$)|!include(?:dir)?(?=\s|$))/i.test(line)), 'REPLICATION_CONFIG_REQUIRES_REVIEW');
  const coldRoot = 'D:/DATN/.cache/mysql-main-cold-backup/1796365453193_ce2befa5d0';
  const manifest = JSON.parse(fs.readFileSync(`${coldRoot}/manifest.json`, 'utf8'));
  check(manifest.files.length === 294, 'COLD_BACKUP_MANIFEST_CHANGED');
  for (const file of manifest.files) {
    const absolute = path.resolve(`${coldRoot}/data`, file.relative);
    check(absolute.toLowerCase().startsWith(path.resolve(`${coldRoot}/data`).toLowerCase() + path.sep), 'UNSAFE_BACKUP_PATH');
    const hash = createHash('sha256');
    for await (const chunk of fs.createReadStream(absolute)) hash.update(chunk);
    check(hash.digest('hex') === file.sha256, 'COLD_BACKUP_HASH_MISMATCH');
  }
  Object.assign(report, { replicationChannels: 0, originalIndexContainsOnlyLogs: true,
    originalReplicationConfigAbsent: true, coldBackupFilesVerified: manifest.files.length });
  report.stage = 'READ_BUSINESS_TABLES';
  const tables = await db.query("SELECT TABLE_NAME AS name,ENGINE AS engine FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_TYPE='BASE TABLE' ORDER BY TABLE_NAME");
  check(tables.length >= 30 && ['users', '_prisma_migrations'].every(name => tables.some(t => t.name === name)), 'BUSINESS_TABLES_MISSING');
  const inventory = {};
  for (const table of tables) {
    const [count] = await db.query(`SELECT COUNT(*) AS n FROM ${q(table.name)}`);
    const [sum] = await db.query(`CHECKSUM TABLE ${q(table.name)} EXTENDED`);
    const [ddl] = await db.query(`SHOW CREATE TABLE ${q(table.name)}`);
    check(sum.Checksum !== null && sum.Checksum !== undefined, 'CHECKSUM_UNAVAILABLE');
    inventory[table.name] = { engine: table.engine, rows: String(count.n), checksum: String(sum.Checksum), structureSha256: sha(ddl['Create Table']) };
  }
  report.stage = 'READ_SYSTEM_PRIVILEGE_TABLES';
  const privilegeInventory = {};
  for (const table of ['db', 'tables_priv', 'columns_priv', 'global_priv']) {
    const [count] = await db.query(`SELECT COUNT(*) AS n FROM mysql.${q(table)}`);
    const [sum] = await db.query(`CHECKSUM TABLE mysql.${q(table)} EXTENDED`);
    check(sum.Checksum !== null && sum.Checksum !== undefined, 'PRIVILEGE_CHECKSUM_UNAVAILABLE');
    privilegeInventory[table] = { rows: String(count.n), checksum: String(sum.Checksum) };
  }
  fs.mkdirSync(run, { recursive: true });
  fs.writeFileSync(path.join(run, 'business-inventory.json'), JSON.stringify(inventory, null, 2), { flag: 'wx' });
  fs.writeFileSync(path.join(run, 'privilege-inventory.json'), JSON.stringify(privilegeInventory, null, 2), { flag: 'wx' });
  Object.assign(report, { success: true, stage: 'COMPLETE', businessTablesReadable: tables.length, systemPrivilegeTablesReadable: true,
    businessCountsAndChecksumsRecorded: true, logicalRestoreComparisonPerformed: false });
} catch (error) {
  report.code = error instanceof Error && /^[A-Z][A-Z0-9_]+$/.test(error.message) ? error.message : 'RECOVERY_COPY_READ_FAILED';
  if (error && typeof error === 'object' && Number.isInteger(error.errno)) report.databaseErrorNumber = error.errno;
  process.exitCode = 1;
} finally {
  if (input) input.password = '';
  await db?.end().catch(() => {});
  fs.mkdirSync(run, { recursive: true }); fs.writeFileSync(path.join(run, 'result.json'), JSON.stringify(report, null, 2), { flag: 'wx' });
  console.log('Audit:', path.join(run, 'result.json')); console.log(JSON.stringify(report, null, 2));
  if (!report.success) console.error('STOPPED. Return to chat. Do not repair, reset or retry automatically.');
}
