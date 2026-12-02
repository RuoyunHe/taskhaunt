import {expect, test, type Page} from '@playwright/test'

const button = (page:Page, name:string) => page.getByRole('button', {name, exact:true})
const QUIET = 'The last spirit has found its peace. Your room is quiet for today.'
const ORDINARY = 'Add a task to give a spirit a home.'
const WAITING = 'One spirit is still in the room, waiting for a task in Upcoming.'
const singaporeDay = (offset:number) => new Intl.DateTimeFormat('en-CA', {timeZone:'Asia/Singapore', year:'numeric', month:'2-digit', day:'2-digit'})
  .format(Date.now() + offset * 86_400_000)

// Where the row sits on screen and how far the list is scrolled. Page scrollY is not compared:
// the spirit notes card above can change height, and the browser's scroll anchoring then
// adjusts scrollY to keep the ledger still.
async function rowPosition(row:ReturnType<Page['locator']>) {
  return row.evaluate(node => ({list:node.closest('.entry-list')!.scrollTop, top:Math.round(node.getBoundingClientRect().top)}))
}

test('tapping the last task title on a phone reveals its whole focus button', async({page})=>{
  await page.setViewportSize({width:360, height:640})
  await page.goto('/?room=demo')
  await button(page,'Eight tasks').click()
  await expect(page.getByTestId('spirits-count')).toHaveText('8')
  const list = page.locator('.ledger .entry-list')
  await list.evaluate(node => { node.scrollTop = node.scrollHeight; node.scrollIntoView({block:'end'}) })
  const last = page.locator('.ledger [data-entry]').last()
  await last.getByRole('button', {name:/^Select /}).click()
  const focus = last.getByRole('button', {name:'Focus for 5 min', exact:true})
  await expect(focus).toBeAttached()
  // Measured once, before Playwright or the user scrolls toward the button.
  const placement = await focus.evaluate(node => {
    const button = node.getBoundingClientRect(), visible = node.closest('.entry-list')!.getBoundingClientRect()
    return {inList:button.top >= visible.top - 0.5 && button.bottom <= visible.bottom + 0.5,
      onScreen:button.top >= 0 && button.bottom <= innerHeight, height:button.height}
  })
  expect(placement).toEqual({inList:true, onScreen:true, height:44})

  // Expanding a row that already fits, then collapsing it, moves neither the list nor the row on screen.
  await list.evaluate(node => { node.scrollTop = 0 })
  const firstRow = page.locator('.ledger [data-entry]').first()
  const first = firstRow.getByRole('button', {name:/^Select /})
  await first.scrollIntoViewIfNeeded()
  const before = await rowPosition(firstRow)
  await first.click()
  await expect(first).toHaveAttribute('aria-pressed', 'true')
  expect(await rowPosition(firstRow)).toEqual(before)
  await first.click()
  await expect(first).toHaveAttribute('aria-pressed', 'false')
  expect(await rowPosition(firstRow)).toEqual(before)
})

test('the quiet ending follows the action that emptied Current, including after a refresh', async({page})=>{
  const tomorrow = singaporeDay(1)
  await page.goto('/?room=personal')
  async function add(title:string, planDate?:string) {
    await button(page,'Add a task').click()
    await page.getByLabel('Task name').fill(title)
    if (planDate) await page.getByLabel('Planned date').fill(planDate)
    await button(page,'Save task').click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
  }
  const select = async (title:string) => {
    const row = button(page,'Select '+title)
    if (await row.getAttribute('aria-pressed') !== 'true') await row.click()
  }
  await add('Draft the report')
  await add('Return library books')
  await button(page,'Complete Draft the report').click()
  await expect(page.getByTestId('spirits-count')).toHaveText('1')

  // Moving the remaining task to tomorrow empties Current, but its spirit stays, so the room is not quiet.
  await select('Return library books')
  await button(page,'Tomorrow').click()
  await expect(page.locator('.toast')).toContainText('Its spirit keeps its seat')
  await expect(page.getByTestId('spirits-count')).toHaveText('1')
  await expect(page.getByText(WAITING)).toBeVisible()
  await page.waitForTimeout(1700)
  await expect(page.getByText(QUIET)).toHaveCount(0)
  await expect(page.getByText(ORDINARY)).toHaveCount(0)
  await page.reload()
  await expect(page.getByText(WAITING)).toBeVisible()
  await expect(page.getByText(QUIET)).toHaveCount(0)

  // Cancelling it from Upcoming empties the room without completing anything, so the ordinary invitation shows.
  await page.getByRole('button',{name:/^Upcoming/}).click()
  await select('Return library books')
  await button(page,'Cancel task').click()
  await expect(page.getByTestId('spirits-count')).toHaveText('0')
  await page.getByRole('button',{name:/^Current/}).click()
  await expect(page.getByText(ORDINARY)).toBeVisible()
  await page.waitForTimeout(1700)
  await expect(page.getByText(ORDINARY)).toBeVisible()
  await expect(page.getByText(QUIET)).toHaveCount(0)
  await page.reload()
  await expect(page.getByText(ORDINARY)).toBeVisible()
  await expect(page.getByText(QUIET)).toHaveCount(0)

  // Completing the last current task waits for its farewell, with tomorrow's task still planned.
  await add('Plan the essay', tomorrow)
  await add('Water the plants')
  await button(page,'Complete Water the plants').click()
  await expect(page.getByTestId('spirits-count')).toHaveText('0')
  await expect(page.getByText(QUIET)).toBeHidden()
  await expect(page.getByText(QUIET)).toBeVisible()
  await expect(page.locator('.ledger-tabs')).toContainText(/Upcoming\s*1/)
  await page.reload()
  await expect(page.getByText(QUIET)).toBeVisible()
  await expect(page.getByText(ORDINARY)).toHaveCount(0)
})
