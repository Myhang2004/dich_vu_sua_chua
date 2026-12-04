import type { PrismaClient } from '../../generated/prisma/client.js';
import { assertGoogleTestConfig, type GoogleTestConfig } from './google-auth-policy.js';

export async function assertGoogleDatabaseReady(db: Pick<PrismaClient, '$queryRawUnsafe'>, config: GoogleTestConfig) {
  assertGoogleTestConfig(config);
  if (!config.enabled) return { enabled: false as const };
  const query = <T>(sql: string, ...values: unknown[]) => db.$queryRawUnsafe<T[]>(sql, ...values);
  const [identity] = await query<{ port: bigint; db: string; dir: string; version: string }>('SELECT @@port AS port,DATABASE() AS db,@@datadir AS dir,VERSION() AS version');
  const target = config.mainEnabled === true
    ? { port: 3306, db: 'dich_vu_sua_chua', dir: 'd:/fixlinkdata/mariadb-main/data' }
    : { port: 3308, db: 'fixlink_payment_test', dir: 'd:/datn/.cache/mariadb-payment-3308/data' };
  if (!identity || Number(identity.port) !== target.port || identity.db !== target.db ||
      identity.dir.replaceAll('\\', '/').replace(/\/+$/, '').toLowerCase() !== target.dir ||
      !identity.version.startsWith('10.4.32-MariaDB')) throw Error('GOOGLE_DATABASE_IDENTITY_REJECTED');
  const tables = await query<{ name: string; engine: string; collation: string }>("SELECT TABLE_NAME AS name,ENGINE AS engine,TABLE_COLLATION AS collation FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME IN ('google_identities','google_auth_challenges')");
  if (tables.length !== 2 || tables.some(t => t.engine !== 'InnoDB' || t.collation !== 'utf8mb4_unicode_ci')) throw Error('GOOGLE_SCHEMA_NOT_READY');
  const columns = await query<{ tbl: string; name: string; type: string; nullable: string; collation: string | null }>("SELECT TABLE_NAME AS tbl,COLUMN_NAME AS name,COLUMN_TYPE AS type,IS_NULLABLE AS nullable,COLLATION_NAME AS collation FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME IN ('google_identities','google_auth_challenges')");
  const expected: Array<[string, string, boolean]> = [
    ['google_identities.id', 'char(36)', false], ['google_identities.user_id', 'bigint(20) unsigned', false],
    ['google_identities.google_subject', 'varchar(255)', false], ['google_identities.created_at', 'datetime(3)', false], ['google_identities.last_login_at', 'datetime(3)', true],
    ['google_auth_challenges.id', 'char(36)', false], ['google_auth_challenges.browser_digest', 'char(64)', false], ['google_auth_challenges.nonce_digest', 'char(64)', false],
    ['google_auth_challenges.purpose', "enum('LOGIN','LINK')", false], ['google_auth_challenges.google_subject', 'varchar(255)', true],
    ['google_auth_challenges.link_user_id', 'bigint(20) unsigned', true], ['google_auth_challenges.credential_version', 'int(10) unsigned', true],
    ['google_auth_challenges.failed_attempts', 'tinyint(3) unsigned', false], ['google_auth_challenges.expires_at', 'datetime(3)', false],
    ['google_auth_challenges.consumed_at', 'datetime(3)', true], ['google_auth_challenges.created_at', 'datetime(3)', false],
  ];
  if (columns.length !== expected.length || expected.some(([key, type, nullable]) => {
    const col = columns.find(c => `${c.tbl}.${c.name}` === key);
    return !col || col.type !== type || col.nullable !== (nullable ? 'YES' : 'NO') ||
      ((type.startsWith('char(') || type.startsWith('varchar(')) && col.collation !== 'ascii_bin');
  })) throw Error('GOOGLE_COLUMNS_MISMATCH');
  const indexes = await query<{ tbl: string; name: string; col: string; nonUnique: number | bigint; seq: number | bigint }>("SELECT TABLE_NAME AS tbl,INDEX_NAME AS name,COLUMN_NAME AS col,NON_UNIQUE AS nonUnique,SEQ_IN_INDEX AS seq FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME IN ('google_identities','google_auth_challenges')");
  for (const [tbl, name, col] of [
    ['google_identities', 'PRIMARY', 'id'], ['google_identities', 'google_identities_user_uq', 'user_id'], ['google_identities', 'google_identities_subject_uq', 'google_subject'],
    ['google_auth_challenges', 'PRIMARY', 'id'], ['google_auth_challenges', 'google_challenges_browser_uq', 'browser_digest'], ['google_auth_challenges', 'google_challenges_nonce_uq', 'nonce_digest'],
  ]) {
    const group = indexes.filter(i => i.tbl === tbl && i.name === name);
    if (group.length !== 1 || group[0]!.col !== col || Number(group[0]!.nonUnique) !== 0 || Number(group[0]!.seq) !== 1) throw Error('GOOGLE_UNIQUE_CONSTRAINT_MISSING');
  }
  const fks = await query<{ name: string; db: string; tbl: string; del: string; upd: string }>("SELECT CONSTRAINT_NAME AS name,UNIQUE_CONSTRAINT_SCHEMA AS db,REFERENCED_TABLE_NAME AS tbl,DELETE_RULE AS del,UPDATE_RULE AS upd FROM information_schema.REFERENTIAL_CONSTRAINTS WHERE CONSTRAINT_SCHEMA=DATABASE() AND TABLE_NAME IN ('google_identities','google_auth_challenges')");
  if (fks.length !== 2 || fks.some(f => f.db !== identity.db || f.tbl !== 'users' || f.del !== 'RESTRICT' || f.upd !== 'CASCADE')) throw Error('GOOGLE_FOREIGN_KEY_MISMATCH');
  const checks = await query<{ name: string; clause: string }>("SELECT CONSTRAINT_NAME AS name,CHECK_CLAUSE AS clause FROM information_schema.CHECK_CONSTRAINTS WHERE CONSTRAINT_SCHEMA=DATABASE() AND TABLE_NAME='google_auth_challenges'");
  const normalizeCheck = (value: string) => value.toLowerCase().replace(/[`\s()]/g, '');
  const expectedChecks = {
    google_challenges_attempts_chk: 'failed_attempts<=5',
    google_challenges_expiry_chk: 'expires_at>created_at',
    google_challenges_purpose_chk: "purpose='login'andgoogle_subjectisnullandlink_user_idisnullandcredential_versionisnullorpurpose='link'andgoogle_subjectisnotnullandlink_user_idisnotnullandcredential_versionisnotnull",
  };
  if (Object.entries(expectedChecks).some(([name, clause]) => {
    const actual = checks.find(c => c.name === name); return !actual || normalizeCheck(actual.clause) !== clause;
  })) throw Error('GOOGLE_CHECK_CONSTRAINT_MISSING');
  return { enabled: true as const, schemaVerified: true as const };
}
