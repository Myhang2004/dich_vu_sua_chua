import react from '@vitejs/plugin-react';
import {defineConfig} from 'vite';
// Isolated AI UI only: no main .env and no routing to backend 3000.
export default defineConfig({plugins:[react()],envDir:false,define:{'import.meta.env.VITE_API_BASE_URL':JSON.stringify('/api/v1'),'import.meta.env.VITE_PAYPAL_WEBHOOK_ONLY_TEST':JSON.stringify('false')},server:{host:'127.0.0.1',port:5175,strictPort:true,proxy:{'/api':{target:'http://127.0.0.1:3002',changeOrigin:true},'/uploads':{target:'http://127.0.0.1:3002',changeOrigin:true}}}});
