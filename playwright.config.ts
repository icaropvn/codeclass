import { defineConfig } from '@playwright/test';

const apiPort = Number(process.env.API_PORT || '3000');
const webPort = Number(process.env.WEB_PORT || '5173');

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: false,
  use: { baseURL: `http://127.0.0.1:${webPort}`, trace: 'retain-on-failure' },
  webServer: [
    {
      command: 'npm run start -w @codeclass/api',
      url: `http://127.0.0.1:${apiPort}/api/health/ready`,
      reuseExistingServer: false,
    },
    {
      command: 'npm run dev -w @codeclass/web',
      url: `http://127.0.0.1:${webPort}`,
      reuseExistingServer: false,
    },
  ],
});
