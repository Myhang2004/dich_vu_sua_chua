import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { assertOtpDatabaseReady, OTP_MIGRATION_NAME, OTP_MIGRATION_SHA256 } from './otp-readiness.js';
import { assertOtpPolicy, otpRecoveryEnabled, type OtpPolicy } from './otp-test-policy.js';

const config: OtpPolicy = { NODE_ENV: 'development', APP_HOST: '127.0.0.1', PORT: 3000, DATABASE_URL: 'mysql://offline@127.0.0.1:3306/dich_vu_sua_chua', PASSWORD_RESET_OTP_TEST_ENABLED: false, PASSWORD_RESET_OTP_MAIN_ENABLED: true };
function fixture() {
  const definitions: Array<[string, string, boolean]> = [
    ['id', 'char(36)', false], ['user_id', 'bigint(20) unsigned', false], ['credential_version', 'int(10) unsigned', false],
    ['email_fingerprint', 'char(64)', false], ['otp_digest', 'char(64)', false], ['otp_expires_at', 'datetime(3)', false],
    ['last_sent_at', 'datetime(3)', false], ['attempt_window_started_at', 'datetime(3)', false], ['failed_attempts', 'tinyint(3) unsigned', false],
    ['locked_until', 'datetime(3)', true], ['verified_at', 'datetime(3)', true], ['reset_grant_digest', 'char(64)', true],
    ['reset_grant_expires_at', 'datetime(3)', true], ['consumed_at', 'datetime(3)', true], ['created_at', 'datetime(3)', false], ['updated_at', 'datetime(3)', false],
  ];
  return [
    [{ db: 'dich_vu_sua_chua', port: 3306n, datadir: 'C:\\xampp\\mysql\\data\\', version: '10.4.32-MariaDB', sqlMode: 'STRICT_TRANS_TABLES,NO_ENGINE_SUBSTITUTION' }],
    [{ checksum: OTP_MIGRATION_SHA256, finished_at: new Date(), rolled_back_at: null, applied_steps_count: 1 }],
    [{ ENGINE: 'InnoDB', TABLE_COLLATION: 'utf8mb4_unicode_ci' }],
    definitions.map(([COLUMN_NAME, COLUMN_TYPE, nullable]) => ({ COLUMN_NAME, COLUMN_TYPE, IS_NULLABLE: nullable ? 'YES' : 'NO', CHARACTER_SET_NAME: COLUMN_TYPE.startsWith('char') ? 'ascii' : null, COLLATION_NAME: COLUMN_TYPE.startsWith('char') ? 'ascii_bin' : null })),
    [['PRIMARY', 'id', 0], ['password_reset_challenges_user_key', 'user_id', 0], ['password_reset_challenges_grant_key', 'reset_grant_digest', 0], ['password_reset_challenges_expiry_idx', 'otp_expires_at', 1]].map(([INDEX_NAME, COLUMN_NAME, NON_UNIQUE]) => ({ INDEX_NAME, COLUMN_NAME, NON_UNIQUE, SEQ_IN_INDEX: 1 })),
    [{ COLUMN_NAME: 'user_id', REFERENCED_TABLE_SCHEMA: 'dich_vu_sua_chua', REFERENCED_TABLE_NAME: 'users', REFERENCED_COLUMN_NAME: 'id', DELETE_RULE: 'RESTRICT', UPDATE_RULE: 'CASCADE' }],
    [{ CONSTRAINT_NAME: 'password_reset_challenges_attempts_chk', CHECK_CLAUSE: '`failed_attempts` <= 5' }, { CONSTRAINT_NAME: 'password_reset_challenges_grant_chk', CHECK_CLAUSE: '(`reset_grant_digest` is null and `reset_grant_expires_at` is null) or (`reset_grant_digest` is not null and `reset_grant_expires_at` is not null and `verified_at` is not null)' }],
  ];
}
function reader(rows = fixture()) {
  let queries = 0;
  return { get queries() { return queries; }, $queryRaw: async (strings: TemplateStringsArray) => {
    assert.match(strings.join('?'), /^SELECT /); assert.ok(queries < rows.length); return rows[queries++];
  } } as unknown as Parameters<typeof assertOtpDatabaseReady>[0] & { queries: number };
}

test('Main OTP is a separate opt-in; test allowlist and disabled default remain intact', () => {
  assert.equal(otpRecoveryEnabled({ ...config, PASSWORD_RESET_OTP_MAIN_ENABLED: false }), false);
  assert.equal(otpRecoveryEnabled(config), true);
  assert.throws(() => assertOtpPolicy({ ...config, PASSWORD_RESET_OTP_TEST_ENABLED: true }), /OTP_FLAGS_CONFLICT/);
  for (const changes of [{ NODE_ENV: 'production' }, { NODE_ENV: 'test' }, { APP_HOST: '0.0.0.0' }, { PORT: 3001 }, { DATABASE_URL: 'mysql://offline@127.0.0.1:3308/fixlink_payment_test' }, { DATABASE_URL: 'mysql://offline@remote.invalid:3306/dich_vu_sua_chua' }, { DATABASE_URL: config.DATABASE_URL + '?database=other' }]) {
    assert.throws(() => assertOtpPolicy({ ...config, ...changes }), /OTP_MAIN_TARGET_REJECTED/);
  }
  assert.throws(() => assertOtpPolicy({ ...config, PASSWORD_RESET_OTP_MAIN_ENABLED: false, PASSWORD_RESET_OTP_TEST_ENABLED: true }), /OTP_TEST_TARGET_REJECTED/);
});

