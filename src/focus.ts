import {hasArrived, type Room, type Task} from './model'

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

// A candle can burn beside any spirit in the room, including one planned again for tomorrow.
const inRoom = (task:Task, day:string) => task.status==='open' && hasArrived(task, day)

export function availableFocus(room:Room, day:string):FocusSession | undefined {
  const session = room.focus
  return session && room.tasks.some(t=>t.id===session.taskId && inRoom(t, day)) ? session : undefined
}

export function lightFocus(room:Room, taskId:string, day:string, now:number, id:string):Room {
  if (availableFocus(room, day) || !room.tasks.some(t=>t.id===taskId && inRoom(t, day))) return room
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

/** Lights a fresh five-minute candle for the same task once the expected one has burned out. */
export function relightFocus(room:Room, expected:FocusSession, day:string, now:number, id:string):Room {
  const session=room.focus
  if (!session || session.id!==expected.id || remaining(session,now)>0) return room
  if (!room.tasks.some(t=>t.id===session.taskId && inRoom(t, day))) return room
  return {...room, focus:{id, taskId:session.taskId, until:now+candleLength, remaining:candleLength}}
}
