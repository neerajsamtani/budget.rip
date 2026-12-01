import { expect, Page, test } from '@playwright/test'
import { logIn } from './helpers'

// Data comes from server/sandbox/data.py

async function reviewCount(page: Page): Promise<number> {
  const text = await page.getByText(/^\d+ of \d+ to review$/).textContent()
  return Number(text?.split(' ')[0])
}

test.beforeEach(async ({ page }) => logIn(page))

test('a line item grouped into an event leaves the review list and appears on the events page', async ({ page }) => {
  const before = await reviewCount(page)
  const pizza = page.getByRole('row').filter({ has: page.getByRole('checkbox', { name: 'Select 🍕 pizza night' }) }).first()
  const itemDate = await pizza.getByText(/^[A-Z][a-z]{2} \d{1,2}, \d{4}$/).textContent()

  await pizza.getByRole('checkbox').click()
  await page.getByRole('button', { name: 'Create event (↵)' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('textbox', { name: 'Event Name' }).fill('Pizza with Priya')
  await dialog.getByRole('combobox', { name: 'Category' }).click()
  await page.getByRole('option', { name: 'Dining' }).click()
  await dialog.getByRole('button', { name: 'Create Event' }).click()

  await expect(page.getByText('Created Event')).toBeVisible()
  await expect(page.getByText(`${before - 1} of ${before - 1} to review`)).toBeVisible()

  // The events page shows one month at a time, so open the month the line item fell in
  const date = new Date(itemDate!)
  const month = date.toLocaleString('en-US', { month: 'long' })
  await page.goto(`/events?month=${month}&year=${date.getFullYear()}`)
  const row = page.getByRole('row').filter({ hasText: 'Pizza with Priya' })
  await expect(row.getByRole('cell', { name: 'Dining' })).toBeVisible()
  await expect(row.getByRole('cell', { name: '$18.50' })).toBeVisible()
})

test('stripe classifications suggest the merchant name and mapped category', async ({ page }) => {
  const suggestion = page.getByLabel("Suggested event for TRADER JOE'S #552").first()

  await expect(suggestion.getByText('Stripe: Groceries')).toBeVisible()
  await expect(suggestion.getByRole('textbox')).toHaveValue("Trader Joe's")
  await expect(suggestion.getByRole('combobox')).toHaveText('Groceries')
})

test('an event hint suggestion becomes an event in one click', async ({ page }) => {
  const before = await reviewCount(page)
  const suggestion = page.getByLabel('Suggested event for SPOTIFY USA')
  await expect(suggestion.getByText('Hint: Spotify subscription')).toBeVisible()
  await expect(suggestion.getByRole('textbox')).toHaveValue('Spotify')
  await expect(suggestion.getByRole('combobox')).toHaveText('Subscription')

  await suggestion.getByRole('button', { name: 'Create event from SPOTIFY USA' }).click()

  await expect(page.getByText(`${before - 1} of ${before - 1} to review`)).toBeVisible()
  await expect(page.getByRole('checkbox', { name: 'Select SPOTIFY USA' })).toHaveCount(0)
})

test('refreshing data pulls from every fake provider without duplicating line items', async ({ page }) => {
  const before = await reviewCount(page)

  await page.getByRole('button', { name: 'Refresh Data' }).click()

  await expect(page.getByText('Refreshed data')).toBeVisible()
  await expect(page.getByText(`${before} of ${before} to review`)).toBeVisible()
})

test('connected accounts list the fake providers and bank balances', async ({ page }) => {
  await page.getByRole('link', { name: 'Connected Accounts' }).click()

  const checking = page.getByRole('row').filter({ hasText: 'Sandbox Bank Sandbox Checking 1111' })
  await expect(checking.getByRole('cell', { name: '$4,823.15' })).toBeVisible()
  await expect(page.getByRole('cell', { name: 'Venmo - sandbox-user', exact: true })).toBeVisible()
  await expect(page.getByRole('cell', { name: 'Splitwise - Neeraj Sandbox', exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Net Worth: $4,181.05' })).toBeVisible()
})

test('linking banks subscribes the accounts Stripe accepts and names the ones it rejects', async ({ page }) => {
  // Stripe's real window can't run offline, so stand in for Stripe.js: its loader uses an existing window.Stripe,
  // and the user "picks" a sandbox account plus one the fake Stripe API doesn't know, which fails to subscribe
  await page.addInitScript(() => {
    const account = (id: string, institution_name: string, display_name: string) => ({ id, institution_name, display_name })
    const stripe = {
      elements: () => ({ update() {}, getElement: () => null }),
      createToken() {}, createPaymentMethod() {}, confirmCardPayment() {},
      collectFinancialConnectionsAccounts: async ({ clientSecret }: { clientSecret: string }) => ({
        financialConnectionsSession: {
          accounts: clientSecret === 'fcsess_sandbox_secret'
            ? [account('fca_sandbox_checking', 'Sandbox Bank', 'Sandbox Checking'), account('fca_closed', 'Closed Bank', 'Old Savings')]
            : [],
        },
      }),
    }
    Object.assign(window, { Stripe: () => stripe })
  })
  await page.goto('/connected_accounts')

  await page.getByRole('button', { name: 'Connect A New Account' }).click()
  await page.getByRole('button', { name: 'Connect your bank' }).click()

  await expect(page.getByText('Transactions will sync for Sandbox Bank Sandbox Checking')).toBeVisible()
  await expect(page.getByText('Could not subscribe to Closed Bank Old Savings. Connect it again to retry.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Connect A New Account' })).toBeVisible()
})
