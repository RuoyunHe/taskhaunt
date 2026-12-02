import {expect, test, type Page} from '@playwright/test'

const day = '2027-03-01'
const button = (page:Page, name:string) => page.getByRole('button', {name, exact:true})
const count = (page:Page) => page.getByTestId('spirits-count')
const ghost = (page:Page, title:string) => page.locator('.spirit-anchor[data-leaving="false"]').filter({has:button(page,'Find task · '+title)})
const chip = (page:Page, name:string) => page.locator('.overflow-controls').getByRole('button', {name, exact:true})
const hiddenList = (page:Page) => page.locator('.overflow-list')
const areas = ['study','home','letters','keepsakes'] as const
const task = (area:string, title:string, i:number) => ({id:area+'-'+i, title, category:area, status:'open', planDate:day,
  createdAt:1000+i, updatedAt:1000+i, closedAt:null, slot:i, seed:i})
const corner = (area:string, name:string, n:number) => Array.from({length:n}, (_, i) => task(area, name+' '+(i+1), i))

async function restore(page:Page, tasks:object[]) {
  await button(page,'Room backup').click()
  await page.locator('input[type=file]').setInputFiles({name:'room.json', mimeType:'application/json',
    buffer:Buffer.from(JSON.stringify({schemaVersion:1, timeZone:'Asia/Singapore', tasks}))})
  await button(page,'Replace and restore').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
}
test.beforeEach(async({page})=>{
  await page.clock.install({time:new Date(day+'T02:00:00Z')})
  await page.goto('/')
})

test.describe('a 480 × 844 phone', () => {
  test.use({viewport:{width:480, height:844}, hasTouch:true, isMobile:true})

  test('tapping the tenth window-seat ghost finds its task instead of opening Decorate', async({page})=>{
    await restore(page, corner('letters','Letter',10))
    const tenth = ghost(page,'Letter 10')
    await expect(tenth).toHaveAttribute('data-slot','9')
    // Tap the middle of the ghost's body, as a finger would.
    await tenth.scrollIntoViewIfNeeded()
    const body = (await tenth.locator('.ghost-body').boundingBox())!
    await page.touchscreen.tap(body.x + body.width/2, body.y + body.height/2)
    await expect(page.getByRole('group',{name:'Letter 10'})).toBeFocused()
    await expect(page.locator('dialog[open]')).toHaveCount(0)
    await button(page,'Open in ledger').tap()
    await expect(button(page,'Select Letter 10')).toBeFocused()
    // Decorate is still there, outside the picture.
    const decorate = (await button(page,'Decorate room').boundingBox())!
    const picture = (await page.locator('.room-picture').boundingBox())!
    expect(decorate.y + decorate.height).toBeLessThanOrEqual(picture.y)
    await button(page,'Decorate room').tap()
    await expect(page.getByRole('dialog')).toBeVisible()
  })

  test('with fourteen desk tasks, the +2 list reaches tasks 13 and 14', async({page})=>{
    await restore(page, corner('study','Desk',14))
    await expect(count(page)).toHaveText('14')
    await expect(page.locator('.spirit-anchor[data-leaving="false"]')).toHaveCount(12)
    const more = chip(page,'+2 Writing desk')
    await expect(more).toHaveAttribute('aria-expanded','false')
    await more.tap()
    await expect(more).toHaveAttribute('aria-expanded','true')
    await expect(hiddenList(page).getByRole('button')).toHaveText(['Desk 13','Desk 14'])
    // A hidden spirit gets the same card as a seated one, without a pointer into the picture.
    await button(page,'Find task · Desk 14').tap()
    await expect(page.getByRole('group',{name:'Desk 14'})).toBeFocused()
    await expect(page.locator('.spirit-card')).not.toHaveClass(/points/)
    await expect(hiddenList(page)).toHaveCount(0)
    await button(page,'Open in ledger').tap()
    await expect(button(page,'Select Desk 14')).toBeFocused()
    await expect(button(page,'Select Desk 14')).toHaveAttribute('aria-pressed','true')
    await more.tap()
    await button(page,'Find task · Desk 13').tap()
    await expect(page.getByRole('group',{name:'Desk 13'})).toBeFocused()
    // Escape on a hidden spirit's card returns to its corner's button.
    await page.keyboard.press('Escape')
    await expect(more).toBeFocused()
    // Neither hidden task took a seat from a ghost already in the room.
    await expect(page.locator('.spirit-anchor[data-leaving="false"]')).toHaveCount(12)
  })
})

