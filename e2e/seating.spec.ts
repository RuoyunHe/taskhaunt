import {expect, test, type Page} from '@playwright/test'

const today='2027-02-13', tomorrow='2027-02-14'
const button=(page:Page,name:string)=>page.getByRole('button',{name,exact:true})
const count=(page:Page)=>page.getByTestId('spirits-count')
const seats=(page:Page)=>page.locator('.spirit-anchor[data-leaving="false"]')
const ghost=(page:Page,title:string)=>seats(page).filter({has:button(page,'Find task · '+title)})
// Each corner has twelve seats. Thirteen tasks at the desk leave one spirit waiting behind the "+1" chip.
const desk=(first:string,second:string,last:string)=>[first,second,...Array.from({length:10},(_,i)=>'Desk '+(i+3)),last]

async function add(page:Page,title:string,day:string){
  await button(page,'Add a task').click()
  await page.getByLabel('Task name').fill(title)
  await page.getByLabel('Planned date').fill(day)
  await button(page,'Save task').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
}
type Seed={title:string;planDate:string;id?:string}
// Writes the personal room directly, as an older version of TaskHaunt would have left it.
async function seed(page:Page,tasks:Seed[],seatMap?:Record<string,{area:string;seat:number}>){
  await page.evaluate(({tasks,seatMap})=>new Promise<void>((resolve,reject)=>{
    const open=indexedDB.open('TaskHaunt-Rooms-v1')
    open.onerror=()=>reject(open.error)
    open.onsuccess=()=>{
      const db=open.result,tx=db.transaction('rooms','readwrite')
      const records=tasks.map((t,slot)=>({id:t.id??'seed-'+slot,title:t.title,slot,seed:slot,category:'study',status:'open',
        planDate:t.planDate,createdAt:100+slot,updatedAt:100+slot,closedAt:null}))
      tx.objectStore('rooms').put({space:'personal',tasks:records,...(seatMap?{seats:seatMap}:{})})
      tx.oncomplete=()=>{db.close();resolve()}
      tx.onerror=()=>{db.close();reject(tx.error)}
    }
  }),{tasks,seatMap})
  await page.reload()
}
test.beforeEach(async({page})=>{
  await page.clock.install({time:new Date(today+'T15:55:00Z')})
  await page.goto('/?room=personal')
  await expect(count(page)).toHaveText('0')
})

test('two future books leave the first seat for today and take the next free seats when they arrive',async({page})=>{
  await add(page,'Future one',tomorrow)
  await add(page,'Future two',tomorrow)
  await add(page,'Due today',today)
  const current=ghost(page,'Due today')
  await expect(count(page)).toHaveText('1')
  await expect(seats(page)).toHaveCount(1)
  await expect(current).toHaveAttribute('data-slot','0')
  const id=await current.getAttribute('data-task-id')
  await current.getByRole('button').click()
  await button(page,'Open in ledger').click()
  await expect(button(page,'Select Due today')).toBeFocused()
  await button(page,'Complete Due today').click()
  const farewell=page.locator('.is-leaving[data-task-id="'+id+'"]')
  await expect(farewell).toHaveAttribute('data-slot','0')
  await expect(farewell.locator('.keepsake')).toHaveCount(2)
  await expect(count(page)).toHaveText('0')
  await button(page,'Undo').click()
  await expect(current).toHaveAttribute('data-task-id',id!)
  await page.reload()
  await expect(current).toHaveAttribute('data-slot','0')
  await page.clock.fastForward(6*60*1000)
  // Every arrival gets its own spirit. Today's book keeps its seat.
  await expect(count(page)).toHaveText('3')
  await expect(seats(page)).toHaveCount(3)
  await expect(page.locator('.overflow-controls')).toHaveCount(0)
  await expect(current).toHaveAttribute('data-slot','0')
  const arrived=()=>Promise.all(['Future one','Future two'].map(t=>ghost(page,t).getAttribute('data-slot')))
  const placed=await arrived()
  expect([...placed].sort()).toEqual(['1','2'])
  await ghost(page,'Future two').getByRole('button').click()
  await button(page,'Open in ledger').click()
  await expect(button(page,'Select Future two')).toBeFocused()
  await page.reload()
  await expect(seats(page)).toHaveCount(3)
  await expect(current).toHaveAttribute('data-slot','0')
  expect(await arrived()).toEqual(placed)
})

