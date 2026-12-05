// Explicit clone-only rehearsal. Never imports .env, app, Prisma config or a provider.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';
import { googleTestSqlUtc } from './google-test-time.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
assert.equal(root.replaceAll('\\', '/').toLowerCase(), 'd:/datn');
const require = createRequire(path.join(root, 'backend/package.json')), mariadb = require('mariadb');
// Deliberately pinned to the successful user-confirmed backup, never select an arbitrary latest run.
const backupRun = path.join(root, '.cache/google-auth/backups/1796316363130_3e9a16b85e');
const expectedClone = 'fixlink_google_restore_1796316363130_3e9a16b85e';
const expectedSqlHash = '62552fbfe023e45c9defb3fde5b85d435c4da83f2850417df20ee55cf0e153cc';
const run = path.join(root, '.cache/google-auth/rehearsals', `${Date.now()}_${randomBytes(5).toString('hex')}`);
const check = (ok, code) => { if (!ok) throw Error(code); };
const sha = value => createHash('sha256').update(value).digest('hex');
const json = value => JSON.stringify(value, (_key, item) => typeof item === 'bigint' ? String(item) : item, 2);
const quote = name => { check(/^[a-zA-Z0-9_]+$/.test(name), 'UNSAFE_IDENTIFIER'); return '`' + name + '`'; };
const normalize = value => value.replaceAll('\\', '/').replace(/\/+$/, '').toLowerCase();
const report = { success: false, stage: 'INPUT', port: 3308, target: expectedClone,
  main3306Connected: false, envFilesRead: false, prismaMigrationsRun: false,
  sourceTestWritten: false, googleApiCalled: false, tablesCreated: [], tests: [] };
let password = '', mode = 'initial', source, clone;

async function connect(database) {
  return mariadb.createConnection({ host: '127.0.0.1', port: 3308, user: 'root', password,
    database, timezone: '+00:00', multipleStatements: false, connectTimeout: 5000, socketTimeout: 120000 });
}
async function identity(connection, database) {
  const [row] = await connection.query('SELECT DATABASE() AS db, @@port AS port, @@datadir AS dir, VERSION() AS version');
  check(row?.db === database && Number(row.port) === 3308 && row.version.startsWith('10.4.32-MariaDB') &&
    normalize(row.dir) === 'd:/datn/.cache/mariadb-payment-3308/data', 'WRONG_CLONE_IDENTITY');
}
async function inventory(connection, database, excludeGoogle = false) {
  const names = await connection.query("SELECT TABLE_NAME AS name FROM information_schema.TABLES WHERE TABLE_SCHEMA=? AND TABLE_TYPE='BASE TABLE' ORDER BY TABLE_NAME", [database]);
  const output = {};
  for (const { name } of names) {
    if (excludeGoogle && ['google_identities', 'google_auth_challenges'].includes(name)) continue;
    const full = `${quote(database)}.${quote(name)}`;
    const [count] = await connection.query(`SELECT COUNT(*) AS n FROM ${full}`);
    const [checksum] = await connection.query(`CHECKSUM TABLE ${full} EXTENDED`);
    const [ddl] = await connection.query(`SHOW CREATE TABLE ${full}`);
    check(checksum.Checksum !== null, 'CHECKSUM_UNAVAILABLE');
    output[name] = { rows: String(count.n), checksum: String(checksum.Checksum), structureSha256: sha(ddl['Create Table']) };
  }
  return output;
}
function pass(name) { report.tests.push(name); console.log('PASS', name); }
async function rollbackTest(name, operation) {
  await identity(clone, expectedClone);
  await clone.beginTransaction();
  try { await operation(); } finally { await clone.rollback(); }
  pass(name);
}
async function rejectsSql(sql, values, errno) {
  await assert.rejects(clone.query(sql, values), error => Number(error.errno) === errno);
}

