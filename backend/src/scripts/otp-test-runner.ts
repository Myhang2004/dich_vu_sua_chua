// Credentials only via anonymous stdin. Never imports the main .env as runtime config.
import fs from 'node:fs';
import path from 'node:path';
import { randomBytes, createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { PrismaMariaDb } from '@prisma/adapter-mariadb';
import { PrismaClient } from '../generated/prisma/client.js';
import { parse } from 'dotenv';

const root = 'D:/DATN', dbName = 'fixlink_payment_test', newTable = 'password_reset_challenges';
const inputChunks: Buffer[] = []; for await (const chunk of process.stdin) inputChunks.push(Buffer.from(chunk));
const inputBytes = Buffer.concat(inputChunks);
const input = JSON.parse(inputBytes.toString('utf8')) as { mode: 'migrate' | 'integration' | 'backend'; password: string };
inputBytes.fill(0); inputChunks.forEach(chunk => chunk.fill(0));
const runDir = path.join(root, '.cache/otp-recovery', `${Date.now()}-${randomBytes(4).toString('hex')}`); fs.mkdirSync(runDir, { recursive: true });
const report: Record<string, unknown> = { success: false, mode: input.mode, port: 3308, database: dbName, main3306Connected: false, mainEnvChanged: false, sqlApplied: false };
const sha = (data: Buffer | string) => createHash('sha256').update(data).digest('hex');
const mainEnvHash = sha(fs.readFileSync(path.join(root, 'backend/.env')));
const db = new PrismaClient({ adapter: new PrismaMariaDb({ host: '127.0.0.1', port: 3308, user: 'root', password: input.password, database: dbName, connectionLimit: 5 }), log: [], errorFormat: 'minimal' });
async function target() {
  const [row] = await db.$queryRaw<Array<{ port: bigint; dir: string; db: string; version: string }>>`SELECT @@port AS port,@@datadir AS dir,DATABASE() AS db,VERSION() AS version`;
  if (!row || Number(row.port) !== 3308 || row.db !== dbName || row.dir.replaceAll('\\', '/').toLowerCase() !== 'd:/datn/.cache/mariadb-payment-3308/data/' || !row.version.startsWith('10.4.32')) throw Error('WRONG_TEST_TARGET');
}
async function tables() { return (await db.$queryRaw<Array<{ name: string }>>`SELECT TABLE_NAME AS name FROM information_schema.TABLES WHERE TABLE_SCHEMA=${dbName} AND TABLE_TYPE='BASE TABLE' ORDER BY TABLE_NAME`).map(row => row.name); }
async function snapshot(names: string[]) {
  const output: Record<string, { count: string; checksum: string; structure: string }> = {};
  for (const name of names) {
    if (!/^[a-zA-Z0-9_]+$/.test(name)) throw Error('UNSAFE_TABLE_IDENTIFIER');
    const count = await db.$queryRawUnsafe<Array<{ n: bigint }>>(`SELECT COUNT(*) AS n FROM \`${name}\``);
    const checksum = await db.$queryRawUnsafe<Array<{ Checksum: bigint | null }>>(`CHECKSUM TABLE \`${name}\``);
    const structure = await db.$queryRawUnsafe<Array<Record<string, string>>>(`SHOW CREATE TABLE \`${name}\``);
    output[name] = { count: String(count[0]!.n), checksum: String(checksum[0]!.Checksum), structure: sha(String(structure[0]!['Create Table']).replace(/AUTO_INCREMENT=\d+\s*/g, '')) };
  }
  return output;
}
function configureRuntime(smtp: boolean) {
  const smtpNames = ['SMTP_HOST', 'SMTP_PORT', 'SMTP_SECURE', 'SMTP_USER', 'SMTP_PASSWORD', 'MAIL_FROM'];
  const local = smtp ? parse(fs.readFileSync(path.join(root, 'backend/.env'))) : {};
  for (const name of smtpNames) { delete process.env[name]; if (smtp && local[name]) process.env[name] = local[name]; }
  Object.assign(process.env, {
    DOTENV_CONFIG_PATH: path.join(root, '.cache/otp-recovery/no-env'), DOTENV_CONFIG_QUIET: 'true',
    NODE_ENV: 'test', APP_HOST: '127.0.0.1', PORT: '3001', DATABASE_URL: `mysql://root:${encodeURIComponent(input.password)}@127.0.0.1:3308/${dbName}`,
    JWT_ACCESS_SECRET: randomBytes(48).toString('hex'), JWT_REFRESH_SECRET: randomBytes(48).toString('hex'), JWT_ISSUER: 'fixlink-otp-test', JWT_AUDIENCE: 'fixlink-otp-test', AUTH_COOKIE_NAME: 'fixlink_otp_test_refresh',
    COOKIE_SECURE: 'false', COOKIE_SAME_SITE: 'strict', WEB_APP_URL: 'http://127.0.0.1:5174', CORS_ORIGINS: 'http://127.0.0.1:5174',
    DISABLE_EMAIL: smtp ? 'false' : 'true', PASSWORD_RESET_OTP_TEST_ENABLED: 'true', PASSWORD_RESET_OTP_MAIN_ENABLED: 'false',
    PAYMENT_FOUNDATION_ENABLED: 'false', PAYMENT_MAIN_SANDBOX_ENABLED: 'false', PAYPAL_SANDBOX_ENABLED: 'false', PAYPAL_WEBHOOK_ENABLED: 'false', PAYPAL_WEBHOOK_MAIN_SANDBOX_ENABLED: 'false', VOUCHER_REWARDS_ENABLED: 'false',
    INSPECTION_BANK_ENABLED: 'false', INCIDENT_AI_ENABLED: 'false', INCIDENT_AI_PERSISTENCE_ENABLED: 'false', INCIDENT_AI_MAIN_ENABLED: 'false',
  });
}
async function verifyTable() {
  const columns = await db.$queryRaw<Array<{ name: string }>>`SELECT COLUMN_NAME AS name FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=${dbName} AND TABLE_NAME=${newTable}`;
  if (!['otp_digest', 'failed_attempts', 'reset_grant_digest', 'consumed_at'].every(name => columns.some(column => column.name === name))) throw Error('OTP_TABLE_MISMATCH');
  const constraints = await db.$queryRaw<Array<{ name: string }>>`SELECT CONSTRAINT_NAME AS name FROM information_schema.TABLE_CONSTRAINTS WHERE TABLE_SCHEMA=${dbName} AND TABLE_NAME=${newTable}`;
  for (const name of ['password_reset_challenges_user_fk', 'password_reset_challenges_user_key', 'password_reset_challenges_grant_key', 'password_reset_challenges_attempts_chk', 'password_reset_challenges_grant_chk']) if (!constraints.some(constraint => constraint.name === name)) throw Error('OTP_CONSTRAINT_MISSING');
  report.constraintsVerified = true;
}
let runtimeDb: PrismaClient | undefined;
try {
  report.stage = 'PREFLIGHT';
  if (!input.password || !['migrate', 'integration', 'backend'].includes(input.mode)) throw Error('INVALID_INPUT');
  await target(); const names = await tables();
  if (!names.includes('users') || !names.includes('_prisma_migrations')) throw Error('MISSING_RESTORED_DATABASE');
  if (input.mode === 'migrate') {
    if (names.includes(newTable)) throw Error('OTP_TABLE_ALREADY_EXISTS_STOP_NO_REAPPLY');
    const before = await snapshot(names); await target(); report.stage = 'BACKUP';
    const backup = path.join(runDir, 'fixlink_payment_test-before-otp.sql'); fs.closeSync(fs.openSync(backup, 'wx'));
    const dumped = spawnSync(path.join(root, '.cache/mariadb-payment-3308/server/bin/mysqldump.exe'), [
      '--no-defaults', '--protocol=TCP', '--host=127.0.0.1', '--port=3308', '--user=root', '--single-transaction', '--skip-lock-tables', '--routines', '--triggers', '--events', '--hex-blob', '--order-by-primary', `--result-file=${backup}`, dbName,
    ], { env: { ...process.env, MYSQL_PWD: input.password }, stdio: ['ignore', 'pipe', 'pipe'] });
    if (dumped.status !== 0 || dumped.error) throw Error('BACKUP_FAILED_STOP');
    const bytes = fs.readFileSync(backup), sql = bytes.toString('utf8');
    if (!sql.includes('-- Dump completed') || names.some(name => !sql.includes(`CREATE TABLE \`${name}\``))) throw Error('BACKUP_INCOMPLETE_STOP');
    report.backupSha256 = sha(bytes); report.backupFile = backup; report.backupTableCount = names.length;
    fs.writeFileSync(path.join(runDir, 'before.json'), JSON.stringify(before, null, 2), { flag: 'wx' });
    const source = path.join(root, 'backend/prisma/drafts/password-reset-otp.sql');
    const ddl = fs.readFileSync(source, 'utf8').replace(/^--.*$/gm, '').trim();
    if (!ddl.startsWith('CREATE TABLE `password_reset_challenges`') || ddl.split(';').filter(part => part.trim()).length !== 1 || /\b(DROP|ALTER|DELETE|UPDATE|USE)\b/i.test(ddl.replace(/ON UPDATE CASCADE|ON DELETE RESTRICT/gi, ''))) throw Error('SQL_SCOPE_REJECTED');
    report.stage = 'CREATE_OTP_TABLE'; await target(); await db.$executeRawUnsafe(ddl); report.sqlApplied = true;
    fs.copyFileSync(source, path.join(runDir, 'applied.sql'), fs.constants.COPYFILE_EXCL); report.stage = 'VERIFY_SCHEMA_AND_OLD_DATA'; await verifyTable();
    const after = await snapshot(names); if (JSON.stringify(before) !== JSON.stringify(after)) throw Error('OLD_TABLE_DIFFERENCE_STOP');
    report.existingTablesUnchanged = true; report.executedSql = 'CREATE TABLE password_reset_challenges (reviewed SQL only)'; report.prismaMigrationHistoryChanged = false;
  } else {
    if (!names.includes(newTable)) throw Error('OTP_TABLE_NOT_PREPARED'); await verifyTable();
    configureRuntime(input.mode === 'backend');
    if (input.mode === 'integration') {
      report.stage = 'DATABASE_INTEGRATION';
      const before = await snapshot(names); await target();
      const { runOtpDatabaseChecks } = await import('./otp-recovery.integration.js');
      try { Object.assign(report, await runOtpDatabaseChecks(db)); }
      finally {
        runtimeDb = (await import('../config/database.js')).prisma;
        const after = await snapshot(names);
        report.existingDataUnchanged = JSON.stringify(before) === JSON.stringify(after);
        if (!report.existingDataUnchanged) throw Error('EXISTING_DATA_DIFFERENCE_STOP');
        report.syntheticFixturesRemoved = true;
      }
    } else {
      report.stage = 'TEST_BACKEND';
      const { app } = await import('../app.js'); runtimeDb = (await import('../config/database.js')).prisma;
      const { assignmentEmailConfigured } = await import('../shared/email/booking-email.js');
      if (!assignmentEmailConfigured()) throw Error('SMTP_CONFIGURATION_MISSING');
      await new Promise<void>((resolve, reject) => {
        const server = app.listen(3001, '127.0.0.1', () => console.log('OTP TEST backend ready: http://127.0.0.1:3001 | ONLY DB 3308 | real SMTP configured | workers OFF'));
        server.on('error', reject);
        const stop = () => { server.close(() => resolve()); server.closeAllConnections(); };
        process.once('SIGINT', stop); process.once('SIGTERM', stop);
      });
    }
  }
  report.success = true; report.stage = 'COMPLETE';
} catch (error) {
  report.code = error instanceof Error && /^[A-Z0-9_]+$/.test(error.message) ? error.message : 'OTP_TEST_STOP';
  const safeCode = error && typeof error === 'object' && 'code' in error ? String(error.code) : '';
  if (/^[A-Z][A-Z0-9_]{1,50}$/.test(safeCode)) report.databaseOrSystemCode = safeCode;
  process.exitCode = 1;
} finally {
  report.mainEnvChanged = mainEnvHash !== sha(fs.readFileSync(path.join(root, 'backend/.env')));
  input.password = ''; await runtimeDb?.$disconnect(); await db.$disconnect();
  fs.writeFileSync(path.join(runDir, 'result.json'), JSON.stringify(report, null, 2), { flag: 'wx' });
  console.log('Audit:', path.join(runDir, 'result.json')); console.log(JSON.stringify(report, null, 2));
  if (!report.success) console.error('STOPPED. Do not rerun, reset or migrate. Return to chat.');
}
