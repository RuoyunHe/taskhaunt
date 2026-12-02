import {expect,test,type Page,type BrowserContext} from '@playwright/test'

const title='Review machine learning'
const button=(page:Page,name:string)=>page.getByRole('button',{name,exact:true})
const journalSize=(page:Page)=>page.evaluate(()=>Object.keys(sessionStorage).filter(k=>k.startsWith('taskhaunt:pending-status:')).length)

async function holdExternalWriter(context:BrowserContext) {
  const lock=await context.newPage()
  await lock.goto('/mark.svg')
  await lock.evaluate(()=>new Promise<void>((resolve,reject)=>{
    const open=indexedDB.open('TaskHaunt-Rooms-v1')
    open.onerror=()=>reject(open.error)
    open.onsuccess=()=>{
      const db=open.result, tx=db.transaction('rooms','readwrite'),table=tx.objectStore('rooms')
      let running=true
      window.addEventListener('release-test-writer',()=>{running=false},{once:true})
      tx.oncomplete=()=>db.close()
      tx.onerror=()=>{db.close();reject(tx.error)}
      function hold(){table.get('demo').onsuccess=()=>{resolve();if(running)hold()}}
      hold()
    }
  }))
  return ()=>lock.evaluate(()=>window.dispatchEvent(new Event('release-test-writer')))
}
test.beforeEach(async({page})=>{
  await page.goto('/?room=demo')
  await expect(page.getByTestId('spirits-count')).toHaveText('3')
})
test('a real blocked completion survives immediate reload and duplicate clicks',async({page,context})=>{
  const release=await holdExternalWriter(context)
  let staged=0
  try{
    await button(page,'Complete '+title).dblclick()
    await expect(page.getByTestId('spirits-count')).toHaveText('3')
    await page.reload({waitUntil:'domcontentloaded'})
    // The lock lives in another tab. The old document could never commit.
    staged=await journalSize(page)
  }finally{await release()}
  await expect(page.getByTestId('spirits-count')).toHaveText('2')
  expect(staged).toBe(1)
  await expect(page.locator('.is-leaving')).toHaveCount(0)
  expect(await journalSize(page)).toBe(0)
  await button(page,'Journal').click()
  await expect(button(page,'Restore '+title)).toHaveCount(1)
  await page.reload()
  await expect(page.getByTestId('spirits-count')).toHaveText('2')
})
test('recovery preserves a newer edit from a different tab',async({page,context})=>{
  const editor=await context.newPage()
  await editor.goto('/?room=demo')
  await button(editor,'Select '+title).click()
  await button(editor,'Edit').click()
  await editor.getByLabel('Task name').fill('Edited in the second tab')
  const release=await holdExternalWriter(context)
  try{
    // Queue the other tab's genuine save first, then interrupt the completion.
    await button(editor,'Save task').click()
    await button(page,'Complete '+title).click()
    await page.reload({waitUntil:'domcontentloaded'})
  }finally{await release()}
  await expect(page.getByTestId('spirits-count')).toHaveText('3')
  await expect(button(page,'Complete Edited in the second tab')).toBeVisible()
  expect(await journalSize(page)).toBe(0)
})
test('an explicitly failed write is cleared before refresh',async({page})=>{
  await page.evaluate(()=>{IDBObjectStore.prototype.put=function(){throw new DOMException('Simulated storage failure','QuotaExceededError')}})
  await button(page,'Complete '+title).click()
  await expect(page.getByRole('status')).toContainText('Could not save')
  expect(await journalSize(page)).toBe(0)
  await page.reload()
  await expect(page.getByTestId('spirits-count')).toHaveText('3')
})

test('reloading an old undo never reopens a later completion',async({page,context})=>{
  const editor=await context.newPage()
  await editor.goto('/?room=demo')
  await button(page,'Complete '+title).click()
  await expect(button(page,'Undo')).toBeVisible()
  await button(editor,'Journal').click()
  await button(editor,'Restore '+title).click()
  await button(editor,'Room').click()
  await button(editor,'Complete '+title).click()
  await expect(editor.getByTestId('spirits-count')).toHaveText('2')

  const release=await holdExternalWriter(context)
  try{
    await button(page,'Undo').click()
    await page.reload({waitUntil:'domcontentloaded'})
  }finally{await release()}
  await expect(page.getByTestId('spirits-count')).toHaveText('2')
  await button(page,'Journal').click()
  await expect(button(page,'Restore '+title)).toBeVisible()
  expect(await journalSize(page)).toBe(0)
})

