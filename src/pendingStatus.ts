import {dayForRoom, localDay, type Room, type Space, type Status, type Task} from './model'
import {commitWrite,listWrites,stageWrite} from './pendingWrites'
import {changeTaskStatus, statusOperation, type UndoReceipt} from './taskChanges'

interface StatusIntent {
  operationId: string
  taskId: string
  historyId: string | null
  baseline: string
  target: Status
  actionAt: number
  undoOf?: string
  focusId?: string
}

interface AppliedStatus {
  state: 'applied' | 'committed' | 'superseded'
  room: Room
  original?: Task
  undo?: UndoReceipt
}

function revision(task: Task): string {
  // Includes identity for legacy tasks with no operation marker and the last
  // status UUID for close/reopen cycles that occur in the same millisecond.
  return JSON.stringify([task.createdAt, task.seed, task.updatedAt, task.status,
    statusOperation(task), task.title, task.category, task.planDate, task.slot])
}

export function prepareStatus(room: Room, task: Task, target: Status, actionAt: number,
  receipt?: UndoReceipt, focusId?: string): StatusIntent {
  return {operationId:crypto.randomUUID(), taskId:task.id, historyId:room.historyId ?? null,
    baseline:revision(task), target, actionAt, undoOf:receipt?.operationId, focusId}
}

export function applyStatusIntent(room: Room, intent: StatusIntent): AppliedStatus {
  const task = room.tasks.find(t => t.id === intent.taskId)
  if (!task || (room.historyId ?? null) !== intent.historyId) return {state:'superseded', room}
  if (statusOperation(task) === intent.operationId) return {state:'committed', room}
  if (revision(task) !== intent.baseline || (intent.undoOf && statusOperation(task) !== intent.undoOf)
      || (intent.focusId && room.focus?.id !== intent.focusId)) return {state:'superseded', room}
  const changed = changeTaskStatus(room.tasks, task.id, intent.target, intent.actionAt, intent.operationId,
    dayForRoom(room, localDay(intent.actionAt)))
  if (changed.tasks === room.tasks) return {state:'superseded', room}
  return {state:'applied', room:{...room,tasks:changed.tasks}, original:task, undo:changed.undo}
}

export function stageStatus(space: Space, intent: StatusIntent) {
  stageWrite('status',space,intent)
}

export function commitStatus(space: Space, intent: StatusIntent): Promise<AppliedStatus> {
  return commitWrite('status',space,intent,applyStatusIntent)
}

export async function recoverStatuses(space: Space): Promise<'ok'|'superseded'|'failed'> {
  const intents=listWrites<StatusIntent>('status',space,intent=>typeof intent.baseline==='string'
    && ['open','done','cancelled'].includes(intent.target))
  let result: 'ok'|'superseded'|'failed' = 'ok'
  for (const intent of intents) {
    try {
      const change = await commitStatus(space,intent)
      if (change.state==='superseded' && result!=='failed') result='superseded'
    } catch { result='failed' }
  }
  return result
}
