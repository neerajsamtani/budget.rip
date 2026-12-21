import { expect, test } from '@playwright/test'
import { reconnectChecking } from './reconnect'

test('a replacement is confirmed before subscription and keeps the account history', async ({ page }) => {
  await reconnectChecking(page)
  const inbox = page.getByRole('navigation', { name: 'Main' }).first().getByRole('link', { name: /^Inbox/ })
  await expect(inbox).toHaveText(/^Inbox\d+$/)
  const before = (await inbox.textContent())!
  await page.getByRole('combobox', { name: /Everyday Checking/ }).selectOption('fca_sandbox_checking')
  await page.getByRole('button', { name: 'Save accounts' }).click()
  await page.getByRole('button', { name: 'Subscribe to these accounts' }).click()
  const refresh = page.getByRole('button', { name: /Refresh Sandbox Bank Everyday Checking/ })
  await expect(refresh).toBeVisible()
  await expect(page.getByText(/Sandbox Checking/)).toHaveCount(0)
  for (let i = 0; i < 2; i++) {
    const synced = page.waitForResponse('**/api/refresh/account')
    await refresh.click()
    expect((await synced).ok()).toBe(true)
    await expect(refresh).toBeEnabled()
    await page.reload()
    await expect(inbox).toHaveText(before)
  }
})
