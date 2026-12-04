import type { Prisma } from '../../generated/prisma/client.js';
import { assertOtpPolicy, type OtpPolicy } from './otp-test-policy.js';
import { isApprovedMainDatabaseDirectory } from '../../shared/main-database-directory.js';

export const OTP_MIGRATION_NAME = '20261202090000_password_reset_otp';
// Exact bytes of the official SQL rehearsed on the isolated clone.
export const OTP_MIGRATION_SHA256 = 'c0a0de1e8493dbbf704b714609433278295f0fc56f508c7573787ccbe346f3c7';
type Reader = Pick<Prisma.TransactionClient, '$queryRaw'>;
const fail = (code: string): never => { throw Error(code); };

// Read-only startup gate. OFF and the existing test deployment query no new tables here.
export async function assertOtpDatabaseReady(reader: Reader, config: OtpPolicy) {
  assertOtpPolicy(config);
  if (!config.PASSWORD_RESET_OTP_MAIN_ENABLED) return { mainEnabled: false };
  const [identity] = await reader.$queryRaw<Array<{ db: string; port: bigint; datadir: string; version: string; sqlMode: string }>>`SELECT DATABASE() AS db,@@port AS port,@@datadir AS datadir,VERSION() AS version,@@SESSION.sql_mode AS sqlMode`;
  if (!identity) throw Error('OTP_MAIN_IDENTITY_MISMATCH');
  if (identity.db !== 'dich_vu_sua_chua' || Number(identity.port) !== 3306 ||
      !isApprovedMainDatabaseDirectory(identity.datadir) ||
      !identity.version.startsWith('10.4.32-MariaDB')) fail('OTP_MAIN_IDENTITY_MISMATCH');
  if (!identity.sqlMode.split(',').some(mode => ['STRICT_TRANS_TABLES', 'STRICT_ALL_TABLES'].includes(mode))) fail('OTP_STRICT_SESSION_REQUIRED');
  await assertOtpSchemaReady(reader, 'dich_vu_sua_chua');
  return { mainEnabled: true, migrationVerified: true };
}

