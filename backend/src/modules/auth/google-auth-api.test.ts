import assert from 'node:assert/strict';
import { test } from 'node:test';
import { generateKeyPairSync } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { OAuth2Client } from 'google-auth-library';
import express from 'express';
import cookieParser from 'cookie-parser';
import type { AddressInfo } from 'node:net';
import { createGoogleTokenVerifier } from './google-token-verifier.js';
import { assertGoogleDatabaseReady } from './google-auth.readiness.js';
import { createGoogleRouter } from './google-auth.routes.js';
import type { createGoogleAuthService } from './google-auth.service.js';

test('Official Google SDK verifies a synthetic RSA signature and rejects forged/wrong-audience tokens offline', async () => {
  const keys = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const publicKey = keys.publicKey.export({ type: 'spki', format: 'pem' }).toString();
  const client = new OAuth2Client();
  const token = jwt.sign({ sub: 'synthetic-only' }, keys.privateKey, { algorithm: 'RS256', keyid: 'test-key', issuer: 'https://accounts.google.com', audience: 'offline-client', expiresIn: '5m' });
  const certs = { 'test-key': publicKey };
  const ticket = await client.verifySignedJwtWithCertsAsync(token, certs, 'offline-client', ['https://accounts.google.com']);
  assert.equal(ticket.getPayload()?.sub, 'synthetic-only');
  await assert.rejects(client.verifySignedJwtWithCertsAsync(token, certs, 'another-client', ['https://accounts.google.com']));
  const parts = token.split('.');
  parts[1] = Buffer.from(JSON.stringify({ ...jwt.decode(token) as object, sub: 'forged' })).toString('base64url');
  await assert.rejects(client.verifySignedJwtWithCertsAsync(parts.join('.'), certs, 'offline-client', ['https://accounts.google.com']));
});
test('Verifier pins audience on every SDK call and never trusts a decoded payload after SDK failure', async () => {
  let calls = 0;
  const verify = createGoogleTokenVerifier('fixed-client', { async verifyIdToken(input) {
    calls++; assert.equal(input.audience, 'fixed-client');
    throw Error('DO_NOT_EXPOSE_SECRET_TOKEN');
  } });
  await assert.rejects(verify('header.payload.signature'), error => {
    assert.equal((error as { code: string }).code, 'INVALID_GOOGLE_CREDENTIAL');
    assert.ok(!String(error).includes('DO_NOT_EXPOSE')); return true;
  });
  await assert.rejects(verify('not-a-token')); assert.equal(calls, 1);
});
test('Google OFF performs zero metadata queries even with main database configuration', async () => {
  let queries = 0;
  const db = { async $queryRawUnsafe() { queries++; throw Error('MUST_NOT_QUERY'); } } as unknown as Parameters<typeof assertGoogleDatabaseReady>[0];
  assert.deepEqual(await assertGoogleDatabaseReady(db, { enabled: false, clientId: '', nodeEnv: 'development', host: '127.0.0.1', port: 3000,
    databaseUrl: 'mysql://offline@127.0.0.1:3306/dich_vu_sua_chua', frontendOrigin: 'http://localhost:5173' }), { enabled: false });
  assert.equal(queries, 0);
});
test('Enabled startup rejects a wrong actual database identity before reading Google tables', async () => {
  let queries = 0;
  const db = { async $queryRawUnsafe() { queries++; return [{ port: 3306n, db: 'dich_vu_sua_chua', dir: 'C:/xampp/mysql/data/', version: '10.4.32-MariaDB' }]; } } as unknown as Parameters<typeof assertGoogleDatabaseReady>[0];
  await assert.rejects(assertGoogleDatabaseReady(db, { enabled: true, clientId: '1234-test.apps.googleusercontent.com', nodeEnv: 'test', host: '127.0.0.1', port: 3001,
    databaseUrl: 'mysql://offline@127.0.0.1:3308/fixlink_payment_test', frontendOrigin: 'http://127.0.0.1:5174' }), /GOOGLE_DATABASE_IDENTITY_REJECTED/);
  assert.equal(queries, 1);
});

