export type OtpTargetConfig = { NODE_ENV: string; APP_HOST: string; PORT: number; DATABASE_URL: string };
export type OtpPolicy = OtpTargetConfig & { PASSWORD_RESET_OTP_TEST_ENABLED: boolean; PASSWORD_RESET_OTP_MAIN_ENABLED?: boolean };

export function isIsolatedOtpTestTarget(config: OtpTargetConfig): boolean {
  try {
    const url = new URL(config.DATABASE_URL);
    return config.NODE_ENV === 'test' && config.APP_HOST === '127.0.0.1' && config.PORT === 3001 &&
      url.protocol === 'mysql:' && url.hostname === '127.0.0.1' && url.port === '3308' && url.pathname === '/fixlink_payment_test';
  } catch { return false; }
}

export function isLocalMainOtpTarget(config: OtpTargetConfig): boolean {
  try {
    const url = new URL(config.DATABASE_URL);
    return config.NODE_ENV === 'development' && config.APP_HOST === '127.0.0.1' && config.PORT === 3000 &&
      url.protocol === 'mysql:' && ['localhost', '127.0.0.1'].includes(url.hostname) &&
      (url.port || '3306') === '3306' && url.pathname === '/dich_vu_sua_chua' && !url.search && !url.hash;
  } catch { return false; }
}

export function assertOtpPolicy(config: OtpPolicy): void {
  if (config.PASSWORD_RESET_OTP_TEST_ENABLED && config.PASSWORD_RESET_OTP_MAIN_ENABLED) throw Error('OTP_FLAGS_CONFLICT');
  if (config.PASSWORD_RESET_OTP_TEST_ENABLED && !isIsolatedOtpTestTarget(config)) throw Error('OTP_TEST_TARGET_REJECTED');
  if (config.PASSWORD_RESET_OTP_MAIN_ENABLED && !isLocalMainOtpTarget(config)) throw Error('OTP_MAIN_TARGET_REJECTED');
}

export function otpRecoveryEnabled(config: OtpPolicy): boolean {
  assertOtpPolicy(config);
  return config.PASSWORD_RESET_OTP_TEST_ENABLED || config.PASSWORD_RESET_OTP_MAIN_ENABLED === true;
}