test('a device that refuses tab storage can still save to IndexedDB',async({page})=>{
  await page.evaluate(()=>{
    const original=Storage.prototype.setItem
    Storage.prototype.setItem=function(key,value) {
      if(key.startsWith('taskhaunt:pending-'))throw new DOMException('Tab storage full','QuotaExceededError')
      original.call(this,key,value)
    }
  })
  await button(page,'Complete '+title).click()
  await expect(page.getByTestId('spirits-count')).toHaveText('2')
  await expect(button(page,'Undo')).toBeVisible()
  await button(page,'Add a task').click()
  await page.getByLabel('Save to').selectOption('demo')
  await page.getByLabel('Task name').fill('Written without tab storage')
  await button(page,'Save task').click()
  await expect(page.getByTestId('spirits-count')).toHaveText('3')
  await page.reload()
  await expect(button(page,'Select Written without tab storage')).toBeVisible()
})

test('a blocked demo form saves its task once in My room after a reload',async({page,context})=>{
  await button(page,'Add a task').click()
  await page.getByLabel('Task name').fill('Take the letter to the post office')
  const release=await holdExternalWriter(context)
  try{
    await button(page,'Save task').click()
    await page.reload({waitUntil:'domcontentloaded'})
  }finally{await release()}
  await expect(page.locator('.app-shell')).toHaveAttribute('data-room','personal')
  await expect(page).not.toHaveURL(/room=demo/)
  await expect(page.getByTestId('spirits-count')).toHaveText('1')
  await expect(button(page,'Select Take the letter to the post office')).toBeVisible()
  await page.reload()
  await expect(page.getByTestId('spirits-count')).toHaveText('1')
  await button(page,'Demo room').click()
  await expect(page.getByTestId('spirits-count')).toHaveText('3')
})

test('the first-task shortcut survives reload while the database is busy',async({page,context})=>{
  await button(page,'My room').click()
  const first=page.getByRole('form',{name:'Your first task'})
  await first.getByRole('textbox').fill('Check the mailbox')
  const release=await holdExternalWriter(context)
  try{
    await first.getByRole('textbox').press('Enter')
    await page.reload({waitUntil:'domcontentloaded'})
  }finally{await release()}
  await button(page,'Select Check the mailbox').click()
  await button(page,'Edit').click()
  await page.getByLabel('Task name').fill('Bring the letter home')
  const releaseEdit=await holdExternalWriter(context)
  try{
    await button(page,'Save task').click()
    await page.reload({waitUntil:'domcontentloaded'})
  }finally{await releaseEdit()}
  await expect(button(page,'Select Bring the letter home')).toBeVisible()
  await expect(page.getByTestId('spirits-count')).toHaveText('1')
})

test('a recovering edit keeps a newer title and returns the conflicting draft for review',async({page,context})=>{
  const other=await context.newPage()
  await other.goto('/?room=demo')
  for(const editor of [page,other]){
    await button(editor,'Select '+title).click()
    await button(editor,'Edit').click()
  }
  await page.getByLabel('Task name').fill('My interrupted edit')
  await other.getByLabel('Task name').fill('The other writer')
  const release=await holdExternalWriter(context)
  try{
    await button(other,'Save task').click()
    await button(page,'Save task').click()
    await page.reload({waitUntil:'domcontentloaded'})
  }finally{await release()}
  await expect(button(other,'Select The other writer')).toBeVisible()
  const draft=page.getByRole('dialog')
  await expect(draft.getByRole('alert')).toContainText('Review your draft')
  await expect(draft.getByLabel('Task name')).toHaveValue('My interrupted edit')
  await button(page,'Save task').click()
  await expect(button(other,'Select My interrupted edit')).toBeVisible()
  await expect(other.getByTestId('spirits-count')).toHaveText('3')
})
