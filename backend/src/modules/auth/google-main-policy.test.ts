import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assertGoogleTestConfig, assertGoogleBrowserChallenge, createGoogleChallenge, type GoogleTestConfig } from './google-auth-policy.js';
import { assertGoogleDatabaseReady } from './google-auth.readiness.js';

// Offline fixtures only: no environment files, database connection or external SDK calls.
const main: GoogleTestConfig = { enabled: true, mainEnabled: true,
  clientId: '123456-offline.apps.googleusercontent.com', nodeEnv: 'development', host: '127.0.0.1', port: 3000,
  databaseUrl: 'mysql://offline@127.0.0.1:3306/dich_vu_sua_chua', frontendOrigin: 'http://localhost:5173' };

test('Main Google requires its own opt-in and exact local deployment', () => {
  assert.doesNotThrow(() => assertGoogleTestConfig(main));
  assert.doesNotThrow(() => assertGoogleTestConfig({ ...main, frontendOrigin: 'http://127.0.0.1:5173' }));
  for (const change of [{ mainEnabled: false }, { mainEnabled: undefined }, { nodeEnv: 'test' },
    { nodeEnv: 'production' }, { port: 3001 }, { host: '0.0.0.0' }, { frontendOrigin: 'http://localhost:5174' },
    { frontendOrigin: 'https://public.invalid' }, { databaseUrl: 'mysql://offline@localhost:3306/dich_vu_sua_chua' },
    { databaseUrl: 'mysql://offline@127.0.0.1:3308/fixlink_payment_test' },
    { databaseUrl: main.databaseUrl + '?database=other' }, { databaseUrl: main.databaseUrl + '#other' },
    { databaseUrl: 'mysql://offline@127.0.0.1:3306/other' }, { clientId: 'invalid' }]) {
    assert.throws(() => assertGoogleTestConfig({ ...main, ...change }));
  }
});

test('Main Google OFF never queries tables or requires a client ID', async () => {
  let calls = 0;
  const db = { async $queryRawUnsafe() { calls++; throw Error('MUST_NOT_QUERY'); } } as unknown as Parameters<typeof assertGoogleDatabaseReady>[0];
  assert.deepEqual(await assertGoogleDatabaseReady(db, { ...main, enabled: false, clientId: '', databaseUrl: 'invalid' }), { enabled: false });
  assert.equal(calls, 0);
});

test('Main browser challenge cannot be replayed from test origin or another local hostname', () => {
  const now = new Date(), c = createGoogleChallenge(now);
  const input = { origin: main.frontendOrigin, expectedOrigin: main.frontendOrigin,
    browserSecret: c.browserSecret, browserDigest: c.browserDigest, expiresAt: c.expiresAt, consumedAt: null, now };
  assert.doesNotThrow(() => assertGoogleBrowserChallenge(input));
  for (const origin of [undefined, 'http://localhost:5174', 'http://127.0.0.1:5173']) {
    assert.throws(() => assertGoogleBrowserChallenge({ ...input, origin }));
  }
  assert.throws(() => assertGoogleBrowserChallenge({ ...input, now: c.expiresAt }));
});

