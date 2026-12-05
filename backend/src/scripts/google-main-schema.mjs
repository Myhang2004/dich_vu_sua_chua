// Manual, additive MAIN schema step. Run ONLY through the reviewed secure-input helper.
// No app/config/.env imports, Google calls, migrations, user updates or automatic rollback.
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { createHash, randomBytes } from 'node:crypto';
import { createRequire } from 'node:module';
import { assertGoogleDatabaseReady } from '../modules/auth/google-auth.readiness.ts';

const root = 'D:/DATN';
const base = root + '/.cache/google-main-preparation';
const backupRun = base + '/database-1796400857675_cac45dc16a';
const rehearsalRun = base + '/rehearsals/1796401110983_ecfd27c1d8';
const expectedClone = 'fixlink_google_main_backup_1796400857675_cac45dc16a';
const expectedBackupHash = '01c2e9ee5a8fe16e3c640be62130f47b7bf2cbfe8b872f14c42577a376954069';
const expectedSqlHash = '62552fbfe023e45c9defb3fde5b85d435c4da83f2850417df20ee55cf0e153cc';
const database = 'dich_vu_sua_chua';
const googleTables = ['google_identities', 'google_auth_challenges'];
const sha = value => createHash('sha256').update(value).digest('hex');
const json = value => JSON.stringify(value, (_key, x) => typeof x === 'bigint' ? String(x) : x, 2);
const check = (ok, code) => { if (!ok) throw Error(code); };
const quote = name => { check(/^[a-zA-Z0-9_]+$/.test(name), 'UNSAFE_IDENTIFIER'); return '`' + name + '`'; };
const readJson = file => JSON.parse(fs.readFileSync(file, 'utf8'));

function reviewedArtifacts() {
  const backup = readJson(backupRun + '/result.json');
  check(backup.success && backup.restoreVerified && backup.mainDataUnchanged && backup.existingTestUnchanged &&
    backup.mainPort === 3306 && backup.mainDatabase === database && backup.clonePort === 3308 &&
    backup.cloneDatabase === expectedClone && backup.tablesVerified === 39 && backup.googleSqlApplied === false &&
    backup.migrationsRun === false && backup.backupSha256 === expectedBackupHash, 'BACKUP_AUDIT_REJECTED');
  check(sha(fs.readFileSync(backupRun + '/dich_vu_sua_chua-before-google.sql')) === expectedBackupHash, 'BACKUP_HASH_MISMATCH');
  const rehearsal = readJson(rehearsalRun + '/result.json');
  check(rehearsal.success && rehearsal.target === expectedClone && rehearsal.port === 3308 &&
    rehearsal.main3306Connected === false && rehearsal.testsPassed === 13 && rehearsal.oldCloneTablesUnchanged &&
    rehearsal.sourceTestUnchanged && rehearsal.testRowsRemoved, 'REHEARSAL_AUDIT_REJECTED');
  const ddl = fs.readFileSync(root + '/backend/prisma/drafts/google-auth.sql', 'utf8').replace(/\r\n/g, '\n');
  check(sha(ddl) === expectedSqlHash && sha(fs.readFileSync(rehearsalRun + '/applied-draft.sql', 'utf8').replace(/\r\n/g, '\n')) === expectedSqlHash, 'REVIEWED_SQL_CHANGED');
  const statements = ddl.replace(/^--.*$/gm, '').split(';').map(x => x.trim()).filter(Boolean);
  check(statements.length === 2 && statements.every((s, i) => s.startsWith(`CREATE TABLE ${quote(googleTables[i])} (`)) &&
    !/\b(?:DROP|ALTER|TRUNCATE|INSERT|DELETE)\b/.test(statements.join('\n').replace(/ON DELETE RESTRICT/g, '')), 'SQL_SCOPE_REJECTED');
  const baseline = readJson(backupRun + '/main-before.json');
  check(Object.keys(baseline).length === 39 && !googleTables.some(t => t in baseline), 'BASELINE_REJECTED');
  return { baseline, statements, ddl };
}
async function closed(port) {
  return new Promise(resolve => {
    const socket = net.connect({ host: '127.0.0.1', port }); socket.setTimeout(2000);
    socket.once('connect', () => { socket.destroy(); resolve(false); });
    socket.once('error', e => { socket.destroy(); resolve(e.code === 'ECONNREFUSED'); });
    socket.once('timeout', () => { socket.destroy(); resolve(false); });
  });
}
async function identity(db) {
  const [r] = await db.query('SELECT DATABASE() AS db,@@port AS port,@@datadir AS dir,VERSION() AS version');
  check(r?.db === database && Number(r.port) === 3306 && r.version.startsWith('10.4.32-MariaDB') &&
    r.dir.replaceAll('\\', '/').replace(/\/+$/, '').toLowerCase() === 'd:/fixlinkdata/mariadb-main/data', 'MAIN_IDENTITY_REJECTED');
}
async function idle(db) {
  check(await closed(3000) && await closed(3001), 'STOP_BACKENDS_FIRST');
  const [r] = await db.query('SELECT COUNT(*) AS n FROM information_schema.PROCESSLIST WHERE DB=? AND ID<>CONNECTION_ID()', [database]);
  check(Number(r.n) === 0, 'CLOSE_DATABASE_CLIENTS_FIRST');
}
async function inventory(db, excludeGoogle = false) {
  const tables = await db.query("SELECT TABLE_NAME AS name,ENGINE AS engine FROM information_schema.TABLES WHERE TABLE_SCHEMA=? AND TABLE_TYPE='BASE TABLE' ORDER BY TABLE_NAME", [database]);
  const result = {};
  for (const { name, engine } of tables) {
    if (excludeGoogle && googleTables.includes(name)) continue;
    check(engine === 'InnoDB', 'NON_INNODB_REQUIRES_REVIEW');
    const full = quote(database) + '.' + quote(name);
    const [count] = await db.query(`SELECT COUNT(*) AS n FROM ${full}`);
    const [sum] = await db.query(`CHECKSUM TABLE ${full} EXTENDED`);
    const [ddl] = await db.query(`SHOW CREATE TABLE ${full}`);
    check(sum.Checksum !== null && sum.Checksum !== undefined, 'CHECKSUM_UNAVAILABLE');
    result[name] = { rows: String(count.n), checksum: String(sum.Checksum), structureSha256: sha(ddl['Create Table']) };
  }
  return result;
}

