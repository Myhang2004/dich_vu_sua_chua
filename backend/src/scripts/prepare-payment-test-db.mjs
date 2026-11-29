// Explicitly authorized database-test preparation. Never imports application .env/config.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {spawnSync} from 'node:child_process';
import mariadb from 'mariadb';
import dotenv from 'dotenv';

const root = path.resolve(import.meta.dirname, '../../..');
const target = 'fixlink_payment_test';
const stamp = new Date().toISOString().replace(/[^0-9]/g, '') + '-' + crypto.randomBytes(3).toString('hex');
const backupDir = path.join(root, '.cache', 'db-backups');
const reportDir = path.join(root, '.cache', 'payment-db-test', stamp);
const mysql = 'C:/xampp/mysql/bin/mysql.exe';
const dump = 'C:/xampp/mysql/bin/mysqldump.exe';
let phase = 'preflight';
let admin;
const report = {target, stamp, steps: [], sourceUnchanged: false};
const note = (step, details = {}) => {report.steps.push({step, ...details}); console.log(JSON.stringify({step, ...details}));};
const hash = data => crypto.createHash('sha256').update(data).digest('hex');
const qi = name => '`' + name.replaceAll('`', '``') + '`';

function run(binary, args, env, label) {
  const result = spawnSync(binary, args, {env, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024});
  if (result.status !== 0 || result.error) throw new Error(`${label} failed (exit ${result.status}; ${(result.stderr || '').match(/ERROR\s+\d+(?:\s+\([A-Z0-9]+\))?/g)?.join(',') || 'no SQL error code'}); child output suppressed`);
  return result.stdout;
}
async function inventory(connection, database) {
  const tables = await connection.query('SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA=? AND TABLE_TYPE=\'BASE TABLE\' ORDER BY TABLE_NAME', [database]);
  const result = {};
  for (const {TABLE_NAME: table} of tables) {
    const full = `${qi(database)}.${qi(table)}`;
    const [count] = await connection.query(`SELECT COUNT(*) AS n FROM ${full}`);
    const [checksum] = await connection.query(`CHECKSUM TABLE ${full} EXTENDED`);
    if (checksum.Checksum === null) throw new Error('Cannot obtain source table checksum');
    const [ddl] = await connection.query(`SHOW CREATE TABLE ${full}`);
    result[table] = {rows: String(count.n), checksum: String(checksum.Checksum), ddlHash: hash(ddl['Create Table'])};
  }
  return result;
}
try {
  // Read ONLY the DATABASE_URL line. Never load SMTP/JWT/PayPal values from .env.
  const line = fs.readFileSync(path.join(root, 'backend/.env'), 'utf8').split(/\r?\n/).find(value => /^\s*DATABASE_URL\s*=/.test(value));
  if (!line) throw new Error('Missing source DATABASE_URL');
  const sourceUrl = new URL(dotenv.parse(line).DATABASE_URL);
  const source = decodeURIComponent(sourceUrl.pathname.slice(1));
  if (source !== 'dich_vu_sua_chua' || !['localhost','127.0.0.1'].includes(sourceUrl.hostname) || (sourceUrl.port || '3306') !== '3306') throw new Error('Source differs from verified endpoint; stop');
  const sourceConfig = {host: sourceUrl.hostname, port: Number(sourceUrl.port || 3306), user: decodeURIComponent(sourceUrl.username), password: decodeURIComponent(sourceUrl.password), connectTimeout: 5000, bigIntAsNumber: false};
  admin = await mariadb.createConnection(sourceConfig);
  const [version] = await admin.query('SELECT VERSION() AS version, @@default_storage_engine AS engine');
  if (!version.version.startsWith('10.4.32') || version.engine !== 'InnoDB') throw new Error('Server differs from checked MariaDB/InnoDB');
  const targetExists = (await admin.query('SELECT SCHEMA_NAME FROM information_schema.SCHEMATA WHERE SCHEMA_NAME=?', [target])).length > 0;
  if (targetExists) {
    const [existingTables] = await admin.query('SELECT COUNT(*) AS n FROM information_schema.TABLES WHERE TABLE_SCHEMA=?',[target]);
    if (!process.argv.includes('--resume-empty-target') || Number(existingTables.n)!==0) throw new Error('Target already exists; refusing overwrite');
  }
  for (const [kind, field] of [['ROUTINES','ROUTINE_SCHEMA'],['TRIGGERS','TRIGGER_SCHEMA'],['EVENTS','EVENT_SCHEMA']]) {
    const [row] = await admin.query(`SELECT COUNT(*) AS n FROM information_schema.${kind} WHERE ${field}=?`, [source]);
    if (Number(row.n)) throw new Error('Stored executable objects require manual restore review');
  }
  fs.mkdirSync(backupDir, {recursive:true});fs.mkdirSync(reportDir, {recursive:true});
  const backup = path.join(backupDir, `${source}-${stamp}.sql`);
  const fd = fs.openSync(backup, 'wx'); fs.closeSync(fd);
  const cli = ['--no-defaults','--protocol=TCP',`--host=${sourceConfig.host}`,`--port=${sourceConfig.port}`,`--user=${sourceConfig.user}`];
  const cliEnv = {...process.env, MYSQL_PWD: sourceConfig.password};
  const dumpArgs = [...cli,'--single-transaction','--skip-lock-tables','--routines','--triggers','--events','--hex-blob','--order-by-primary','--skip-dump-date'];
  const before = await inventory(admin, source);
  note('preflight_ok', {source, target, version:version.version, backupRelative:path.relative(root,backup), sourceTables:Object.keys(before).length});
  phase = 'backup';
  run(dump, [...dumpArgs,`--result-file=${backup}`, source], cliEnv, 'Backup');
  const bytes = fs.readFileSync(backup), sql = bytes.toString('utf8');
  if (bytes.length < 100 || !sql.includes('-- Dump completed') || !sql.includes('CREATE TABLE `service_requests`') || !sql.includes('CREATE TABLE `users`')) throw new Error('Incomplete backup');
  if (/\b(?:USE\s+|CREATE\s+DATABASE\b)/i.test(sql) || new RegExp('`?' + source + '`?\\s*\\.', 'i').test(sql)) throw new Error('Backup contains database redirection/qualified source references; stop before restore');
  const backupHash = hash(bytes);
  fs.writeFileSync(backup+'.sha256', backupHash+'  '+path.basename(backup)+'\n', {flag:'wx'});
  fs.writeFileSync(path.join(reportDir,'source-before.json'), JSON.stringify(before,null,2), {flag:'wx'});
  note('backup_complete', {bytes:bytes.length, sha256:backupHash});

  phase = 'restore';
  const testUser = 'fl_pay_' + stamp.slice(0,14);
  const legacyUser = 'fl_old_' + stamp.slice(0,14);
  const testPassword = crypto.randomBytes(32).toString('hex');
  const legacyPassword = crypto.randomBytes(32).toString('hex');
  if (!targetExists) await admin.query(`CREATE DATABASE ${qi(target)} CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
  await admin.query('CREATE USER ?@\'localhost\' IDENTIFIED BY ?', [testUser,testPassword]);
  await admin.query(`GRANT ALL PRIVILEGES ON ${qi(target)}.* TO ${admin.escape(testUser)}@'localhost'`);
  const testConfig = {...sourceConfig, user:testUser, password:testPassword, database:target, multipleStatements:true};
  const testConnection = await mariadb.createConnection(testConfig);
  const [identity] = await testConnection.query('SELECT DATABASE() AS db');
  if (identity.db !== target) throw new Error('Wrong restoration target');
  await testConnection.end();
  run(mysql, ['--no-defaults','--protocol=TCP',`--host=${sourceConfig.host}`,`--port=${sourceConfig.port}`,`--user=${testUser}`,`--database=${target}`,`--execute=source ${backup.replaceAll('\\','/')}`], {...process.env,MYSQL_PWD:testPassword}, 'Restore');
  const restored = await inventory(admin,target);
  if (JSON.stringify(before) !== JSON.stringify(restored)) throw new Error('Restored schema/row counts/checksums differ; no migration applied');
  if (hash(fs.readFileSync(backup)) !== backupHash) throw new Error('Backup changed after restore');
  note('restore_verified', {tables:Object.keys(restored).length, allRowCountsChecksumsAndStructuresMatch:true});

  // Legacy test account has DML on old tables only, never payment tables/source DB.
  await admin.query('CREATE USER ?@\'localhost\' IDENTIFIED BY ?', [legacyUser,legacyPassword]);
  for (const table of Object.keys(before)) await admin.query(`GRANT SELECT, INSERT, UPDATE, DELETE ON ${qi(target)}.${qi(table)} TO ${admin.escape(legacyUser)}@'localhost'`);
  const testUrl = new URL(sourceUrl);testUrl.username=testUser;testUrl.password=testPassword;testUrl.pathname='/'+target;
  const legacyUrl = new URL(testUrl);legacyUrl.username=legacyUser;legacyUrl.password=legacyPassword;
  // Private local test configuration; no secrets printed or written into reports.
  const runtimePath = path.join(reportDir,'runtime-private.json');
  fs.writeFileSync(runtimePath,JSON.stringify({testUrl:testUrl.toString(),legacyUrl:legacyUrl.toString(),backup,reportDir,sourceDatabase:source}),{flag:'wx',mode:0o600});

  phase = 'migration';
  const migrationName = '20261116090000_payment_foundation';
  const migrationPath = path.join(root,'backend/prisma/migrations',migrationName,'migration.sql');
  const migration = fs.readFileSync(migrationPath,'utf8');
  if ((migration.match(/CREATE TABLE/g)||[]).length!==3 || /\b(?:INSERT|DELETE|DROP|TRUNCATE|RENAME)\b/i.test(migration) || [...migration.matchAll(/ALTER TABLE `([^`]+)`/g)].some(m=>!['payment_transactions','payment_transaction_events','payment_webhook_events'].includes(m[1]))) throw new Error('Unexpected migration statements');
  const migrating = await mariadb.createConnection(testConfig);
  const [destination] = await migrating.query('SELECT DATABASE() AS db');
  if (destination.db !== target) throw new Error('Wrong migration destination');
  note('migration_destination_confirmed',{database:destination.db});
  const started = new Date();
  await migrating.query(migration);
  // Record ONLY this migration, in the test DB only; no migrate deploy of other files.
  await migrating.query('INSERT INTO _prisma_migrations (id,checksum,finished_at,migration_name,started_at,applied_steps_count) VALUES (?,?,?,?,?,1)', [crypto.randomUUID(),hash(fs.readFileSync(migrationPath)),new Date(),migrationName,started]);
  const tables = await migrating.query('SELECT TABLE_NAME,ENGINE,TABLE_COLLATION FROM information_schema.TABLES WHERE TABLE_SCHEMA=? AND TABLE_NAME LIKE \'payment_%\' ORDER BY TABLE_NAME',[target]);
  if (tables.length!==3 || tables.some(t=>t.ENGINE!=='InnoDB'||t.TABLE_COLLATION!=='utf8mb4_unicode_ci')) throw new Error('Unexpected migrated tables');
  await migrating.end();
  note('migration_applied_to_test_only',{tables:tables.map(t=>t.TABLE_NAME)});
  fs.writeFileSync(path.join(reportDir,'preparation-report.json'),JSON.stringify(report,null,2),{flag:'wx'});
  note('preparation_finished',{runtimeConfigRelative:path.relative(root,runtimePath),reportRelative:path.relative(root,path.join(reportDir,'preparation-report.json'))});
  // Main DB comparison covers source contents, schema and AUTO_INCREMENT values.
  const after = await inventory(admin,source);
  report.sourceUnchanged = JSON.stringify(before)===JSON.stringify(after);
  if (!report.sourceUnchanged) throw new Error('Source changed during preparation; investigate before proceeding');
  note('source_verified_unchanged');
  fs.writeFileSync(path.join(reportDir,'preparation-report.json'),JSON.stringify(report,null,2));
} catch (error) {
  console.error(JSON.stringify({phase, stopped:true, code:error?.code,errno:error?.errno,sqlState:error?.sqlState,reason:error instanceof Error && !('sql' in error) && !('sqlMessage' in error) ? error.message : 'Database operation failed; raw error suppressed'}));
  process.exitCode=1;
} finally {if(admin)await admin.end();}
