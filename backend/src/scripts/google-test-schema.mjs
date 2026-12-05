// Explicit test database maintenance. No app, .env, Prisma CLI or Google imports.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { createHash, randomBytes } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import net from 'node:net';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
if (root.replaceAll('\\', '/').toLowerCase() !== 'd:/datn') throw Error('WORKSPACE_REJECTED');
const mariadb = createRequire(path.join(root, 'backend/package.json'))('mariadb');
const sourceName = 'fixlink_payment_test';
const rehearsalName = 'fixlink_google_restore_1796316363130_3e9a16b85e';
const rehearsalAudit = path.join(root, '.cache/google-auth/rehearsals/1796316976110_bd99e36b10/result.json');
const expectedSqlHash = '62552fbfe023e45c9defb3fde5b85d435c4da83f2850417df20ee55cf0e153cc';
const stamp = `${Date.now()}_${randomBytes(5).toString('hex')}`;
const cloneName = `fixlink_google_preapply_${stamp}`;
const run = path.join(root, '.cache/google-auth/test-schema', stamp);
const googleTables = ['google_identities', 'google_auth_challenges'];
const sha = value => createHash('sha256').update(value).digest('hex');
const json = value => JSON.stringify(value, (_key, item) => typeof item === 'bigint' ? String(item) : item, 2);
const check = (ok, code) => { if (!ok) throw Error(code); };
const q = name => { check(/^[a-zA-Z0-9_]+$/.test(name), 'UNSAFE_IDENTIFIER'); return '`' + name + '`'; };
const norm = value => value.replaceAll('\\', '/').replace(/\/+$/, '').toLowerCase();
const report = { success: false, stage: 'INPUT', target: sourceName, port: 3308,
  main3306Connected: false, envFilesRead: false, googleEnabled: false, googleApiCalled: false,
  prismaMigrationsRun: false, tablesCreated: [], backupClone: cloneName, backupCloneCreated: false };
let password = '', source, write, clone, rehearsed;

