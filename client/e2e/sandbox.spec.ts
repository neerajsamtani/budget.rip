import { expect, Page, test } from '@playwright/test'
import { logIn } from './helpers'

// Data comes from server/sandbox/data.py

async function reviewCount(page: Page): Promise<number> {
  // The count reads "0 of 0" until the list has loaded
  await expect(page.getByRole('checkbox').first()).toBeVisible()
  const text = await page.getByText(/^\d+ of \d+ to review$/).textContent()
  return Number(text?.split(' ')[0])
}

test.beforeEach(async ({ page }) => {
  await logIn(page)
  await page.goto('/review')
})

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
  const suggestion = page.getByRole('group', { name: "Suggested event for TRADER JOE'S #552" }).first()

  await expect(suggestion).toContainText("Trader Joe'sGroceries")
  await expect(suggestion.getByText('Suggested · Stripe: Groceries')).toBeVisible()
})

test('an event hint suggestion becomes an event in one click', async ({ page }) => {
  const before = await reviewCount(page)
  const suggestion = page.getByRole('group', { name: 'Suggested event for SPOTIFY USA' })
  await expect(suggestion.getByText('Suggested · Hint: Spotify subscription')).toBeVisible()
  await expect(suggestion).toContainText('SpotifySubscription')

  await suggestion.getByRole('button', { name: 'Accept suggestion for SPOTIFY USA' }).click()

  await expect(page.getByText(`${before - 1} of ${before - 1} to review`)).toBeVisible()
  await expect(page.getByRole('checkbox', { name: 'Select SPOTIFY USA' })).toHaveCount(0)
})

test('correcting a bank suggestion offers a rule that is saved as an event hint', async ({ page }) => {
  await page.getByRole('button', { name: "Edit suggestion for TRADER JOE'S #552" }).first().click()
  const editor = page.getByRole('dialog', { name: "Edit suggested event for TRADER JOE'S #552" })
  await editor.getByRole('textbox', { name: 'Event name' }).fill('Weekly groceries')
  await editor.getByRole('button', { name: 'Create event' }).click()

  await expect(page.getByText("Weekly groceries in Groceries. Always file Trader Joe's this way?")).toBeVisible()
  await page.getByRole('button', { name: 'Create rule' }).click()
  await expect(page.getByText('Rule created')).toBeVisible()

  // The toast covers the navigation links, so go straight to the page
  await page.goto('/settings')
  await page.getByRole('tab', { name: 'Event Hints' }).click()
  const rule = page.getByRole('row').filter({ hasText: `responsible_party == "Trader Joe's"` })
  await expect(rule).toContainText('Weekly groceries (Groceries)')
})

test('refreshing data pulls from every fake provider without duplicating line items', async ({ page }) => {
  const before = await reviewCount(page)

  await page.getByRole('button', { name: 'Sync accounts' }).first().click()

  await expect(page.getByText('Everything is up to date')).toBeVisible()
  await expect(page.getByText(`${before} of ${before} to review`)).toBeVisible()
})

test('connected accounts list the fake providers and bank balances', async ({ page }) => {
  await page.goto('/accounts')

  const checking = page.getByRole('row').filter({ hasText: 'Sandbox Bank Sandbox Checking 1111' })
  await expect(checking.getByRole('cell', { name: '$4,823.15' })).toBeVisible()
  await expect(page.getByRole('cell', { name: 'Venmo - sandbox-user', exact: true })).toBeVisible()
  await expect(page.getByRole('cell', { name: 'Splitwise - Neeraj Sandbox', exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Net Worth: $4,181.05' })).toBeVisible()
})

test('filing a dinner with the friend\'s payback records one expense at the shared cost', async ({ page }) => {
  await page.goto('/inbox')
  const inboxLink = page.getByRole('navigation', { name: 'Main' }).first().getByRole('link', { name: /^Inbox/ })
  const before = Number((await inboxLink.textContent())?.replace('Inbox', ''))

  await page.getByRole('button', { name: /^Nopa/ }).first().click()
  await page.getByRole('list', { name: 'Suggested links' }).getByRole('listitem').filter({ hasText: 'Alex paid you back half of this' })
    .getByRole('button', { name: 'Link' }).click()
  await page.getByRole('button', { name: 'File · $32.25' }).click()

  await expect(page.getByText('Nopa · Dining')).toBeVisible()
  await expect(inboxLink).toHaveText(`Inbox${before - 2}`)
  await page.goto('/')
  await page.getByRole('button', { name: /^Dining/ }).click()
  await expect(page.getByRole('link', { name: /^Nopa/ })).toContainText('$32.25')
})

test('splitting a charge on Splitwise links the new expense so only your share is filed', async ({ page }) => {
  await page.goto('/inbox')
  await page.getByRole('button', { name: /^Nopa/ }).first().click()

  await page.getByRole('button', { name: 'Split on Splitwise' }).click()
  await page.getByRole('button', { name: 'Alex', exact: true }).click()
  await page.getByRole('button', { name: 'Jordan', exact: true }).click()
  await expect(page.getByText('Split 3 ways: $21.50 each, so they owe you $43.00.')).toBeVisible()
  await page.getByRole('button', { name: 'Add to Splitwise' }).click()

  await expect(page.getByRole('list', { name: 'Linked transactions' })).toContainText('Splitwise')
  await page.getByRole('button', { name: 'File · $21.50' }).click()
  await expect(page.getByText('Nopa · Dining')).toBeVisible()

  await page.goto('/')
  await page.getByRole('button', { name: /^Dining/ }).click()
  await expect(page.getByRole('link', { name: /^Nopa/ }).filter({ hasText: '$21.50' })).toBeVisible()
})

test('a custom Splitwise split files whatever share you keep', async ({ page }) => {
  await page.goto('/inbox')
  await page.getByRole('button', { name: /^Trader Joe's/ }).first().click()
  const charge = Number((await page.getByRole('button', { name: /^File · / }).textContent())?.replace(/[^\d.]/g, ''))

  await page.getByRole('button', { name: 'Split on Splitwise' }).click()
  await page.getByRole('button', { name: 'Priya', exact: true }).click()
  await page.getByRole('radio', { name: 'Custom amounts' }).click()
  await page.getByRole('textbox', { name: 'Your share' }).fill('20.00')
  await page.getByRole('textbox', { name: 'Priya' }).fill((charge - 20).toFixed(2))
  await expect(page.getByText('Adds up to the amount')).toBeVisible()
  await page.getByRole('button', { name: 'Add to Splitwise' }).click()

  await expect(page.getByRole('button', { name: 'File · $20.00' })).toBeVisible()
})
