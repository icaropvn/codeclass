import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { demoProfiles } from './demo-profiles.ts';

export default defineConfig(({ command, mode }) => {
  const env = loadEnv(mode, '../..', 'API_');
  const port = Number(process.env.WEB_PORT || '5173');
  const apiOrigin = `http://127.0.0.1:${env.API_PORT || '3000'}`;
  const demo =
    command === 'serve' &&
    mode === 'development' &&
    process.env.CODECLASS_DEMO === '1';
  return {
    plugins: [
      react(),
      ...(demo ? [demoProfiles(apiOrigin, `http://localhost:${port}`)] : []),
    ],
    define: { 'import.meta.env.CODECLASS_DEMO': JSON.stringify(demo) },
    optimizeDeps: { include: ['@runno/wasi', '@obsidize/tar-browserify'] },
    server: {
      port,
      strictPort: true,
      proxy: { '/api': apiOrigin },
    },
  };
});
