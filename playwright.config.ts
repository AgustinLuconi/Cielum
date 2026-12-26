import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e',
  webServer: { command: 'npm run preview -- --port 4173 --strictPort', url: 'http://localhost:4173', reuseExistingServer: !process.env.CI },
  use: { baseURL: 'http://localhost:4173', locale: 'es-AR', timezoneId: 'America/Argentina/Mendoza', launchOptions: { executablePath: process.env.CHROME_PATH } },
});
