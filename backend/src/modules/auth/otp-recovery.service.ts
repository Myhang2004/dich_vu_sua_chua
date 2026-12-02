import { env } from '../../config/env.js';
import { prisma } from '../../config/database.js';
import { assignmentEmailConfigured, sendPasswordChangedEmail, sendPasswordOtpEmail } from '../../shared/email/booking-email.js';
import { hashPassword } from '../../shared/security/password.js';
import { createOtpRecovery } from './otp-recovery.js';
import { createPrismaOtpStore } from './otp-recovery.store.js';
export const otpRecovery = createOtpRecovery({
  store: createPrismaOtpStore(prisma), secret: env.JWT_REFRESH_SECRET,
  emailConfigured: assignmentEmailConfigured, hashPassword,
  sendOtp: (user, code) => sendPasswordOtpEmail({ email: user.email, name: user.fullName, code }),
  sendChanged: user => sendPasswordChangedEmail({ email: user.email, name: user.fullName }),
  reportFailure: code => console.warn('OTP recovery', { code }),
});
