// BACKUP ONLY: no app/.env imports, no source DDL/DML, restore to a new 3308 clone.
import fs from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import { createRequire } from 'node:module';
import { createHash, randomBytes } from 'node:crypto';
import { spawnSync } from 'node:child_process';
const root = 'D:/DATN', mainName = 'dich_vu_sua_chua', testName = 'fixlink_payment_test';
const mariadb = createRequire(path.join(root, 'backend/package.json'))('mariadb');
const stamp = `${Date.now()}_${randomBytes(5).toString('hex')}`;
const cloneName = `fixlink_vetting_restore_${stamp}`;
const run = path.join(root, '.cache/technician-vetting/main-preparation', `database-${stamp}`);
const dumpBinary = path.join(root, '.cache/mariadb-payment-3308/server/bin/mysqldump.exe');
const sha = b => createHash('sha256').update(b).digest('hex');
const json = data => JSON.stringify(data, (_k, value) => typeof value === 'bigint' ? String(value) : value, 2);
const check = (ok, code) => { if (!ok) throw Error(code); };
const norm = value => value.replaceAll('\\', '/').replace(/\/+$/, '').toLowerCase();
const q = name => { check(/^[a-zA-Z0-9_]+$/.test(name), 'UNSAFE_IDENTIFIER'); return '`' + name + '`'; };
const report = { success: false, stage: 'INPUT', mainPort: 3306, mainDatabase: mainName, mainReadOnly: true,
  clonePort: 3308, cloneDatabase: cloneName, cloneCreated: false, migrationsRun: false, vettingSqlApplied: false,
  externalApiCalled: false, envFilesRead: false, credentialsWrittenToFile: false };
let main, test, clone, input;
async function closed(port) {
  return new Promise(resolve => {
    const socket = net.connect({ host: '127.0.0.1', port }); socket.setTimeout(1500);
    socket.once('connect', () => { socket.destroy(); resolve(false); });
    socket.once('error', e => { socket.destroy(); resolve(e.code === 'ECONNREFUSED'); });
    socket.once('timeout', () => { socket.destroy(); resolve(false); });
  });
}
async function identity(db, port, name) {
  const [r] = await db.query('SELECT DATABASE() AS db,@@port AS port,@@datadir AS dir,VERSION() AS version');
  check(r?.db === name && Number(r.port) === port && r.version.startsWith('10.4.32-MariaDB') &&
    norm(r.dir) === (port === 3306 ? 'd:/fixlinkdata/mariadb-main/data' : 'd:/datn/.cache/mariadb-payment-3308/data'), 'DATABASE_IDENTITY_REJECTED');
}
async function idle(db, name) {
  const [r] = await db.query('SELECT COUNT(*) AS n FROM information_schema.PROCESSLIST WHERE DB=? AND ID<>CONNECTION_ID()', [name]);
  check(Number(r.n) === 0, 'STOP_BACKENDS_AND_CLOSE_DATABASE_CLIENTS');
}
async function inventory(db, name) {
  const tables = await db.query("SELECT TABLE_NAME AS name,ENGINE AS engine FROM information_schema.TABLES WHERE TABLE_SCHEMA=? AND TABLE_TYPE='BASE TABLE' ORDER BY TABLE_NAME", [name]);
  const result = {};
  for (const table of tables) {
    check(table.engine === 'InnoDB', 'NON_INNODB_REQUIRES_REVIEW');
    const full = `${q(name)}.${q(table.name)}`;
    const [count] = await db.query(`SELECT COUNT(*) AS n FROM ${full}`);
    const [sum] = await db.query(`CHECKSUM TABLE ${full} EXTENDED`);
    const [ddl] = await db.query(`SHOW CREATE TABLE ${full}`);
    check(sum.Checksum !== null && sum.Checksum !== undefined, 'CHECKSUM_UNAVAILABLE');
    result[table.name] = { rows: String(count.n), checksum: String(sum.Checksum), structureSha256: sha(ddl['Create Table']) };
  }
  return result;
}
const testConnect = database => mariadb.createConnection({ host: '127.0.0.1', port: 3308, user: 'root', password: input.testPassword,
  database, multipleStatements: false, connectTimeout: 5000, socketTimeout: 120000 });
