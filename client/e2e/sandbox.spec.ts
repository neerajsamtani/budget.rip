import { expect, Page, test } from '@playwright/test'
import { logIn, spendingMonthOf } from './helpers'

// Data comes from server/sandbox/data.py

// How many transactions the navigation says are left in the Inbox, once they've loaded
async function inboxCount(page: Page): Promise<number> {
  const link = page.getByRole('navigation', { name: 'Main' }).first().getByRole('link', { name: /^Inbox/ })
  await expect(link).toHaveText(/^Inbox\d+$/)
  return Number((await link.textContent())?.replace('Inbox', ''))
}

test.beforeEach(async ({ page }) => {
  await logIn(page)
  await page.goto('/inbox')
  await expect(page.getByRole('heading', { name: 'Inbox' })).toBeVisible()
})

test('a filed transaction leaves the inbox and shows up under its category on Spending', async ({ page }) => {
  const before = await inboxCount(page)
  await page.getByRole('button', { name: /^🍕 pizza night/ }).first().click()
  const itemDate = await page.getByText(/^[A-Z][a-z]{2} \d{1,2}, \d{4} · Venmo/).textContent()

  await page.getByRole('textbox', { name: 'Name' }).fill('Pizza with Priya')
  await page.getByRole('button', { name: 'Dining', exact: true }).click()
  await page.getByRole('button', { name: 'File · $18.50' }).click()

  await expect(page.getByText('Pizza with Priya · Dining')).toBeVisible()
  await expect.poll(() => inboxCount(page)).toBe(before - 1)

  const date = new Date(itemDate!.split(' · ')[0])
  await page.goto(`/?month=${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`)
  await page.getByRole('button', { name: /^Dining/ }).click()
  await expect(page.getByRole('link', { name: /^Pizza with Priya/ })).toContainText('$18.50')
})

