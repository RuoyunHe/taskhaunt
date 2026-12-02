import {expect, test, type Page} from '@playwright/test'

// 5 March 2027, 10:30 in Singapore.
const today = '2027-03-05'
const button = (page:Page, name:string) => page.getByRole('button', {name, exact:true})
const ghostButton = (page:Page, title:string) => button(page, 'Find task · '+title)
const anchor = (page:Page, id:string) => page.locator('.spirit-anchor[data-task-id="'+id+'"][data-leaving="false"]')
const card = (page:Page) => page.locator('.spirit-card')
const candle = (page:Page) => page.getByRole('region', {name:'Focus candle'})
const task = (id:string, title:string, category:string, planDate:string, slot:number, extra:object = {}) => ({id, title, category, status:'open', planDate,
  createdAt:1000+slot, updatedAt:1000+slot, closedAt:null, slot, seed:slot, ...extra})
const room = [
  task('essay', 'Draft the essay introduction', 'study', today, 0),
  task('notes', 'Revise lecture notes', 'study', '2027-03-04', 1),
  task('towels', 'Fold the towels', 'home', today, 0),
  task('sam', 'Reply to Sam about Saturday', 'letters', '2027-03-04', 0),
  task('photos', 'Back up the photos', 'keepsakes', '2027-03-01', 0),
  // Arrived on 3 March and moved to tomorrow: listed under Upcoming, its spirit still here.
  task('tax', 'File the tax receipts', 'keepsakes', '2027-03-06', 1, {waitingSince:'2027-03-03'}),
]
async function restore(page:Page, tasks:object[], labels = {open:'Room backup', replace:'Replace and restore'}) {
  await button(page, labels.open).click()
  await page.locator('input[type=file]').setInputFiles({name:'room.json', mimeType:'application/json',
    buffer:Buffer.from(JSON.stringify({schemaVersion:1, timeZone:'Asia/Singapore', tasks}))})
  await button(page, labels.replace).click()
  await expect(page.locator('dialog[open]')).toHaveCount(0)
}
const animationOf = (page:Page, id:string) => anchor(page, id).locator('.spirit-reaction')
  .evaluate(node => node.getAnimations().map(a => (a as CSSAnimation).animationName))
test.beforeEach(async({page})=>{
  await page.clock.install({time:new Date(today+'T02:30:00Z')})
  await page.goto('/')
  await restore(page, room)
})

test('a tapped spirit greets you and shows its task in the room without moving you to the ledger', async({page})=>{
  await page.locator('.room-card').scrollIntoViewIfNeeded()
  const before = await page.evaluate(() => scrollY)
  await ghostButton(page,'Draft the essay introduction').click()
  // The spirit hops, its belongings circle it and a ring of light spreads where it sits.
  await expect(anchor(page,'essay')).toHaveAttribute('data-greeting','true')
  expect(await animationOf(page,'essay')).toContain('greet-hop')
  await expect(anchor(page,'essay').locator('.spirit-ripple')).toHaveCount(1)
  await expect(anchor(page,'essay').locator('.spirit-motes i')).toHaveCount(3)
  // Its card names the task.
  const shown = card(page)
  await expect(shown).toBeFocused()
  await expect(page.getByRole('group',{name:'Draft the essay introduction'})).toBeVisible()
  await expect(shown).toContainText('Writing desk · Today')
  await expect(shown).toContainText('It perks up to say hello.')
  await expect(ghostButton(page,'Draft the essay introduction')).toHaveAttribute('aria-expanded','true')
  await expect(anchor(page,'essay')).toHaveClass(/is-selected/)
  // The ledger follows the selection, but nothing moves you there.
  await expect(page.locator('[data-entry="essay"]')).toHaveClass(/chosen/)
  await expect(button(page,'Select Draft the essay introduction')).not.toBeFocused()
  expect(Math.abs(await page.evaluate(() => scrollY) - before)).toBeLessThan(60)
  // The greeting ends, the card stays.
  await expect(anchor(page,'essay')).not.toHaveAttribute('data-greeting','true')
  await expect(shown).toBeVisible()

  // A neighbour answers straight away; the card follows it.
  await ghostButton(page,'Revise lecture notes').click()
  await expect(shown).toHaveAttribute('data-card-task','notes')
  await expect(ghostButton(page,'Draft the essay introduction')).toHaveAttribute('aria-expanded','false')
  // Tapping the same spirit again closes its card, and so does tapping the room around it.
  await ghostButton(page,'Revise lecture notes').click()
  await expect(shown).toHaveCount(0)
  await ghostButton(page,'Revise lecture notes').click()
  await expect(shown).toBeVisible()
  const picture = (await page.locator('.room-picture').boundingBox())!
  await page.mouse.click(picture.x + picture.width*.5, picture.y + picture.height*.82)
  await expect(shown).toHaveCount(0)
})