test('the hidden-spirit list works by keyboard, pages through a long list and closes with Escape', async({page})=>{
  await restore(page, corner('study','Desk',30))
  const more = chip(page,'+18 Writing desk')
  await more.focus()
  await page.keyboard.press('Enter')
  await expect(more).toHaveAttribute('aria-expanded','true')
  const items = hiddenList(page).locator('li button')
  await expect(items).toHaveText(['Desk 13','Desk 14','Desk 15','Desk 16','Desk 17','Desk 18','Desk 19','Desk 20'])
  await page.keyboard.press('Tab')
  await expect(button(page,'Find task · Desk 13')).toBeFocused()
  await button(page,'Next spirits').click()
  await expect(hiddenList(page)).toContainText('9–16 of 18')
  await button(page,'Next spirits').click()
  await expect(items).toHaveText(['Desk 29','Desk 30'])
  await expect(button(page,'Next spirits')).toBeDisabled()
  await button(page,'Find task · Desk 30').focus()
  await page.keyboard.press('Escape')
  await expect(hiddenList(page)).toHaveCount(0)
  await expect(more).toBeFocused()
  await expect(more).toHaveAttribute('aria-expanded','false')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Tab')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('group',{name:'Desk 13'})).toBeFocused()
})

test('a hidden spirit chosen in the enlarged room closes it and finds the row', async({page})=>{
  await restore(page, corner('study','Desk',14))
  await button(page,'Enlarge room').click()
  const enlarged = page.getByRole('dialog',{name:'Enlarged room'})
  await expect(enlarged).toBeVisible()
  await enlarged.getByRole('button',{name:'+2 Writing desk',exact:true}).click()
  await enlarged.getByRole('button',{name:'Find task · Desk 14',exact:true}).click()
  await expect(enlarged.getByRole('group',{name:'Desk 14'})).toBeVisible()
  await enlarged.getByRole('button',{name:'Open in ledger',exact:true}).click()
  await expect(enlarged).toHaveCount(0)
  await expect(button(page,'Select Desk 14')).toBeFocused()
})

for (const [width, height, touch] of [[320,640,true],[390,844,true],[480,844,true],[761,900,false],[1030,900,false],[1440,900,false]] as const) {
  test.describe(`a full room at ${width} × ${height}`, () => {
    test.use({viewport:{width, height}, hasTouch:touch, isMobile:touch})
    test('every ghost can be tapped and finds its own task, even next to a selected one', async({page})=>{
      test.setTimeout(90_000)
      const titles = areas.flatMap(area => Array.from({length:12}, (_, i) => area+' '+(i+1)))
      await restore(page, areas.flatMap((area, a) => Array.from({length:12}, (_, i) => task(area, area+' '+(i+1), a*12+i))))
      await expect(page.locator('.spirit-anchor[data-leaving="false"]')).toHaveCount(48)
      // Room controls sit outside the picture.
      const picture = (await page.locator('.room-picture').boundingBox())!
      for (const name of ['Decorate room','Enlarge room']) {
        const box = (await button(page,name).boundingBox())!
        expect(box.y + box.height).toBeLessThanOrEqual(picture.y)
      }
      // The previous tap leaves its ghost selected, raised and greeting, so each tap also checks its neighbours.
      for (const title of titles) {
        const target = button(page,'Find task · '+title)
        if (touch) await target.tap({timeout:3000}); else await target.click({timeout:3000})
        await expect(page.locator('.spirit-card h3')).toHaveText(title)
        await expect(target).toHaveAttribute('aria-expanded','true')
      }
      await expect(page.locator('dialog[open]')).toHaveCount(0)
      // Open in ledger still finds the last one, on the ledger's second page.
      await button(page,'Open in ledger').click()
      await expect(button(page,'Select '+titles.at(-1))).toBeFocused()
    })
  })
}