try {
  const chunks = []; let size = 0;
  for await (const chunk of process.stdin) { const bytes = Buffer.from(chunk); chunks.push(bytes); size += bytes.length; check(size <= 8192, 'INPUT_TOO_LARGE'); }
  const bytes = Buffer.concat(chunks);
  try { input = JSON.parse(bytes.toString('utf8')); }
  finally { bytes.fill(0); chunks.forEach(chunk => chunk.fill(0)); }
  check(input?.confirmation === 'BACKUP' && typeof input.mainUser === 'string' && /^[a-zA-Z0-9_]+$/.test(input.mainUser) &&
    typeof input.mainPassword === 'string' && typeof input.testPassword === 'string' && input.testPassword.length > 0, 'INVALID_INPUT');
  report.stage = 'PREFLIGHT';
  check(await closed(3000) && await closed(3001), 'STOP_MAIN_AND_TEST_BACKENDS_FIRST');
  check(fs.existsSync(dumpBinary), 'DUMP_BINARY_MISSING');
  const disk = fs.statfsSync('D:/', { bigint: true }); check(disk.bavail * disk.bsize > 2n * 1024n ** 3n, 'INSUFFICIENT_DISK_SPACE');
  main = await mariadb.createConnection({ host: '127.0.0.1', port: 3306, user: input.mainUser, password: input.mainPassword,
    database: mainName, multipleStatements: false, connectTimeout: 5000, socketTimeout: 120000 });
  await identity(main, 3306, mainName); await main.query('SET SESSION TRANSACTION READ ONLY'); await idle(main, mainName);
  test = await testConnect(testName); await identity(test, 3308, testName); await test.query('SET SESSION TRANSACTION READ ONLY'); await idle(test, testName);
  for (const [table, field] of [['VIEWS', 'TABLE_SCHEMA'], ['ROUTINES', 'ROUTINE_SCHEMA'], ['EVENTS', 'EVENT_SCHEMA'], ['TRIGGERS', 'TRIGGER_SCHEMA']]) {
    const [r] = await main.query(`SELECT COUNT(*) AS n FROM information_schema.${table} WHERE ${field}=?`, [mainName]);
    check(Number(r.n) === 0, 'STORED_OBJECTS_REQUIRE_REVIEW');
  }
  const before = await inventory(main, mainName), names = Object.keys(before), testBefore = await inventory(test, testName);
  check(names.length >= 30 && names.includes('users') && names.includes('_prisma_migrations'), 'MAIN_BASELINE_UNEXPECTED');
  const vettingColumns = await main.query("SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=? AND TABLE_NAME='technician_profiles' AND LEFT(COLUMN_NAME,8)='vetting_'", [mainName]);
  check(vettingColumns.length === 0, 'MAIN_VETTING_COLUMNS_ALREADY_EXIST_REVIEW_REQUIRED');
  fs.mkdirSync(run, { recursive: true });
  fs.writeFileSync(path.join(run, 'main-before.json'), json(before), { flag: 'wx' });
  fs.writeFileSync(path.join(run, 'existing-test-before.json'), json(testBefore), { flag: 'wx' });
  report.stage = 'BACKUP_MAIN_READ_ONLY'; await identity(main, 3306, mainName); await idle(main, mainName);
  const backup = path.join(run, 'dich_vu_sua_chua-before-vetting.sql'); fs.closeSync(fs.openSync(backup, 'wx'));
  const dumped = spawnSync(dumpBinary, ['--no-defaults', '--protocol=TCP', '--host=127.0.0.1', '--port=3306', `--user=${input.mainUser}`,
    '--single-transaction', '--skip-lock-tables', '--skip-add-locks', '--skip-add-drop-table', '--skip-disable-keys', '--routines', '--events', '--triggers',
    '--hex-blob', '--order-by-primary', '--skip-dump-date', `--result-file=${backup}`, mainName],
    { env: { ...process.env, MYSQL_PWD: input.mainPassword }, stdio: ['ignore', 'ignore', 'pipe'], timeout: 120000 });
  check(dumped.status === 0 && !dumped.error, 'BACKUP_FAILED_STOP');
  const backupBytes = fs.readFileSync(backup), sql = backupBytes.toString('utf8');
  check(sql.includes('-- Dump completed') && !/^\s*(?:USE\s|CREATE\s+DATABASE\b|DROP\s|DELIMITER\b|SOURCE\s|CONNECT\s|\\!|SET\s+(?:@@)?GLOBAL\b)/mi.test(sql), 'DUMP_SCOPE_REJECTED');
  check(json([...sql.matchAll(/CREATE TABLE `([^`]+)`/g)].map(m => m[1]).sort()) === json([...names].sort()), 'DUMP_TABLES_MISMATCH');
  check(json(before) === json(await inventory(main, mainName)), 'MAIN_CHANGED_DURING_BACKUP');
  report.backupFile = backup; report.backupSha256 = sha(backupBytes);
  fs.writeFileSync(backup + '.sha256', report.backupSha256, { flag: 'wx' });
  report.stage = 'RESTORE_NEW_CLONE_3308';
  clone = await testConnect('information_schema'); await identity(clone, 3308, 'information_schema');
  check(/^fixlink_vetting_restore_\d+_[a-f0-9]{10}$/.test(cloneName), 'CLONE_NAME_REJECTED');
  check(!(await clone.query('SELECT SCHEMA_NAME FROM information_schema.SCHEMATA WHERE SCHEMA_NAME=?', [cloneName])).length, 'CLONE_ALREADY_EXISTS');
  await idle(main, mainName); await idle(test, testName);
  await clone.query(`CREATE DATABASE ${q(cloneName)} CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`); report.cloneCreated = true;
  await clone.end(); clone = await testConnect(cloneName); await identity(clone, 3308, cloneName);
  await clone.importFile({ file: backup }); await identity(clone, 3308, cloneName);
  report.stage = 'VERIFY_RESTORE';
  const restored = await inventory(clone, cloneName);
  fs.writeFileSync(path.join(run, 'clone-after.json'), json(restored), { flag: 'wx' });
  check(json(before) === json(restored), 'RESTORE_MISMATCH_STOP');
  await idle(main, mainName); await idle(test, testName);
  check(json(before) === json(await inventory(main, mainName)), 'MAIN_CHANGED_DURING_RESTORE');
  check(json(testBefore) === json(await inventory(test, testName)), 'EXISTING_TEST_CHANGED');
  check(sha(fs.readFileSync(backup)) === report.backupSha256, 'BACKUP_HASH_CHANGED');
  report.tablesVerified = names.length; report.restoreVerified = true;
  report.mainDataUnchanged = true; report.existingTestUnchanged = true;
  report.success = true; report.stage = 'COMPLETE';
} catch (error) {
  report.code = error instanceof Error && /^[A-Z][A-Z0-9_]+$/.test(error.message) ? error.message : 'VETTING_MAIN_BACKUP_STOP';
  if (error && typeof error === 'object' && Number.isInteger(error.errno)) report.databaseErrorNumber = error.errno;
  process.exitCode = 1;
} finally {
  if (input) { input.mainPassword = ''; input.testPassword = ''; }
  await Promise.allSettled([main, test, clone].filter(Boolean).map(db => db.end()));
  fs.mkdirSync(run, { recursive: true }); fs.writeFileSync(path.join(run, 'result.json'), json(report), { flag: 'wx' });
  console.log('Audit:', path.join(run, 'result.json')); console.log(json(report));
  if (!report.success) console.error('STOPPED. Return to chat. Do not rerun, reset or migrate.');
}
