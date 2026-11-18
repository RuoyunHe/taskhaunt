import {describe, expect, it} from 'vitest'
import {createTask, exportRoom, readBackup, type Draft, type Task} from '../src/model'
import {changeTaskStatus, mergeTaskEdit, TaskConflict, undoTaskStatus} from '../src/taskChanges'

const draft: Draft = {title:'Initial title', category:'study', planDate:'2026-11-20'}
const now = Date.parse('2026-11-20T12:00:00Z')
function makeTask() { return createTask([], draft, now, 'task-a') }

describe('editing a task across windows', () => {
  it('preserves independent changes and accepts the same new value from both editors', () => {
    const baseline = makeTask()
    const first = mergeTaskEdit([baseline], baseline, {...draft, title:'New name'}, now)
    const both = mergeTaskEdit(first, baseline, {...draft, planDate:'2026-11-22'}, now)
    expect(both[0]).toMatchObject({title:'New name', planDate:'2026-11-22', slot:baseline.slot})
    expect(mergeTaskEdit(both, baseline, {...draft,title:'New name'})).toBe(both)
  })
  it('reports the contested field without writing any other changes', () => {
    const baseline = makeTask()
    const first = mergeTaskEdit([baseline], baseline, {...draft, title:'First writer'}, now)
    expect(() => mergeTaskEdit(first, baseline, {...draft, title:'Second writer',category:'home'}, now))
      .toThrow(expect.objectContaining({reason:'fields',current:first[0],fields:['title']}))
    expect(first[0]).toMatchObject({title:'First writer', category:'study'})
  })
  it('rejects a form left open across a close/reopen within a single millisecond', () => {
    const baseline = makeTask()
    const closed = changeTaskStatus([baseline], baseline.id, 'cancelled', now)
    expect(() => mergeTaskEdit(closed.tasks, baseline, draft, now)).toThrow(TaskConflict)
    const restored = undoTaskStatus(closed.tasks, closed.undo!, now)
    expect(() => mergeTaskEdit(restored, baseline, draft, now)).toThrow('replaced')
  })
})

describe('operation-scoped undo', () => {
  it.each(['done','cancelled'] as const)('refuses an old receipt after a new %s action in the same millisecond', status => {
    const baseline = makeTask()
    const first = changeTaskStatus([baseline], baseline.id, status, now)
    const restored = undoTaskStatus(first.tasks, first.undo!, now)
    const second = changeTaskStatus(restored, baseline.id, status, now)
    expect(second.tasks[0].updatedAt).toBe(first.tasks[0].updatedAt)
    expect(second.undo!.operationId).not.toBe(first.undo!.operationId)
    expect(() => undoTaskStatus(second.tasks, first.undo!, now)).toThrow('stale-undo')
    expect(undoTaskStatus(second.tasks, second.undo!, now)[0].status).toBe('open')
  })
  it('only issues one receipt and keeps a duplicate close idempotent', () => {
    const baseline = makeTask()
    const first = changeTaskStatus([baseline], baseline.id, 'done', now)
    const duplicate = changeTaskStatus(first.tasks, baseline.id, 'done', now)
    expect(duplicate.tasks).toBe(first.tasks)
    expect(duplicate.undo).toBeUndefined()
    expect(undoTaskStatus(first.tasks, first.undo!, now)[0]).toMatchObject({id:baseline.id,status:'open',slot:baseline.slot})
  })
  it('supports legacy records and invalidates old receipts on backup restore', () => {
    const baseline = makeTask()
    const closed = changeTaskStatus([baseline], baseline.id, 'done', now)
    const backup = exportRoom({space:'personal', tasks:closed.tasks})
    expect(backup.tasks[0]).not.toHaveProperty('statusOperation')
    const restored = readBackup(backup)
    expect(() => undoTaskStatus(restored, closed.undo!, now)).toThrow('stale-undo')
    expect(changeTaskStatus(restored, baseline.id, 'open', now).tasks[0].status).toBe('open')
  })
  it('can import a complete backup written by a room with over ten thousand records', () => {
    const original = makeTask()
    const tasks: Task[] = Array.from({length:10_001}, (_, i) =>
      ({...original, id:'archived-'+i, status:'done', closedAt:now}))
    const backup = JSON.parse(JSON.stringify(exportRoom({space:'personal',tasks})))
    const restored = readBackup(backup)
    expect(restored.length).toBe(tasks.length)
    expect(restored.at(-1)).toEqual(tasks.at(-1))
  })
})
