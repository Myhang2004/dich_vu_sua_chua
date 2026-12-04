// Local Google test only. Password arrives through anonymous stdin, never argv.
import path from 'node:path';
import net from 'node:net';
import { randomBytes } from 'node:crypto';
import { PrismaMariaDb } from '@prisma/adapter-mariadb';
import { PrismaClient } from '../generated/prisma/client.js';
import { assertGoogleDatabaseReady } from '../modules/auth/google-auth.readiness.js';
const root = 'D:/DATN', origin = 'http://127.0.0.1:5174';
const clientId = '226108373511-4jv8r6l837jnnfoo8bv4v5703r21dt4n.apps.googleusercontent.com';
let verifierDb: PrismaClient | undefined, runtimeDb: PrismaClient | undefined;
let password = '';
try {
  const chunks: Buffer[] = []; let length = 0;
  for await (const chunk of process.stdin) { const part = Buffer.from(chunk); chunks.push(part); length += part.length; if (length > 8192) throw Error('INPUT_TOO_LARGE'); }
  const bytes = Buffer.concat(chunks);
  try { const input = JSON.parse(bytes.toString('utf8')) as { password: string; mode: string }; if (input.mode !== 'backend' || !input.password) throw Error('INVALID_INPUT'); password = input.password; input.password = ''; }
  finally { bytes.fill(0); chunks.forEach(chunk => chunk.fill(0)); }
  await new Promise<void>((resolve, reject) => { const probe = net.createServer(); probe.once('error', () => reject(Error('STOP_EXISTING_TEST_BACKEND_3001'))); probe.listen(3001, '127.0.0.1', () => probe.close(() => resolve())); });
  const databaseUrl = `mysql://root:${encodeURIComponent(password)}@127.0.0.1:3308/fixlink_payment_test`;
  verifierDb = new PrismaClient({ adapter: new PrismaMariaDb({ host: '127.0.0.1', port: 3308, user: 'root', password, database: 'fixlink_payment_test', connectionLimit: 1, minimumIdle: 0 }), log: [], errorFormat: 'minimal' });
  await assertGoogleDatabaseReady(verifierDb, { enabled: true, clientId, nodeEnv: 'test', host: '127.0.0.1', port: 3001, databaseUrl, frontendOrigin: origin });
  await verifierDb.$disconnect(); verifierDb = undefined;
  // No dotenv/main .env, SMTP credentials, payment/AI services or startup workers.
  Object.assign(process.env, {
    DOTENV_CONFIG_PATH: path.join(root, '.cache/google-auth/no-env'), DOTENV_CONFIG_QUIET: 'true',
    NODE_ENV: 'test', APP_HOST: '127.0.0.1', PORT: '3001', API_PREFIX: '/api/v1',
    DATABASE_URL: databaseUrl, WEB_APP_URL: origin, CORS_ORIGINS: origin,
    JWT_ACCESS_SECRET: randomBytes(48).toString('hex'), JWT_REFRESH_SECRET: randomBytes(48).toString('hex'),
    JWT_ISSUER: 'fixlink-google-test', JWT_AUDIENCE: 'fixlink-google-test', AUTH_COOKIE_NAME: 'fixlink_google_test_refresh',
    COOKIE_SECURE: 'false', COOKIE_SAME_SITE: 'strict', TRUST_PROXY: 'false', DISABLE_EMAIL: 'true',
    GOOGLE_AUTH_TEST_ENABLED: 'true', GOOGLE_AUTH_CLIENT_ID: clientId,
    PASSWORD_RESET_OTP_TEST_ENABLED: 'false', PASSWORD_RESET_OTP_MAIN_ENABLED: 'false',
    PAYMENT_FOUNDATION_ENABLED: 'false', PAYMENT_MAIN_SANDBOX_ENABLED: 'false', PAYPAL_SANDBOX_ENABLED: 'false', PAYPAL_WEBHOOK_ENABLED: 'false', PAYPAL_WEBHOOK_MAIN_SANDBOX_ENABLED: 'false',
    VOUCHER_REWARDS_ENABLED: 'false', INSPECTION_BANK_ENABLED: 'false', INCIDENT_AI_ENABLED: 'false', INCIDENT_AI_PERSISTENCE_ENABLED: 'false', INCIDENT_AI_MAIN_ENABLED: 'false',
  });
  password = '';
  const { app } = await import('../app.js');
  runtimeDb = (await import('../config/database.js')).prisma;
  await assertGoogleDatabaseReady(runtimeDb, { enabled: true, clientId, nodeEnv: 'test', host: '127.0.0.1', port: 3001, databaseUrl, frontendOrigin: origin });
  await new Promise<void>((resolve, reject) => {
    const server = app.listen(3001, '127.0.0.1', () => {
      console.log('GOOGLE TEST backend ready: http://127.0.0.1:3001 | DB fixlink_payment_test:3308 ONLY');
      console.log('Frontend: http://127.0.0.1:5174 | real Google verification | main .env not read | SMTP/payment/AI/workers OFF');
    });
    server.once('error', reject);
    const stop = () => { server.close(() => resolve()); server.closeAllConnections(); };
    process.once('SIGINT', stop); process.once('SIGTERM', stop);
  });
} catch (error) {
  const code = error instanceof Error && /^[A-Z][A-Z0-9_]+$/.test(error.message) ? error.message : 'GOOGLE_TEST_BACKEND_STOP';
  console.error(JSON.stringify({ success: false, code, main3306Connected: false, migrationRun: false }));
  process.exitCode = 1;
} finally { password = ''; await verifierDb?.$disconnect(); await runtimeDb?.$disconnect(); }