async function httpFixture(enabled: boolean, origin = 'http://127.0.0.1:5174') {
  let readyCalls = 0, challengeCalls = 0, loginCalls = 0;
  const service = {
    async challenge() { challengeCalls++; return { challengeId: 'cbd4130f-623b-4801-bbac-c8da4a670fef', nonce: 'public-nonce', clientId: 'public-client', expiresInSeconds: 300, browserSecret: 'private-browser-secret' }; },
    async login(_id: string, _token: string, context: { browserSecret?: string }) {
      loginCalls++; assert.equal(context.browserSecret, 'private-browser-secret');
      return { kind: 'SESSION', session: { accessToken: 'access-fixture', refreshToken: 'refresh-fixture', user: { id: '1', role: 'CUSTOMER' } } };
    },
  } as unknown as ReturnType<typeof createGoogleAuthService>;
  const config = { enabled, origin, cookieName: 'test_google', cookiePath: '/auth/google', refreshCookieName: 'test_refresh', refreshCookieOptions: { httpOnly: true, sameSite: 'strict' as const } };
  const app = express(); app.use(express.json(), cookieParser());
  app.use('/auth/google', createGoogleRouter(config, enabled ? service : undefined, async () => { readyCalls++; }));
  app.use((_err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => { res.status(403).json({ rejected: true }); });
  const server = app.listen(0, '127.0.0.1'); await new Promise<void>(resolve => server.once('listening', resolve));
  return { base: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, counts: () => ({ readyCalls, challengeCalls, loginCalls }),
    close: () => new Promise<void>(resolve => { server.close(() => resolve()); server.closeAllConnections(); }) };
}
test('Disabled Google routes return 404 without readiness/service calls', async () => {
  const f = await httpFixture(false);
  try { assert.equal((await fetch(f.base + '/auth/google/challenge', { method: 'POST' })).status, 404); assert.deepEqual(f.counts(), { readyCalls: 0, challengeCalls: 0, loginCalls: 0 }); }
  finally { await f.close(); }
});
test('Missing/foreign Origin is rejected; challenge secret is HttpOnly cookie only', async () => {
  const f = await httpFixture(true);
  try {
    for (const origin of [undefined, 'https://attacker.invalid']) {
      const response = await fetch(f.base + '/auth/google/challenge', { method: 'POST', headers: origin ? { Origin: origin } : {} }); assert.equal(response.status, 403);
    }
    assert.equal(f.counts().readyCalls, 0);
    const response = await fetch(f.base + '/auth/google/challenge', { method: 'POST', headers: { Origin: 'http://127.0.0.1:5174' } });
    assert.equal(response.status, 200); assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.match(response.headers.get('set-cookie') ?? '', /HttpOnly/i);
    assert.match(response.headers.get('set-cookie') ?? '', /SameSite=Strict/i);
    assert.ok(!JSON.stringify(await response.json()).includes('private-browser-secret'));
  } finally { await f.close(); }
});
test('Session endpoint returns existing access-token shape; refresh token stays in HttpOnly cookie', async () => {
  const f = await httpFixture(true);
  try {
    const response = await fetch(f.base + '/auth/google/login', { method: 'POST', headers: { Origin: 'http://127.0.0.1:5174', 'Content-Type': 'application/json', Cookie: 'test_google=private-browser-secret' },
      body: JSON.stringify({ challengeId: 'cbd4130f-623b-4801-bbac-c8da4a670fef', credential: 'synthetic-token' }) });
    assert.equal(response.status, 200);
    const body = await response.json() as { data: { accessToken: string } };
    assert.equal(body.data.accessToken, 'access-fixture'); assert.ok(!JSON.stringify(body).includes('refresh-fixture'));
    assert.match(response.headers.get('set-cookie') ?? '', /test_refresh=refresh-fixture/);
  } finally { await f.close(); }
});

test('Main origin accepts only its configured frontend and keeps browser binding HttpOnly', async () => {
  const f = await httpFixture(true, 'http://localhost:5173');
  try {
    for (const origin of ['http://localhost:5174', 'http://127.0.0.1:5173', 'https://attacker.invalid']) {
      assert.equal((await fetch(f.base + '/auth/google/challenge', { method: 'POST', headers: { Origin: origin } })).status, 403);
    }
    assert.equal(f.counts().readyCalls, 0);
    const response = await fetch(f.base + '/auth/google/challenge', { method: 'POST', headers: { Origin: 'http://localhost:5173' } });
    assert.equal(response.status, 200);
    assert.match(response.headers.get('set-cookie') ?? '', /HttpOnly/i);
    assert.match(response.headers.get('set-cookie') ?? '', /SameSite=Strict/i);
    assert.ok(!JSON.stringify(await response.json()).includes('private-browser-secret'));
  } finally { await f.close(); }
});
