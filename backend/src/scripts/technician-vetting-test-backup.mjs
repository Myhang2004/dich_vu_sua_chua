// Standalone maintenance helper: explicit TEST connection only. Never imports app/.env.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { createHash, randomBytes } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import net from 'node:net';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
if (root.replaceAll('\\', '/').toLowerCase() !== 'd:/datn') throw Error('WORKSPACE_REJECTED');
const require = createRequire(path.join(root, 'backend/package.json'));
const mariadb = require('mariadb');
const sourceName = 'fixlink_payment_test';
const stamp = `${Date.now()}_${randomBytes(5).toString('hex')}`;
const cloneName = `fixlink_vetting_restore_${stamp}`;
const run = path.join(root, '.cache/technician-vetting/backups', stamp);
const dumpBinary = path.join(root, '.cache/mariadb-payment-3308/server/bin/mysqldump.exe');
const sha = value => createHash('sha256').update(value).digest('hex');
const json = value => JSON.stringify(value, (_key, item) => typeof item === 'bigint' ? String(item) : item, 2);
const check = (ok, code) => { if (!ok) throw Error(code); };
const quote = name => { check(/^[a-zA-Z0-9_]+$/.test(name), 'UNSAFE_IDENTIFIER'); return '`' + name + '`'; };
const normalized = value => value.replaceAll('\\', '/').replace(/\/+$/, '').toLowerCase();
const report = { success: false, stage: 'INPUT', sourcePort: 3308, sourceDatabase: sourceName,
  cloneDatabase: cloneName, cloneCreated: false, main3306Connected: false, migrationsRun: false,
  vettingSqlApplied: false, externalApiCalled: false, envFilesRead: false };
let source, clone, password = '';

async function closed(port) {
  return new Promise(resolve => {
    const socket = net.connect({ host: '127.0.0.1', port });
    socket.setTimeout(1500);
    socket.once('connect', () => { socket.destroy(); resolve(false); });
    socket.once('error', error => { socket.destroy(); resolve(error.code === 'ECONNREFUSED'); });
    socket.once('timeout', () => { socket.destroy(); resolve(false); });
  });
}
async function identity(connection, name) {
  const [row] = await connection.query('SELECT DATABASE() AS db, @@port AS port, @@datadir AS dir, VERSION() AS version');
  check(row?.db === name && Number(row.port) === 3308 && row.version.startsWith('10.4.32-MariaDB') &&
    normalized(row.dir) === 'd:/datn/.cache/mariadb-payment-3308/data', 'WRONG_TEST_DATABASE_IDENTITY');
}
async function noOtherClients(connection) {
  const [row] = await connection.query('SELECT COUNT(*) AS n FROM information_schema.PROCESSLIST WHERE DB=? AND ID<>CONNECTION_ID()', [sourceName]);
  check(Number(row.n) === 0, 'CLOSE_TEST_SQL_CLIENTS_AND_BACKEND');
}
async function inventory(connection, database) {
  const names = await connection.query("SELECT TABLE_NAME AS name, ENGINE AS engine FROM information_schema.TABLES WHERE TABLE_SCHEMA=? AND TABLE_TYPE='BASE TABLE' ORDER BY TABLE_NAME", [database]);
  const output = {};
  for (const { name, engine } of names) {
    check(engine === 'InnoDB', 'NON_INNODB_TABLE_REQUIRES_REVIEW');
    const full = `${quote(database)}.${quote(name)}`;
    const [count] = await connection.query(`SELECT COUNT(*) AS n FROM ${full}`);
    const [checksum] = await connection.query(`CHECKSUM TABLE ${full} EXTENDED`);
    const [ddl] = await connection.query(`SHOW CREATE TABLE ${full}`);
    check(checksum.Checksum !== null && checksum.Checksum !== undefined, 'CHECKSUM_UNAVAILABLE');
    output[name] = { rows: String(count.n), checksum: String(checksum.Checksum), structureSha256: sha(ddl['Create Table']) };
  }
  return output;
}
async function connect(database) {
  return mariadb.createConnection({ host: '127.0.0.1', port: 3308, user: 'root', password,
    database, multipleStatements: false, connectTimeout: 5000, socketTimeout: 120000 });
}

