import type {Room} from './model'

export const candleLength = 5 * 60_000
export interface FocusSession {
  id: string
  taskId: string
  until: number | null
  remaining: number
}

export function remaining(session:FocusSession, now:number):number {
  const ms = session.until === null ? session.remaining : session.until - now
  return Math.max(0, Math.min(candleLength, ms))
}

export function availableFocus(room:Room, day:string):FocusSession | undefined {
  const session = room.focus
  return session && room.tasks.some(t=>t.id===session.taskId && t.status==='open' && t.planDate<=day) ? session : undefined
}

export function lightFocus(room:Room, taskId:string, day:string, now:number, id:string):Room {
  if (availableFocus(room, day) || !room.tasks.some(t=>t.id===taskId && t.status==='open' && t.planDate<=day)) return room
  return {...room, focus:{id, taskId, until:now+candleLength, remaining:candleLength}}
}

export function adjustFocus(room:Room, expected:FocusSession, action:'pause'|'resume'|'stop', now:number):Room {
  const session=room.focus
  if (!session || session.id!==expected.id || session.until!==expected.until || session.remaining!==expected.remaining) return room
  if (action==='stop') return {...room,focus:undefined}
  if (action==='pause' && session.until!==null && remaining(session,now)>0) {
    return {...room,focus:{...session,until:null,remaining:remaining(session,now)}}
  }
  if (action==='resume' && session.until===null) return {...room,focus:{...session,until:now+session.remaining}}
  return room
}
