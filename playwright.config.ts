import { defineConfig, devices } from '@playwright/test';

/**
 * Playwright end-to-end + visual-regression configuration for Wild Frame.
 *
 * The game is a WebGL canvas app, so tests run headless Chromium with the
 * SwiftShader software renderer (no GPU required on CI). Screenshots are
 * compared against baselines committed under tests/e2e/screenshots; regenerate
 * them with `npx playwright test --update-snapshots` after an intentional
 * visual change.
 *
 * The webServer serves the production single-file build via `vite preview`,
 * matching what players actually receive (the dev server is a superset).
 */
export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: false, // one WebGL context at a time keeps screenshots deterministic
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  use: {
    baseURL: 'http://localhost:4173',
    viewport: { width: 1280, height: 720 },
    screenshot: 'only-on-failure',
    trace: 'on-first-retry',
    launchOptions: {
      args: [
        '--no-sandbox',
        '--disable-dev-shm-usage',
        '--use-gl=swiftshader',
        '--enable-unsafe-swiftshader',
        '--disable-gpu-sandbox',
      ],
    },
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: {
    command: 'npm run build && npm run preview',
    url: 'http://localhost:4173',
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
  },
});
