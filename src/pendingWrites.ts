import type {Room, Space} from './model'
import {store} from './storage'

type Kind = 'status' | 'save'
export interface PendingWrite {
  operationId: string
  taskId: string
  actionAt: number
}

function keyPrefix(kind: Kind, space: Space) {
  return 'taskhaunt:pending-'+kind+':v1:'+space+':'
}

export function stageWrite(kind: Kind, space: Space, intent: PendingWrite) {
  try { sessionStorage.setItem(keyPrefix(kind,space)+intent.operationId, JSON.stringify(intent)) }
  catch { /* IndexedDB saves normally when tab storage is unavailable. */ }
}

export function listWrites<T extends PendingWrite>(kind: Kind, space: Space, valid: (intent:T)=>boolean): T[] {
  const prefix=keyPrefix(kind,space), list:T[]=[]
  try {
    for (const key of Object.keys(sessionStorage)) {
      if (!key.startsWith(prefix)) continue
      try {
        const intent=JSON.parse(sessionStorage.getItem(key)!) as T
        if (intent && key===prefix+intent.operationId && typeof intent.taskId==='string' &&
            Number.isSafeInteger(intent.actionAt) && valid(intent)) { list.push(intent); continue }
      } catch { /* A malformed intent cannot be replayed. */ }
      sessionStorage.removeItem(key)
    }
  } catch { /* Rooms remain usable if this device refuses tab storage. */ }
  return list.sort((a,b)=>a.actionAt-b.actionAt)
}

export async function commitWrite<T extends PendingWrite, R extends {room: Room}>(
  kind: Kind, space: Space, intent: T, apply: (latest: Room,intent:T)=>R,
): Promise<R> {
  const key=keyPrefix(kind,space)+intent.operationId
  const forget=()=>{try {sessionStorage.removeItem(key)} catch { /* Operation IDs make replay safe. */ }}
  let unloading=false, applied:R
  const onHide=()=>{unloading=true}
  window.addEventListener('pagehide',onHide)
  try {
    const room=await store.change(space,latest=>{
      applied=apply(latest,intent)
      return applied.room
    },intent.actionAt)
    forget()
    return {...applied!,room}
  } catch (error) {
    // An interrupted transaction is retried on load. A known failure is returned
    // to the current form so an explicit retry remains the user's decision.
    if (!unloading) forget()
    throw error
  } finally { window.removeEventListener('pagehide',onHide) }
}
