import { defineConfig, mergeConfig } from 'vite'
import mainConfig from './vite.config.ts'

// Explicit MAIN launch profile; does not load/change local .env or test config.
export default mergeConfig(mainConfig, defineConfig({
  envDir: false,
  define: {
    'import.meta.env.VITE_API_BASE_URL': JSON.stringify('/api/v1'),
    'import.meta.env.VITE_PASSWORD_RESET_OTP_ENABLED': JSON.stringify('true'),
    'import.meta.env.VITE_PAYPAL_WEBHOOK_ONLY_TEST': JSON.stringify('false'),
  },
  server: { host: '127.0.0.1', port: 5173, strictPort: true },
}))
