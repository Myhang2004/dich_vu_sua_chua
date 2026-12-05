// Clone-only DDL rehearsal. Never imports application, Prisma or .env.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { createHash, randomBytes } from 'node:crypto';
import assert from 'node:assert/strict';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
assert.equal(root.replaceAll('\\', '/').toLowerCase(), 'd:/datn');
const mariadb = createRequire(path.join(root, 'backend/package.json'))('mariadb');
const sourceName = 'fixlink_payment_test';
const cloneName = 'fixlink_vetting_restore_1796471218643_2814938260';
const backupDir = path.join(root, '.cache/technician-vetting/main-preparation/database-1796471218643_2814938260');
const run = path.join(root, '.cache/technician-vetting/main-preparation/rehearsals', `${Date.now()}_${randomBytes(5).toString('hex')}`);
const columns = ['vetting_documents', 'vetting_review_note', 'vetting_version', 'vetting_submitted_version', 'vetting_submitted_at', 'vetting_needs_additions'];
const expectedSqlHash = '16897630f6c038cc8d2b00fcaff5f528944a6163d6656cff45d1ac20459d8ba6';
const sha = value => createHash('sha256').update(value).digest('hex');
const json = value => JSON.stringify(value, (_, v) => typeof v === 'bigint' ? String(v) : v, 2);
const check = (ok, code) => { if (!ok) throw Error(code); };
const q = name => { check(/^[a-zA-Z0-9_]+$/.test(name), 'UNSAFE_IDENTIFIER'); return '`' + name + '`'; };
const normalize = text => text.replaceAll('\\', '/').replace(/\/+$/, '').toLowerCase();
const report = { success: false, stage: 'INPUT', port: 3308, target: cloneName,
  main3306Connected: false, sourceTestWritten: false, envFilesRead: false,
  externalApiCalled: false, prismaMigrationsRun: false, draftAppliedOnlyToClone: false, tests: [] };
let password = '', source, clone, contender;
async function connect(database) {
  return mariadb.createConnection({ host: '127.0.0.1', port: 3308, database, user: 'root', password,
    multipleStatements: false, connectTimeout: 5000, socketTimeout: 120000, timezone: '+00:00' });
}
async function identity(connection, database) {
  const [row] = await connection.query('SELECT DATABASE() AS db, @@port AS port, @@datadir AS dir, VERSION() AS version');
  check(row.db === database && Number(row.port) === 3308 && row.version.startsWith('10.4.32-MariaDB') &&
    normalize(row.dir) === 'd:/datn/.cache/mariadb-payment-3308/data', 'WRONG_DATABASE_IDENTITY');
}
async function write(connection, sql, values = []) {
  await identity(connection, cloneName);
  return connection.query(sql, values);
}
async function idle(connection, database) {
  const [r] = await connection.query('SELECT COUNT(*) AS n FROM information_schema.PROCESSLIST WHERE DB=? AND ID<>CONNECTION_ID()', [database]);
  check(Number(r.n) === 0, 'DATABASE_HAS_OTHER_CONNECTIONS');
}
async function inventory(connection, database) {
  const tables = await connection.query("SELECT TABLE_NAME AS name, ENGINE AS engine FROM information_schema.TABLES WHERE TABLE_SCHEMA=? AND TABLE_TYPE='BASE TABLE' ORDER BY TABLE_NAME", [database]);
  const out = {};
  for (const { name, engine } of tables) {
    check(engine === 'InnoDB', 'NON_INNODB_TABLE');
    const full = `${q(database)}.${q(name)}`;
    const [count] = await connection.query(`SELECT COUNT(*) AS n FROM ${full}`);
    const [sum] = await connection.query(`CHECKSUM TABLE ${full} EXTENDED`);
    const [ddl] = await connection.query(`SHOW CREATE TABLE ${full}`);
    check(sum.Checksum != null, 'CHECKSUM_UNAVAILABLE');
    out[name] = { rows: String(count.n), checksum: String(sum.Checksum), structureSha256: sha(ddl['Create Table']) };
  }
  return out;
}
async function profileColumns(connection) {
  return connection.query('SELECT COLUMN_NAME AS name, COLUMN_TYPE AS type, IS_NULLABLE AS nullable, COLUMN_DEFAULT AS def, EXTRA AS extra FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=? AND TABLE_NAME=? ORDER BY ORDINAL_POSITION', [cloneName, 'technician_profiles']);
}
async function profileKeys(connection) {
  const indexes = await connection.query('SELECT INDEX_NAME, NON_UNIQUE, SEQ_IN_INDEX, COLUMN_NAME, SUB_PART, INDEX_TYPE FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=? AND TABLE_NAME=? ORDER BY INDEX_NAME,SEQ_IN_INDEX', [cloneName, 'technician_profiles']);
  const keys = await connection.query('SELECT CONSTRAINT_NAME,COLUMN_NAME,ORDINAL_POSITION,REFERENCED_TABLE_NAME,REFERENCED_COLUMN_NAME FROM information_schema.KEY_COLUMN_USAGE WHERE TABLE_SCHEMA=? AND TABLE_NAME=? ORDER BY CONSTRAINT_NAME,ORDINAL_POSITION', [cloneName, 'technician_profiles']);
  return { indexes, keys };
}
async function rowDigest(connection, names) {
  const rows = await connection.query(`SELECT ${names.map(q).join(',')} FROM technician_profiles ORDER BY id`);
  // Hash only: personal data is never written to the audit/report.
  return sha(json(rows));
}
function pass(name) { report.tests.push(name); console.log('PASS', name); }
async function rollbackTest(name, fn) {
  await identity(clone, cloneName); await clone.beginTransaction();
  try { await fn(); } finally { await clone.rollback(); }
  pass(name);
}

