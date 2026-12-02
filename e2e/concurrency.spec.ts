import {expect, test, type BrowserContext, type Page} from '@playwright/test'

const name = 'Review the draft'
const button = (page:Page, label:string) => page.getByRole('button',{name:label,exact:true})

async function openTwoRooms(page:Page, context:BrowserContext) {
  await page.goto('/?room=personal')
  await button(page,'Add a task').click()
  await page.getByLabel('Task name').fill(name)
  await button(page,'Save task').click()
  await expect(page.getByTestId('spirits-count')).toHaveText('1')
  const other = await context.newPage()
  await other.goto('/?room=personal')
  await expect(other.getByTestId('spirits-count')).toHaveText('1')
  return other
}
async function beginEdit(page:Page) {
  const select = button(page,'Select '+name)
  if (await select.getAttribute('aria-pressed') !== 'true') await select.click()
  await button(page,'Edit').click()
  await expect(page.getByRole('dialog')).toBeVisible()
}

test('two tabs retain independent edits to the same personal task',async({page,context}) => {
  const other = await openTwoRooms(page,context)
  await beginEdit(page)
  await beginEdit(other)
  await other.getByLabel('Task name').fill('Renamed in the other tab')
  await button(other,'Save task').click()
  await expect(other.getByRole('dialog')).toHaveCount(0)
  await page.getByLabel('Planned date').fill('2099-11-25')
  await button(page,'Save task').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.reload()
  // Both edits survive. The task moves to Upcoming, and its spirit stays because it had already arrived.
  await expect(page.getByTestId('spirits-count')).toHaveText('1')
  await page.getByRole('button',{name:/^Upcoming/}).click()
  await expect(button(page,'Select Renamed in the other tab')).toBeVisible()
  await expect(button(page,'Select '+name)).toHaveCount(0)
  const renamed = button(page,'Select Renamed in the other tab')
  if (await renamed.getAttribute('aria-pressed') !== 'true') await renamed.click()
  await button(page,'Edit').click()
  await expect(page.getByLabel('Planned date')).toHaveValue('2099-11-25')
})

test('a same-field conflict keeps the draft available and the saved title intact',async({page,context}) => {
  const other = await openTwoRooms(page,context)
  await beginEdit(page)
  await beginEdit(other)
  await page.getByLabel('Task name').fill('Unsaved local title')
  await other.getByLabel('Task name').fill('Committed remote title')
  await button(other,'Save task').click()
  await expect(other.getByRole('dialog')).toHaveCount(0)
  await button(page,'Save task').click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByLabel('Task name')).toHaveValue('Unsaved local title')
  await expect(dialog.getByRole('alert')).toContainText(/chang|conflict|newer|another tab/i)
  await other.reload()
  await expect(button(other,'Select Committed remote title')).toBeVisible()
})

test('an old undo cannot reopen a later completion from another tab',async({page,context}) => {
  const other = await openTwoRooms(page,context)
  await button(page,'Complete '+name).click()
  await expect(button(page,'Undo')).toBeVisible()
  await expect(other.getByTestId('spirits-count')).toHaveText('0')
  await button(other,'Journal').click()
  await button(other,'Restore '+name).click()
  await button(other,'Room').click()
  await button(other,'Complete '+name).click()
  await expect(other.getByTestId('spirits-count')).toHaveText('0')
  // A client may also proactively dismiss the stale receipt on receiving an update.
  if (await button(page,'Undo').isVisible()) {
    await button(page,'Undo').click()
    await expect(button(page,'Undo')).toBeHidden()
  }
  await page.reload()
  await expect(page.getByTestId('spirits-count')).toHaveText('0')
  await button(page,'Journal').click()
  await expect(button(page,'Restore '+name)).toBeVisible()
})

test('a large personal history can be edited, exported and restored intact',async({page}) => {
  await page.goto('/?room=personal')
  // Keep the archive outside the current room. The app supports long multilingual task names.
  const tasks = Array.from({length:20_000}, (_, i) => ({
    id:'old-'+i, title:'一'.repeat(140), category:'study', status:'done', planDate:'2026-01-01',
    createdAt:1, updatedAt:2, closedAt:2, slot:0, seed:i,
  }))
  const history = Buffer.from(JSON.stringify({schemaVersion:1,timeZone:'Asia/Singapore',tasks}))
  expect(history.byteLength).toBeGreaterThan(10_000_000)
  await button(page,'Room backup').click()
  await page.locator('input[type=file]').setInputFiles({name:'history.json',mimeType:'application/json',buffer:history})
  await button(page,'Replace and restore').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await button(page,'Add a task').click()
  await page.getByLabel('Task name').fill('Today’s new task')
  await button(page,'Save task').click()
  await expect(page.getByTestId('spirits-count')).toHaveText('1')
  await button(page,'Room backup').click()
  const download = page.waitForEvent('download')
  await button(page,'Export JSON backup').click()
  const backup = await (await download).path()
  await page.locator('input[type=file]').setInputFiles(backup!)
  await expect(page.getByRole('dialog')).toContainText('20001')
  await button(page,'Replace and restore').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.reload()
  await expect(button(page,'Select Today’s new task')).toBeVisible()
  await expect(page.locator('.room-metrics')).toContainText('20000')
})
