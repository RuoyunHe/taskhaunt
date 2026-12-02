import {expect, test, type Page} from '@playwright/test'

const button = (page: Page, name: string) => page.getByRole('button', {name, exact:true})
const option = (page: Page, name: string) => page.getByRole('dialog').getByRole('radio', {name, exact:true})
const interior = (page: Page) => page.locator('.room-picture .room-backdrop')
const open = (page: Page) => button(page, 'Decorate room').click()
const save = (page: Page) => button(page, 'Save changes').click()

test('the built room loads all three interiors and every furniture illustration', async ({page}) => {
  await page.goto('/?room=demo')
  await open(page)
  const preview = page.getByRole('group', {name:'Room preview'})
  const painted = (selector:string) => preview.locator(selector).evaluate(node => {
    const bounds = (node as SVGGraphicsElement).getBBox()
    return bounds.width > 20 && bounds.height > 10
  })
  // Sample the rendered wall above the furniture. A different rug alone cannot pass.
  async function wallPixels(){
    const png=await preview.locator('.room-backdrop').screenshot({scale:'css'})
    return page.evaluate(async base64=>{
      const image=new Image()
      image.src='data:image/png;base64,'+base64
      await image.decode()
      const canvas=document.createElement('canvas')
      canvas.width=24
      canvas.height=12
      const ctx=canvas.getContext('2d')!
      ctx.drawImage(image,image.width*.1,image.height*.1,image.width*.8,image.height*.4,0,0,24,12)
      return Array.from(ctx.getImageData(0,0,24,12).data)
    },png.toString('base64'))
  }
  const walls:number[][]=[]
  for (const [theme, rug, stool] of [
    ['Lamplit cottage','Heirloom','Oak'],
    ['Glasshouse','Botanical','Cane'],
    ['Star observatory','Celestial','Velvet']
  ]) {
    await option(page,theme).check()
    await option(page,rug).check()
    await option(page,stool).check()
    await preview.evaluate(async root=>{
      const path=root.querySelector('.interior-layers > image')?.getAttribute('href')??root.querySelector('img')!.src
      const image=new Image()
      image.src=path
      await image.decode()
    })
    await expect.poll(() => painted('[data-piece="rug"] use')).toBe(true)
    await expect.poll(() => painted('[data-piece="stool"] use')).toBe(true)
    let actual:number[]=[]
    await expect.poll(async()=>{
      actual=await wallPixels()
      return walls.every(previous=>{
        let changed=0
        for(let i=0;i<actual.length;i+=4){
          if([0,1,2].some(channel=>Math.abs(actual[i+channel]-previous[i+channel])>15))changed++
        }
        return changed>actual.length/4*.3
      })
    },{message:theme+' must visibly change the walls and windows'}).toBe(true)
    walls.push(actual)
  }
})

