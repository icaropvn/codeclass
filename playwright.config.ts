import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: false,
  use: { baseURL: 'http://127.0.0.1:5173', trace: 'retain-on-failure' },
  webServer: [
    {
      command: 'npm run start -w @codeclass/api',
      url: 'http://127.0.0.1:3000/api/health/ready',
      reuseExistingServer: !process.env.CI,
    },
    {
      command: 'npm run dev -w @codeclass/web',
      url: 'http://127.0.0.1:5173',
      reuseExistingServer: !process.env.CI,
    },
  ],
});
