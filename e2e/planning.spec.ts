import {expect, test, type Page} from '@playwright/test'

const day = '2027-03-01', morning = (d:string) => new Date(d + 'T02:00:00Z')   // 10:00 in Singapore
const button = (page:Page, name:string) => page.getByRole('button', {name, exact:true})
const count = (page:Page) => page.getByTestId('spirits-count')
const ghost = (page:Page, title:string) => page.locator('.spirit-anchor[data-leaving="false"]').filter({has:button(page,'Find task · '+title)})
const row = (page:Page, title:string) => page.locator('.ledger [data-entry]').filter({has:button(page,'Select '+title)})
// The corner, day and repeat line under the title, without the row's action buttons.
const label = (page:Page, title:string) => row(page,title).locator('.entry-text small')
const candle = (page:Page) => page.getByRole('region', {name:'Focus candle'})
async function select(page:Page, title:string) {
  const entry = button(page, 'Select '+title)
  if (await entry.getAttribute('aria-pressed') !== 'true') await entry.click()
}
async function add(page:Page, title:string, extra:(page:Page)=>Promise<void> = async()=>{}) {
  await button(page,'Add a task').click()
  await page.getByLabel('Task name').fill(title)
  await extra(page)
  await button(page,'Save task').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
}
async function restore(page:Page, tasks:object[]) {
  await button(page,'Room backup').click()
  await page.locator('input[type=file]').setInputFiles({name:'room.json', mimeType:'application/json',
    buffer:Buffer.from(JSON.stringify({schemaVersion:1, timeZone:'Asia/Singapore', tasks}))})
  await button(page,'Replace and restore').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
}

const tabs = (page:Page) => page.locator('.ledger-tabs')
const openTab = (page:Page) => page.locator('.ledger-tabs [aria-pressed="true"]')
const toast = (page:Page) => page.locator('.toast')

test('Tomorrow moves the task to Upcoming, its ghost keeps its seat and wait, and the ghost still finds the row', async({page})=>{
  await page.clock.install({time:morning(day)})
  await page.goto('/')
  await add(page,'Draft the essay')
  await add(page,'Read chapter 4')
  await page.clock.setSystemTime(morning('2027-03-03'))
  await page.reload()
  await expect(label(page,'Draft the essay')).toContainText('2d carried over')
  const spirit = ghost(page,'Draft the essay')
  const seat = await spirit.getAttribute('data-slot')
  const weather = await page.locator('[data-weather]').getAttribute('data-weather')

  await select(page,'Draft the essay')
  await button(page,'Tomorrow').click()
  await expect(toast(page)).toContainText('Moved to Upcoming for tomorrow. Its spirit keeps its seat and keeps waiting.')
  await expect(tabs(page)).toContainText(/Current\s*1/)
  await expect(tabs(page)).toContainText(/Upcoming\s*1/)
  await expect(row(page,'Draft the essay')).toHaveCount(0)
  // Keyboard focus moves to the row that took its place.
  await expect(button(page,'Select Read chapter 4')).toBeFocused()
  // The ghost stays in the same seat with its wait, and the room is no less haunted.
  await expect(count(page)).toHaveText('2')
  await expect(spirit).toHaveAttribute('data-slot', seat!)
  await expect(spirit.locator('.age-trace')).toHaveCount(1)
  await expect(page.locator('[data-weather]')).toHaveAttribute('data-weather', weather!)

  // Tapping the ghost shows its task, and Open in ledger opens Upcoming at its row.
  await spirit.getByRole('button').click()
  await expect(page.locator('.spirit-card')).toContainText('Writing desk · Tomorrow · 2d carried over')
  await button(page,'Open in ledger').click()
  await expect(openTab(page)).toContainText('Upcoming')
  await expect(button(page,'Select Draft the essay')).toBeFocused()
  await expect(label(page,'Draft the essay')).toContainText('Tomorrow · 2d carried over')
  await expect(page.getByRole('complementary',{name:'Spirit notes'}).getByTestId('spirit-wait')).toHaveText('Waiting 2 days')

  // Back to today returns it to Current, in the place it had there.
  await button(page,'Back to today').click()
  await expect(toast(page)).toContainText('Back in Current for today.')
  await expect(tabs(page)).toContainText(/Current\s*2/)
  await expect(tabs(page)).toContainText(/Upcoming\s*0/)
  await page.getByRole('button',{name:/^Current/}).click()
  await expect(page.locator('.ledger [data-entry]').first()).toContainText('Draft the essay')
  await expect(label(page,'Draft the essay')).toContainText('2d carried over')
  await expect(label(page,'Draft the essay')).not.toContainText('Tomorrow')

  await select(page,'Draft the essay')
  await button(page,'Tomorrow').click()
  await expect(tabs(page)).toContainText(/Upcoming\s*1/)
  await page.reload()
  await expect(tabs(page)).toContainText(/Current\s*1/)
  await expect(spirit).toHaveAttribute('data-slot', seat!)
  await spirit.getByRole('button').click()
  await button(page,'Open in ledger').click()
  await expect(button(page,'Select Draft the essay')).toBeFocused()
  // On the planned day it is due again, and the wait still counts from the day the spirit arrived.
  await page.clock.setSystemTime(morning('2027-03-04'))
  await page.reload()
  await expect(tabs(page)).toContainText(/Current\s*2/)
  await expect(label(page,'Draft the essay')).toContainText('3d carried over')
  await expect(label(page,'Draft the essay')).not.toContainText('Tomorrow')
  await expect(spirit).toHaveAttribute('data-slot', seat!)
  // Only completing it puts the spirit to rest.
  await button(page,'Complete Draft the essay').click()
  await expect(count(page)).toHaveText('1')
  await expect(spirit).toHaveCount(0)
})