try {
  const chunks = []; let size = 0;
  for await (const chunk of process.stdin) { const b = Buffer.from(chunk); chunks.push(b); size += b.length; check(size <= 8192, 'INPUT_TOO_LARGE'); }
  const bytes = Buffer.concat(chunks);
  try { const input = JSON.parse(bytes.toString('utf8')); check(typeof input.password === 'string' && input.password.length > 0, 'PASSWORD_REQUIRED'); password = input.password; input.password = ''; }
  finally { bytes.fill(0); chunks.forEach(b => b.fill(0)); }
  report.stage = 'PREFLIGHT';
  const audit = JSON.parse(fs.readFileSync(path.join(backupDir, 'result.json'), 'utf8'));
  check(audit.success && audit.restoreVerified && audit.mainReadOnly === true && audit.mainPort === 3306 &&
    audit.mainDatabase === 'dich_vu_sua_chua' && audit.cloneDatabase === cloneName && audit.clonePort === 3308 &&
    audit.mainDataUnchanged && audit.existingTestUnchanged && audit.vettingSqlApplied === false && audit.migrationsRun === false,
    'BACKUP_AUDIT_REJECTED');
  check(sha(fs.readFileSync(path.join(backupDir, 'dich_vu_sua_chua-before-vetting.sql'))) === audit.backupSha256, 'BACKUP_HASH_MISMATCH');
  const baseline = JSON.parse(fs.readFileSync(path.join(backupDir, 'main-before.json'), 'utf8'));
  const sql = fs.readFileSync(path.join(root, 'backend/prisma/drafts/technician-vetting.sql'), 'utf8');
  check(sha(sql) === expectedSqlHash, 'DRAFT_CHANGED_REVIEW_REQUIRED');
  const statements = sql.replace(/^--.*$/gm, '').split(';').map(s => s.trim()).filter(Boolean);
  check(statements.length === 1 && statements[0].startsWith('ALTER TABLE technician_profiles\n') ||
    statements.length === 1 && statements[0].startsWith('ALTER TABLE technician_profiles\r\n'), 'SQL_SCOPE_REJECTED');
  source = await connect(sourceName); await identity(source, sourceName); await idle(source, sourceName);
  await source.query('SET SESSION TRANSACTION READ ONLY');
  const sourceBefore = await inventory(source, sourceName);
  clone = await connect(cloneName); await identity(clone, cloneName); await idle(clone, cloneName);
  check(json(await inventory(clone, cloneName)) === json(baseline), 'CLONE_BASELINE_CHANGED');
  const oldColumns = await profileColumns(clone), oldNames = oldColumns.map(c => c.name), oldKeys = await profileKeys(clone);
  check(!oldNames.some(n => n.startsWith('vetting_')), 'COLUMNS_ALREADY_PRESENT');
  const oldDigest = await rowDigest(clone, oldNames);
  const [profile] = await clone.query('SELECT id FROM technician_profiles ORDER BY id LIMIT 1');
  check(profile, 'NO_PROFILE_FOR_ROLLBACK_TESTS');
  fs.mkdirSync(run, { recursive: true });
  fs.writeFileSync(path.join(run, 'applied-draft.sql'), sql, { flag: 'wx' });
  report.stage = 'APPLY_CLONE_DRAFT';
  await write(clone, statements[0]); report.draftAppliedOnlyToClone = true;
  const afterColumns = await profileColumns(clone);
  assert.deepEqual(afterColumns.filter(c => !columns.includes(c.name)), oldColumns);
  assert.deepEqual(afterColumns.filter(c => columns.includes(c.name)).map(c => c.name), columns);
  check(afterColumns.filter(c => columns.includes(c.name)).every(c => c.nullable === 'YES' && (c.def === null || c.def === 'NULL')), 'ADDED_COLUMNS_NOT_NULLABLE');
  assert.deepEqual(await profileKeys(clone), oldKeys);
  check(await rowDigest(clone, oldNames) === oldDigest, 'OLD_PROFILE_DATA_CHANGED');
  pass('Six nullable columns added; old columns, indexes, foreign keys and profile values preserved');
  const [nonNull] = await clone.query(`SELECT COUNT(*) AS n FROM technician_profiles WHERE ${columns.map(n => `${q(n)} IS NOT NULL`).join(' OR ')}`);
  check(Number(nonNull.n) === 0, 'LEGACY_FIELDS_NOT_NULL');
  pass('Existing technicians keep NULL fields and unchanged approval/working status');
  await write(clone, "SET SESSION sql_mode='STRICT_ALL_TABLES,NO_ENGINE_SUBSTITUTION'");
  await write(clone, 'SET SESSION check_constraint_checks=ON');
  report.stage = 'ROLLBACK_CONSTRAINT_TESTS';
  for (const [name, fragment, params] of [
    ['Invalid evidence JSON rejected', 'vetting_documents=?', ['{']],
    ['Zero revision rejected', 'vetting_version=?', [0]],
    ['Submitted revision without date rejected', 'vetting_version=1, vetting_submitted_version=1', []],
    ['Future submitted revision rejected', 'vetting_version=1, vetting_submitted_version=2, vetting_submitted_at=UTC_TIMESTAMP(3)', []],
    ['Invalid additions flag rejected', 'vetting_needs_additions=?', [2]],
  ]) await rollbackTest(name, async () => {
    await assert.rejects(write(clone, `UPDATE technician_profiles SET ${fragment} WHERE id=?`, [...params, profile.id]), e => Number(e.errno) === 4025);
  });
  await rollbackTest('Valid JSON and review submission roll back without changing old data', async () => {
    await write(clone, 'UPDATE technician_profiles SET vetting_documents=?, vetting_version=1, vetting_submitted_version=1, vetting_submitted_at=UTC_TIMESTAMP(3), vetting_needs_additions=0, vetting_review_note=? WHERE id=?', ['[]', 'Synthetic rollback check', profile.id]);
    const [row] = await clone.query('SELECT vetting_version AS v FROM technician_profiles WHERE id=?', [profile.id]);
    check(Number(row.v) === 1, 'VALID_WRITE_NOT_VISIBLE');
  });
  // Empty arrays are valid SQL JSON; the future service must reject them at submission.
  report.stage = 'CONCURRENCY_TEST';
  contender = await connect(cloneName); await identity(contender, cloneName);
  await write(contender, 'SET SESSION innodb_lock_wait_timeout=5');
  await clone.beginTransaction();
  let pending;
  try {
    await write(clone, 'UPDATE technician_profiles SET vetting_version=1 WHERE id=? AND vetting_version IS NULL', [profile.id]);
    pending = write(contender, 'UPDATE technician_profiles SET vetting_version=2 WHERE id=? AND vetting_version=1', [profile.id]);
    // Attach rejection immediately so lock failures are reported, never unhandled.
    const settled = pending.then(value => ({ value }), error => ({ error }));
    await clone.rollback();
    const outcome = await settled;
    if (outcome.error) throw outcome.error;
    check(Number(outcome.value.affectedRows) === 0, 'STALE_CONCURRENT_UPDATE_SUCCEEDED');
  } finally { await clone.rollback(); }
  await contender.end(); contender = null;
  pass('Concurrent conditional writer cannot use a revision rolled back by the lock holder');
  check(await rowDigest(clone, oldNames) === oldDigest, 'OLD_PROFILE_DATA_CHANGED');
  const [remaining] = await clone.query(`SELECT COUNT(*) AS n FROM technician_profiles WHERE ${columns.map(n => `${q(n)} IS NOT NULL`).join(' OR ')}`);
  check(Number(remaining.n) === 0, 'TEST_VALUES_REMAIN');
  const final = await inventory(clone, cloneName);
  check(Object.keys(final).length === Object.keys(baseline).length, 'TABLE_COUNT_CHANGED');
  for (const name of Object.keys(baseline)) {
    if (name !== 'technician_profiles') assert.deepEqual(final[name], baseline[name]);
    else check(final[name].rows === baseline[name].rows, 'PROFILE_COUNT_CHANGED');
  }
  await idle(source, sourceName);
  assert.deepEqual(await inventory(source, sourceName), sourceBefore);
  check(sha(fs.readFileSync(path.join(backupDir, 'dich_vu_sua_chua-before-vetting.sql'))) === audit.backupSha256, 'BACKUP_CHANGED');
  pass('Other tables and test source unchanged; all synthetic values rolled back');
  report.oldProfileValuesUnchanged = true; report.otherTablesUnchanged = true; report.sourceTestUnchanged = true;
  report.tablesVerified = Object.keys(final).length;
  report.testsPassed = report.tests.length;
  report.success = true; report.stage = 'COMPLETE';
} catch (error) {
  report.code = error instanceof Error && /^[A-Z][A-Z0-9_]+$/.test(error.message) ? error.message : 'VETTING_REHEARSAL_STOP';
  if (Number.isInteger(error?.errno)) report.databaseErrorNumber = error.errno;
  process.exitCode = 1;
} finally {
  password = '';
  await clone?.rollback().catch(() => {});
  await contender?.end().catch(() => {}); await clone?.end().catch(() => {}); await source?.end().catch(() => {});
  fs.mkdirSync(run, { recursive: true });
  fs.writeFileSync(path.join(run, 'result.json'), json(report), { flag: 'wx' });
  console.log('Audit:', path.join(run, 'result.json')); console.log(json(report));
  if (!report.success) console.error('STOPPED. Return to chat; do not rerun, reset or migrate.');
}
