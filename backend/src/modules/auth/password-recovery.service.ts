import { prisma } from '../../config/database.js';
import { env } from '../../config/env.js';
import { assignmentEmailConfigured, sendPasswordChangedEmail, sendPasswordResetEmail } from '../../shared/email/booking-email.js';
import { hashPassword } from '../../shared/security/password.js';
import { createPasswordRecovery, createRecoveryTokens } from './password-recovery.js';
import { commitPasswordReset } from './password-recovery.store.js';

const select = { id: true, email: true, fullName: true, passwordHash: true, tokenVersion: true, status: true } as const;
export const passwordRecovery = createPasswordRecovery({
  tokens: createRecoveryTokens(env.JWT_REFRESH_SECRET),
  webAppUrl: env.WEB_APP_URL,
  emailConfigured: assignmentEmailConfigured,
  findByEmail: email => prisma.user.findUnique({ where: { email }, select }),
  findById: id => prisma.user.findUnique({ where: { id }, select }),
  hashPassword,
  sendLink: (user, link) => sendPasswordResetEmail({ email: user.email, name: user.fullName, link }),
  sendChanged: user => sendPasswordChangedEmail({ email: user.email, name: user.fullName }),
  reportFailure: code => console.warn('Password recovery', { code }),
  commit: (user, passwordHash, expiresAt, context) => prisma.$transaction(
    tx => commitPasswordReset(tx, user, passwordHash, expiresAt, context),
    { maxWait: 5000, timeout: 10000 },
  ),
});