test('a repeating task is planned from the day it is finished, not the day it was due', async({page})=>{
  // 7 March 2027 is a Sunday. 1 and 8 March are Mondays.
  await page.clock.install({time:morning('2027-03-07')})
  await page.goto('/')
  const repeating = (id:string, title:string, category:string, planDate:string, slot:number, repeat:string) =>
    ({id, title, category, status:'open', planDate, createdAt:1000+slot, updatedAt:1000+slot, closedAt:null, slot, seed:slot, repeat})
  await restore(page,[
    repeating('plants','Water the plants','home','2027-03-01',0,'weekly'),   // due last Monday
    repeating('bins','Take out the bins','home','2027-03-08',1,'weekly'),    // due tomorrow, done early
    repeating('stretch','Stretch','study','2027-03-04',2,'daily'),          // due Thursday
  ])
  await button(page,'Complete Water the plants').click()
  await expect(toast(page)).toContainText('The next one is planned for 14 Mar.')
  await button(page,'Complete Stretch').click()
  await expect(toast(page)).toContainText('The next one is planned for 8 Mar.')
  await page.getByRole('button',{name:/^Upcoming/}).click()
  await button(page,'Complete Take out the bins').click()
  await expect(toast(page)).toContainText('The next one is planned for 14 Mar.')
  await page.reload()
  await page.getByRole('button',{name:/^Upcoming/}).click()
  await expect(page.locator('.ledger [data-entry]')).toHaveCount(3)
  await expect(label(page,'Water the plants')).toContainText('14 Mar')
  await expect(label(page,'Take out the bins')).toContainText('14 Mar')
  await expect(label(page,'Stretch')).toContainText('8 Mar')
})

test('completing a weekly task plans its next visit, and undo takes the copy back', async({page})=>{
  await page.clock.install({time:morning(day)})
  await page.goto('/')
  await add(page,'Water the plants', async p => {
    await p.getByLabel('Repeats').selectOption('weekly')
    await expect(p.getByRole('dialog')).toContainText('The next one is planned one week after the day you complete it.')
  })
  await expect(label(page,'Water the plants')).toContainText('Every week')
  await button(page,'Complete Water the plants').click()
  await expect(page.getByRole('status')).toContainText('Spirit put to rest. The next one is planned for 8 Mar.')
  await expect(count(page)).toHaveText('0')
  await expect(page.locator('.ledger-tabs')).toContainText(/Upcoming\s*1/)
  await button(page,'Undo').click()
  await expect(count(page)).toHaveText('1')
  await expect(page.locator('.ledger-tabs')).toContainText(/Upcoming\s*0/)

  await button(page,'Complete Water the plants').click()
  await page.reload()
  await page.getByRole('button',{name:/^Upcoming/}).click()
  await expect(page.locator('.ledger [data-entry]')).toHaveCount(1)
  await expect(label(page,'Water the plants')).toContainText('8 Mar')
  await expect(label(page,'Water the plants')).toContainText('Every week')
  // The next visit has no spirit until its day, then arrives as its own task.
  await expect(count(page)).toHaveText('0')
  await page.clock.setSystemTime(morning('2027-03-08'))
  await page.reload()
  await expect(count(page)).toHaveText('1')
  await expect(ghost(page,'Water the plants')).toHaveCount(1)
})

test('the tab title follows the candle, and a burnt-down candle can be lit again', async({page})=>{
  await page.clock.install({time:new Date('2026-11-18T07:00:00Z')})
  await page.goto('/?room=demo')
  const original = await page.title()
  await select(page,'Review machine learning')
  await page.locator('.entry.chosen').getByRole('button',{name:'Focus for 5 min',exact:true}).click()
  await expect(page).toHaveTitle(/^(5:00|4:5\d) · Review machine learning · TaskHaunt$/)
  await page.clock.fastForward(60_000)
  await expect(page).toHaveTitle(/^(4:00|3:5\d) · Review machine learning · TaskHaunt$/)
  await button(page,'Pause').click()
  await expect(page).toHaveTitle('Paused · Review machine learning · TaskHaunt')
  await button(page,'Resume').click()
  await page.clock.fastForward(300_000)
  await expect(page).toHaveTitle('Time’s up · Review machine learning · TaskHaunt')
  await expect(candle(page)).toContainText('Five minutes together')

  await button(page,'Light another candle').click()
  await expect(candle(page)).toBeFocused()
  await expect(candle(page).getByRole('timer')).toHaveText(/^(5:00|4:5\d)$/)
  await expect(page).toHaveTitle(/^(5:00|4:5\d) · Review machine learning · TaskHaunt$/)
  await page.reload()
  await expect(candle(page)).toContainText('Review machine learning')
  await button(page,'End session').click()
  await expect(candle(page)).toHaveCount(0)
  await expect(page).toHaveTitle(original)
  await expect(count(page)).toHaveText('3')
})