test('a saved interior remembers its furniture without disturbing selection or ghost seating', async ({page}) => {
  await page.goto('/?room=demo')
  await button(page,'Select Review machine learning').click()
  const spirit = page.locator('.spirit-anchor[data-task-id="sample-A"]')
  const seat = await spirit.getAttribute('style')
  await open(page)
  await option(page,'Glasshouse').check()
  await option(page,'Botanical').check()
  await option(page,'Rug left').check()
  await option(page,'Cane').check()
  await option(page,'Stool right').check()
  await save(page)
  await expect(interior(page)).toHaveAttribute('data-room-theme','conservatory')
  await expect(interior(page).locator('[data-piece="rug"]')).toHaveAttribute('data-position','left')
  await expect(interior(page).locator('[data-piece="stool"] use')).toHaveAttribute('href',/furnishings.svg#stool-cane$/)
  await expect(spirit).toHaveClass(/is-selected/)
  await expect(spirit).toHaveAttribute('style',seat!)
  await page.reload()
  await expect(interior(page)).toHaveAttribute('data-room-theme','conservatory')
  await button(page,'Days later').click()
  await expect(page.getByTestId('spirits-count')).toHaveText('8')
  await expect(interior(page)).toHaveAttribute('data-room-theme','conservatory')
  await button(page,'My room').click()
  await expect(interior(page)).toHaveAttribute('data-room-theme','lamplight')
  await button(page,'Demo room').click()
  await expect(interior(page)).toHaveAttribute('data-room-theme','conservatory')
})

test('dragging a stool updates its position and a cancelled reset keeps the saved room', async ({page}) => {
  await page.goto('/?room=demo')
  await open(page)
  const preview = page.getByRole('group',{name:'Room preview'})
  const layer = (await preview.locator('svg.interior-layers').boundingBox())!
  const grip = (await preview.locator('[data-drag-piece="stool"]').boundingBox())!
  const start = grip.x + grip.width/2, y = grip.y + grip.height/2
  await page.mouse.move(start,y)
  await page.mouse.down()
  await page.mouse.move(start+layer.width*.34, y, {steps:8})
  await page.mouse.up()
  await expect(option(page,'Stool right')).toBeChecked()
  await option(page,'No rug').check()
  await option(page,'Star observatory').check()
  await save(page)
  await expect(interior(page).locator('[data-piece="rug"]')).toHaveCount(0)
  await expect(interior(page).locator('[data-piece="stool"]')).toHaveAttribute('data-position','right')
  await open(page)
  await button(page,'Reset to defaults').click()
  await expect(option(page,'Lamplit cottage')).toBeChecked()
  await button(page,'Cancel').click()
  await expect(interior(page)).toHaveAttribute('data-room-theme','observatory')
  await open(page)
  await button(page,'Reset to defaults').click()
  await save(page)
  await expect(interior(page).locator('[data-piece="rug"]')).toHaveAttribute('data-style','heirloom')
  await expect(interior(page)).toHaveAttribute('data-room-theme','lamplight')
})

test('changing the decor during an undo window still brings the same spirit back', async ({page}) => {
  await page.goto('/?room=demo')
  await button(page,'Complete Review machine learning').click()
  await expect(page.getByTestId('spirits-count')).toHaveText('2')
  await open(page)
  await option(page,'Glasshouse').check()
  await save(page)
  await button(page,'Undo').click()
  await expect(page.getByTestId('spirits-count')).toHaveText('3')
  await expect(page.locator('.spirit-anchor[data-task-id="sample-A"][data-leaving="false"]')).toHaveAttribute('data-slot','0')
  await expect(interior(page)).toHaveAttribute('data-room-theme','conservatory')
})

test('two decorators merge their independent choices in the same personal room', async ({page,context}) => {
  await page.goto('/?room=personal')
  const other = await context.newPage()
  await other.goto('/?room=personal')
  await open(page)
  await open(other)
  await option(page,'Celestial').check()
  await option(other,'Star observatory').check()
  await save(other)
  await expect(option(page,'Star observatory')).toBeChecked()
  await save(page)
  await expect(interior(other).locator('[data-piece="rug"]')).toHaveAttribute('data-style','celestial')
  await expect(interior(page)).toHaveAttribute('data-room-theme','observatory')
})

test('a failed decor save retains the draft for retry and the saved room for cancellation', async ({page}) => {
  await page.goto('/?room=demo')
  await open(page)
  await option(page,'Glasshouse').check()
  await page.evaluate(() => {
    IDBObjectStore.prototype.put = () => {throw new DOMException('Storage full','QuotaExceededError')}
  })
  await save(page)
  await expect(page.getByRole('dialog').getByRole('alert')).toContainText('could not be saved')
  await expect(option(page,'Glasshouse')).toBeChecked()
  await expect(interior(page)).toHaveAttribute('data-room-theme','lamplight')
  await button(page,'Cancel').click()
  await page.reload()
  await expect(interior(page)).toHaveAttribute('data-room-theme','lamplight')
  await expect(page.getByTestId('spirits-count')).toHaveText('3')
})

test('a mobile keyboard user can place furniture, export it, and import a legacy room', async ({page}) => {
  await page.setViewportSize({width:360,height:640})
  await page.goto('/?room=demo')
  await open(page)
  const initial=option(page,'Stool left')
  await initial.focus()
  await initial.press('ArrowRight')
  await expect(option(page,'Stool center')).toBeChecked()
  await option(page,'Velvet').check()
  await save(page)
  await expect(interior(page).locator('[data-piece="stool"]')).toHaveAttribute('data-style','velvet')
  await button(page,'Room backup').click()
  const downloaded = page.waitForEvent('download')
  await button(page,'Export JSON backup').click()
  const path = await (await downloaded).path()
  const file = page.locator('input[type=file]')
  const taskOnly = {schemaVersion:1,timeZone:'Asia/Singapore',tasks:[]}
  async function load(data:object) {
    await file.setInputFiles({name:'saved-room.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))})
  }
  await load({...taskOnly,decor:{theme:'unknown'}})
  await expect(page.getByRole('alert')).toContainText('not a valid')
  await expect(button(page,'Replace and restore')).toHaveCount(0)
  await load(taskOnly)
  await button(page,'Replace and restore').click()
  await expect(page.getByTestId('spirits-count')).toHaveText('0')
  await expect(interior(page).locator('[data-piece="stool"]')).toHaveAttribute('data-position','center')
  await open(page)
  await button(page,'Reset to defaults').click()
  await save(page)
  await button(page,'Room backup').click()
  await file.setInputFiles(path!)
  await button(page,'Replace and restore').click()
  await expect(page.getByTestId('spirits-count')).toHaveText('3')
  await expect(interior(page).locator('[data-piece="stool"]')).toHaveAttribute('data-style','velvet')
  expect(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth)).toBe(true)
})

test.describe('touch furniture placement', () => {
  test.use({hasTouch:true, isMobile:true, viewport:{width:360,height:640}})
  test('a finger can drag the rug while the phone preview stays in place', async ({page}) => {
    await page.goto('/?room=demo')
    await open(page)
    const preview = page.getByRole('group',{name:'Room preview'})
    const floor = (await preview.locator('.interior-layers').boundingBox())!
    const x = floor.x + floor.width*.55, y = floor.y + floor.height*.87
    const touch = await page.context().newCDPSession(page)
    await touch.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]})
    for (let step = 1; step <= 4; step++) {
      await touch.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x-floor.width*.035*step,y}]})
    }
    await touch.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
    await expect(option(page,'Rug left')).toBeChecked()
    await save(page)
    await expect(interior(page).locator('[data-piece="rug"]')).toHaveAttribute('data-position','left')
  })
})
