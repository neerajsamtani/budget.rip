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
