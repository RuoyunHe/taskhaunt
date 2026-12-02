import {test,expect,type Page} from '@playwright/test'
const button=(p:Page,name:string)=>p.getByRole('button',{name,exact:true})
const candle=(p:Page)=>p.getByRole('region',{name:'Focus candle'})
// The focus action lives in the selected task's ledger row.
async function start(p:Page,title='Review machine learning'){
  const select=button(p,'Select '+title)
  if(await select.getAttribute('aria-pressed')!=='true')await select.click()
  await p.locator('.entry.chosen').getByRole('button',{name:'Focus for 5 min',exact:true}).click()
}

test('returning to an older room suggests its longest waiting spirit and respects a different choice',async({page})=>{
  await page.goto('/?room=demo')
  await button(page,'Days later').click()
  const notes=page.getByRole('complementary',{name:'Spirit notes'})
  await expect(notes.getByRole('heading')).toHaveText('Reply to the project email')
  await expect(notes.getByTestId('spirit-wait')).toHaveText('Waiting 7 days')
  await button(page,'Select Review machine learning').click()
  await expect(notes.getByRole('heading')).toHaveText('Review machine learning')
  await expect(notes.getByTestId('spirit-wait')).toHaveText('Waiting 1 day')
  await start(page)
  await expect(candle(page)).toContainText('Review machine learning')
})

test('focus survives pause, reload and elapsed time until the user finishes the real task',async({page})=>{
  await page.clock.install({time:new Date('2026-11-18T07:00:00Z')})
  await page.goto('/?room=demo')
  await start(page)
  await expect(candle(page)).toContainText('Review machine learning')
  await expect(page.locator('.spirit-candle')).toBeVisible()
  await page.clock.fastForward(60_000)
  await button(page,'Pause').click()
  await expect(button(page,'Resume')).toBeEnabled()
  const paused=await candle(page).getByRole('timer').innerText()
  await page.clock.fastForward(60_000)
  await page.reload()
  await expect(candle(page).getByRole('timer')).toHaveText(paused)
  await button(page,'Resume').click()
  await expect(button(page,'Pause')).toBeVisible()
  await page.clock.fastForward(300_000)
  await expect(candle(page)).toContainText('Five minutes together')
  await expect(page.getByTestId('spirits-count')).toHaveText('3')
  await button(page,'I finished this task').click()
  await expect(page.getByTestId('spirits-count')).toHaveText('2')
  await expect(candle(page)).toHaveCount(0)
  await button(page,'Undo').click()
  await expect(page.getByTestId('spirits-count')).toHaveText('3')
  await expect(candle(page)).toHaveCount(0)
})

test('a queued candle write measures time from the user’s action',async({page})=>{
  await page.clock.install({time:new Date('2026-11-18T07:00:00Z')})
  await page.goto('/?room=demo')
  await button(page,'Select Review machine learning').click()
  await expect(button(page,'Focus for 5 min')).toBeVisible()
  await page.clock.pauseAt(new Date('2026-11-18T07:01:00Z'))
  async function holdWrites(){
    // Keep a competing IndexedDB writer active until the simulated minute elapses.
    await page.evaluate(()=>new Promise<void>((ready,fail)=>{
      const opened=indexedDB.open('TaskHaunt-Rooms-v1')
      opened.onerror=()=>fail(opened.error)
      opened.onsuccess=()=>{
        const db=opened.result
        const tx=db.transaction('rooms','readwrite')
        const store=tx.objectStore('rooms')
        const gate=document.documentElement.dataset
        gate.holdCandleWriter='1'
        function pump(){
          const request=store.get('demo')
          request.onsuccess=()=>{ready();if(gate.holdCandleWriter)pump()}
        }
        tx.oncomplete=()=>db.close()
        tx.onabort=()=>{db.close();fail(tx.error)}
        pump()
      }
    }))
  }
  async function letMinutePass(){
    await page.clock.fastForward(60_000)
    await page.evaluate(()=>{delete document.documentElement.dataset.holdCandleWriter})
  }
  await holdWrites()
  await start(page)
  await letMinutePass()
  const timer=candle(page).getByRole('timer')
  await expect(timer).toHaveText('4:00')
  await holdWrites()
  await button(page,'Pause').click()
  await letMinutePass()
  await expect(button(page,'Resume')).toBeEnabled()
  await expect(timer).toHaveText('4:00')
  await page.reload()
  await expect(timer).toHaveText('4:00')
})

test('both tabs see the same candle and stopping it preserves the task',async({page,context})=>{
  await page.goto('/?room=demo')
  const other=await context.newPage()
  await other.goto('/?room=demo')
  await start(page)
  await expect(candle(other)).toBeVisible()
  await button(other,'Select Organize lecture notes').click()
  await button(other,'View focus candle').click()
  await expect(candle(other)).toContainText('Review machine learning')
  await button(other,'End session').click()
  await expect(candle(page)).toHaveCount(0)
  await expect(page.getByTestId('spirits-count')).toHaveText('3')
  await start(page)
  await button(other,'Complete Review machine learning').click()
  await expect(candle(page)).toHaveCount(0)
})

test('a phone can start a focus session without covering the task list', async({page})=>{
  await page.setViewportSize({width:360,height:640})
  await page.goto('/?room=demo')
  await start(page)
  await expect(candle(page)).toBeInViewport()
  await expect(candle(page)).toBeFocused()
  await expect(page.getByTestId('spirits-count')).toHaveText('3')
  await button(page,'End session').click()
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true)
})
