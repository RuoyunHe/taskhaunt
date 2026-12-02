import {expect,test,type Page} from '@playwright/test'
import type {Task} from '../src/model'

const clock = Date.parse('2026-09-18T17:10:00Z')
const button = (page:Page,name:string) => page.getByRole('button',{name,exact:true})
const rows = (page:Page) => page.locator('.ledger.archive [data-entry]')
function entry(i:number,title='Archive entry '+i,status:'done'|'cancelled'='done'):Task {
  return {id:'journal-'+i,title,status,category:'study',planDate:'2026-01-11',
    createdAt:clock-86_400_000,updatedAt:clock+i,closedAt:clock+i,slot:0,seed:i}
}

async function importHistory(page:Page,tasks:Task[]){
  await page.goto('/?room=personal')
  await button(page,'Room backup').click()
  await page.locator('input[type=file]').setInputFiles({name:'archive.json',mimeType:'application/json',
    buffer:Buffer.from(JSON.stringify({schemaVersion:1,timeZone:'Asia/Singapore',tasks}))})
  await button(page,'Replace and restore').click()
  await expect(page.getByRole('dialog')).toBeHidden()
}

test('large imported history renders one page and restores an old bilingual search result',async({page},testInfo)=>{
  const tasks=Array.from({length:20_001},(_,i)=>entry(i))
  tasks[0].title='Mariner 校对目录'
  await importHistory(page,tasks)
  const elapsed=await button(page,'Journal').evaluate(async el=>{
    const journalButton=el as HTMLButtonElement
    const start=performance.now()
    journalButton.click()
    await new Promise(requestAnimationFrame)
    await new Promise(requestAnimationFrame)
    return Math.round(performance.now()-start)
  })
  await expect(rows(page)).toHaveCount(30)
  await expect(page.locator('.journal-pages')).toContainText('1–30 of 20001')
  testInfo.annotations.push({type:'journal-open-ms',description:String(elapsed)})
  await button(page,'Next journal page').click()
  await expect(page.locator('.journal-pages')).toContainText('31–60 of 20001')
  await button(page,'Previous journal page').click()
  const search=page.getByRole('searchbox',{name:'Search journal titles'})
  await search.fill('  ＭＡＲＩＮＥＲ  ')
  await expect(rows(page)).toHaveCount(1)
  await expect(rows(page)).toContainText(/19 Sept? 2026/)
  await button(page,'Select Mariner 校对目录').click()
  await expect(rows(page)).toContainText('Planned for 2026-01-11')
  await button(page,'Restore Mariner 校对目录').click()
  await expect(page.getByRole('heading',{name:'No matching titles'})).toBeVisible()
  await expect(search).toBeFocused()
  await expect(page.locator('.journal-pages')).toContainText('0 matches')
  await button(page,'Clear search').click()
  await expect(page.locator('.journal-pages')).toContainText('1–30 of 20000')
  await button(page,'Room').click()
  await expect(page.locator('[data-entry="journal-0"]')).toBeVisible()
  await page.reload()
  await expect(page.locator('[data-entry="journal-0"]')).toBeVisible()
})

test('an overflowing active room pages directly to the correct task from its spirit or corner',async({page})=>{
  // Thirteen letters: twelve fill the window seat and the last one waits behind the corner chip.
  const tasks=Array.from({length:20_001},(_,i):Task=>({
    ...entry(i),title:i<19_988?'Reading '+i:'Letter '+(i-19_987),
    category:i<19_988?'study':'letters',status:'open',planDate:'2026-01-11',
    createdAt:clock+i,updatedAt:clock+i,closedAt:null,slot:i
  }))
  await importHistory(page,tasks)
  const activeRows=page.locator('.ledger [data-entry]')
  await expect(activeRows).toHaveCount(30)
  await expect(page.getByTestId('spirits-count')).toHaveText('20001')
  await button(page,'Find task · Letter 2').click()
  await button(page,'Open in ledger').click()
  await expect(button(page,'Select Letter 2')).toBeFocused()
  await expect(activeRows).toHaveCount(21)
  await button(page,'Previous task page').click()
  await expect(activeRows).toHaveCount(30)
  await button(page,'+1 Window seat').click()
  await button(page,'Find task · Letter 13').click()
  await button(page,'Open in ledger').click()
  await expect(button(page,'Select Letter 13')).toBeFocused()
  await expect(page.locator('.journal-pages')).toContainText('19981–20001 of 20001')
  await button(page,'Complete Letter 13').click()
  await expect(page.getByTestId('spirits-count')).toHaveText('20000')
  await button(page,'Undo').click()
  await expect(page.getByTestId('spirits-count')).toHaveText('20001')
})

test('restoring the only entry on the last page returns to the preceding page',async({page})=>{
  await importHistory(page,Array.from({length:31},(_,i)=>entry(i)))
  await button(page,'Journal').click()
  await button(page,'Next journal page').click()
  await expect(page.locator('.journal-pages')).toContainText('31–31 of 31')
  await expect(button(page,'Next journal page')).toBeDisabled()
  await button(page,'Restore Archive entry 0').click()
  await expect(rows(page)).toHaveCount(30)
  await expect(page.locator('.journal-pages')).toHaveText('30 entries')
  await expect(button(page,'Select Archive entry 30')).toBeFocused()
  await expect(button(page,'Next journal page')).toHaveCount(0)
})

test('small Chinese archives keep searches inside the chosen status and omit unneeded paging',async({page})=>{
  await page.setViewportSize({width:360,height:640})
  const sample={...entry(1,'Review machine learning'),id:'sample-A'}
  await importHistory(page,[sample,entry(2,'取消的复习作业','cancelled')])
  await button(page,'Switch to Chinese').click()
  await button(page,'手记').click()
  const search=page.getByRole('searchbox',{name:'搜索手记标题'})
  await search.fill('复习')
  await expect(rows(page)).toHaveCount(1)
  await expect(rows(page)).toContainText('复习机器学习')
  await expect(page.getByRole('navigation',{name:'手记翻页'})).toHaveCount(0)
  await page.getByRole('button',{name:/^已取消/}).click()
  await expect(rows(page)).toHaveCount(1)
  await expect(rows(page)).toContainText('取消的复习作业')
  await button(page,'恢复 取消的复习作业').click()
  await expect(page.getByRole('heading',{name:'没有匹配的标题'})).toBeVisible()
  await button(page,'清除搜索').click()
  await expect(page.getByRole('heading',{name:'还没有记录'})).toBeVisible()
  await button(page,'小屋').click()
  await expect(page.getByRole('searchbox')).toHaveCount(0)
  await expect(page.locator('[data-entry="journal-2"]')).toBeVisible()
})