test('each spirit greets you in its own way, by how long its task has waited', async({page})=>{
  await ghostButton(page,'Revise lecture notes').click()
  expect(await animationOf(page,'notes')).toContain('greet-stretch')
  await expect(card(page)).toContainText('It has waited 1 day and is glad to see you.')
  await ghostButton(page,'Back up the photos').click()
  expect(await animationOf(page,'photos')).toContain('greet-shiver')
  await expect(card(page)).toContainText('Keepsake chest · 4d carried over')
  await expect(card(page)).toContainText('It has waited 4 days and is getting restless.')
  // Only the tapped spirit moves.
  expect(await animationOf(page,'essay')).not.toContain('greet-hop')
  await expect(page.locator('[data-greeting="true"]')).toHaveCount(1)
})

test('Focus for 5 min on the card lights that task’s candle, and a second spirit shows the same candle', async({page})=>{
  await ghostButton(page,'Back up the photos').click()
  await card(page).getByRole('button',{name:'Focus for 5 min'}).click()
  await expect(candle(page)).toBeFocused()
  await expect(candle(page)).toContainText('Back up the photos')
  await expect(card(page)).toHaveCount(0)
  await expect(page.locator('.spirit-candle')).toBeVisible()
  await ghostButton(page,'Fold the towels').click()
  await card(page).getByRole('button',{name:'View focus candle'}).click()
  await expect(candle(page)).toBeFocused()
  await expect(candle(page)).toContainText('Back up the photos')
  await expect(candle(page)).toHaveCount(1)
})

test('Open in ledger finds the row, including a task moved to Upcoming', async({page})=>{
  await ghostButton(page,'File the tax receipts').click()
  await expect(card(page)).toContainText('Keepsake chest · Tomorrow · 2d carried over')
  await card(page).getByRole('button',{name:'Open in ledger'}).click()
  await expect(card(page)).toHaveCount(0)
  await expect(page.locator('.ledger-tabs [aria-pressed="true"]')).toContainText('Upcoming')
  await expect(button(page,'Select File the tax receipts')).toBeFocused()
})

test('finishing a repeating task inside the enlarged room settles its candle and keeps Undo accessible', async({page})=>{
  const title = 'Water the windowsill fern'
  await restore(page,[task('fern',title,'home',today,0,{repeat:'daily'})])
  await ghostButton(page,title).click()
  await card(page).getByRole('button',{name:'Focus for 5 min'}).click()
  await expect(candle(page)).toContainText(title)
  await button(page,'Enlarge room').click()
  const enlarged = page.getByRole('dialog',{name:'Enlarged room'})
  await enlarged.getByRole('button',{name:'Find task · '+title}).click()
  await card(page).getByRole('button',{name:'I finished it'}).click()
  await expect(enlarged.getByRole('status')).toContainText('The next one is planned for')
  await expect(enlarged.locator('.spirit-candle')).toHaveCount(0)
  await enlarged.getByRole('button',{name:'Undo'}).click()
  await expect(ghostButton(page,title)).toBeVisible()
  await button(page,'Close enlarged room').click()
  await expect(page.locator('.ledger-tabs')).toContainText(/Upcoming\s*0/)
})

