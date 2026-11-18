import {editTask, setStatus, type Draft, type Status, type Task} from './model'

export interface UndoReceipt {
  id: string
  status: 'done' | 'cancelled'
  operationId: string
}

type ConflictReason = 'fields' | 'closed' | 'replaced' | 'stale-undo'

export class TaskConflict extends Error {
  constructor(
    readonly reason: ConflictReason,
    readonly current?: Task,
    readonly fields: (keyof Draft)[] = [],
  ) {
    super(reason)
    this.name = 'TaskConflict'
  }
}

// This marker belongs to the device's current task history. Restoring a backup
// starts a new local history, so readBackup intentionally does not import it.
export function statusOperation(task: Task): string | undefined {
  return 'statusOperation' in task && typeof task.statusOperation === 'string'
    ? task.statusOperation : undefined
}

export function mergeTaskEdit(tasks: Task[], baseline: Task, draft: Draft, now = Date.now(), operationId=crypto.randomUUID() as string): Task[] {
  const latest = tasks.find(task => task.id === baseline.id)
  if (!latest || latest.status !== 'open') throw new TaskConflict('closed', latest)
  if (latest.createdAt !== baseline.createdAt || latest.seed !== baseline.seed
      || statusOperation(latest) !== statusOperation(baseline)) {
    throw new TaskConflict('replaced', latest)
  }

  const local = {...draft, title: draft.title.trim()}
  const fields = ['title', 'category', 'planDate'] as const
  const conflicts = fields.filter(field => local[field] !== baseline[field]
    && (latest[field] !== baseline[field] || latest.editOperations?.[field] !== baseline.editOperations?.[field])
    && local[field] !== latest[field])
  if (conflicts.length) throw new TaskConflict('fields', latest, conflicts)

  const merged: Draft = {
    title: local.title === baseline.title ? latest.title : local.title,
    category: local.category === baseline.category ? latest.category : local.category,
    planDate: local.planDate === baseline.planDate ? latest.planDate : local.planDate,
  }
  if (fields.every(field => merged[field] === latest[field])) return tasks
  // The backup format accepts native Date timestamps. Keep even the latest
  // representable imported timestamp portable after a same-clock edit.
  const edited=editTask(tasks, latest.id, merged, Math.max(now, Math.min(8_640_000_000_000_000, latest.updatedAt + 1)))
  const changed=edited.find(task=>task.id===latest.id)!
  changed.editOperations={...latest.editOperations}
  for (const field of fields) if(merged[field]!==latest[field]) changed.editOperations[field]=operationId
  return edited
}

export function changeTaskStatus(tasks: Task[], id: string, status: Status, now = Date.now(), changeId?: string):
  {tasks: Task[]; undo?: UndoReceipt} {
  const original = tasks.find(task => task.id === id)
  if (!original) return {tasks}
  const changed = setStatus(tasks, id, status, Math.max(now, original.updatedAt))
  if (changed === tasks) return {tasks}

  const operationId = changeId ?? crypto.randomUUID()
  const marked = changed.map(task => task.id === id ? {...task, statusOperation: operationId} : task)
  return status === 'open' ? {tasks: marked} : {tasks: marked, undo: {id, status, operationId}}
}

export function undoTaskStatus(tasks: Task[], receipt: UndoReceipt, now = Date.now(), changeId?: string): Task[] {
  const latest = tasks.find(task => task.id === receipt.id)
  if (!latest || latest.status !== receipt.status || statusOperation(latest) !== receipt.operationId) {
    throw new TaskConflict('stale-undo', latest)
  }
  return changeTaskStatus(tasks, receipt.id, 'open', now, changeId).tasks
}