test('My room opens first, and the demo is one step away from the masthead, the guide and the first task', async({page})=>{
  const shell = page.locator('.app-shell')
  await page.goto('/')
  await expect(shell).toHaveAttribute('data-room','personal')
  await expect(page.getByRole('form',{name:'Your first task'})).toBeVisible()
  // No room switch sits beside My room as an equal choice.
  await expect(button(page,'My room')).toHaveCount(0)

  await button(page,'Explore the demo room').click()
  await expect(shell).toHaveAttribute('data-room','demo')
  await expect(page).toHaveURL(/\?room=demo$/)
  await expect(page.getByRole('note')).toContainText('You’re in the demo room.')
  await expect(button(page,'Demo room')).toHaveCount(0)
  await page.reload()
  await expect(shell).toHaveAttribute('data-room','demo')
  await button(page,'My room').click()
  await expect(shell).toHaveAttribute('data-room','personal')
  await expect(page).not.toHaveURL(/room=/)

  await button(page,'Field guide').click()
  await button(page,'Open the demo room').click()
  await expect(shell).toHaveAttribute('data-room','demo')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await button(page,'My room').click()

  await button(page,'Demo room').focus()
  await page.keyboard.press('Enter')
  await expect(shell).toHaveAttribute('data-room','demo')
  // A plain address opens My room again, whatever was visited last.
  await page.goto('/')
  await expect(shell).toHaveAttribute('data-room','personal')
})

test('a keyboard user can skip past the room to the task ledger', async({page})=>{
  await page.goto('/?room=demo')
  await expect(count(page)).toHaveText('3')
  await page.keyboard.press('Tab')
  const skip = page.getByRole('link',{name:'Skip to task ledger'})
  await expect(skip).toBeFocused()
  await expect(skip).toBeInViewport()
  await page.keyboard.press('Enter')
  await expect(page.locator('#task-ledger')).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(page.getByRole('button',{name:/^Current/})).toBeFocused()
})

test('Undo and Dismiss are full-size touch targets on a phone', async({page})=>{
  await page.setViewportSize({width:360, height:640})
  await page.goto('/?room=demo')
  await button(page,'Complete Review machine learning').click()
  for (const name of ['Undo','Dismiss']) {
    const box = (await button(page,name).boundingBox())!
    expect(box.height).toBeGreaterThanOrEqual(44)
    expect(box.width).toBeGreaterThanOrEqual(44)
  }
})

test('a full room draws every unfinished task as its own reachable spirit, with short name tags', async({page})=>{
  await page.clock.install({time:morning(day)})
  await page.goto('/?room=personal')
  const long = 'Ask Professor Lim whether the lab report can include the extra dataset from the field trip'
  const tasks = ['study','home','letters','keepsakes'].flatMap((category, a) => Array.from({length:12}, (_, i) => ({
    id:category+'-'+i, title:a===2&&i===0?long:category+' '+(i+1), category, status:'open', planDate:day,
    createdAt:1000+a*12+i, updatedAt:1000+a*12+i, closedAt:null, slot:i, seed:a*12+i,
  })))
  await restore(page, tasks)
  await expect(count(page)).toHaveText('48')
  await expect(page.locator('.spirit-anchor[data-leaving="false"]')).toHaveCount(48)
  await expect(page.locator('.overflow-controls')).toHaveCount(0)
  // However many new tasks arrive at once, a fresh room is never haunted.
  await expect(page.locator('[data-weather]')).toHaveAttribute('data-weather','stirring')
  const picture = (await page.locator('.room-picture').boundingBox())!
  for (const target of await page.locator('.spirit-anchor[data-leaving="false"] .spirit-target').all()) {
    const box = (await target.boundingBox())!
    const x = box.x + box.width/2, y = box.y + box.height/2
    expect(x > picture.x && x < picture.x + picture.width && y > picture.y && y < picture.y + picture.height).toBe(true)
    // Nothing else covers the middle of the spirit, so a pointer can always reach it.
    await target.click({trial:true, timeout:2000})
  }
  const spirit = button(page,'Find task · '+long)
  await spirit.click()
  // The card shows the whole title; the tag on the spirit stays short.
  await expect(page.locator('.spirit-card h3')).toHaveText(long)
  await button(page,'Open in ledger').click()
  await expect(button(page,'Select '+long)).toBeFocused()
  const lines = await spirit.locator('.spirit-tag').evaluate(node => {
    const style = getComputedStyle(node)
    return Math.round((node.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom)) / parseFloat(style.lineHeight))
  })
  expect(lines).toBe(2)
})