test('expiry admits the first waiting spirit without moving its neighbour or needing a click',async({page})=>{
  await seed(page,desk('Left','Right','Waiting').map(title=>({title,planDate:today})))
  await expect(count(page)).toHaveText('13')
  await expect(seats(page)).toHaveCount(12)
  await expect(ghost(page,'Left')).toHaveAttribute('data-slot','0')
  await expect(button(page,'+1 Writing desk')).toBeVisible()
  await button(page,'Complete Left').click()
  await expect(seats(page)).toHaveCount(11)
  await expect(ghost(page,'Right')).toHaveAttribute('data-slot','1')
  await expect(button(page,'+1 Writing desk')).toBeVisible()
  await page.clock.fastForward(13_000)
  await expect(ghost(page,'Waiting')).toHaveAttribute('data-slot','0')
  await expect(page.locator('.overflow-controls')).toHaveCount(0)
  await page.reload()
  await expect(ghost(page,'Waiting')).toHaveAttribute('data-slot','0')
  await button(page,'Journal').click()
  await button(page,'Restore Left').click()
  await expect(count(page)).toHaveText('13')
  await expect(ghost(page,'Right')).toHaveAttribute('data-slot','1')
  await expect(ghost(page,'Waiting')).toHaveAttribute('data-slot','0')
  await button(page,'+1 Writing desk').click()
  await button(page,'Find task · Left').click()
  await button(page,'Open in ledger').click()
  await expect(button(page,'Select Left')).toBeFocused()
})

test('completing a future task silently leaves both seats open to current tasks',async({page})=>{
  await add(page,'Not here yet',tomorrow)
  await button(page,'Complete Not here yet').click()
  await expect(page.locator('.is-leaving')).toHaveCount(0)
  await add(page,'First today',today)
  await add(page,'Second today',today)
  await expect(count(page)).toHaveText('2')
  await expect(seats(page)).toHaveCount(2)
  await expect(page.locator('.overflow-controls')).toHaveCount(0)
})

test('a remembered future seat cannot become a phantom reservation at midnight',async({page})=>{
  // A task that has not arrived but still remembers seat 0. Older rooms can hold one. Moving an
  // arrived task to a later day now keeps its spirit in the room instead.
  await seed(page,[
    {id:'moved',title:'Rescheduled',planDate:tomorrow},
    {title:'Tomorrow A',planDate:tomorrow},
    {title:'Tomorrow B',planDate:tomorrow},
  ],{moved:{area:'study',seat:0}})
  await expect(count(page)).toHaveText('0')
  await page.getByRole('button',{name:/^Upcoming/}).click()
  // Hold a real IndexedDB writer so the click is handled on the first day
  // but TaskHaunt can only read and update its records after midnight.
  await page.clock.pauseAt(new Date(today+'T15:59:57Z'))
  await page.evaluate(()=>new Promise<void>((resolve,reject)=>{
    const open=indexedDB.open('TaskHaunt-Rooms-v1')
    open.onerror=()=>reject(open.error)
    open.onsuccess=()=>{
      const db=open.result
      const tx=db.transaction('rooms','readwrite')
      const rooms=tx.objectStore('rooms')
      let hold=true
      window.addEventListener('release-test-room-writer',()=>{hold=false},{once:true})
      tx.oncomplete=()=>db.close()
      tx.onerror=()=>{db.close();reject(tx.error)}
      function keepAlive(){
        rooms.get('personal').onsuccess=()=>{
          resolve()
          if(hold)keepAlive()
        }
      }
      keepAlive()
    }
  }))
  try {
    await button(page,'Complete Rescheduled').click()
    await page.clock.fastForward(4000)
  } finally {
    await page.evaluate(()=>window.dispatchEvent(new Event('release-test-room-writer')))
  }
  await page.evaluate(()=>window.dispatchEvent(new Event('focus')))
  await expect(count(page)).toHaveText('2')
  await expect(seats(page)).toHaveCount(2)
  await expect(page.locator('.is-leaving')).toHaveCount(0)
  // Still inside the undo window: a phantom reservation would keep seat 0 from a newcomer.
  await page.clock.resume()
  await add(page,'Fresh today',tomorrow)
  await expect(ghost(page,'Fresh today')).toHaveAttribute('data-slot','0')
  await page.reload()
  await expect(ghost(page,'Tomorrow A')).toHaveCount(1)
  await expect(ghost(page,'Tomorrow B')).toHaveCount(1)
  await expect(ghost(page,'Fresh today')).toHaveAttribute('data-slot','0')
  const closedAt=await page.evaluate(()=>new Promise<number>((resolve,reject)=>{
    const open=indexedDB.open('TaskHaunt-Rooms-v1')
    open.onerror=()=>reject(open.error)
    open.onsuccess=()=>{
      const db=open.result
      const read=db.transaction('rooms').objectStore('rooms').get('personal')
      read.onsuccess=()=>{
        db.close()
        resolve(read.result.tasks.find((t:{title:string})=>t.title==='Rescheduled').closedAt)
      }
      read.onerror=()=>{db.close();reject(read.error)}
    }
  }))
  expect(closedAt).toBe(Date.parse(today+'T15:59:57Z'))
})

