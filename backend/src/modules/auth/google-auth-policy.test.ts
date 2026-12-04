import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  assertGoogleTestConfig, assertGoogleBrowserChallenge, createGoogleChallenge,
  decideGoogleAccount, googleSecretDigest, validateVerifiedGoogleClaims,
  type GoogleTestConfig, type GoogleAccount,
} from './google-auth-policy.js';

// Synthetic claims only. These tests do not claim to verify a real Google signature.
const now = new Date('2026-12-03T00:00:00Z');
const clientId = '123456-offlinetest.apps.googleusercontent.com';
const config: GoogleTestConfig = { enabled: true, clientId, nodeEnv: 'test', host: '127.0.0.1', port: 3001,
  databaseUrl: 'mysql://offline@127.0.0.1:3308/fixlink_payment_test', frontendOrigin: 'http://127.0.0.1:5174' };
const challenge = createGoogleChallenge(now);
const claims = { iss: 'https://accounts.google.com', aud: clientId, sub: '111222333',
  email: 'test.customer@gmail.com', email_verified: true,
  exp: now.getTime() / 1000 + 3600, iat: now.getTime() / 1000,
  nonce: challenge.nonce, name: 'Khách thử nghiệm' };
const verify = (changes = {}) => validateVerifiedGoogleClaims({ ...claims, ...changes }, { clientId, nonceDigest: challenge.nonceDigest, now });
const customer: GoogleAccount = { id: 1n, role: 'CUSTOMER', status: 'ACTIVE', lockedUntil: null };

