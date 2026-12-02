import {areas,createTask,dayForRoom,localDay,repeats,validDay,validImage,type Draft,type Room,type Space,type Task} from './model'
import {withUserTasks} from './demoEdits'
import {commitWrite,listWrites,stageWrite,type PendingWrite} from './pendingWrites'
import {mergeTaskEdit,TaskConflict} from './taskChanges'

export interface SaveIntent extends PendingWrite {
  origin: Space
  destination: Space
  historyId: string | null
  draft: Draft
  baseline?: Task
}

export function prepareSave(origin:Space,destination:Space,historyId:string|null,draft:Draft,baseline?:Task):SaveIntent {
  const operationId=crypto.randomUUID()
  return {operationId,taskId:baseline?.id??operationId,actionAt:Date.now(),origin,destination,historyId,draft,baseline}
}

export function applyTaskSave(room:Room,intent:SaveIntent) {
  if (intent.destination!==room.space || (room.historyId??null)!==intent.historyId) throw new TaskConflict('replaced')
  const existing=room.tasks.find(t=>t.id===intent.taskId)
  if (!intent.baseline) {
    if (existing) return {room,task:existing}
    const task=createTask(room.tasks,intent.draft,intent.actionAt,intent.taskId)
    return {room:withUserTasks(room,[...room.tasks,task]),task}
  }
  // A surviving field marker proves this entire edit already committed, even
  // when another tab has since changed a different field or closed the task.
  if(existing && Object.values(existing.editOperations??{}).includes(intent.operationId))return {room,task:existing}
  const tasks=mergeTaskEdit(room.tasks,intent.baseline,intent.draft,intent.actionAt,intent.operationId,
    dayForRoom(room,localDay(intent.actionAt)))
  return {room:tasks===room.tasks?room:withUserTasks(room,tasks),task:tasks.find(t=>t.id===intent.taskId)!}
}

export function stageSave(intent:SaveIntent) {stageWrite('save',intent.destination,intent)}
export function commitSave(intent:SaveIntent) {return commitWrite('save',intent.destination,intent,applyTaskSave)}

export interface FailedSave {intent:SaveIntent;error:unknown}
export async function recoverTaskSaves(space:Space) {
  // A demo form can target the personal room. Visiting either end must process
  // its original destination, including after the browser interrupts navigation.
  const intents=(['demo','personal'] as const).flatMap(destination=>listWrites<SaveIntent>('save',destination,intent=>
    intent.destination===destination && (intent.origin==='demo'||intent.origin==='personal') &&
    (!intent.baseline || intent.baseline.id===intent.taskId) && typeof intent.draft?.title==='string' &&
    areas.includes(intent.draft.category) && validDay(intent.draft.planDate) &&
    (intent.draft.repeat===undefined || repeats.includes(intent.draft.repeat)) &&
    (intent.draft.image===undefined || validImage(intent.draft.image))))
    .filter(intent=>intent.origin===space || intent.destination===space)
    .sort((a,b)=>a.actionAt-b.actionAt)
  let arrival:Task|undefined,failure:FailedSave|undefined
  for (const intent of intents) {
    try {
      const {task}=await commitSave(intent)
      if(intent.origin===space && intent.destination!==space) arrival=task
    } catch(error){ failure={intent,error} }
  }
  return {arrival,failure}
}
