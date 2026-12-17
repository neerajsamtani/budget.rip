import { expect, test } from '@playwright/test'
import { logIn, spendingMonthOf } from './helpers'

test.use({ viewport: { width: 375, height: 667 }, isMobile: true, hasTouch: true })
test.beforeEach(async ({ page }) => logIn(page))

test('the Spending shortcut opens only the unfiled transactions in that period', async ({ page }) => {
  await page.goto('/inbox')
  const month = await spendingMonthOf(page.getByRole('button', { name: /^Blue Bottle Coffee/ }).first())
  await page.goto(month)
  const shortcut = page.getByRole('link', { name: /unfiled/ })
  await expect(shortcut).toBeVisible()
  const count = Number((await shortcut.innerText()).match(/\d+/)![0])
  const top = (await shortcut.boundingBox())!.y
  await page.getByRole('button', { name: 'Exclude rent' }).tap()
  await expect(page.getByRole('button', { name: /Rent excluded/ })).toBeVisible()
  expect((await shortcut.boundingBox())!.y).toBe(top)
  await shortcut.tap()
  await expect(page.getByRole('button', { name: /Clear dates/ })).toBeVisible()
  await expect(page.locator('main section[aria-label] ul > li')).toHaveCount(count)
  await page.getByRole('button', { name: /Clear dates/ }).tap()
  await expect(page).toHaveURL(/\/inbox$/)
})

test('reviewing details keeps the draft and opening a split reveals the people picker', async ({ page }) => {
  await page.goto('/inbox')
  await page.getByRole('button', { name: /^Blue Bottle Coffee/ }).first().tap()
  const sheet = page.getByRole('dialog', { name: 'Blue Bottle Coffee' })
  const name = sheet.getByRole('textbox', { name: 'Name' })
  await name.fill('Coffee with friends')
  await sheet.getByRole('button', { name: 'Groceries', exact: true }).tap()
  await sheet.getByRole('button', { name: 'Details' }).tap()
  await expect(page.getByText('Notes', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Filing' }).tap()
  await expect(name).toHaveValue('Coffee with friends')
  await expect(sheet.getByRole('button', { name: 'Groceries', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await sheet.getByRole('button', { name: 'Split on Splitwise' }).tap()
  await expect(sheet.getByRole('button', { name: 'Alex', exact: true })).toBeInViewport({ ratio: 1 })
})

test('returning from transaction details restores the search and position', async ({ page }) => {
  await page.goto('/accounts?view=transactions')
  const search = page.getByRole('searchbox', { name: 'Search' })
  const results = page.waitForResponse(response => response.url().includes('search=uber'))
  await search.fill('uber')
  await results
  const ride = page.getByRole('link', { name: /^Uber/ }).nth(10)
  await ride.scrollIntoViewIfNeeded()
  await expect(ride).toBeInViewport()
  await ride.tap()
  await page.getByRole('button', { name: 'Transactions', exact: true }).tap()
  await expect(search).toHaveValue('uber')
  await expect(ride).toBeInViewport()
})

test('filing a rule group keeps separate expenses and Undo restores every ride', async ({ page }) => {
  await page.goto('/inbox')
  const rides = page.locator('li').getByRole('button', { name: /^Uber\b/ })
  await expect(rides).toHaveCount(4)
  await page.getByRole('button', { name: /Uber rides.*Review 4 together/ }).tap()
  const review = page.getByRole('dialog', { name: /Uber rides/ })
  await expect(review.getByRole('listitem')).toHaveCount(4)
  const accepted = new Set<string>()
  page.on('response', response => {
    if (response.url().endsWith('/accept') && response.status() === 201) accepted.add(response.url())
  })
  await review.getByRole('button', { name: 'File 4 together' }).tap()
  await expect(page.getByRole('button', { name: 'Undo' })).toBeVisible()
  await expect(rides).toHaveCount(0)
  expect(accepted.size).toBe(4)
  await page.getByRole('button', { name: 'Undo' }).tap()
  await expect(rides).toHaveCount(4)
  await expect(page.getByRole('button', { name: /Uber rides.*Review 4 together/ })).toBeVisible()
})

test('filing advances without refetching the Inbox or covering the next form with Undo', async ({ page }) => {
  await page.goto('/inbox')
  const coffee = page.getByRole('button', { name: /^Blue Bottle Coffee/ })
  await expect(coffee.first()).toBeVisible()
  const count = await coffee.count()
  await coffee.first().tap()
  const file = page.getByRole('button', { name: /^File · / })
  await expect(file).toBeEnabled()
  const inboxReads: string[] = []
  page.on('request', request => {
    if (request.url().includes('only_line_items_to_review=true')) inboxReads.push(request.url())
  })
  await file.tap()
  const undo = page.getByRole('button', { name: 'Undo' })
  await expect(undo).toBeVisible()
  await expect(coffee).toHaveCount(count - 1)
  const fields = page.getByRole('dialog').locator('form > div').first()
  const area = (await fields.boundingBox())!
  expect(area.y + area.height).toBeLessThanOrEqual((await undo.boundingBox())!.y)
  expect(inboxReads).toEqual([])
  await undo.tap()
  await expect(coffee).toHaveCount(count)
})
