import { defineConfig, mergeConfig } from 'vite'
import mainOtpConfig from './vite.otp-main.config.ts'

// Prepared opt-in profile. Not used by npm run dev; main database must be ready first.
export default mergeConfig(mainOtpConfig, defineConfig({
  define: {
    'import.meta.env.VITE_GOOGLE_AUTH_MAIN_ENABLED': JSON.stringify('true'),
    'import.meta.env.VITE_GOOGLE_AUTH_TEST_ENABLED': JSON.stringify('false'),
  },
  server: { headers: { 'Cross-Origin-Opener-Policy': 'same-origin-allow-popups' } },
}))