async function connect(database) {
  return mariadb.createConnection({ host: '127.0.0.1', port: 3308, user: 'root', password,
    database, multipleStatements: false, connectTimeout: 5000, socketTimeout: 120000 });
}
async function identity(connection, database) {
  const [row] = await connection.query('SELECT DATABASE() AS db, @@port AS port, @@datadir AS dir, VERSION() AS version');
  check(row?.db === database && Number(row.port) === 3308 && row.version.startsWith('10.4.32-MariaDB') &&
    norm(row.dir) === 'd:/datn/.cache/mariadb-payment-3308/data', 'WRONG_TEST_DATABASE_IDENTITY');
}
async function idle(connection) {
  const [row] = await connection.query('SELECT COUNT(*) AS n FROM information_schema.PROCESSLIST WHERE DB=? AND ID<>CONNECTION_ID()', [sourceName]);
  check(Number(row.n) === 0, 'CLOSE_TEST_BACKEND_AND_SQL_CLIENTS');
}
async function inventory(connection, database, names) {
  if (!names) names = (await connection.query("SELECT TABLE_NAME AS name FROM information_schema.TABLES WHERE TABLE_SCHEMA=? AND TABLE_TYPE='BASE TABLE' ORDER BY TABLE_NAME", [database])).map(row => row.name);
  const output = {};
  for (const name of names) {
    const full = `${q(database)}.${q(name)}`;
    const [count] = await connection.query(`SELECT COUNT(*) AS n FROM ${full}`);
    const [sum] = await connection.query(`CHECKSUM TABLE ${full} EXTENDED`);
    const [ddl] = await connection.query(`SHOW CREATE TABLE ${full}`);
    check(sum.Checksum !== null, 'CHECKSUM_UNAVAILABLE');
    output[name] = { rows: String(count.n), checksum: String(sum.Checksum), structureSha256: sha(ddl['Create Table']) };
  }
  return output;
}
async function portClosed() {
  return new Promise(resolve => {
    const socket = net.connect({ host: '127.0.0.1', port: 3001 }); socket.setTimeout(1500);
    socket.once('connect', () => { socket.destroy(); resolve(false); });
    socket.once('error', e => { socket.destroy(); resolve(e.code === 'ECONNREFUSED'); });
    socket.once('timeout', () => { socket.destroy(); resolve(false); });
  });
}
try {
  const chunks = []; let length = 0;
  for await (const chunk of process.stdin) { const b = Buffer.from(chunk); chunks.push(b); length += b.length; check(length <= 8192, 'INPUT_TOO_LARGE'); }
  const bytes = Buffer.concat(chunks);
  try { const input = JSON.parse(bytes.toString('utf8')); check(typeof input.password === 'string' && input.password.length > 0, 'PASSWORD_REQUIRED'); password = input.password; input.password = ''; }
  finally { bytes.fill(0); chunks.forEach(b => b.fill(0)); }
  report.stage = 'PREFLIGHT';
  check(await portClosed(), 'STOP_TEST_BACKEND_3001');
  const audit = JSON.parse(fs.readFileSync(rehearsalAudit, 'utf8'));
  check(audit.success && audit.target === rehearsalName && audit.port === 3308 && audit.testsPassed === 13 &&
    audit.utcFixtureClockVerified && audit.oldCloneTablesUnchanged && audit.sourceTestUnchanged && audit.testRowsRemoved &&
    audit.main3306Connected === false && audit.googleApiCalled === false, 'REHEARSAL_NOT_VERIFIED');
  const ddl = fs.readFileSync(path.join(root, 'backend/prisma/drafts/google-auth.sql'), 'utf8').replace(/\r\n/g, '\n');
  check(sha(ddl) === expectedSqlHash, 'REVIEWED_SQL_HASH_MISMATCH');
  const statements = ddl.replace(/^--.*$/gm, '').split(';').map(v => v.trim()).filter(Boolean);
  check(statements.length === 2 && statements.every((sql, n) => sql.startsWith(`CREATE TABLE ${q(googleTables[n])}`)), 'SQL_SCOPE_REJECTED');
  const disk = fs.statfsSync('D:/', { bigint: true }); check(disk.bavail * disk.bsize > 2n * 1024n ** 3n, 'INSUFFICIENT_DISK_SPACE');
  source = await connect(sourceName); await identity(source, sourceName); await idle(source);
  await source.query('SET SESSION TRANSACTION READ ONLY');
  const before = await inventory(source, sourceName), names = Object.keys(before);
  check(names.length >= 30 && names.includes('users') && names.includes('_prisma_migrations') && !googleTables.some(n => names.includes(n)), 'TEST_BASELINE_OR_GOOGLE_TABLES_UNEXPECTED');
  const engines = await source.query("SELECT ENGINE AS engine FROM information_schema.TABLES WHERE TABLE_SCHEMA=? AND TABLE_TYPE='BASE TABLE'", [sourceName]);
  check(engines.every(row => row.engine === 'InnoDB'), 'NON_INNODB_REQUIRES_REVIEW');
  for (const [table, field] of [['VIEWS', 'TABLE_SCHEMA'], ['ROUTINES', 'ROUTINE_SCHEMA'], ['EVENTS', 'EVENT_SCHEMA'], ['TRIGGERS', 'TRIGGER_SCHEMA']]) {
    const [r] = await source.query(`SELECT COUNT(*) AS n FROM information_schema.${table} WHERE ${field}=?`, [sourceName]);
    check(Number(r.n) === 0, 'STORED_OBJECTS_REQUIRE_REVIEW');
  }
  rehearsed = await connect(rehearsalName); await identity(rehearsed, rehearsalName);
  await rehearsed.query('SET SESSION TRANSACTION READ ONLY');
  const expectedGoogle = await inventory(rehearsed, rehearsalName, googleTables);
  check(googleTables.every(n => expectedGoogle[n].rows === '0'), 'REHEARSED_TABLES_NOT_EMPTY');
  fs.mkdirSync(run, { recursive: true });
  fs.writeFileSync(path.join(run, 'before.json'), json(before), { flag: 'wx' });
  fs.writeFileSync(path.join(run, 'reviewed.sql'), ddl, { flag: 'wx' });
  report.stage = 'FRESH_BACKUP'; await identity(source, sourceName); await idle(source);
  const backup = path.join(run, 'fixlink_payment_test-before-google.sql'); fs.closeSync(fs.openSync(backup, 'wx'));
  const dump = spawnSync(path.join(root, '.cache/mariadb-payment-3308/server/bin/mysqldump.exe'), [
    '--no-defaults', '--protocol=TCP', '--host=127.0.0.1', '--port=3308', '--user=root', '--single-transaction',
    '--skip-lock-tables', '--skip-add-locks', '--skip-add-drop-table', '--skip-disable-keys', '--routines', '--events', '--triggers',
    '--hex-blob', '--order-by-primary', '--skip-dump-date', `--result-file=${backup}`, sourceName,
  ], { env: { ...process.env, MYSQL_PWD: password }, stdio: ['ignore', 'ignore', 'pipe'], timeout: 120000 });
  check(dump.status === 0 && !dump.error, 'BACKUP_FAILED_STOP');
  const dumpBytes = fs.readFileSync(backup), sql = dumpBytes.toString('utf8');
  check(sql.includes('-- Dump completed') && !/^\s*(?:USE\s|CREATE\s+DATABASE\b|DROP\s|DELIMITER\b|SOURCE\s|CONNECT\s|\\!|SET\s+(?:@@)?GLOBAL\b)/mi.test(sql), 'DUMP_SCOPE_REJECTED');
  check(json([...sql.matchAll(/CREATE TABLE `([^`]+)`/g)].map(m => m[1]).sort()) === json([...names].sort()), 'DUMP_TABLES_MISMATCH');
  check(json(before) === json(await inventory(source, sourceName)), 'SOURCE_CHANGED_DURING_BACKUP');
  report.backupFile = backup; report.backupSha256 = sha(dumpBytes);
  fs.writeFileSync(backup + '.sha256', report.backupSha256, { flag: 'wx' });
  report.stage = 'VERIFY_FRESH_RESTORE';
  clone = await connect('information_schema'); await identity(clone, 'information_schema'); await idle(source);
  check(/^fixlink_google_preapply_\d+_[a-f0-9]{10}$/.test(cloneName), 'CLONE_NAME_REJECTED');
  check(!(await clone.query('SELECT SCHEMA_NAME FROM information_schema.SCHEMATA WHERE SCHEMA_NAME=?', [cloneName])).length, 'CLONE_ALREADY_EXISTS');
  await clone.query(`CREATE DATABASE ${q(cloneName)} CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`); report.backupCloneCreated = true;
  await clone.end(); clone = await connect(cloneName); await identity(clone, cloneName);
  await clone.importFile({ file: backup }); await identity(clone, cloneName);
  check(json(before) === json(await inventory(clone, cloneName)), 'FRESH_RESTORE_MISMATCH_STOP');
  check(json(before) === json(await inventory(source, sourceName)), 'SOURCE_CHANGED_BEFORE_DDL');
  report.backupRestoreVerified = true;
  await idle(source); await source.end(); source = null;
  write = await connect(sourceName); await identity(write, sourceName); await idle(write);
  check(json(before) === json(await inventory(write, sourceName)), 'SOURCE_CHANGED_BEFORE_DDL');
  report.stage = 'CREATE_TEST_GOOGLE_TABLES';
  for (let n = 0; n < statements.length; n++) {
    await identity(write, sourceName); await idle(write);
    await write.query(statements[n]); report.tablesCreated.push(googleTables[n]);
  }
  report.stage = 'VERIFY_SCHEMA_AND_OLD_TABLES';
  const actualGoogle = await inventory(write, sourceName, googleTables);
  check(json(expectedGoogle) === json(actualGoogle), 'APPLIED_SCHEMA_DIFFERS_FROM_REHEARSED');
  check(json(before) === json(await inventory(write, sourceName, names)), 'OLD_TABLES_CHANGED_STOP');
  const finalTables = await write.query("SELECT TABLE_NAME AS name FROM information_schema.TABLES WHERE TABLE_SCHEMA=? AND TABLE_TYPE='BASE TABLE'", [sourceName]);
  check(finalTables.length === names.length + 2, 'UNEXPECTED_TABLE_COUNT');
  check(sha(fs.readFileSync(backup)) === report.backupSha256, 'BACKUP_HASH_CHANGED');
  report.oldTablesVerified = names.length; report.oldBusinessTablesUnchanged = true;
  report.migrationHistoryUnchanged = true; report.googleTablesEmpty = true; report.schemaMatchesRehearsal = true;
  report.success = true; report.stage = 'COMPLETE';
} catch (error) {
  report.code = error instanceof Error && /^[A-Z][A-Z0-9_]+$/.test(error.message) ? error.message : 'GOOGLE_TEST_SCHEMA_STOP';
  if (error && typeof error === 'object' && Number.isInteger(error.errno)) report.databaseErrorNumber = error.errno;
  process.exitCode = 1;
} finally {
  password = '';
  await Promise.allSettled([source, write, clone, rehearsed].filter(Boolean).map(db => db.end()));
  fs.mkdirSync(run, { recursive: true }); fs.writeFileSync(path.join(run, 'result.json'), json(report), { flag: 'wx' });
  console.log('Audit:', path.join(run, 'result.json')); console.log(json(report));
  if (!report.success) console.error('STOPPED. Do not rerun, reset or migrate. Return to chat.');
}
