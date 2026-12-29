import { defineConfig, devices } from '@playwright/test';

// Runs against a production build, so run `npm run build` first (CI does).
const port = Number(process.env.E2E_PORT || 3200);

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  workers: 2,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    ...devices['Desktop Chrome'],
    baseURL: `http://localhost:${port}`,
    trace: 'retain-on-failure',
    // Unlike the server's timezone, so time-dependent hydration mismatches show up.
    timezoneId: 'Asia/Tokyo',
    // Animations would only slow the tests down; e2e/motion.spec.js turns them on.
    contextOptions: { reducedMotion: 'reduce' },
  },
  webServer: { command: `npm run start -- -p ${port}`, url: `http://localhost:${port}`, timeout: 120_000 },
});
