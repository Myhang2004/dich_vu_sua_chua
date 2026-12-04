import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// Dedicated Google customer-login test. No main .env or proxy to backend 3000.
export default defineConfig({ plugins: [react()], envDir: false,
  define: {
    'import.meta.env.VITE_API_BASE_URL': JSON.stringify('/api/v1'),
    'import.meta.env.VITE_GOOGLE_AUTH_TEST_ENABLED': JSON.stringify('true'),
    'import.meta.env.VITE_PASSWORD_RESET_OTP_ENABLED': JSON.stringify('false'),
  },
  server: { host: '127.0.0.1', port: 5174, strictPort: true,
    headers: { 'Cross-Origin-Opener-Policy': 'same-origin-allow-popups' },
    proxy: { '/api': { target: 'http://127.0.0.1:3001', changeOrigin: true }, '/uploads': { target: 'http://127.0.0.1:3001', changeOrigin: true } },
  },
})
