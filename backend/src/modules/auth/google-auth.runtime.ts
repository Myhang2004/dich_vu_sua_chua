import { env } from '../../config/env.js';
import { prisma } from '../../config/database.js';
import { refreshTokenCookieOptions } from '../../config/auth-cookie.js';
import { hashPassword, verifyPassword } from '../../shared/security/password.js';
import { createSession } from './auth.service.js';
import { createGoogleAuthService } from './google-auth.service.js';
import { createGoogleTokenVerifier } from './google-token-verifier.js';
import { createGoogleRouter } from './google-auth.routes.js';
import { assertGoogleDatabaseReady } from './google-auth.readiness.js';

const enabled = env.GOOGLE_AUTH_TEST_ENABLED || env.GOOGLE_AUTH_MAIN_ENABLED;
const config = { enabled, mainEnabled: env.GOOGLE_AUTH_MAIN_ENABLED, clientId: env.GOOGLE_AUTH_CLIENT_ID, nodeEnv: env.NODE_ENV,
  host: env.APP_HOST, port: env.PORT, databaseUrl: env.DATABASE_URL, frontendOrigin: env.WEB_APP_URL };
const service = enabled ? createGoogleAuthService({ db: prisma, clientId: config.clientId,
  frontendOrigin: config.frontendOrigin, verifyToken: createGoogleTokenVerifier(config.clientId),
  hashPassword, verifyPassword, createSession, lockAttempts: env.ACCOUNT_LOCK_MAX_ATTEMPTS, lockMinutes: env.ACCOUNT_LOCK_MINUTES }) : undefined;
export const googleAuthRouter = createGoogleRouter({ enabled, origin: config.frontendOrigin,
  cookieName: env.GOOGLE_AUTH_MAIN_ENABLED ? 'fixlink_google_main_browser' : 'fixlink_google_test_browser', cookiePath: `${env.API_PREFIX}/auth/google`,
  refreshCookieName: env.AUTH_COOKIE_NAME, refreshCookieOptions: refreshTokenCookieOptions,
}, service, () => assertGoogleDatabaseReady(prisma, config));