function metadata() {
  const identity = [{ port: 3306n, db: 'dich_vu_sua_chua', dir: 'D:\\FixLinkData\\mariadb-main\\data\\', version: '10.4.32-MariaDB' }];
  const tables = ['google_identities', 'google_auth_challenges'].map(name => ({ name, engine: 'InnoDB', collation: 'utf8mb4_unicode_ci' }));
  const groups: Array<[string, Array<[string, string, boolean]>]> = [
    ['google_identities', [['id', 'char(36)', false], ['user_id', 'bigint(20) unsigned', false], ['google_subject', 'varchar(255)', false],
      ['created_at', 'datetime(3)', false], ['last_login_at', 'datetime(3)', true]]],
    ['google_auth_challenges', [['id', 'char(36)', false], ['browser_digest', 'char(64)', false], ['nonce_digest', 'char(64)', false],
      ['purpose', "enum('LOGIN','LINK')", false], ['google_subject', 'varchar(255)', true], ['link_user_id', 'bigint(20) unsigned', true],
      ['credential_version', 'int(10) unsigned', true], ['failed_attempts', 'tinyint(3) unsigned', false], ['expires_at', 'datetime(3)', false],
      ['consumed_at', 'datetime(3)', true], ['created_at', 'datetime(3)', false]]],
  ];
  const columns = groups.flatMap(([tbl, cols]) => cols.map(([name, type, nullable]) => ({ tbl, name, type,
    nullable: nullable ? 'YES' : 'NO', collation: /^(char|varchar)/.test(type) ? 'ascii_bin' : null })));
  const indexes = [
    ['google_identities', 'PRIMARY', 'id'], ['google_identities', 'google_identities_user_uq', 'user_id'],
    ['google_identities', 'google_identities_subject_uq', 'google_subject'], ['google_auth_challenges', 'PRIMARY', 'id'],
    ['google_auth_challenges', 'google_challenges_browser_uq', 'browser_digest'], ['google_auth_challenges', 'google_challenges_nonce_uq', 'nonce_digest'],
  ].map(([tbl, name, col]) => ({ tbl, name, col, nonUnique: 0, seq: 1 }));
  const fks = ['google_identities_user_fk', 'google_challenges_user_fk'].map(name => ({ name, db: 'dich_vu_sua_chua', tbl: 'users', del: 'RESTRICT', upd: 'CASCADE' }));
  const checks = [
    { name: 'google_challenges_attempts_chk', clause: 'failed_attempts<=5' },
    { name: 'google_challenges_expiry_chk', clause: 'expires_at>created_at' },
    { name: 'google_challenges_purpose_chk', clause: "purpose='LOGIN' AND google_subject IS NULL AND link_user_id IS NULL AND credential_version IS NULL OR purpose='LINK' AND google_subject IS NOT NULL AND link_user_id IS NOT NULL AND credential_version IS NOT NULL" },
  ];
  return { identity, tables, columns, indexes, fks, checks };
}
function reader(m = metadata()) {
  const rows: unknown[] = [m.identity, m.tables, m.columns, m.indexes, m.fks, m.checks]; let count = 0;
  const db = { async $queryRawUnsafe(sql: string) {
    assert.match(sql, /^SELECT /); return rows[count++];
  } } as unknown as Parameters<typeof assertGoogleDatabaseReady>[0];
  return { db, count: () => count };
}

test('Main readiness verifies recovered datadir and complete additive schema using SELECT only', async () => {
  const r = reader();
  assert.deepEqual(await assertGoogleDatabaseReady(r.db, main), { enabled: true, schemaVerified: true });
  assert.equal(r.count(), 6);
});

test('Main readiness rejects old XAMPP, recovery/test directories and wrong identity before schema reads', async () => {
  for (const change of [{ dir: 'C:/xampp/mysql/data/' }, { dir: 'D:/DATN/.cache/mariadb-payment-3308/data/' },
    { dir: 'D:/FixLinkData/mariadb-main/data/../other/' }, { port: 3308n }, { db: 'fixlink_payment_test' }, { version: '10.5.26-MariaDB' }]) {
    const m = metadata(); Object.assign(m.identity[0]!, change); const r = reader(m);
    await assert.rejects(assertGoogleDatabaseReady(r.db, main), /GOOGLE_DATABASE_IDENTITY_REJECTED/);
    assert.equal(r.count(), 1);
  }
});

test('Main readiness fails closed for missing or malformed schema constraints', async () => {
  const mutations: Array<(m: ReturnType<typeof metadata>) => void> = [
    m => { m.tables.pop(); }, m => { m.columns[0]!.nullable = 'YES'; },
    m => { m.indexes[0]!.nonUnique = 1; }, m => { m.fks[0]!.db = 'other'; },
    m => { m.checks[0]!.clause = 'failed_attempts<=50'; },
  ];
  for (const mutate of mutations) {
    const m = metadata(); mutate(m);
    await assert.rejects(assertGoogleDatabaseReady(reader(m).db, main));
  }
});
