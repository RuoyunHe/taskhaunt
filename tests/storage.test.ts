import 'fake-indexeddb/auto'
import {afterEach,beforeEach,describe,expect,it} from 'vitest'
import {RoomStore} from '../src/storage'
import {createTask,editTask,readBackup,exportRoom,sampleRoom,setStatus,shiftDay,undoWindowMs,localDay} from '../src/model'
import {spriteFor} from '../src/SpiritNotes'

let db:RoomStore
beforeEach(()=>{db=new RoomStore('TaskHaunt-test-'+Math.random())})
afterEach(async()=>{await db.delete()})
describe('durable rooms',()=>{
  it('keeps an empty room empty and sample changes isolated across loads',async()=>{
    await db.load('personal')
    await db.change('demo',()=>sampleRoom('eight','2026-11-18'))
    expect((await db.load('personal')).tasks).toEqual([])
    await db.change('demo',()=>sampleRoom('empty','2026-11-18'))
    expect((await db.load('demo')).tasks).toHaveLength(0)
  })
  it('serializes two independent writers without losing either task',async()=>{
    const writer=new RoomStore(db.name)
    try{await Promise.all([db,writer].map((conn,i)=>conn.change('personal',r=>({...r,tasks:[...r.tasks,createTask(r.tasks,{title:'task '+i,category:'study',planDate:'2026-11-18'})]}))))
      const {tasks}=await db.load('personal')
      expect(tasks.map(t=>t.slot).sort()).toEqual([0,1])
      expect(new Set(tasks.map(t=>t.id)).size).toBe(2)
    }finally{writer.close()}
  })
  it('rolls back a write error and rejects a replacement in another room',async()=>{
    const before=await db.load('demo')
    const fail=()=>{throw new Error('simulated disk failure')}
    db.rooms.hook('updating',fail)
    await expect(db.change('demo',r=>({...r,tasks:[]}))).rejects.toThrow('simulated disk failure')
    db.rooms.hook('updating').unsubscribe(fail)
    await expect(db.change('demo',()=>({space:'personal',tasks:[]}))).rejects.toThrow('invalid-space')
    expect(await db.load('demo')).toEqual(before)
  })
})
describe('desk identity',()=>{
  it('A owns the open book; B keeps its notebook and position through A leaving and returning',()=>{
    const initial=sampleRoom('eight','2026-11-18').tasks
    const [a,b]=initial,after=setStatus(initial,a.id,'done')
    expect([spriteFor(a),spriteFor(b)]).toEqual(['study','study-notes'])
    expect(after[1]).toBe(b)
    expect(setStatus(after,a.id,'done')).toBe(after)
    const returned=setStatus(after,a.id,'open')
    expect(returned[0].slot).toBe(a.slot)
    expect(returned[0].seed).toBe(a.seed)
    expect(returned[1]).toBe(b)
  })
  it('reserves a vacated seat for quick undo and handles a later collision',()=>{
    const now=Date.now(),[a,b]=sampleRoom('three',localDay()).tasks
    let tasks=setStatus([a,b],a.id,'done',now)
    const draft={category:'study' as const,title:'Another page',planDate:localDay()}
    const newTask=createTask(tasks,draft,now+100)
    expect(newTask.slot).toBe(2);tasks.push(newTask)
    const next=createTask(tasks,draft,now+undoWindowMs+1)
    expect(next.slot).toBe(0);tasks.push(next)
    const restored=setStatus(tasks,a.id,'open',now+undoWindowMs+2)
    expect(new Set(restored.map(t=>t.slot)).size).toBe(4)
    expect(restored[1]).toBe(b)
  })
  it('lets demonstrations in the future export, edit and close valid backups today',()=>{
    const demo=sampleRoom('three',shiftDay(localDay(),30)),t=demo.tasks[0]
    demo.tasks=setStatus(editTask(demo.tasks,t.id,{title:'Still here',category:t.category,planDate:t.planDate}),t.id,'done')
    expect(readBackup(exportRoom(demo))).toEqual(demo.tasks)
  })
})