try {
  const chunks = []; let length = 0;
  for await (const chunk of process.stdin) { const bytes = Buffer.from(chunk); chunks.push(bytes); length += bytes.length; check(length <= 8192, 'INPUT_TOO_LARGE'); }
  const bytes = Buffer.concat(chunks);
  try {
    const input = JSON.parse(bytes.toString('utf8'));
    check(typeof input.password === 'string' && input.password.length > 0, 'PASSWORD_REQUIRED');
    password = input.password; input.password = '';
    mode = input.mode ?? 'initial';
    check(['initial', 'continueConstraints'].includes(mode), 'INVALID_MODE'); report.mode = mode;
  }
  finally { bytes.fill(0); chunks.forEach(chunk => chunk.fill(0)); }
  report.stage = 'PREFLIGHT';
  const audit = JSON.parse(fs.readFileSync(path.join(backupRun, 'result.json'), 'utf8'));
  check(audit.success && audit.restoreVerified && audit.sourceTestUnchanged && audit.sourcePort === 3308 &&
    audit.sourceDatabase === 'fixlink_payment_test' && audit.cloneDatabase === expectedClone &&
    audit.main3306Connected === false && audit.googleSqlApplied === false, 'BACKUP_AUDIT_REJECTED');
  const backupFile = path.join(backupRun, 'fixlink_payment_test-before-google.sql');
  check(sha(fs.readFileSync(backupFile)) === audit.backupSha256, 'BACKUP_HASH_MISMATCH');
  const baseline = JSON.parse(fs.readFileSync(path.join(backupRun, 'source-before.json'), 'utf8'));
  source = await connect('fixlink_payment_test'); await identity(source, 'fixlink_payment_test');
  await source.query('SET SESSION TRANSACTION READ ONLY');
  const sourceBefore = await inventory(source, 'fixlink_payment_test');
  clone = await connect(expectedClone); await identity(clone, expectedClone);
  const [otherClients] = await clone.query('SELECT COUNT(*) AS n FROM information_schema.PROCESSLIST WHERE DB=? AND ID<>CONNECTION_ID()', [expectedClone]);
  check(Number(otherClients.n) === 0, 'CLONE_IN_USE_STOP');
  const currentInventory = await inventory(clone, expectedClone);
  if (mode === 'initial') check(json(currentInventory) === json(baseline), 'CLONE_BASELINE_CHANGED_STOP');
  else {
    const previousDir = path.join(root, '.cache/google-auth/rehearsals/1796316681029_163e8e7c58');
    const previous = JSON.parse(fs.readFileSync(path.join(previousDir, 'result.json'), 'utf8'));
    check(previous.success === false && previous.stage === 'SCHEMA_AND_CONSTRAINT_TESTS' && previous.target === expectedClone &&
      previous.main3306Connected === false && previous.tests?.length === 9 &&
      json(previous.tablesCreated) === json(['google_identities', 'google_auth_challenges']), 'STOPPED_AUDIT_MISMATCH');
    check(sha(fs.readFileSync(path.join(previousDir, 'applied-draft.sql'), 'utf8').replace(/\r\n/g, '\n')) === expectedSqlHash, 'PREVIOUS_SQL_MISMATCH');
    check(Object.keys(currentInventory).length === Object.keys(baseline).length + 2 &&
      json(await inventory(clone, expectedClone, true)) === json(baseline), 'CLONE_BUSINESS_BASELINE_CHANGED');
    for (const name of ['google_identities', 'google_auth_challenges']) {
      check(currentInventory[name]?.rows === '0', 'EXISTING_GOOGLE_TABLE_NOT_EMPTY');
    }
    report.continuedFrom = '1796316681029_163e8e7c58';
  }
  const ddl = fs.readFileSync(path.join(root, 'backend/prisma/drafts/google-auth.sql'), 'utf8').replace(/\r\n/g, '\n');
  check(sha(ddl) === expectedSqlHash, 'DRAFT_SQL_CHANGED_REVIEW_REQUIRED');
  const statements = ddl.replace(/^--.*$/gm, '').split(';').map(s => s.trim()).filter(Boolean);
  check(statements.length === 2 && statements[0].startsWith('CREATE TABLE `google_identities`') &&
    statements[1].startsWith('CREATE TABLE `google_auth_challenges`'), 'SQL_SCOPE_REJECTED');
  fs.mkdirSync(run, { recursive: true });
  fs.writeFileSync(path.join(run, 'applied-draft.sql'), ddl, { flag: 'wx' });
  if (mode === 'initial') {
    report.stage = 'CREATE_CLONE_TABLES';
    for (let index = 0; index < statements.length; index++) {
      await identity(clone, expectedClone);
      await clone.query(statements[index]);
      report.tablesCreated.push(index === 0 ? 'google_identities' : 'google_auth_challenges');
    }
  } else {
    report.tablesReused = ['google_identities', 'google_auth_challenges'];
  }
  const googleTables = ['google_identities', 'google_auth_challenges'];
  await clone.query("SET SESSION sql_mode='STRICT_ALL_TABLES,NO_ENGINE_SUBSTITUTION'");
  await clone.query('SET SESSION check_constraint_checks=ON');
  await clone.query("SET SESSION time_zone='+00:00'");
  const [clockCheck] = await clone.query('SELECT TIMESTAMPDIFF(SECOND, CAST(? AS DATETIME(3)), UTC_TIMESTAMP(3)) AS delta', [googleTestSqlUtc(new Date())]);
  check(Math.abs(Number(clockCheck.delta)) <= 5, 'TEST_CLOCK_SKEW_STOP');
  report.utcFixtureClockVerified = true;
  report.stage = 'SCHEMA_AND_CONSTRAINT_TESTS';
  const tables = await clone.query('SELECT TABLE_NAME AS name, ENGINE AS engine, TABLE_COLLATION AS collation FROM information_schema.TABLES WHERE TABLE_SCHEMA=? AND TABLE_NAME IN (?,?)', [expectedClone, ...googleTables]);
  check(tables.length === 2 && tables.every(t => t.engine === 'InnoDB' && t.collation === 'utf8mb4_unicode_ci'), 'TABLE_STORAGE_MISMATCH');
  const columns = await clone.query("SELECT COLUMN_NAME AS name, COLLATION_NAME AS collation FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=? AND TABLE_NAME='google_identities' AND COLUMN_NAME='google_subject'", [expectedClone]);
  check(columns[0]?.collation === 'ascii_bin', 'SUBJECT_COLLATION_MISMATCH');
  pass('Two additive InnoDB tables and case-sensitive Google subject');
  const fks = await clone.query("SELECT UNIQUE_CONSTRAINT_SCHEMA AS db, REFERENCED_TABLE_NAME AS tbl, DELETE_RULE AS del FROM information_schema.REFERENTIAL_CONSTRAINTS WHERE CONSTRAINT_SCHEMA=? AND TABLE_NAME IN ('google_identities','google_auth_challenges')", [expectedClone]);
  check(fks.length === 2 && fks.every(f => f.db === expectedClone && f.tbl === 'users' && f.del === 'RESTRICT'), 'FOREIGN_KEY_TARGET_MISMATCH');
  pass('Both foreign keys reference only clone users with RESTRICT');
  const users = await clone.query('SELECT id FROM users ORDER BY id LIMIT 2');
  check(users.length === 2, 'NEED_TWO_EXISTING_USERS_FOR_CONSTRAINT_TEST');
  const first = users[0].id, second = users[1].id;
  const insertIdentity = 'INSERT INTO google_identities(id,user_id,google_subject) VALUES (?,?,?)';
  await rollbackTest('One Google subject cannot link two users', async () => {
    const sub = 'test-' + randomUUID();
    await clone.query(insertIdentity, [randomUUID(), first, sub]);
    await rejectsSql(insertIdentity, [randomUUID(), second, sub], 1062);
  });
  await rollbackTest('One user cannot link two Google identities', async () => {
    await clone.query(insertIdentity, [randomUUID(), first, randomUUID()]);
    await rejectsSql(insertIdentity, [randomUUID(), first, randomUUID()], 1062);
  });
  await rollbackTest('Unknown user is rejected by the identity foreign key', async () => {
    const absent = '18446744073709551615';
    check(!(await clone.query('SELECT id FROM users WHERE id=?', [absent])).length, 'ORPHAN_TEST_ID_EXISTS');
    await rejectsSql(insertIdentity, [randomUUID(), absent, randomUUID()], 1452);
  });
  const insertChallenge = 'INSERT INTO google_auth_challenges(id,browser_digest,nonce_digest,purpose,expires_at,created_at) VALUES (?,?,?,\'LOGIN\',?,?)';
  const addChallenge = async (id = randomUUID()) => {
    await clone.query(insertChallenge, [id, sha(randomUUID()), sha(randomUUID()), googleTestSqlUtc(new Date(Date.now() + 300000)), googleTestSqlUtc(new Date())]); return id;
  };
  await rollbackTest('Challenge browser and nonce digests are unique', async () => {
    const row = [randomUUID(), sha(randomUUID()), sha(randomUUID()), googleTestSqlUtc(new Date(Date.now() + 300000)), googleTestSqlUtc(new Date())];
    await clone.query(insertChallenge, row);
    await rejectsSql(insertChallenge, [randomUUID(), row[1], sha(randomUUID()), row[3], row[4]], 1062);
    await rejectsSql(insertChallenge, [randomUUID(), sha(randomUUID()), row[2], row[3], row[4]], 1062);
  });
  await rollbackTest('More than five failed attempts is rejected', async () => {
    const id = await addChallenge();
    await clone.query('UPDATE google_auth_challenges SET failed_attempts=5 WHERE id=?', [id]);
    await rejectsSql('UPDATE google_auth_challenges SET failed_attempts=6 WHERE id=?', [id], 4025);
  });
  await rollbackTest('LINK purpose requires a bound Google subject, user and credential version', async () => {
    const id = await addChallenge();
    await rejectsSql("UPDATE google_auth_challenges SET purpose='LINK' WHERE id=?", [id], 4025);
    await clone.query("UPDATE google_auth_challenges SET purpose='LINK',google_subject=?,link_user_id=?,credential_version=0 WHERE id=?", [randomUUID(), first, id]);
  });
  await rollbackTest('Invalid challenge expiry is rejected', async () => {
    const date = googleTestSqlUtc(new Date());
    await rejectsSql(insertChallenge, [randomUUID(), sha(randomUUID()), sha(randomUUID()), date, date], 4025);
  });
  await rollbackTest('Expired challenge cannot be claimed', async () => {
    const id = randomUUID();
    await clone.query(insertChallenge, [id, sha(randomUUID()), sha(randomUUID()), googleTestSqlUtc(new Date(Date.now() - 1000)), googleTestSqlUtc(new Date(Date.now() - 300000))]);
    const result = await clone.query('UPDATE google_auth_challenges SET consumed_at=UTC_TIMESTAMP(3) WHERE id=? AND consumed_at IS NULL AND expires_at>UTC_TIMESTAMP(3)', [id]);
    assert.equal(result.affectedRows, 0);
  });
  await rollbackTest('Rollback removes identity and consumed state together', async () => {
    await clone.query(insertIdentity, [randomUUID(), first, randomUUID()]);
    const id = await addChallenge();
    await clone.query('UPDATE google_auth_challenges SET consumed_at=UTC_TIMESTAMP(3) WHERE id=?', [id]);
  });
  for (const table of googleTables) {
    const [row] = await clone.query(`SELECT COUNT(*) AS n FROM ${quote(table)}`);
    check(Number(row.n) === 0, 'ROLLBACK_LEFT_TEST_ROWS');
  }
  pass('All transaction constraint fixtures rolled back');
  // Persist only a synthetic new-table row, test competing updates, remove only that exact UUID.
  const claimId = await addChallenge();
  const workers = [];
  try {
    for (let n = 0; n < 4; n++) { const worker = await connect(expectedClone); workers.push(worker); await identity(worker, expectedClone); }
    const results = await Promise.all(workers.map(worker => worker.query('UPDATE google_auth_challenges SET consumed_at=UTC_TIMESTAMP(3) WHERE id=? AND consumed_at IS NULL AND expires_at>UTC_TIMESTAMP(3)', [claimId])));
    assert.equal(results.reduce((sum, r) => sum + Number(r.affectedRows), 0), 1);
    pass('Four concurrent conditional claims consume exactly once');
  } finally {
    await Promise.all(workers.map(worker => worker.end()));
    await identity(clone, expectedClone);
    await clone.query('DELETE FROM google_auth_challenges WHERE id=?', [claimId]);
  }
  report.stage = 'VERIFY_UNCHANGED_DATA';
  check(json(await inventory(clone, expectedClone, true)) === json(baseline), 'CLONE_BUSINESS_TABLES_CHANGED');
  check(json(await inventory(source, 'fixlink_payment_test')) === json(sourceBefore), 'SOURCE_TEST_CHANGED');
  for (const table of googleTables) {
    const [row] = await clone.query(`SELECT COUNT(*) AS n FROM ${quote(table)}`); check(Number(row.n) === 0, 'TEST_ROWS_REMAIN');
  }
  report.oldCloneTablesUnchanged = true; report.sourceTestUnchanged = true; report.testRowsRemoved = true;
  report.testsPassed = report.tests.length; report.success = true; report.stage = 'COMPLETE';
} catch (error) {
  report.code = error instanceof Error && /^[A-Z][A-Z0-9_]+$/.test(error.message) ? error.message : 'GOOGLE_SCHEMA_REHEARSAL_STOP';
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
