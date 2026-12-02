import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
export default defineConfig({ plugins: [react()], envDir: false,
  define: { 'import.meta.env.VITE_API_BASE_URL': JSON.stringify('/api/v1'), 'import.meta.env.VITE_PASSWORD_RESET_OTP_ENABLED': JSON.stringify('true') },
  server: { host: '127.0.0.1', port: 5174, strictPort: true, proxy: {
    '/api': { target: 'http://127.0.0.1:3001', changeOrigin: true }, '/uploads': { target: 'http://127.0.0.1:3001', changeOrigin: true },
  } },
})