try {
  const chunks = []; let size = 0;
  for await (const chunk of process.stdin) { const bytes = Buffer.from(chunk); chunks.push(bytes); size += bytes.length; check(size <= 8192, 'INPUT_TOO_LARGE'); }
  const bytes = Buffer.concat(chunks);
  try { const input = JSON.parse(bytes.toString('utf8')); check(typeof input.password === 'string' && input.password.length > 0, 'PASSWORD_REQUIRED'); password = input.password; input.password = ''; }
  finally { bytes.fill(0); chunks.forEach(chunk => chunk.fill(0)); }
  report.stage = 'PREFLIGHT';
  check(await closed(3001), 'STOP_ONLY_TEST_BACKEND_3001');
  check(fs.existsSync(dumpBinary), 'TEST_DUMP_BINARY_MISSING');
  const disk = fs.statfsSync('D:/', { bigint: true });
  check(disk.bavail * disk.bsize > 2n * 1024n ** 3n, 'INSUFFICIENT_DISK_SPACE');
  source = await connect(sourceName); await identity(source, sourceName); await noOtherClients(source);
  await source.query('SET SESSION TRANSACTION READ ONLY');
  for (const [table, field] of [['ROUTINES', 'ROUTINE_SCHEMA'], ['EVENTS', 'EVENT_SCHEMA'], ['TRIGGERS', 'TRIGGER_SCHEMA'], ['VIEWS', 'TABLE_SCHEMA']]) {
    const [objects] = await source.query(`SELECT COUNT(*) AS n FROM information_schema.${table} WHERE ${field}=?`, [sourceName]);
    check(Number(objects.n) === 0, 'STORED_OBJECTS_REQUIRE_REVIEW');
  }
  check(!(await source.query('SELECT SCHEMA_NAME FROM information_schema.SCHEMATA WHERE SCHEMA_NAME=?', [cloneName])).length, 'CLONE_ALREADY_EXISTS');
  const before = await inventory(source, sourceName), names = Object.keys(before);
  check(names.length >= 30 && names.includes('users') && names.includes('_prisma_migrations'), 'TEST_BASELINE_NOT_RESTORED');
  const existingVetting = await source.query("SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=? AND TABLE_NAME='technician_profiles' AND LEFT(COLUMN_NAME,8)='vetting_'", [sourceName]);
  check(existingVetting.length === 0, 'VETTING_COLUMNS_ALREADY_PRESENT_STOP');
  fs.mkdirSync(run, { recursive: true });
  fs.writeFileSync(path.join(run, 'source-before.json'), json(before), { flag: 'wx' });
  report.stage = 'BACKUP_TEST_ONLY';
  await identity(source, sourceName); await noOtherClients(source);
  const backup = path.join(run, 'fixlink_payment_test-before-vetting.sql');
  fs.closeSync(fs.openSync(backup, 'wx'));
  // Password exists only in the dump child's transient environment, never args/files/logs.
  const dump = spawnSync(dumpBinary, ['--no-defaults', '--protocol=TCP', '--host=127.0.0.1', '--port=3308', '--user=root',
    '--single-transaction', '--skip-lock-tables', '--skip-add-locks', '--skip-add-drop-table', '--skip-disable-keys',
    '--routines', '--events', '--triggers', '--hex-blob', '--order-by-primary', '--skip-dump-date', `--result-file=${backup}`, sourceName],
  { env: { ...process.env, MYSQL_PWD: password }, stdio: ['ignore', 'ignore', 'pipe'], timeout: 120000 });
  check(dump.status === 0 && !dump.error, 'BACKUP_FAILED_STOP');
  const backupBytes = fs.readFileSync(backup), sql = backupBytes.toString('utf8');
  check(sql.includes('-- Dump completed') && !/^\s*(?:USE\s|CREATE\s+DATABASE\b|DROP\s|DELIMITER\b|SOURCE\s|CONNECT\s|\\!|SET\s+(?:@@)?GLOBAL\b)/mi.test(sql), 'DUMP_SCOPE_REJECTED');
  const dumpedNames = [...sql.matchAll(/CREATE TABLE `([^`]+)`/g)].map(match => match[1]).sort();
  check(json(dumpedNames) === json([...names].sort()), 'BACKUP_TABLES_MISMATCH');
  check(json(before) === json(await inventory(source, sourceName)), 'SOURCE_CHANGED_DURING_BACKUP');
  report.backupFile = backup; report.backupSha256 = sha(backupBytes);
  fs.writeFileSync(backup + '.sha256', report.backupSha256, { flag: 'wx' });

  report.stage = 'RESTORE_NEW_CLONE';
  // The write connection starts outside the source database, before any CREATE/import statement.
  clone = await connect('information_schema'); await identity(clone, 'information_schema');
  const [server] = await clone.query('SELECT @@port AS port, @@datadir AS dir, DATABASE() AS db');
  check(Number(server.port) === 3308 && server.db === 'information_schema' && normalized(server.dir) === 'd:/datn/.cache/mariadb-payment-3308/data', 'CLONE_SERVER_REJECTED');
  await noOtherClients(source);
  check(/^fixlink_vetting_restore_\d+_[a-f0-9]{10}$/.test(cloneName), 'CLONE_NAME_REJECTED');
  check(!(await clone.query('SELECT SCHEMA_NAME FROM information_schema.SCHEMATA WHERE SCHEMA_NAME=?', [cloneName])).length, 'CLONE_ALREADY_EXISTS');
  await clone.query(`CREATE DATABASE ${quote(cloneName)} CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
  report.cloneCreated = true;
  await clone.end(); clone = await connect(cloneName); await identity(clone, cloneName);
  // mariadb importFile accepts mysqldump syntax including delimiter directives without enabling multipleStatements.
  // Stored routines/events/views/triggers were rejected above; import is bound to the new database.
  await clone.importFile({ file: backup });
  await identity(clone, cloneName);
  report.stage = 'COMPARE_RESTORE';
  const restored = await inventory(clone, cloneName);
  fs.writeFileSync(path.join(run, 'clone-after.json'), json(restored), { flag: 'wx' });
  check(json(before) === json(restored), 'RESTORE_DIFFERENCE_STOP');
  await noOtherClients(source);
  check(json(before) === json(await inventory(source, sourceName)), 'SOURCE_CHANGED_DURING_RESTORE');
  check(sha(fs.readFileSync(backup)) === report.backupSha256, 'BACKUP_FILE_CHANGED');
  report.tablesVerified = names.length; report.restoreVerified = true; report.sourceTestUnchanged = true;
  report.success = true; report.stage = 'COMPLETE';
} catch (error) {
  report.code = error instanceof Error && /^[A-Z][A-Z0-9_]+$/.test(error.message) ? error.message : 'VETTING_BACKUP_STOP';
  if (error && typeof error === 'object' && Number.isInteger(error.errno)) report.databaseErrorNumber = error.errno;
  process.exitCode = 1;
} finally {
  password = '';
  await source?.end().catch(() => {}); await clone?.end().catch(() => {});
  fs.mkdirSync(run, { recursive: true });
  fs.writeFileSync(path.join(run, 'result.json'), json(report), { flag: 'wx' });
  console.log('Audit:', path.join(run, 'result.json')); console.log(json(report));
  if (!report.success) console.error('STOPPED. Return to chat; do not rerun, reset or migrate.');
}
