import {describe,expect,it} from 'vitest'
import {emptyRoom,exportRoom,type Draft} from '../src/model'
import {applyTaskSave,prepareSave} from '../src/pendingTaskSave'
import {changeTaskStatus} from '../src/taskChanges'

const draft:Draft={title:'Return the library book',category:'study',planDate:'2026-10-31'}

describe('recovering task forms',()=>{
  it('delivers a created task once, in its original room history',()=>{
    const room=emptyRoom('personal'),intent=prepareSave('demo','personal',null,draft)
    const saved=applyTaskSave(room,intent)
    expect(applyTaskSave(saved.room,intent).room).toBe(saved.room)
    expect(saved.room.tasks.map(t=>t.id)).toEqual([intent.taskId])
    expect(()=>applyTaskSave({...room,historyId:'restored'},intent)).toThrow('replaced')
  })

  it('recognizes a committed edit after a later completion and omits local markers from backups',()=>{
    const {room,task}=applyTaskSave(emptyRoom('personal'),prepareSave('personal','personal',null,draft))
    const edit=prepareSave('personal','personal',null,{...draft,title:'Pack the library bag'},task)
    const changed=applyTaskSave(room,edit)
    const done={...room,tasks:changeTaskStatus(changed.room.tasks,task.id,'done').tasks}
    expect(applyTaskSave(done,edit).room).toBe(done)
    expect(exportRoom(done).tasks[0]).not.toHaveProperty('editOperations')
  })

  it('keeps an intervening rename even if the name returns to its original value',()=>{
    const {room,task}=applyTaskSave(emptyRoom('personal'),prepareSave('personal','personal',null,draft))
    const stale=prepareSave('personal','personal',null,{...draft,title:'Stale edit'},task)
    const other=applyTaskSave(room,prepareSave('personal','personal',null,{...draft,title:'Other tab'},task))
    const reverted=applyTaskSave(other.room,prepareSave('personal','personal',null,draft,other.task))
    expect(()=>applyTaskSave(reverted.room,stale)).toThrow('fields')
    expect(reverted.task.title).toBe(draft.title)
  })
})
