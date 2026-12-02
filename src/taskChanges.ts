import {createTask, editTask, hasArrived, localDay, nextOccurrence, setStatus, type Draft, type Status, type Task} from './model'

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

/** `day` is the room's day when the edit commits. It decides whether a moved task keeps waiting. */
export function mergeTaskEdit(tasks: Task[], baseline: Task, draft: Draft, now = Date.now(), operationId=crypto.randomUUID() as string, day=localDay(now)): Task[] {
  const latest = tasks.find(task => task.id === baseline.id)
  if (!latest || latest.status !== 'open') throw new TaskConflict('closed', latest)
  if (latest.createdAt !== baseline.createdAt || latest.seed !== baseline.seed
      || statusOperation(latest) !== statusOperation(baseline)) {
    throw new TaskConflict('replaced', latest)
  }

  const local = {...draft, title: draft.title.trim(), repeat: draft.repeat || undefined, image: draft.image || undefined}
  const fields = ['title', 'category', 'planDate', 'repeat', 'image'] as const
  const conflicts = fields.filter(field => local[field] !== baseline[field]
    && (latest[field] !== baseline[field] || latest.editOperations?.[field] !== baseline.editOperations?.[field])
    && local[field] !== latest[field])
  if (conflicts.length) throw new TaskConflict('fields', latest, conflicts)

  const merged: Draft = {
    title: local.title === baseline.title ? latest.title : local.title,
    category: local.category === baseline.category ? latest.category : local.category,
    planDate: local.planDate === baseline.planDate ? latest.planDate : local.planDate,
    repeat: local.repeat === baseline.repeat ? latest.repeat : local.repeat,
    image: local.image === baseline.image ? latest.image : local.image,
  }
  if (fields.every(field => merged[field] === latest[field])) return tasks
  // The backup format accepts native Date timestamps. Keep even the latest
  // representable imported timestamp portable after a same-clock edit.
  const edited=editTask(tasks, latest.id, merged, Math.max(now, Math.min(8_640_000_000_000_000, latest.updatedAt + 1)), day)
  const changed=edited.find(task=>task.id===latest.id)!
  changed.editOperations={...latest.editOperations}
  for (const field of fields) if(merged[field]!==latest[field]) changed.editOperations[field]=operationId
  return edited
}

// Completing a repeating task plans its next occurrence in the same write. The copy is a new
// task with its own identity and spirit. It is planned from `day`, the day the task was actually
// completed, and arrives on that plan date, never before.
function withNextOccurrence(tasks: Task[], id: string, nextId: string, now: number, day: string): Task[] {
  const done = tasks.find(task => task.id === id)!
  if (!done.repeat || tasks.some(task => task.id === nextId)
      || (done.nextId !== undefined && tasks.some(task => task.id === done.nextId))) return tasks
  // The next visit keeps the spirit's chosen image.
  const next = createTask(tasks, {title: done.title, category: done.category, repeat: done.repeat, image: done.image,
    planDate: nextOccurrence(day, done.repeat)}, now, nextId)
  return [...tasks.map(task => task.id === id ? {...task, nextId} : task), next]
}

// Reopening a completed repeating task withdraws the copy it created, but only while that copy
// is untouched and has not yet arrived. Otherwise the copy carries the rhythm on.
function withoutUnusedOccurrence(tasks: Task[], id: string, day: string): Task[] {
  const reopened = tasks.find(task => task.id === id)!
  if (reopened.nextId === undefined) return tasks
  const next = tasks.find(task => task.id === reopened.nextId)
  if (next && (next.status !== 'open' || next.updatedAt !== next.createdAt || hasArrived(next, day))) return tasks
  const {nextId: _withdrawn, ...rest} = reopened
  return tasks.filter(task => task !== next).map(task => task.id === id ? rest : task)
}

/** `day` is the room's day of the action. It dates a repeating task's next occurrence. */
export function changeTaskStatus(tasks: Task[], id: string, status: Status, now = Date.now(), changeId?: string, day = localDay(now)):
  {tasks: Task[]; undo?: UndoReceipt} {
  const original = tasks.find(task => task.id === id)
  if (!original) return {tasks}
  const at = Math.max(now, original.updatedAt)
  const changed = setStatus(tasks, id, status, at)
  if (changed === tasks) return {tasks}

  const operationId = changeId ?? crypto.randomUUID()
  let marked = changed.map(task => task.id === id ? {...task, statusOperation: operationId} : task)
  if (status === 'done') marked = withNextOccurrence(marked, id, operationId + '-next', at, day)
  if (status === 'open') marked = withoutUnusedOccurrence(marked, id, day)
  return status === 'open' ? {tasks: marked} : {tasks: marked, undo: {id, status, operationId}}
}

export function undoTaskStatus(tasks: Task[], receipt: UndoReceipt, now = Date.now(), changeId?: string, day = localDay(now)): Task[] {
  const latest = tasks.find(task => task.id === receipt.id)
  if (!latest || latest.status !== receipt.status || statusOperation(latest) !== receipt.operationId) {
    throw new TaskConflict('stale-undo', latest)
  }
  return changeTaskStatus(tasks, receipt.id, 'open', now, changeId, day).tasks
}
