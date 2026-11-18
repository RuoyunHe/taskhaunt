import {describe,expect,it} from 'vitest'
import {sampleRoom} from '../src/model'
import {changeTaskStatus,mergeTaskEdit} from '../src/taskChanges'
import {applyStatusIntent,prepareStatus} from '../src/pendingStatus'

describe('recovering interrupted task status changes',()=>{
  const room=sampleRoom('three','2026-11-18')
  const task=room.tasks[0]
  const at=task.updatedAt+10

  it.each(['done','cancelled'] as const)('replays %s exactly once, including a subsequent undo',status=>{
    const intent=prepareStatus(room,task,status,at)
    const committed=applyStatusIntent(room,intent)
    expect(committed.state).toBe('applied')
    expect(committed.undo?.operationId).toBe(intent.operationId)
    expect(applyStatusIntent(committed.room,intent)).toMatchObject({state:'committed',room:committed.room})
    const undo=prepareStatus(committed.room,committed.room.tasks[0],'open',at,committed.undo)
    const reopened=applyStatusIntent(committed.room,undo)
    expect(reopened.state).toBe('applied')
    expect(applyStatusIntent(reopened.room,undo).state).toBe('committed')
    expect(applyStatusIntent(reopened.room,intent).state).toBe('superseded')
  })
  it('rejects pending edits and stale undo after intervening work within one millisecond',()=>{
    const intent=prepareStatus(room,task,'done',at)
    const draft={title:'Changed elsewhere',category:task.category,planDate:task.planDate}
    const renamed=mergeTaskEdit(room.tasks,task,draft,at)
    const reverted=mergeTaskEdit(renamed,renamed[0],{...draft,title:task.title},at)
    expect(applyStatusIntent({...room,tasks:reverted},intent).state).toBe('superseded')
    const first=applyStatusIntent(room,intent)
    const reopened=changeTaskStatus(first.room.tasks,task.id,'open',at)
    const later=changeTaskStatus(reopened.tasks,task.id,'done',at)
    const delayedUndo=prepareStatus(first.room,first.room.tasks[0],'open',at,first.undo)
    expect(applyStatusIntent({...room,tasks:later.tasks},delayedUndo).state).toBe('superseded')
  })
  it('ignores replaced rooms and inactive focus sessions',()=>{
    const intent=prepareStatus(room,task,'done',at)
    expect(applyStatusIntent({...room,historyId:'replacement'},intent).state).toBe('superseded')
    const focus=prepareStatus(room,task,'done',at,undefined,'previous-session')
    expect(applyStatusIntent(room,focus).state).toBe('superseded')
  })
})