const report = { success: false, stage: 'ARTIFACTS', port: 3306, database,
  mainDataDirectory: 'D:/FixLinkData/mariadb-main/data', test3308Connected: false,
  envFilesRead: false, envFilesChanged: false, googleEnabled: false, googleApiCalled: false,
  prismaMigrationsRun: false, seedRun: false, existingBusinessDataWritten: false, tablesCreated: [] };
const run = base + '/main-schema-' + Date.now() + '_' + randomBytes(5).toString('hex');
let db, input, lockFd;
const lockFile = backupRun + '/main-schema-attempt.lock';
try {
  const { baseline, statements, ddl } = reviewedArtifacts();
  if (process.argv.includes('--plan-only')) {
    console.log(json({ success: true, mode: 'PLAN_ONLY', databaseConnected: false, tablesToCreate: googleTables,
      backupHashVerified: true, rehearsalTestsPassed: 13, sqlHashVerified: true, baselineTables: 39, googleEnabled: false }));
  } else {
    check(process.argv.length === 2, 'UNEXPECTED_ARGUMENTS');
    const chunks = []; let length = 0;
    for await (const chunk of process.stdin) { const b = Buffer.from(chunk); chunks.push(b); length += b.length; check(length <= 8192, 'INPUT_TOO_LARGE'); }
    const bytes = Buffer.concat(chunks);
    try { input = JSON.parse(bytes.toString('utf8')); } finally { bytes.fill(0); chunks.forEach(b => b.fill(0)); }
    check(input.confirmation === 'APPLY_GOOGLE_SCHEMA' && typeof input.password === 'string' && input.password.length > 0, 'CONFIRMATION_OR_PASSWORD_MISSING');
    report.stage = 'PREFLIGHT';
    check(await closed(3000) && await closed(3001), 'STOP_BACKENDS_FIRST');
    check(!fs.existsSync(lockFile), 'PRIOR_SCHEMA_ATTEMPT_REQUIRES_REVIEW');
    const maria = createRequire(root + '/backend/package.json')('mariadb');
    db = await maria.createConnection({ host: '127.0.0.1', port: 3306, user: 'root', password: input.password,
      database, multipleStatements: false, connectTimeout: 5000, socketTimeout: 120000 });
    input.password = '';
    await identity(db); await db.query('SET SESSION TRANSACTION READ ONLY'); await idle(db);
    check(json(await inventory(db)) === json(baseline), 'MAIN_CHANGED_SINCE_VERIFIED_BACKUP');
    const [objects] = await db.query(`SELECT (SELECT COUNT(*) FROM information_schema.VIEWS WHERE TABLE_SCHEMA=?) +
      (SELECT COUNT(*) FROM information_schema.ROUTINES WHERE ROUTINE_SCHEMA=?) +
      (SELECT COUNT(*) FROM information_schema.TRIGGERS WHERE TRIGGER_SCHEMA=?) +
      (SELECT COUNT(*) FROM information_schema.EVENTS WHERE EVENT_SCHEMA=?) AS n`, [database, database, database, database]);
    check(Number(objects.n) === 0, 'STORED_OBJECTS_REQUIRE_REVIEW');
    fs.mkdirSync(run, { recursive: true });
    fs.writeFileSync(run + '/before.json', json(baseline), { flag: 'wx' });
    fs.writeFileSync(run + '/applied-reviewed.sql', ddl, { flag: 'wx' });
    // DDL implicitly commits in MariaDB: retain this marker even if any later step fails.
    lockFd = fs.openSync(lockFile, 'wx'); fs.writeFileSync(lockFd, json({ run, expectedSqlHash })); fs.closeSync(lockFd); lockFd = undefined;
    await db.query('SET SESSION TRANSACTION READ WRITE');
    await db.query("SET SESSION sql_mode='STRICT_ALL_TABLES,NO_ENGINE_SUBSTITUTION'");
    await db.query('SET SESSION check_constraint_checks=ON');
    for (let i = 0; i < statements.length; i++) {
      report.stage = 'CREATE_' + googleTables[i].toUpperCase();
      await identity(db); await idle(db);
      await db.query(statements[i]); report.tablesCreated.push(googleTables[i]);
    }
    report.stage = 'VERIFY_SCHEMA_AND_OLD_DATA';
    await db.query('SET SESSION TRANSACTION READ ONLY'); await identity(db);
    const reader = { $queryRawUnsafe: (sql, ...values) => db.query(sql, values) };
    await assertGoogleDatabaseReady(reader, { enabled: true, mainEnabled: true,
      clientId: '123456-readinessonly.apps.googleusercontent.com', nodeEnv: 'development', host: '127.0.0.1', port: 3000,
      databaseUrl: 'mysql://readiness@127.0.0.1:3306/dich_vu_sua_chua', frontendOrigin: 'http://localhost:5173' });
    check(json(await inventory(db, true)) === json(baseline), 'BUSINESS_TABLES_DIFFER_AFTER_SCHEMA');
    for (const table of googleTables) {
      const [count] = await db.query(`SELECT COUNT(*) AS n FROM ${quote(table)}`);
      check(Number(count.n) === 0, 'NEW_TABLE_NOT_EMPTY');
    }
    await idle(db);
    report.oldBusinessTablesUnchanged = true; report.tablesVerified = 39;
    report.schemaVerified = true; report.newGoogleTablesEmpty = true;
    report.success = true; report.stage = 'COMPLETE';
  }
} catch (error) {
  report.code = error instanceof Error && /^[A-Z][A-Z0-9_]+$/.test(error.message) ? error.message : 'GOOGLE_MAIN_SCHEMA_STOP';
  if (Number.isInteger(error?.errno)) report.databaseErrorNumber = error.errno;
  process.exitCode = 1;
} finally {
  if (input) input.password = '';
  if (lockFd !== undefined) fs.closeSync(lockFd);
  await db?.end().catch(() => {});
  if (!process.argv.includes('--plan-only') || process.exitCode) {
    fs.mkdirSync(run, { recursive: true }); fs.writeFileSync(run + '/result.json', json(report), { flag: 'wx' });
    console.log('Audit:', path.join(run, 'result.json')); console.log(json(report));
    if (!report.success) console.error('STOPPED. No automatic retry, DROP, reset or migration. Return to chat.');
  }
}