test('existing records with future tasks in legacy slots zero and one are repaired on open',async({page})=>{
  await page.evaluate(({today,tomorrow})=>new Promise<void>((resolve,reject)=>{
    const open=indexedDB.open('TaskHaunt-Rooms-v1')
    open.onerror=()=>reject(open.error)
    open.onsuccess=()=>{
      const db=open.result,tx=db.transaction('rooms','readwrite')
      const tasks=['Old future A','Old future B','Old current'].map((title,slot)=>({
        id:'legacy-'+slot,title,slot,seed:slot,category:'study',status:'open',planDate:slot===2?today:tomorrow,
        createdAt:100+slot,updatedAt:100+slot,closedAt:null,
      }))
      tx.objectStore('rooms').put({space:'personal',tasks})
      tx.oncomplete=()=>{db.close();resolve()}
      tx.onerror=()=>{db.close();reject(tx.error)}
    }
  }),{today,tomorrow})
  await page.reload()
  await expect(ghost(page,'Old current')).toHaveAttribute('data-slot','0')
  await expect(ghost(page,'Old current')).toHaveAttribute('data-task-id','legacy-2')
  await expect(seats(page)).toHaveCount(1)
  await button(page,'Complete Old current').click()
  await page.reload()
  await expect(count(page)).toHaveText('0')
  await button(page,'Journal').click()
  await button(page,'Restore Old current').click()
  await expect(ghost(page,'Old current')).toHaveAttribute('data-slot','0')
})

test('restoring a fresh backup releases the old farewell seat immediately',async({page})=>{
  await seed(page,desk('Finished book','Right book','Waiting book').map(title=>({title,planDate:today})))
  await expect(count(page)).toHaveText('13')
  await page.clock.pauseAt(new Date(today+'T15:56:00Z'))
  await button(page,'Complete Finished book').click()
  await expect(count(page)).toHaveText('12')
  await expect(seats(page)).toHaveCount(11)
  await expect(button(page,'+1 Writing desk')).toBeVisible()
  await button(page,'Room backup').click()
  const download=page.waitForEvent('download')
  await button(page,'Export JSON backup').click()
  const file=await (await download).path()
  await page.locator('input[type=file]').setInputFiles(file!)
  await button(page,'Replace and restore').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(seats(page)).toHaveCount(12)
  await expect(ghost(page,'Right book')).toHaveAttribute('data-slot','1')
  await expect(ghost(page,'Waiting book')).toHaveCount(1)
  await expect(page.locator('.overflow-controls')).toHaveCount(0)
  await expect(page.locator('.is-leaving')).toHaveCount(0)
  await expect(button(page,'Undo')).toHaveCount(0)
  await page.reload()
  await expect(seats(page)).toHaveCount(12)
})
