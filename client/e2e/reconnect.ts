import { expect, Page } from '@playwright/test'
import { logIn } from './helpers'

// Stand in for only Stripe's hosted window. The account lookup and save use the sandbox API.
export async function reconnectChecking(page: Page) {
  await page.route('**/api/create-fc-session', route => route.fulfill({
    json: { data: { client_secret: 'sandbox_session' } },
  }))
  await page.addInitScript(() => {
    Object.assign(window, { Stripe: () => ({
      elements: () => ({}), createToken() {}, createPaymentMethod() {}, confirmCardPayment() {},
      collectFinancialConnectionsAccounts: async () => ({
        financialConnectionsSession: { accounts: [{
          id: 'fca_sandbox_replacement', institution_name: 'Sandbox Bank', display_name: 'Everyday Checking',
          last4: '1111', status: 'active', category: 'cash', subcategory: 'checking',
        }] },
      }),
    }) })
  })
  await logIn(page)
  await page.goto('/accounts')
  await page.getByRole('button', { name: 'Connect A New Account' }).click()
  await page.getByRole('button', { name: 'Connect your bank' }).click()
  await expect(page.getByRole('button', { name: 'Save accounts' })).toBeDisabled()
}