// Shared read-only schema inspection also used on the verified rehearsal clone.
// This does not enable routes or bypass the main identity gate above.
export async function assertOtpSchemaReady(reader: Reader, expectedDatabase: string) {
  const migrations = await reader.$queryRaw<Array<{ checksum: string; finished_at: Date | null; rolled_back_at: Date | null; applied_steps_count: number }>>`SELECT checksum,finished_at,rolled_back_at,applied_steps_count FROM _prisma_migrations WHERE migration_name=${OTP_MIGRATION_NAME}`;
  const record = migrations[0];
  if (migrations.length !== 1 || !record || record.checksum !== OTP_MIGRATION_SHA256 || !record.finished_at || record.rolled_back_at || Number(record.applied_steps_count) !== 1) fail('OTP_MIGRATION_NOT_READY');
  const tables = await reader.$queryRaw<Array<{ ENGINE: string; TABLE_COLLATION: string }>>`SELECT ENGINE,TABLE_COLLATION FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='password_reset_challenges'`;
  if (tables.length !== 1 || tables[0]?.ENGINE !== 'InnoDB' || tables[0].TABLE_COLLATION !== 'utf8mb4_unicode_ci') fail('OTP_TABLE_NOT_READY');
  const columns = await reader.$queryRaw<Array<{ COLUMN_NAME: string; COLUMN_TYPE: string; IS_NULLABLE: string; CHARACTER_SET_NAME: string | null; COLLATION_NAME: string | null }>>`SELECT COLUMN_NAME,COLUMN_TYPE,IS_NULLABLE,CHARACTER_SET_NAME,COLLATION_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='password_reset_challenges'`;
  const expected: Record<string, [string, boolean]> = {
    id: ['char(36)', false], user_id: ['bigint(20) unsigned', false], credential_version: ['int(10) unsigned', false],
    email_fingerprint: ['char(64)', false], otp_digest: ['char(64)', false], otp_expires_at: ['datetime(3)', false],
    last_sent_at: ['datetime(3)', false], attempt_window_started_at: ['datetime(3)', false], failed_attempts: ['tinyint(3) unsigned', false],
    locked_until: ['datetime(3)', true], verified_at: ['datetime(3)', true], reset_grant_digest: ['char(64)', true],
    reset_grant_expires_at: ['datetime(3)', true], consumed_at: ['datetime(3)', true], created_at: ['datetime(3)', false], updated_at: ['datetime(3)', false],
  };
  if (columns.length !== Object.keys(expected).length || Object.entries(expected).some(([name, [type, nullable]]) => !columns.some(c => c.COLUMN_NAME === name && c.COLUMN_TYPE.toLowerCase() === type && c.IS_NULLABLE === (nullable ? 'YES' : 'NO')))) fail('OTP_COLUMNS_NOT_READY');
  if (['id', 'email_fingerprint', 'otp_digest', 'reset_grant_digest'].some(name => !columns.some(c => c.COLUMN_NAME === name && c.CHARACTER_SET_NAME === 'ascii' && c.COLLATION_NAME === 'ascii_bin'))) fail('OTP_COLLATION_NOT_READY');
  const indexes = await reader.$queryRaw<Array<{ INDEX_NAME: string; COLUMN_NAME: string; NON_UNIQUE: number; SEQ_IN_INDEX: number }>>`SELECT INDEX_NAME,COLUMN_NAME,NON_UNIQUE,SEQ_IN_INDEX FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='password_reset_challenges'`;
  for (const [name, column, unique] of [['PRIMARY', 'id', true], ['password_reset_challenges_user_key', 'user_id', true], ['password_reset_challenges_grant_key', 'reset_grant_digest', true], ['password_reset_challenges_expiry_idx', 'otp_expires_at', false]] as const) {
    const matches = indexes.filter(i => i.INDEX_NAME === name);
    if (matches.length !== 1 || matches[0]?.COLUMN_NAME !== column || Number(matches[0].SEQ_IN_INDEX) !== 1 || Number(matches[0].NON_UNIQUE) !== (unique ? 0 : 1)) fail('OTP_INDEX_NOT_READY');
  }
  const foreignKeys = await reader.$queryRaw<Array<{ COLUMN_NAME: string; REFERENCED_TABLE_SCHEMA: string; REFERENCED_TABLE_NAME: string; REFERENCED_COLUMN_NAME: string; DELETE_RULE: string; UPDATE_RULE: string }>>`SELECT k.COLUMN_NAME,k.REFERENCED_TABLE_SCHEMA,k.REFERENCED_TABLE_NAME,k.REFERENCED_COLUMN_NAME,r.DELETE_RULE,r.UPDATE_RULE FROM information_schema.KEY_COLUMN_USAGE k JOIN information_schema.REFERENTIAL_CONSTRAINTS r ON r.CONSTRAINT_SCHEMA=k.CONSTRAINT_SCHEMA AND r.CONSTRAINT_NAME=k.CONSTRAINT_NAME AND r.TABLE_NAME=k.TABLE_NAME WHERE k.TABLE_SCHEMA=DATABASE() AND k.TABLE_NAME='password_reset_challenges' AND k.CONSTRAINT_NAME='password_reset_challenges_user_fk'`;
  if (foreignKeys.length !== 1 || !foreignKeys.some(f => f.COLUMN_NAME === 'user_id' && f.REFERENCED_TABLE_SCHEMA === expectedDatabase && f.REFERENCED_TABLE_NAME === 'users' && f.REFERENCED_COLUMN_NAME === 'id' && f.DELETE_RULE === 'RESTRICT' && f.UPDATE_RULE === 'CASCADE')) fail('OTP_FOREIGN_KEY_NOT_READY');
  const checks = await reader.$queryRaw<Array<{ CONSTRAINT_NAME: string; CHECK_CLAUSE: string }>>`SELECT CONSTRAINT_NAME,CHECK_CLAUSE FROM information_schema.CHECK_CONSTRAINTS WHERE CONSTRAINT_SCHEMA=DATABASE() AND TABLE_NAME='password_reset_challenges'`;
  const normalize = (value: string) => value.toLowerCase().replace(/[\s`]/g, '');
  const attempts = checks.find(c => c.CONSTRAINT_NAME === 'password_reset_challenges_attempts_chk');
  const grant = checks.find(c => c.CONSTRAINT_NAME === 'password_reset_challenges_grant_chk');
  if (!attempts || normalize(attempts.CHECK_CLAUSE).replace(/[()]/g, '') !== 'failed_attempts<=5' || !grant ||
      normalize(grant.CHECK_CLAUSE).replace(/[()]/g, '') !== 'reset_grant_digestisnullandreset_grant_expires_atisnullorreset_grant_digestisnotnullandreset_grant_expires_atisnotnullandverified_atisnotnull') fail('OTP_CHECK_CONSTRAINT_NOT_READY');
  return { migrationVerified: true };
}