test('stripe classifications suggest the merchant name and mapped category', async ({ page }) => {
  await page.getByRole('button', { name: /^Trader Joe's/ }).first().click()

  await expect(page.getByRole('textbox', { name: 'Name' })).toHaveValue("Trader Joe's")
  await expect(page.getByRole('button', { name: 'Groceries', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByText('Suggested by Stripe: Groceries')).toBeVisible()
})

test('an event hint suggestion files in one click', async ({ page }) => {
  const before = await inboxCount(page)
  await page.getByRole('button', { name: /^Spotify/ }).first().click()
  await expect(page.getByText('Suggested by Hint: Spotify subscription')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Subscription', exact: true })).toHaveAttribute('aria-pressed', 'true')

  await page.getByRole('button', { name: 'File · $11.99' }).click()

  await expect.poll(() => inboxCount(page)).toBe(before - 1)
})

test('"always file" saves a rule for the merchant', async ({ page }) => {
  await page.getByRole('button', { name: /^Trader Joe's/ }).first().click()
  await page.getByRole('textbox', { name: 'Name' }).fill('Weekly groceries')
  await page.getByRole('checkbox', { name: /Always file Trader Joe's/ }).click()
  await page.getByRole('button', { name: /^File · / }).click()
  await expect(page.getByText('Weekly groceries · Groceries · rule saved')).toBeVisible()

  await page.goto('/settings')
  await page.getByRole('tab', { name: 'Rules' }).click()
  const rule = page.getByRole('row').filter({ hasText: `responsible_party == "Trader Joe's"` })
  await expect(rule).toContainText('Weekly groceries (Groceries)')
})

test('syncing pulls from every fake provider without duplicating transactions', async ({ page }) => {
  const before = await inboxCount(page)

  await page.getByRole('button', { name: 'Sync accounts' }).first().click()

  await expect(page.getByText('Everything is up to date')).toBeVisible()
  expect(await inboxCount(page)).toBe(before)
})

test('connected accounts list the fake providers and bank balances', async ({ page }) => {
  await page.goto('/accounts')

  const checking = page.getByRole('row').filter({ hasText: 'Sandbox Bank Sandbox Checking 1111' })
  await expect(checking.getByRole('cell', { name: '$4,823.15' })).toBeVisible()
  await expect(page.getByRole('cell', { name: 'Venmo - sandbox-user', exact: true })).toBeVisible()
  await expect(page.getByRole('cell', { name: 'Splitwise - Neeraj Sandbox', exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Net Worth: $16,181.05' })).toBeVisible()
  const history = page.getByRole('region', { name: 'Net worth history' })
  await expect(history.getByRole('radio', { name: '6M' })).toBeChecked()
  await expect(history.locator('.recharts-line-curve')).toBeVisible()
  await expect(history.getByText(/Last complete day/)).toContainText('$16,181.05')
  await history.getByRole('radio', { name: '1Y' }).click()
  await expect(history.getByText(/183 of .* days with balances for 3 active Stripe accounts/)).toBeVisible()
  await expect(history.getByText(/carried forward for 7 days/)).toBeVisible()
  await history.getByRole('radio', { name: 'Custom' }).click()
  const today = await history.getByLabel('End date').inputValue()
  const daysAgo = (days: number) => new Date(Date.parse(today) - days * 86400000).toISOString().slice(0, 10)
  await history.getByLabel('Start date').fill(daysAgo(48))
  await history.getByLabel('End date').fill(daysAgo(42))
  await history.getByRole('button', { name: 'Apply' }).click()
  await expect(history.getByText(/0 of 7 days.*carried forward for 7 days/)).toBeVisible()
  await expect(history.locator('.recharts-line-dot')).toHaveCount(7)
  await history.getByLabel('Start date').fill(today)
  await history.getByLabel('End date').fill('2020-01-01')
  await expect(history.getByRole('button', { name: 'Apply' })).toBeDisabled()
  await history.getByLabel('End date').fill(today)
  await history.getByRole('button', { name: 'Apply' }).click()
  await expect(history.getByText('1 of 1 day with balances for 3 active Stripe accounts.')).toBeVisible()
  await expect(history.locator('.recharts-line-dot')).toBeVisible()
})

test('filing a dinner with the friend\'s payback records one expense at the shared cost', async ({ page }) => {
  await page.goto('/inbox')
  const inboxLink = page.getByRole('navigation', { name: 'Main' }).first().getByRole('link', { name: /^Inbox/ })
  const before = await inboxCount(page)

  const nopa = page.getByRole('button', { name: /^Nopa/ }).first()
  const spending = await spendingMonthOf(nopa)
  await nopa.click()
  await page.getByRole('list', { name: 'Suggested links' }).getByRole('listitem').filter({ hasText: 'Alex paid you back half of this' })
    .getByRole('button', { name: 'Link' }).click()
  const linked = page.getByRole('list', { name: 'Linked transactions' })
  await linked.getByRole('checkbox').last().check()
  await page.getByRole('button', { name: 'File · $64.50' }).click()

  await expect(page.getByText('Nopa · Dining')).toBeVisible()
  await expect(inboxLink).toHaveText(`Inbox${before - 2}`)
  await page.goto(spending)
  await page.getByRole('button', { name: /^Dining/ }).click()
  const expense = page.getByRole('link', { name: /^Nopa/ })
  await expect(expense).toContainText('$64.50')
  await expense.click()
  await expect(page.getByRole('table').getByText('Excluded from total')).toBeVisible()
  await page.getByRole('button', { name: 'Edit', exact: true }).click()
  await page.getByRole('checkbox', { checked: true }).uncheck()
  await page.getByRole('button', { name: 'Save Changes' }).click()
  await expect(page.getByRole('button', { name: 'Save Changes' })).toHaveCount(0)
  await expect(page.getByText('Excluded from total')).toHaveCount(0)
  await page.goto(spending)
  await page.getByRole('button', { name: /^Dining/ }).click()
  await expect(expense).toContainText('$32.25')
})

test('splitting a charge on Splitwise files it at your share in one step', async ({ page }) => {
  await page.goto('/inbox')
  const nopa = page.getByRole('button', { name: /^Nopa/ }).first()
  const spending = await spendingMonthOf(nopa)
  await nopa.click()

  await page.getByRole('button', { name: 'Split on Splitwise' }).click()
  await page.getByRole('button', { name: 'Alex', exact: true }).click()
  await page.getByRole('button', { name: 'Jordan', exact: true }).click()
  await expect(page.getByText('Split 3 ways: $21.50 each, so they owe you $43.00.')).toBeVisible()
  // Alex also has a Venmo payback in the sandbox, which the panel points out
  await expect(page.getByRole('status')).toContainText('Alex already paid you back')
  await page.getByRole('button', { name: 'Add to Splitwise & file · $21.50' }).click()

  await expect(page.getByText('Nopa · Dining')).toBeVisible()

  await page.goto(spending)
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
  await page.getByRole('button', { name: 'Add to Splitwise & file · $20.00' }).click()

  await expect(page.getByText(/· Groceries$/)).toBeVisible()
})

test('the year view totals the year and draws its charts', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('radio', { name: 'Year' }).click()

  await expect(page.getByText(`Filed spending in ${new Date().getFullYear()} so far`)).toBeVisible()
  await expect(page.getByRole('region', { name: 'Month by month' }).locator('.recharts-surface')).toBeVisible()
  await expect(page.getByRole('region', { name: 'Year over year' }).locator('.recharts-surface')).toBeVisible()
})

test('the ledger lists filed and unfiled transactions, and old links land on the new pages', async ({ page }) => {
  await page.goto('/line_items')

  await expect(page).toHaveURL(/\/accounts\?view=transactions$/)
  // The sandbox has more transactions than one page holds
  const transactions = page.locator('main a[href^="/line_items/"]')
  await expect(transactions).toHaveCount(100)
  await page.getByRole('button', { name: 'Show more' }).click()
  await expect.poll(() => transactions.count()).toBeGreaterThan(100)

  // The server searches every transaction, not just the pages loaded
  await page.getByRole('searchbox', { name: 'Search' }).fill('pizza')
  await expect(transactions.filter({ hasNotText: 'pizza night' })).toHaveCount(0)
  // Older pizza nights are filed by the seed; recent ones wait in the Inbox
  const pizzas = page.getByRole('link', { name: /pizza night/ })
  await expect(pizzas.filter({ hasText: 'Unfiled' }).first()).toBeVisible()
  await expect(pizzas.filter({ hasNotText: 'Unfiled' }).first()).toBeVisible()

  await page.goto('/review')
  await expect(page).toHaveURL(/\/inbox$/)
})

test('Fidelity imports enrich a posted trade without changing portfolio cash flows', async ({ page }) => {
  await page.goto('/accounts?view=investments')
  await expect(page.getByText('Activity · 4')).toBeVisible()
  const holdings = page.getByRole('region', { name: 'Holdings' })
  await expect(holdings.getByText(/shares · Estimated/)).toBeVisible()
  await expect(holdings.getByText('Unexplained difference')).toBeVisible()
  await expect(page.getByText('Estimated gain / loss')).toBeVisible()
  await page.getByText(/^Import Fidelity history/).click()
  const end = await page.getByLabel('Closing date').inputValue()
  const tradeDate = new Date(Date.parse(end) - 59 * 86400000).toLocaleDateString('en-US', { timeZone: 'UTC' })
  const csv = 'Run Date,Account Number,Action,Symbol,Quantity,Price ($),Amount ($)\n' +
    `${tradeDate},X3333,YOU BOUGHT INDEX FUND (VOO),VOO,2,500,-1000\n`
  await page.getByLabel('Fidelity history CSV').setInputFiles({ name: 'history.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) })
  await expect(page.getByRole('row').filter({ hasText: 'Buy' })).toContainText('Both')
  await expect(page.getByText('Activity · 4')).toBeVisible()
  await expect(holdings.getByText('2 shares · Imported')).toBeVisible()
  await expect(page.getByRole('checkbox')).toHaveCount(0)
  await expect(page.getByText('Estimated gain / loss')).toBeVisible()
  await expect(page.getByText('$472.50')).toBeVisible()
  page.once('dialog', dialog => dialog.accept())
  await page.getByRole('button', { name: 'Remove imports' }).click()
  await expect(page.getByText(/0 saved rows/)).toBeVisible()
  await expect(holdings.getByText(/shares · Estimated/)).toBeVisible()
})