test('the card works by keyboard and Escape returns to the spirit', async({page})=>{
  const ghost = ghostButton(page,'Reply to Sam about Saturday')
  await ghost.focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('group',{name:'Reply to Sam about Saturday'})).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(card(page).getByRole('button',{name:'I finished it'})).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(card(page).getByRole('button',{name:'Focus for 5 min'})).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(card(page).getByRole('button',{name:'Open in ledger'})).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(card(page)).toHaveCount(0)
  await expect(ghost).toBeFocused()
  await expect(ghost).toHaveAttribute('aria-expanded','false')
  // Choosing another task in the ledger closes the card.
  await page.keyboard.press('Enter')
  await expect(card(page)).toBeVisible()
  await button(page,'Select Fold the towels').click()
  await expect(card(page)).toHaveCount(0)
})

test.describe('on a phone', () => {
  test.use({viewport:{width:390, height:844}, hasTouch:true, isMobile:true})
  test('finishing a spirit from its card leaves its neighbour in place and Undo restores the same seat', async({page})=>{
    const title = 'Draft the essay introduction'
    const originalSeat = await anchor(page,'essay').getAttribute('data-slot')
    const neighbourSeat = await anchor(page,'notes').getAttribute('data-slot')
    await ghostButton(page,title).tap()
    await card(page).getByRole('button',{name:'I finished it'}).tap()
    await expect(page.locator('.is-leaving[data-task-id="essay"]')).toBeInViewport()
    await expect(anchor(page,'notes')).toHaveAttribute('data-slot',neighbourSeat!)
    await expect(card(page)).toHaveCount(0)
    await button(page,'Undo').tap()
    await expect(anchor(page,'essay')).toHaveAttribute('data-slot',originalSeat!)
    await ghostButton(page,title).tap()
    await card(page).getByRole('button',{name:'I finished it'}).tap()
    await expect(anchor(page,'essay')).toHaveCount(0)
    await button(page,'Journal').tap()
    await expect(page.locator('.ledger.archive [data-entry="essay"]')).toContainText(title)
    await page.reload()
    await expect(anchor(page,'notes')).toHaveAttribute('data-slot',neighbourSeat!)
    await expect(ghostButton(page,title)).toHaveCount(0)
  })
  test('the card opens under the spirit with full-size actions, and the ledger is one tap away', async({page})=>{
    await page.locator('.room-card').scrollIntoViewIfNeeded()
    await ghostButton(page,'Draft the essay introduction').tap()
    await expect(card(page)).toBeInViewport()
    await expect(anchor(page,'essay')).toBeInViewport()
    for (const name of ['I finished it','Focus for 5 min','Open in ledger','Close spirit card']) {
      const box = (await card(page).getByRole('button',{name,exact:true}).boundingBox())!
      // Rounded: the button sits at a fractional position, so its measured height can come out a hair under 44.
      expect(Math.round(box.height)).toBeGreaterThanOrEqual(44)
    }
    await card(page).getByRole('button',{name:'Open in ledger'}).tap()
    await expect(button(page,'Select Draft the essay introduction')).toBeFocused()
    await expect(button(page,'Select Draft the essay introduction')).toBeInViewport()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  })
})

// The card's own width decides whether the actions fit beside the title.
async function layout(page:Page, id:string) {
  return card(page).evaluate((node, id) => {
    const box = (el:Element) => el.getBoundingClientRect()
    const h3 = node.querySelector('h3')!, text = box(node.querySelector('.spirit-card-text')!)
    const actions = box(node.querySelector('.spirit-card-actions')!), close = box(node.querySelector('.spirit-card-close')!)
    const overlap = (a:DOMRect, b:DOMRect) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1
    const spirit = box(document.querySelector('.spirit-anchor[data-task-id="'+id+'"][data-leaving="false"]')!)
    return {title:box(h3).width, titleLines:Math.round(box(h3).height / parseFloat(getComputedStyle(h3).lineHeight)),
      cardHeight:box(node).height, below:actions.top >= text.bottom - 1,
      overlaps:overlap(actions, text) || overlap(actions, close) || overlap(text, close),
      spiritInView:spirit.top >= 0 && spirit.bottom <= innerHeight, cardTop:box(node).top}
  }, id)
}