test('Disabled foundation does not parse a database URL or require a client', () => {
  assert.doesNotThrow(() => assertGoogleTestConfig({ ...config, enabled: false, clientId: '', databaseUrl: 'not-a-url' }));
});
test('Only isolated backend 3001 / database 3308 and frontend 5174 are allowed', () => {
  assert.doesNotThrow(() => assertGoogleTestConfig(config));
  assert.doesNotThrow(() => assertGoogleTestConfig({ ...config, frontendOrigin: 'http://localhost:5174' }));
  for (const change of [{ nodeEnv: 'development' }, { nodeEnv: 'production' }, { host: '0.0.0.0' }, { port: 3000 },
    { databaseUrl: 'mysql://offline@127.0.0.1:3306/dich_vu_sua_chua' },
    { databaseUrl: 'mysql://offline@127.0.0.1:3308/other' },
    { databaseUrl: config.databaseUrl + '?database=dich_vu_sua_chua' },
    { frontendOrigin: 'http://localhost:5173' }, { clientId: 'not-a-client' }]) {
    assert.throws(() => assertGoogleTestConfig({ ...config, ...change }), /GOOGLE_TEST_CONFIGURATION_REJECTED/);
  }
});
test('Challenges have independent random browser/nonce secrets and purpose-separated digests', () => {
  assert.notEqual(challenge.browserSecret, challenge.nonce);
  assert.notEqual(challenge.nonce, createGoogleChallenge(now).nonce);
  assert.equal(challenge.expiresAt.getTime() - now.getTime(), 300_000);
  assert.notEqual(googleSecretDigest('browser', challenge.nonce), challenge.nonceDigest);
});
function browserInput() {
  return { origin: config.frontendOrigin, expectedOrigin: config.frontendOrigin,
    browserSecret: challenge.browserSecret, browserDigest: challenge.browserDigest,
    expiresAt: challenge.expiresAt, consumedAt: null, now };
}
test('Browser binding accepts a matching unexpired origin and secret', () => {
  assert.doesNotThrow(() => assertGoogleBrowserChallenge(browserInput()));
});
test('Absent/foreign Origin and missing/wrong cookie are rejected', () => {
  for (const change of [{ origin: undefined }, { origin: 'https://attacker.invalid' },
    { browserSecret: undefined }, { browserSecret: 'a'.repeat(43) }, { browserDigest: 'broken' },
    { expectedOrigin: 'https://attacker.invalid', origin: 'https://attacker.invalid' }]) {
    assert.throws(() => assertGoogleBrowserChallenge({ ...browserInput(), ...change }), /Không thể xác minh/);
  }
});
test('Consumed and expired browser challenges cannot be reused, including exact expiry', () => {
  for (const change of [{ consumedAt: now }, { now: challenge.expiresAt }, { expiresAt: new Date(NaN) }]) {
    assert.throws(() => assertGoogleBrowserChallenge({ ...browserInput(), ...change }), /Không thể xác minh/);
  }
});
test('Verified Gmail claims yield a normalized identity', () => {
  assert.deepEqual(verify({ email: 'Test.Customer@gmail.com' }), {
    subject: claims.sub, email: 'test.customer@gmail.com', fullName: claims.name, authoritativeEmail: true,
  });
});
test('Wrong issuer/audience/authorized party are rejected', () => {
  for (const change of [{ iss: 'https://attacker.invalid' }, { aud: 'another-client' }, { azp: 'another-client' }]) {
    assert.throws(() => verify(change), /Không thể xác minh/);
  }
});
test('Expired, future-issued and unverified/malformed identity claims are rejected', () => {
  for (const change of [{ exp: claims.iat }, { iat: claims.iat + 31 }, { email_verified: false },
    { email_verified: 'true' }, { email: 'invalid' }, { sub: '' }, { sub: 'x'.repeat(256) }]) {
    assert.throws(() => verify(change), /Không thể xác minh/);
  }
});
test('Nonce must match the stored challenge, not another login attempt', () => {
  assert.throws(() => verify({ nonce: createGoogleChallenge(now).nonce }), /Không thể xác minh/);
  assert.throws(() => validateVerifiedGoogleClaims(claims, { clientId, nonceDigest: 'invalid', now }), /Không thể xác minh/);
});
test('Third-party email without hd requires independent verification; suffix alone is insufficient', () => {
  const identity = verify({ email: 'customer@school.example' });
  assert.equal(identity.authoritativeEmail, false);
  assert.equal(verify({ email: 'customer@school.example', hd: 'school.example' }).authoritativeEmail, true);
  assert.deepEqual(decideGoogleAccount({ identity, linkedAccount: null, sameEmailAccount: null, now }), { kind: 'REQUIRE_EMAIL_VERIFICATION' });
});
test('New authoritative identity can only register a CUSTOMER', () => {
  assert.deepEqual(decideGoogleAccount({ identity: verify(), linkedAccount: null, sameEmailAccount: null, now }), { kind: 'REGISTER_CUSTOMER', role: 'CUSTOMER' });
});
test('Matching email never automatically links or logs in an existing account', () => {
  assert.deepEqual(decideGoogleAccount({ identity: verify(), linkedAccount: null, sameEmailAccount: customer, now }), { kind: 'REQUIRE_EXPLICIT_LINK', userId: 1n });
});
test('Stable subject wins over changed email; no implicit identity transfer', () => {
  assert.deepEqual(decideGoogleAccount({ identity: verify(), linkedAccount: customer, sameEmailAccount: { ...customer, id: 2n }, now }), { kind: 'LOGIN_LINKED', userId: 1n });
});
test('Existing Admin/KTV, blocked/inactive and locked users cannot use the customer Google flow', () => {
  for (const change of [{ role: 'ADMIN' }, { role: 'TECHNICIAN' }, { status: 'BLOCKED' }, { status: 'INACTIVE' }, { lockedUntil: new Date(now.getTime() + 1000) }]) {
    const account = { ...customer, ...change };
    for (const resolution of [{ linkedAccount: account, sameEmailAccount: null }, { linkedAccount: null, sameEmailAccount: account }]) {
      assert.throws(() => decideGoogleAccount({ identity: verify(), ...resolution, now }), /không thể đăng nhập/);
    }
  }
});