test('Main OTP OFF performs zero SQL queries, including existing OTP test deployment', async () => {
  const db = reader([]);
  assert.deepEqual(await assertOtpDatabaseReady(db, { ...config, PASSWORD_RESET_OTP_MAIN_ENABLED: false }), { mainEnabled: false });
  await assertOtpDatabaseReady(db, { ...config, NODE_ENV: 'test', PORT: 3001, DATABASE_URL: 'mysql://offline@127.0.0.1:3308/fixlink_payment_test', PASSWORD_RESET_OTP_TEST_ENABLED: true, PASSWORD_RESET_OTP_MAIN_ENABLED: false });
  assert.equal(db.queries, 0);
});

test('Official OTP migration checksum remains the exact rehearsed artifact', () => {
  const bytes = readFileSync(new URL(`../../../prisma/migrations/${OTP_MIGRATION_NAME}/migration.sql`, import.meta.url));
  assert.equal(createHash('sha256').update(bytes).digest('hex'), OTP_MIGRATION_SHA256);
});

test('Main startup accepts the complete reviewed schema using read-only queries', async () => {
  const db = reader(); assert.deepEqual(await assertOtpDatabaseReady(db, config), { mainEnabled: true, migrationVerified: true }); assert.equal(db.queries, 7);
});
test('OTP accepts the approved recovered directory and still refuses test/recovery targets', async () => {
  const rows = fixture(); Object.assign(rows[0]![0]!, { datadir: 'D:\\FixLinkData\\mariadb-main\\data\\' });
  assert.deepEqual(await assertOtpDatabaseReady(reader(rows), config), { mainEnabled: true, migrationVerified: true });
  for (const change of [{ datadir: 'D:/DATN/.cache/mysql-clean-recovery/clean-2eb48593765e/data' }, { datadir: 'D:/FixLinkData/mariadb-main/data/../other' }, { datadir: 'D:/FixLinkData/mariadb-main/data', port: 3311n }]) {
    const invalid = fixture(); Object.assign(invalid[0]![0]!, change);
    await assert.rejects(assertOtpDatabaseReady(reader(invalid), config), /OTP_MAIN_IDENTITY_MISMATCH/);
  }
});

test('Startup rejects wrong database identity or datadir before reading OTP metadata', async () => {
  for (const changes of [{ port: 3308n }, { db: 'fixlink_payment_test' }, { datadir: 'D:/other/data' }, { version: '10.5.26-MariaDB' }]) {
    const rows = fixture(); Object.assign(rows[0]![0]!, changes); const db = reader(rows);
    await assert.rejects(assertOtpDatabaseReady(db, config), /OTP_MAIN_IDENTITY_MISMATCH/); assert.equal(db.queries, 1);
  }
  const rows = fixture(); Object.assign(rows[0]![0]!, { sqlMode: 'NO_ENGINE_SUBSTITUTION' });
  await assert.rejects(assertOtpDatabaseReady(reader(rows), config), /OTP_STRICT_SESSION_REQUIRED/);
});

test('Startup rejects absent, changed, unfinished or rolled-back migration', async () => {
  const missing = fixture(); missing[1] = []; await assert.rejects(assertOtpDatabaseReady(reader(missing), config), /OTP_MIGRATION_NOT_READY/);
  for (const changes of [{ checksum: 'wrong' }, { finished_at: null }, { rolled_back_at: new Date() }, { applied_steps_count: 0 }]) {
    const rows = fixture(); Object.assign(rows[1]![0]!, changes);
    await assert.rejects(assertOtpDatabaseReady(reader(rows), config), /OTP_MIGRATION_NOT_READY/);
  }
});

test('Startup rejects missing table, wrong nullable/type, collation and missing unique index', async () => {
  const cases: Array<[number, (values: any[]) => void, string]> = [
    [2, values => { values.length = 0; }, 'OTP_TABLE_NOT_READY'],
    [3, values => { values[0].IS_NULLABLE = 'YES'; }, 'OTP_COLUMNS_NOT_READY'],
    [3, values => { values[0].COLUMN_TYPE = 'varchar(36)'; }, 'OTP_COLUMNS_NOT_READY'],
    [3, values => { values[0].COLLATION_NAME = 'ascii_general_ci'; }, 'OTP_COLLATION_NOT_READY'],
    [4, values => { values.splice(1, 1); }, 'OTP_INDEX_NOT_READY'],
    [4, values => { values[1].NON_UNIQUE = 1; }, 'OTP_INDEX_NOT_READY'],
  ];
  for (const [index, change, code] of cases) { const rows = fixture(); change(rows[index]!); await assert.rejects(assertOtpDatabaseReady(reader(rows), config), new RegExp(code)); }
});

test('Startup rejects altered foreign key and weakened CHECK constraints', async () => {
  const foreign = fixture(); Object.assign(foreign[5]![0]!, { DELETE_RULE: 'CASCADE' });
  await assert.rejects(assertOtpDatabaseReady(reader(foreign), config), /OTP_FOREIGN_KEY_NOT_READY/);
  const checks = fixture(); Object.assign(checks[6]![0]!, { CHECK_CLAUSE: 'failed_attempts <= 99' });
  await assert.rejects(assertOtpDatabaseReady(reader(checks), config), /OTP_CHECK_CONSTRAINT_NOT_READY/);
});
