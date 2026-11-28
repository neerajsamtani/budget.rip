import { defineConfig, devices } from '@playwright/test'

// End-to-end tests drive the real client and API against the sandbox: a freshly seeded Postgres database
// and fake Venmo, Splitwise and Stripe clients. Tests share that database, so they run one at a time.
export default defineConfig({
  testDir: './e2e',
  // `npm run capture` runs only the throwaway *.capture.ts scripts that record a UI change for its PR
  testMatch: process.env.CAPTURE ? '**/*.capture.ts' : '**/*.spec.ts',
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: 'http://dev.localhost:5173',
    // Tracing runs its own 800px screencast, which a recording would share, shrinking the page inside the video
    trace: process.env.CAPTURE ? 'off' : 'retain-on-failure',
    screenshot: 'only-on-failure',
    // Space out actions so recordings are easy to follow
    launchOptions: process.env.CAPTURE ? { slowMo: 500 } : {},
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'bash ../scripts/sandbox.sh',
    url: 'http://dev.localhost:5173',
    // Never reuse a running server: it could be the real app pointed at real data
    reuseExistingServer: false,
    timeout: 180_000,
    stdout: 'pipe',
  },
})
