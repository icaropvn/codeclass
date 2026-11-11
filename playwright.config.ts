import { defineConfig } from '@playwright/test';

const apiPort = Number(process.env.API_PORT || '3000');
const webPort = Number(process.env.WEB_PORT || '5173');
const useEdge = process.env.E2E_BROWSER === 'edge';

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: false,
  ...(useEdge ? { workers: 1 } : {}),
  use: {
    baseURL: `http://127.0.0.1:${webPort}`,
    trace: 'retain-on-failure',
    ...(useEdge
      ? {
          browserName: 'chromium',
          channel: 'msedge',
          ...(process.env.E2E_EDGE_EXECUTABLE_PATH
            ? {
                launchOptions: {
                  executablePath: process.env.E2E_EDGE_EXECUTABLE_PATH,
                },
              }
            : {}),
        }
      : {}),
  },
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
