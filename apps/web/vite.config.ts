import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '../..', 'API_');
  return {
    plugins: [react()],
    server: {
      port: Number(process.env.WEB_PORT || '5173'),
      strictPort: true,
      proxy: { '/api': `http://127.0.0.1:${env.API_PORT || '3000'}` },
    },
  };
});
