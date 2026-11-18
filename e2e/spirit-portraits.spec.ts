import { expect, test, type Page } from '@playwright/test'

const fixtures = [
  ['A', 'Review machine learning', 'study', 'open book'],
  ['B', 'Organize lecture notes', 'study-notes', 'spiral notebook'],
  ['C', 'Fold the laundry', 'home', 'folded quilt'],
  ['D', 'Make the bed', 'home-basket', 'laundry basket'],
  ['E', 'Reply to the project email', 'letters', 'wax-sealed letter'],
  ['F', 'Confirm the study group', 'letters-quill', 'feather quill'],
  ['G', 'Sort the project files', 'keepsakes-watch', 'pocket watch'],
  ['H', 'Back up the photos', 'keepsakes', 'keepsake box'],
] as const

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const anchor = (page: Page, id: string) => page.locator(`.spirit-anchor[data-task-id="${id}"]`)
const notes = (page: Page) => page.getByRole('complementary', { name: 'Spirit notes' })

test('each of the eight room portraits matches its costume and object in the field notes', async ({ page }) => {
  await page.goto('/?room=demo')
  await button(page, 'Eight tasks').click()
  for (const [id, title, glyph, detail] of fixtures) {
    const spirit = anchor(page, 'sample-' + id)
    const href = new RegExp('#' + glyph + '$')
    await expect(spirit.locator('.ghost-body use')).toHaveAttribute('href', href)
    await button(page, 'Select ' + title).click()
    await expect(notes(page).getByRole('heading')).toHaveText(title)
    await expect(notes(page).locator('.specimen use')).toHaveAttribute('href', href)
    await expect(notes(page)).toContainText(detail)
    await expect(spirit.getByRole('button')).toHaveAccessibleDescription(await notes(page).locator('p').innerText())
    const bellCount = (await spirit.getAttribute('data-slot')) === '1' ? 1 : 0
    await expect(spirit.locator('.spirit-bell')).toHaveCount(bellCount)
    await expect(notes(page).locator('.spirit-bell')).toHaveCount(bellCount)
  }
})

test('all eight costumes have their own still goodbye in a reduced-motion room', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/?room=demo')
  await button(page, 'Eight tasks').click()
  await expect(page.getByTestId('spirits-count')).toHaveText('8')
  for (const [id, title, glyph] of fixtures) {
    await button(page, 'Complete ' + title).click()
    const spirit = anchor(page, 'sample-' + id)
    const wave = spirit.locator('.ghost-wave')
    await expect(wave).toBeVisible()
    await expect(wave).toHaveCSS('animation-name', 'none')
    await expect(wave).toHaveCSS('opacity', '1')
    await expect(wave.locator('use')).toHaveAttribute('href', new RegExp('#' + (glyph === 'study' ? 'farewell' : glyph + '-farewell') + '$'))
    expect(await wave.locator('use').evaluate(node => (node as SVGUseElement).getBBox().width)).toBeGreaterThan(75)
    await button(page, 'Undo').click()
    await expect(spirit.locator('.ghost-wave')).toHaveCount(0)
  }
})

test('a returning pair with the same seed has distinct costumes and keeps them through a farewell', async ({ page }) => {
  const day = '2026-11-19'
  await page.clock.install({ time: new Date(day + 'T04:00:00Z') })
  await page.goto('/?room=personal')
  await button(page, 'Room backup').click()
  const tasks = ['Towels', 'Aprons'].map((title, i) => ({
    id: 'same-' + i, title, category: 'home', status: 'open', planDate: day,
    createdAt: i, updatedAt: i, closedAt: null, slot: i * 2, seed: 17,
  }))
  await page.locator('input[type=file]').setInputFiles({
    name: 'linen.json', mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ schemaVersion: 1, timeZone: 'Asia/Singapore', tasks })),
  })
  await button(page, 'Replace and restore').click()
  const left = anchor(page, 'same-0'), right = anchor(page, 'same-1')
  await expect(left.locator('.ghost-body use')).toHaveAttribute('href', /#home-basket$/)
  await expect(right.locator('.ghost-body use')).toHaveAttribute('href', /#home-basket$/)
  await expect(left.locator('.spirit-bell')).toHaveCount(0)
  await expect(right.locator('.spirit-bell')).toHaveCount(1)
  await page.reload()
  await button(page, 'Select Aprons').click()
  await expect(notes(page)).toContainText('brass bell')
  await button(page, 'Complete Aprons').click()
  await expect(right.locator('.ghost-wave use')).toHaveAttribute('href', /#home-basket-farewell$/)
  await expect(right.locator('.ghost-wave .spirit-bell')).toHaveCount(1)
  await expect(left.locator('.ghost-wave')).toHaveCount(0)
  await button(page, 'Undo').click()
  await expect(right.locator('.ghost-wave')).toHaveCount(0)
  await expect(right.locator('.ghost-body .spirit-bell')).toHaveCount(1)
})

test('the phone field notes and the still farewell share the window spirit’s quill and bell', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/?room=demo')
  await button(page, 'Eight tasks').click()
  await button(page, 'Select Confirm the study group').click()
  await expect(notes(page)).toBeVisible()
  await expect(notes(page)).toContainText('feather quill')
  await expect(notes(page)).toContainText('brass bell')
  const complete = button(page, 'Complete Confirm the study group')
  await complete.evaluate(el => el.scrollIntoView({ block: 'start' }))
  await complete.click()
  const row = page.locator('[data-farewell-entry="sample-F"]')
  await expect(row.locator('.ghost-wave')).toHaveCSS('animation-name', 'none')
  await expect(row.locator('.ghost-wave')).toHaveCSS('opacity', '1')
  await expect(row.locator('.ghost-wave use')).toHaveAttribute('href', /#letters-quill-farewell$/)
  await expect(row.locator('.ghost-wave .spirit-bell')).toHaveCount(1)
  await button(page, 'Undo').click()
  await expect(anchor(page, 'sample-F').locator('.ghost-body use')).toHaveAttribute('href', /#letters-quill$/)
})
