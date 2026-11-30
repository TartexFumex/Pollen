import { defineConfig, devices } from '@playwright/test';

const base = '/Pollen/';
const port = 4173;

export default defineConfig({
  testDir: 'e2e',
  timeout: 30_000,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: `http://localhost:${port}${base}`,
    // French browser by default; e2e/english.spec.ts switches to English.
    locale: 'fr-FR',
    // The service worker must not hide the mocked responses.
    serviceWorkers: 'block',
  },
  projects: [
    { name: 'mobile', use: { ...devices['Pixel 7'] } },
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
  ],
  webServer: {
    // In CI, the app is already built by the previous step.
    command: process.env.CI ? `npx vite preview --port ${port} --strictPort` : `npx vite build && npx vite preview --port ${port} --strictPort`,
    url: `http://localhost:${port}${base}`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
