import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/frontend',
  outputDir: './playwright-report/frontend-results',
  fullyParallel: false,
  use: { baseURL: 'http://127.0.0.1:5183', trace: 'retain-on-failure' },
  webServer: {
    command: 'WEB_PORT=5183 npm run dev -w @codeclass/web',
    url: 'http://127.0.0.1:5183',
    reuseExistingServer: false,
  },
});
