import { expect, Locator, Page } from '@playwright/test'

// Credentials come from server/sandbox/seed.py
export async function logIn(page: Page) {
  await page.goto('/login')
  await page.getByRole('textbox', { name: 'Email' }).fill('sandbox@budgit.local')
  await page.getByRole('textbox', { name: 'Password' }).fill('sandbox-password')
  await page.getByRole('button', { name: 'Log In' }).click()
  await expect(page.getByRole('heading', { name: 'Spending' })).toBeVisible()
}

// The Spending page for the month of an Inbox transaction, so a journey that files it can find the expense whatever
// today's date. The Inbox groups by day without a year (e.g. "Sun, Nov 29"), and its transactions are from the past year.
export async function spendingMonthOf(transaction: Locator): Promise<string> {
  const day = await transaction.locator('xpath=ancestor::section[1]').getAttribute('aria-label')
  const [monthName, dayOfMonth] = day!.split(', ')[1].split(' ')
  const month = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'].indexOf(monthName)
  const now = new Date()
  const date = new Date(Date.UTC(now.getUTCFullYear(), month, Number(dayOfMonth)))
  if (date > now) date.setUTCFullYear(date.getUTCFullYear() - 1)
  return `/?month=${date.toISOString().slice(0, 7)}`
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