test.describe('in an 800 × 844 window', () => {
  test.use({viewport:{width:800, height:844}})
  test('the actions move below the text, so the title is readable and the spirit stays in view', async({page})=>{
    await page.evaluate(() => scrollTo(0, 0))
    await ghostButton(page,'Draft the essay introduction').click()
    const m = await layout(page,'essay')
    expect(m.below).toBe(true)
    expect(m.title).toBeGreaterThan(250)
    expect(m.titleLines).toBe(1)
    expect(m.cardHeight).toBeLessThan(160)
    expect(m.overlaps).toBe(false)
    expect(m.spiritInView).toBe(true)
    await expect(card(page)).toBeInViewport({ratio:1})
    expect(await page.evaluate(() => scrollY)).toBe(0)
  })

  test('across window widths the title keeps its room, beside or above the actions', async({page})=>{
    const check = async(width:number) => {
      await page.setViewportSize({width, height:844})
      await page.evaluate(() => scrollTo(0, 0))
      await ghostButton(page,'Draft the essay introduction').click()
      const m = await layout(page,'essay')
      // Beside the actions only with plenty of room; otherwise below them, never squeezed.
      expect(m.title, width+'px').toBeGreaterThan(m.below ? 160 : 270)
      expect(m.titleLines, width+'px').toBeLessThanOrEqual(m.below ? 2 : 1)
      expect(m.overlaps, width+'px').toBe(false)
      expect(m.spiritInView, width+'px').toBe(true)
      await page.keyboard.press('Escape')
      await expect(card(page)).toHaveCount(0)
    }
    for (const width of [320, 390, 761, 800, 900, 1030, 1180, 1280, 1366, 1440, 1920]) await check(width)
    // The longest label, while a candle burns.
    await ghostButton(page,'Back up the photos').click()
    await card(page).getByRole('button',{name:'Focus for 5 min'}).click()
    for (const width of [1180, 1280, 1440]) await check(width)
  })

  test('in a very short window the card scrolls into view only as far as the tapped spirit allows', async({page})=>{
    // 220px is too short for the spirit, the picture below it and the whole card together.
    await page.setViewportSize({width:800, height:220})
    await ghostButton(page,'Draft the essay introduction').click()
    const m = await layout(page,'essay')
    expect(m.spiritInView).toBe(true)
    expect(m.cardTop).toBeLessThan(220)
    await expect(card(page)).toBeFocused()
  })
})

test.describe('with reduced motion', () => {
  test.use({reducedMotion:'reduce'})
  test('the spirit glows instead of moving, and the card still opens', async({page})=>{
    await ghostButton(page,'Revise lecture notes').click()
    await expect(card(page)).toContainText('It has waited 1 day and is glad to see you.')
    await expect(anchor(page,'notes')).toHaveClass(/has-card/)
    const duration = await anchor(page,'notes').locator('.spirit-reaction').evaluate(node => parseFloat(getComputedStyle(node).animationDuration))
    expect(duration).toBeLessThan(.01)
  })
})

test('the card speaks Chinese', async({page})=>{
  await button(page,'Switch to Chinese').click()
  await button(page,'定位任务 · Back up the photos').click()
  await expect(card(page)).toContainText('储物箱 · 已跨天 4 天')
  await expect(card(page)).toContainText('它已经等了 4 天，有些坐立不安。')
  await expect(card(page).getByRole('button',{name:'我完成了'})).toBeVisible()
  await expect(card(page).getByRole('button',{name:'陪它专注 5 分钟'})).toBeVisible()
  await card(page).getByRole('button',{name:'在任务簿中打开'}).click()
  await expect(button(page,'选择 Back up the photos')).toBeFocused()
})
