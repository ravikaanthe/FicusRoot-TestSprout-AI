import { defineConfig, devices } from '@playwright/test';
import fs from 'node:fs';

// Local settings come from .env (never commit it, copy .env.example instead).
if (fs.existsSync('.env') && typeof process.loadEnvFile === 'function') process.loadEnvFile('.env');

/** Where each environment lives. Choose one with TEST_ENV (default: dev), or override with BASE_URL. */
const ENVIRONMENTS: Record<string, string> = {
  dev: 'http://localhost:5179',
};
const env = process.env.TEST_ENV ?? 'dev';
const baseURL = process.env.BASE_URL ?? ENVIRONMENTS[env];
if (!baseURL) throw new Error(`Unknown TEST_ENV "${env}". Use one of: ${Object.keys(ENVIRONMENTS).join(', ')}`);

// Locally we use the browser already installed on this machine (no big download): Microsoft Edge by default,
// or PLAYWRIGHT_CHANNEL from .env ("chrome", or empty for Playwright's own Chromium).
// In CI, Playwright's own Chromium is used: run "npx playwright install --with-deps chromium" there.
const channel = process.env.CI ? undefined : process.env.PLAYWRIGHT_CHANNEL === undefined ? 'msedge' : process.env.PLAYWRIGHT_CHANNEL || undefined;

export default defineConfig({
  testDir: './tests',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 2 : undefined,
  reporter: [['list'], ['html', { open: 'never' }], ['json', { outputFile: 'test-results/results.json' }]],
  use: {
    baseURL,
    // Traces include a screenshot of every step, which is enough to debug failures.
    // (Video is off because it needs an extra download, ffmpeg. Turn it on with: video: 'retain-on-failure')
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'], channel } },
  ],
  // In CI nothing else serves the demo shop, so Playwright starts it (the demo-app folder sits next to this one).
  // Locally you start it yourself ("npm run demo" in the toolkit), so this stays off.
  webServer:
    process.env.CI && baseURL === ENVIRONMENTS.dev
      ? { command: 'node ../demo-app/server.mjs', url: baseURL, reuseExistingServer: false, timeout: 60_000 }
      : undefined,
});
