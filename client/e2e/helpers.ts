import { expect, Page } from '@playwright/test'

// Credentials come from server/sandbox/seed.py
export async function logIn(page: Page) {
  await page.goto('/login')
  await page.getByRole('textbox', { name: 'Email' }).fill('sandbox@budgit.local')
  await page.getByRole('textbox', { name: 'Password' }).fill('sandbox-password')
  await page.getByRole('button', { name: 'Log In' }).click()
  await expect(page.getByRole('heading', { name: 'Review Line Items' })).toBeVisible()
}

// Where capture scripts (e2e/*.capture.ts, run by `npm run capture`) save screenshots and recordings for a PR.
// scripts/pr-capture.sh points this at pr-media/before or pr-media/after.
export function mediaPath(file: string): string {
  return `${process.env.PR_MEDIA_DIR ?? 'pr-media'}/${file}`
}

// Records only `steps` as a WebM, so set up (log in, navigate) first. Capture mode delays each action (slowMo in
// playwright.config.ts) and the pauses around the steps let a viewer see the starting screen and the result.
export async function record(page: Page, file: string, steps: () => Promise<void>) {
  await page.screencast.start({ path: mediaPath(file), size: { width: 1280, height: 720 } })
  // Show the cursor but not the Playwright call behind each action
  await page.screencast.showActions({ style: { title: 'display: none' } })
  await page.waitForTimeout(1000)
  await steps()
  await page.waitForTimeout(2000)
  await page.screencast.stop()
}
